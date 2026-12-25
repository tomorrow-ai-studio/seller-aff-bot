const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createAgentTestDb, seedTwoDramas } = require('./helpers/agentTestDb');

const log = { info() {}, warn() {}, error() {} };

describe('agent tools', () => {
  it('reads a project without guessing an episode and saves one script only', async () => {
    const { executeGetCurrentProject, executeSaveEpisodeScript } = await import('../src/mastra/tools.mjs');
    const db = createAgentTestDb();
    const ids = seedTwoDramas(db);
    db.prepare('UPDATE episodes SET script_content = ? WHERE id = ?').run('a'.repeat(12001), ids.episodeA1);

    const current = executeGetCurrentProject(db, ids.dramaA, ids.episodeA1);
    assert.equal(current.ok, true);
    assert.equal(current.project.script.length, 12000);
    assert.equal(current.project.scriptTruncated, true);
    assert.deepEqual(current.project.episodes.map((ep) => ep.id), [ids.episodeA1, ids.episodeA2]);
    assert.deepEqual(current.project.characters.map((c) => c.id), [ids.characterA]);
    assert.equal(current.project.characters[0].name, 'Vai A');
    assert.deepEqual(current.project.scenes.map((s) => s.location), ['Nơi A']);
    assert.ok(current.project.storyboards[0].summary.length <= 200);

    const listed = executeGetCurrentProject(db, ids.dramaA, null);
    assert.equal(listed.ok, true);
    assert.equal(listed.project.episodeSpecified, false);
    assert.equal(listed.project.script, '');
    assert.deepEqual(listed.project.episodes.map((ep) => ep.id), [ids.episodeA1, ids.episodeA2]);

    const only = executeGetCurrentProject(db, ids.dramaB, null);
    assert.equal(only.project.episodeSpecified, true);
    assert.equal(only.project.script, 'Kịch bản tập B');

    const refused = executeSaveEpisodeScript(db, ids.dramaA, null, { scriptContent: 'sẽ không ghi' });
    assert.equal(refused.error, 'Vui lòng chỉ định tập');
    assert.equal(db.prepare('SELECT script_content FROM episodes WHERE id = ?').get(ids.episodeA1).script_content.length, 12001);

    executeSaveEpisodeScript(db, ids.dramaA, ids.episodeA1, { scriptContent: 'Kịch bản mới', dramaId: ids.dramaB });
    assert.equal(db.prepare('SELECT script_content FROM episodes WHERE id = ?').get(ids.episodeA1).script_content, 'Kịch bản mới');
    assert.equal(db.prepare('SELECT deleted_at FROM episodes WHERE id = ?').get(ids.episodeA2).deleted_at, null);
    assert.equal(db.prepare('SELECT script_content FROM episodes WHERE id = ?').get(ids.episodeB1).script_content, 'Kịch bản tập B');

    db.prepare('INSERT INTO dramas (id, title) VALUES (3, \'Phim rỗng\')').run();
    const created = executeSaveEpisodeScript(db, 3, null, { scriptContent: 'Nội dung tập một', title: 'Mở màn' });
    assert.equal(created.ok, true);
    const row = db.prepare('SELECT episode_number, script_content, title FROM episodes WHERE drama_id = 3').get();
    assert.equal(row.episode_number, 1);
    assert.equal(row.script_content, 'Nội dung tập một');
    assert.equal(row.title, 'Mở màn');
  });

  it('reports storyboard hasImage from real image records, not from video paths', async () => {
    const { executeGetCurrentProject } = await import('../src/mastra/tools.mjs');
    const db = createAgentTestDb();
    const ids = seedTwoDramas(db);
    const now = '2026-10-16T00:00:00.000Z';

    // Ban đầu: phân cảnh chưa có ảnh nào
    const before = executeGetCurrentProject(db, ids.dramaA, ids.episodeA1);
    assert.equal(before.project.storyboards[0].hasImage, false);

    // Ảnh phân cảnh thường chỉ nằm trong image_generations, không ghi về storyboards.image_url
    db.prepare(
      `INSERT INTO image_generations (storyboard_id, drama_id, episode_id, frame_type, status, created_at, updated_at)
       VALUES (?, ?, ?, 'first', 'processing', ?, ?)`
    ).run(ids.storyboardA, ids.dramaA, ids.episodeA1, now, now);
    const processing = executeGetCurrentProject(db, ids.dramaA, ids.episodeA1);
    assert.equal(processing.project.storyboards[0].hasImage, false, 'ảnh đang tạo chưa tính là đã có ảnh');

    db.prepare(
      `UPDATE image_generations SET status = 'completed', local_path = 'images/ig_a.jpg' WHERE storyboard_id = ?`
    ).run(ids.storyboardA);
    const afterGeneration = executeGetCurrentProject(db, ids.dramaA, ids.episodeA1);
    assert.equal(afterGeneration.project.storyboards[0].hasImage, true, 'bản ghi tạo ảnh xong tính là đã có ảnh');

    // Bản ghi tạo ảnh đã xoá không tính là đã có ảnh
    db.prepare('UPDATE image_generations SET deleted_at = ? WHERE storyboard_id = ?').run(now, ids.storyboardA);
    const afterDeleted = executeGetCurrentProject(db, ids.dramaA, ids.episodeA1);
    assert.equal(afterDeleted.project.storyboards[0].hasImage, false, 'bản ghi đã xoá không tính là đã có ảnh');

    // Gắn/nhập khung cuối sẽ ghi về storyboards.image_url
    db.prepare('UPDATE storyboards SET image_url = ? WHERE id = ?').run('/static/a.png', ids.storyboardA);
    const afterRowUrl = executeGetCurrentProject(db, ids.dramaA, ids.episodeA1);
    assert.equal(afterRowUrl.project.storyboards[0].hasImage, true, 'storyboards.image_url có giá trị thì tính là đã có ảnh');

    // Luồng video ghi storyboards.local_path thành đường dẫn video, không thể dựa vào đó để kết luận đã có ảnh
    db.prepare('UPDATE storyboards SET image_url = NULL, local_path = ?, video_url = ? WHERE id = ?')
      .run('videos/sb_a.mp4', '/static/sb_a.mp4', ids.storyboardA);
    const afterVideo = executeGetCurrentProject(db, ids.dramaA, ids.episodeA1);
    assert.equal(afterVideo.project.storyboards[0].hasImage, false, 'chỉ có đường dẫn video thì chưa tính là có ảnh');

    // Ảnh của phim khác không được tính cho phim hiện tại
    db.prepare(
      `INSERT INTO image_generations (storyboard_id, drama_id, episode_id, frame_type, status, local_path, created_at, updated_at)
       VALUES (?, ?, ?, 'first', 'completed', 'images/ig_b.jpg', ?, ?)`
    ).run(ids.storyboardB, ids.dramaB, ids.episodeB1, now, now);
    const crossDrama = executeGetCurrentProject(db, ids.dramaA, ids.episodeA1);
    assert.equal(crossDrama.project.storyboards[0].hasImage, false, 'ảnh của phim khác không tính cho phim này');
  });

  it('edits characters, scenes, and shots without touching other dramas', async () => {
    const { executeUpdateCharacter, executeUpdateScene, executeUpdateStoryboard } = await import('../src/mastra/tools.mjs');
    const db = createAgentTestDb();
    const ids = seedTwoDramas(db);

    const created = executeUpdateCharacter(db, log, ids.dramaA, ids.episodeA1, { name: 'Người mới' });
    assert.equal(created.ok, true);
    assert.equal(db.prepare('SELECT drama_id FROM characters WHERE id = ?').get(created.id).drama_id, ids.dramaA);
    assert.ok(db.prepare('SELECT 1 AS ok FROM episode_characters WHERE episode_id = ? AND character_id = ?').get(ids.episodeA1, ids.characterA));
    assert.ok(db.prepare('SELECT 1 AS ok FROM episode_characters WHERE episode_id = ? AND character_id = ?').get(ids.episodeA1, created.id));

    executeUpdateCharacter(db, log, ids.dramaA, ids.episodeA1, { id: ids.characterA, name: 'Tên mới' });
    const renamed = db.prepare('SELECT name, image_url FROM characters WHERE id = ?').get(ids.characterA);
    assert.equal(renamed.name, 'Tên mới');
    assert.equal(renamed.image_url, '/static/a.png');
    const foreign = executeUpdateCharacter(db, log, ids.dramaA, ids.episodeA1, { id: ids.characterB, name: 'Không được đổi' });
    assert.equal(foreign.ok, false);
    assert.equal(db.prepare('SELECT name FROM characters WHERE id = ?').get(ids.characterB).name, 'Vai B');

    assert.equal(executeUpdateScene(db, log, ids.dramaA, ids.episodeA1, { id: ids.sceneB, location: 'Không được đổi' }).ok, false);
    const scene = executeUpdateScene(db, log, ids.dramaA, ids.episodeA1, { location: 'Địa điểm mới' });
    assert.equal(scene.ok, true);
    assert.equal(db.prepare('SELECT location, image_url FROM scenes WHERE id = ?').get(scene.id).image_url, null);

    executeUpdateStoryboard(db, log, ids.dramaA, { id: ids.storyboardA, imagePrompt: 'đêm mưa' });
    const shot = db.prepare('SELECT image_prompt, video_prompt FROM storyboards WHERE id = ?').get(ids.storyboardA);
    assert.equal(shot.image_prompt, 'đêm mưa');
    assert.equal(shot.video_prompt, 'Video cảnh A');
    assert.equal(executeUpdateStoryboard(db, log, ids.dramaA, { id: ids.storyboardB, imagePrompt: 'Không được đổi' }).ok, false);

    const before = db.prepare('SELECT COUNT(*) AS c FROM characters').get().c;
    const missingEpisode = executeUpdateCharacter(db, log, ids.dramaA, null, { name: 'Thêm người nữa' });
    assert.equal(missingEpisode.error, 'Vui lòng chỉ định tập');
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM characters').get().c, before);
  });

  it('starts generation with the current drama and does not poll', async () => {
    const tools = await import('../src/mastra/tools.mjs');
    const db = createAgentTestDb();
    const ids = seedTwoDramas(db);
    const calls = [];
    const deps = {
      startStoryGeneration(d, l, body) { calls.push(['story', body]); return 'task-new'; },
      generateCharacters() { calls.push(['characters']); return 'task-chars'; },
      extractBackgroundsForEpisode() { calls.push(['scenes']); return 'task-scenes'; },
      generateStoryboard(...args) { calls.push(['boards', args]); return { task_id: 'task-boards' }; },
      generateCharacterFourViewImage() { return { image_url: '/static/a.png', local_path: 'a.png' }; },
      generateSceneSingleImage() { calls.push(['scene-single']); return { image_url: '/static/s.png' }; },
      generateSceneFourViewImage() { calls.push(['scene-four']); return { image_url: '/static/s4.png' }; },
      updateStoryboard(d, l, id, patch) { calls.push(['update-shot', id, patch]); },
      createImage(d, l, body) { calls.push(['image', body]); return { task_id: 'task-img' }; },
    };

    const story = tools.executeGenerateStory(db, log, ids.dramaA, deps);
    assert.equal(story.taskId, 'task-new');
    assert.equal(calls[0][1].drama_id, ids.dramaA);
    assert.equal(calls.filter((c) => c[0] === 'story').length, 1);

    const boards = tools.executeGenerateStoryboards(db, log, ids.dramaA, ids.episodeA1, {}, deps);
    const boardArgs = calls.find((c) => c[0] === 'boards')[1];
    assert.equal(boardArgs[3], undefined);
    assert.equal(boardArgs[4], undefined);
    assert.equal(boardArgs[5], undefined);
    assert.equal(boardArgs[8], false);
    assert.equal(boardArgs[9], false);
    assert.equal(boards.taskId, 'task-boards');

    const portrait = await tools.executeGenerateImage(db, log, {}, ids.dramaA, { type: 'character', id: ids.characterA }, deps);
    assert.equal(portrait.imageUrl, '/static/a.png');
    assert.equal(portrait.taskId, undefined);

    await tools.executeGenerateImage(db, log, {}, ids.dramaA, { type: 'scene', id: ids.sceneA, view: 'four' }, deps);
    assert.ok(calls.some((c) => c[0] === 'scene-four'));
    await tools.executeGenerateImage(db, log, {}, ids.dramaA, { type: 'scene', id: ids.sceneA }, deps);
    assert.ok(calls.some((c) => c[0] === 'scene-single'));

    const shot = await tools.executeGenerateImage(db, log, {}, ids.dramaA, { type: 'storyboard', id: ids.storyboardA, prompt: 'đêm mưa' }, deps);
    const imageCall = calls.find((c) => c[0] === 'image')[1];
    assert.equal(imageCall.prompt, 'đêm mưa');
    assert.equal('provider' in imageCall, false);
    assert.equal('apiKey' in imageCall, false);
    assert.equal(shot.taskId, 'task-img');

    assert.equal(tools.executeGetTask(db, ids.dramaA, { taskId: 'task-ep' }).ok, true);
    assert.equal(tools.executeGetTask(db, ids.dramaA, { taskId: 'task-b' }).ok, false);

    const sceneCalls = calls.filter((c) => c[0] === 'scenes').length;
    const blocked = tools.executeGenerateScenes(db, {}, log, ids.dramaA, null, deps);
    assert.equal(blocked.error, 'Vui lòng chỉ định tập');
    assert.equal(calls.filter((c) => c[0] === 'scenes').length, sceneCalls);
  });

  it('refuses to delete another drama and requires approval', async () => {
    const { deleteItemSpec, executeDeleteItem } = await import('../src/mastra/tools.mjs');
    const { guardDeleteApproval } = await import('../src/mastra/sse.mjs');
    const db = createAgentTestDb();
    const ids = seedTwoDramas(db);
    assert.equal(deleteItemSpec.requireApproval, true);
    const declined = guardDeleteApproval(db, ids.dramaA, { type: 'character', id: ids.characterB });
    assert.equal(declined.action, 'decline');
    assert.equal(db.prepare('SELECT deleted_at FROM characters WHERE id = ?').get(ids.characterB).deleted_at, null);
    const ask = guardDeleteApproval(db, ids.dramaA, { type: 'character', id: ids.characterA });
    assert.equal(ask.action, 'ask');
    assert.equal(ask.label, 'Tên mới' in {} ? 'Tên mới' : db.prepare('SELECT name FROM characters WHERE id = ?').get(ids.characterA).name);
    assert.equal(executeDeleteItem(db, log, ids.dramaA, { type: 'character', id: ids.characterB }).ok, false);
    assert.equal(db.prepare('SELECT deleted_at FROM characters WHERE id = ?').get(ids.characterB).deleted_at, null);
    assert.equal(executeDeleteItem(db, log, ids.dramaA, { type: 'character', id: ids.characterA }).ok, true);
    assert.notEqual(db.prepare('SELECT deleted_at FROM characters WHERE id = ?').get(ids.characterA).deleted_at, null);
  });
});
