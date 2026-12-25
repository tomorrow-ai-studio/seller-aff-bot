const document = require('./document');
const prompts = require('./prompts');

const MODEL_ERROR = 'Hãy thêm mô hình tương ứng trong Cấu hình AI trước (chưa cấu hình)';
const PAID = {
  generate_image: new Set(['character', 'scene', 'prop', 'image']),
  generate_video: new Set(['video']),
  generate_audio: new Set(['audio']),
};
const PAID_LABEL = {
  generate_image: 'tạo ảnh',
  generate_video: 'tạo video',
  generate_audio: 'lồng tiếng',
};

function modelMissing(deps, name) {
  const fn = deps && deps[name];
  return typeof fn === 'function' && fn() === false;
}

function parseArray(raw) {
  const text = String(raw ?? '');
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function parseObject(raw) {
  const text = String(raw ?? '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function validDuration(value) {
  const n = Number(value);
  return [3, 5, 8, 10].includes(n) ? n : 5;
}

function hasStoryboardChild(graph, scriptId) {
  return (graph.edges || []).some((edge) => {
    if (edge.source !== scriptId) return false;
    const target = document.findNode(graph, edge.target);
    return Boolean(target && target.type === 'storyboard');
  });
}

function upstreamScript(graph, nodeId) {
  for (const edge of graph.edges || []) {
    if (edge.target !== nodeId || edge.relation !== 'prompt_for') continue;
    const source = document.findNode(graph, edge.source);
    if (source && source.type === 'script') return source;
  }
  return null;
}

function preferredModel(node, command) {
  const fromCommand = command && typeof command.model === 'string' ? command.model.trim() : '';
  if (fromCommand) return fromCommand;
  const fromNode = node && node.data && typeof node.data.model === 'string' ? node.data.model.trim() : '';
  return fromNode || undefined;
}

async function generateText(graph, nodes, instruction, deps, command) {
  if (modelMissing(deps, 'hasTextModel')) return { ok: false, error: MODEL_ERROR };
  const next = document.clone(graph);
  for (const original of nodes) {
    const node = document.findNode(next, original.id);
    if (!node) return { ok: false, error: 'Nút không tồn tại' };
    const model = preferredModel(node, command);
    let raw;
    try {
      if (node.type === 'script') {
        raw = await deps.completeText([
          'Dựa trên tiền đề và phần nội dung đã có, viết nội dung kịch bản phim ngắn. Viết hoàn toàn bằng tiếng Việt (thoại và lời dẫn tiếng Việt).',
          `Tiền đề: ${node.data?.premise || ''}`,
          `Nội dung đã có: ${node.data?.text || ''}`,
          `Bổ sung: ${instruction || ''}`,
        ].join('\n'), { model });
        node.data.text = String(raw ?? '');
      } else if (node.type === 'storyboard') {
        const script = upstreamScript(next, node.id);
        raw = await deps.completeText([
          'Chỉ trả về JSON: {"action":"","dialogue":"","prompt":""}. Giá trị viết bằng tiếng Việt.',
          `Kịch bản: ${script?.data?.text || ''}`,
          `Hành động: ${node.data?.action || ''}`,
          `Lời thoại: ${node.data?.dialogue || ''}`,
          `Prompt: ${node.data?.prompt || ''}`,
          `Bổ sung: ${instruction || ''}`,
        ].join('\n'), { model });
        const parsed = parseObject(raw);
        if (!parsed) return { ok: false, error: 'Mô hình không trả về nội dung của cảnh này' };
        node.data.action = String(parsed.action || '');
        node.data.dialogue = String(parsed.dialogue || '');
        node.data.prompt = String(parsed.prompt || '');
      } else {
        return { ok: false, error: 'Nút này không chạy được theo cách đó' };
      }
    } catch {
      return { ok: false, error: 'Tạo văn bản thất bại' };
    }
    if (model) node.data.model = model;
    node.status = 'succeeded';
    node.error = null;
  }
  return { ok: true, graph: next };
}

async function splitStoryboards(graph, nodes, instruction, deps, command) {
  if (nodes.length !== 1 || nodes[0].type !== 'script') return { ok: false, error: 'Chỉ tách được kịch bản' };
  const script = nodes[0];
  if (hasStoryboardChild(graph, script.id)) return { ok: false, error: 'Kịch bản này đã có phân cảnh' };
  if (modelMissing(deps, 'hasTextModel')) return { ok: false, error: MODEL_ERROR };
  const model = preferredModel(script, command);
  let raw;
  try {
    raw = await deps.completeText([
      'Tách kịch bản thành các phân cảnh, chỉ trả về mảng JSON. Mỗi phần tử gồm action, dialogue, prompt, duration. duration chỉ được là 3, 5, 8, 10. Giá trị văn bản viết bằng tiếng Việt.',
      `Nội dung: ${script.data?.text || ''}`,
      `Tiền đề: ${script.data?.premise || ''}`,
      `Bổ sung: ${instruction || ''}`,
    ].join('\n'), { model });
  } catch {
    return { ok: false, error: 'Tạo văn bản thất bại' };
  }
  const items = parseArray(raw);
  if (!items) return { ok: false, error: 'Mô hình không trả về danh sách phân cảnh' };
  if (items.length > 30) return { ok: false, error: 'Mỗi lần tối đa 30 phân cảnh' };
  const ids = document.runtimeIdFactory();
  let next = document.clone(graph);
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index] || {};
    const created = document.createNode(next, {
      type: 'storyboard',
      data: {
        shot_number: index + 1,
        action: String(item.action || ''),
        dialogue: String(item.dialogue || ''),
        prompt: String(item.prompt || ''),
        duration: validDuration(item.duration),
      },
    }, ids);
    if (!created.ok) return { ok: false, error: created.error };
    const linked = document.addEdge(created.graph, {
      source: script.id,
      target: created.node.id,
      relation: 'prompt_for',
    }, ids);
    if (!linked.ok) return { ok: false, error: linked.error };
    next = linked.graph;
  }
  const scriptNode = document.findNode(next, script.id);
  scriptNode.status = 'succeeded';
  scriptNode.error = null;
  return { ok: true, graph: next };
}

function markPending(graph, nodes, action, command) {
  const next = document.clone(graph);
  const nodeIds = [];
  for (const original of nodes) {
    const node = document.findNode(next, original.id);
    const model = preferredModel(node, command);
    node.status = 'awaiting_confirm';
    node.data = { ...(node.data || {}), pending_action: action };
    if (model) node.data.model = model;
    nodeIds.push(node.id);
  }
  return {
    ok: true,
    pending: true,
    graph: next,
    nodeIds,
    summary: `Sẽ ${PAID_LABEL[action]} cho ${nodeIds.length} nút`,
  };
}

async function runNode(graph, command, deps) {
  const action = command && command.action;
  const ids = Array.isArray(command && command.node_ids) ? command.node_ids : [];
  const nodes = ids.map((id) => document.findNode(graph, id));
  if (!nodes.length || nodes.some((node) => !node)) return { ok: false, error: 'Nút không tồn tại' };
  if (PAID[action]) {
    const checkName = action === 'generate_image' ? 'hasImageModel' : action === 'generate_video' ? 'hasVideoModel' : 'hasTts';
    if (modelMissing(deps, checkName)) return { ok: false, error: MODEL_ERROR };
    if (nodes.some((node) => !PAID[action].has(node.type))) return { ok: false, error: 'Nút này không chạy được theo cách đó' };
    if ((graph.nodes || []).some((node) => node.status === 'awaiting_confirm')) {
      return { ok: false, error: 'Còn tác vụ tạo chưa được xác nhận' };
    }
    return markPending(graph, nodes, action, command);
  }
  if (action === 'generate_text') return generateText(graph, nodes, command.instruction, deps, command);
  if (action === 'split_storyboards') return splitStoryboards(graph, nodes, command.instruction, deps, command);
  return { ok: false, error: 'Hành động chạy không nhận dạng được' };
}

async function confirmRun(graph, approved, deps, options = {}) {
  const next = document.clone(graph);
  const waiting = (next.nodes || []).filter((node) => node.status === 'awaiting_confirm');
  if (approved !== true) {
    for (const node of waiting) {
      node.status = 'idle';
      if (node.data) delete node.data.pending_action;
    }
    return { ok: true, cancelled: true, graph: next };
  }
  for (const node of waiting) {
    const action = node.data && node.data.pending_action;
    try {
      if (action === 'generate_image') {
        const prompt = prompts.promptForImage(next, node.id);
        if (node.type === 'image') node.data.prompt = prompt;
        const created = await deps.createImage({
          drama_id: 0,
          storyboard_id: null,
          prompt,
          aspect_ratio: options.aspectRatio || '9:16',
          model: node.data.model || undefined,
        });
        node.data.generation_id = created.id;
        node.status = 'running';
      } else if (action === 'generate_video') {
        const built = prompts.promptForVideo(next, node.id);
        const imagePaths = Array.isArray(built.imagePaths) ? built.imagePaths.filter(Boolean) : [];
        const primary = built.imagePath || imagePaths[0] || '';
        // Giống đối thủ: toàn bộ media_input_for làm ảnh tham chiếu (ảnh đầu làm ảnh chính/khung đầu)
        if (!primary) {
          const media = prompts.upstreamMedia(next, node.id);
          node.status = 'failed';
          node.error = media
            ? 'Ảnh thượng nguồn chưa có file dùng được, hãy tạo ảnh xong trước'
            : 'Hãy nối ảnh thượng nguồn hoặc tải ảnh lên trước rồi mới tạo video';
          if (node.data) delete node.data.pending_action;
          continue;
        }
        if (!built.prompt) {
          node.status = 'failed';
          node.error = 'Hãy điền prompt video, hoặc nối phân cảnh/ảnh có prompt';
          if (node.data) delete node.data.pending_action;
          continue;
        }
        node.data.prompt = built.prompt;
        node.data.duration = built.duration;
        const refs = imagePaths.length > 1 ? imagePaths : (imagePaths.length === 1 ? imagePaths : [primary]);
        const created = await deps.createVideo({
          drama_id: 0,
          storyboard_id: null,
          prompt: built.prompt,
          duration: built.duration,
          aspect_ratio: options.aspectRatio || '9:16',
          image_url: primary,
          first_frame_url: primary,
          reference_image_urls: refs,
          model: node.data.model || undefined,
        });
        node.data.generation_id = created.id;
        node.status = 'running';
      } else if (action === 'generate_audio') {
        const text = prompts.spokenText(next, node.id);
        const voiceId = node.data.voice_id;
        const created = await deps.synthesize({
          text,
          storyboard_id: null,
          model: node.data.model || undefined,
          ...(voiceId ? { voice_id: voiceId } : {}),
        });
        if (created && (created.local_path || created.audio_url)) {
          node.data.local_path = created.local_path || '';
          node.data.audio_url = created.audio_url || created.url || '';
          node.status = 'succeeded';
        } else {
          node.status = 'running';
        }
      } else {
        node.status = 'failed';
        node.error = 'Hành động chạy không nhận dạng được';
      }
      node.error = node.status === 'failed' ? node.error : null;
      if (node.data) delete node.data.pending_action;
    } catch (err) {
      node.status = 'failed';
      node.error = err && err.message ? err.message : 'Tạo thất bại';
      if (node.data) delete node.data.pending_action;
    }
  }
  return { ok: true, graph: next };
}

module.exports = { runNode, confirmRun };
