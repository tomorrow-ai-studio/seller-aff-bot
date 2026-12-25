import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { Agent } from '@mastra/core/agent';
import { Mastra } from '@mastra/core/mastra';
import { RequestContext } from '@mastra/core/request-context';
import { createTool } from '@mastra/core/tools';
import { LibSQLStore } from '@mastra/libsql';
import { Memory } from '@mastra/memory';
import { dramaThreadId } from './context.mjs';
import { resolveTextModel } from './model.mjs';
import { listSkillDirectories } from './skills.mjs';
import { guardDeleteApproval, toAgentSseEvent } from './sse.mjs';
import * as tools from './tools.mjs';
import { claudeTextModel } from './claudeTextModel.mjs';

const require = createRequire(import.meta.url);
const chatgptText = require('../services/chatgptText.js');
const textProvider = require('../services/textProvider.js');
const here = path.dirname(fileURLToPath(import.meta.url));

let ready = false;
let agent;
let memory;
let appDb;
let appLog;
let appConfig;

function warn(message, err) {
  const error = err && err.message ? err.message : String(err || '');
  if (appLog && appLog.warn) appLog.warn(message, { error });
  else console.warn(message, error);
}

function readScope(ctx) {
  const source = ctx && ctx.requestContext;
  if (source && typeof source.get === 'function') {
    return { dramaId: source.get('dramaId'), episodeId: source.get('episodeId') };
  }
  return {
    dramaId: source && source.dramaId,
    episodeId: source && source.episodeId,
  };
}

function validateSkillMarkdown(markdown) {
  const fence = String(markdown || '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fence) return { valid: false };
  return { valid: /^name:\s*\S+/m.test(fence[1]) };
}

function loadService(name) {
  return require(`../services/${name}`);
}

function generationDeps() {
  return {
    startStoryGeneration: loadService('storyGenerationService.js').startStoryGeneration,
    generateCharacters: loadService('characterGenerationService.js').generateCharacters,
    extractBackgroundsForEpisode: loadService('backgroundExtractionService.js').extractBackgroundsForEpisode,
    generateStoryboard: loadService('episodeStoryboardService.js').generateStoryboard,
    generateCharacterFourViewImage: loadService('characterLibraryService.js').generateCharacterFourViewImage,
    generateSceneSingleImage: loadService('sceneService.js').generateSceneSingleImage,
    generateSceneFourViewImage: loadService('sceneService.js').generateSceneFourViewImage,
    updateStoryboard: loadService('storyboardService.js').updateStoryboard,
    createImage: loadService('imageService.js').create,
  };
}

function tool(id, description, inputSchema, execute, extra) {
  return createTool({ id, description, inputSchema, execute, ...extra });
}

function buildTools() {
  const empty = z.object({});
  return {
    get_current_project: tool('get_current_project', 'Đọc phim ngắn, tập, nhân vật, bối cảnh và phân cảnh hiện tại', empty, async (_input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeGetCurrentProject(appDb, scope.dramaId, scope.episodeId);
    }),
    generate_story: tool('generate_story', 'Tạo kịch bản cho phim ngắn hiện tại', empty, async (_input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeGenerateStory(appDb, appLog, scope.dramaId, generationDeps());
    }),
    save_episode_script: tool('save_episode_script', 'Lưu kịch bản của tập hiện tại', z.object({
      title: z.string().optional(),
      script: z.string(),
    }), async (input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeSaveEpisodeScript(appDb, scope.dramaId, scope.episodeId, {
        title: input.title,
        scriptContent: input.script,
      });
    }),
    generate_characters: tool('generate_characters', 'Tạo nhân vật cho tập hiện tại', empty, async (_input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeGenerateCharacters(appDb, appConfig, appLog, scope.dramaId, scope.episodeId, generationDeps());
    }),
    update_character: tool('update_character', 'Thêm hoặc sửa nhân vật của phim hiện tại', z.object({
      id: z.number().optional(),
      name: z.string().optional(),
      role: z.string().optional(),
      appearance: z.string().optional(),
      personality: z.string().optional(),
      description: z.string().optional(),
    }), async (input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeUpdateCharacter(appDb, appLog, scope.dramaId, scope.episodeId, input);
    }),
    generate_scenes: tool('generate_scenes', 'Trích bối cảnh từ kịch bản tập hiện tại', empty, async (_input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeGenerateScenes(appDb, appConfig, appLog, scope.dramaId, scope.episodeId, generationDeps());
    }),
    update_scene: tool('update_scene', 'Thêm hoặc sửa bối cảnh của phim hiện tại', z.object({
      id: z.number().optional(),
      location: z.string().optional(),
      time: z.string().optional(),
      prompt: z.string().optional(),
    }), async (input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeUpdateScene(appDb, appLog, scope.dramaId, scope.episodeId, input);
    }),
    generate_storyboards: tool('generate_storyboards', 'Tạo phân cảnh cho tập hiện tại', z.object({
      storyboardCount: z.number().optional(),
    }), async (input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeGenerateStoryboards(appDb, appLog, scope.dramaId, scope.episodeId, input, generationDeps());
    }),
    update_storyboard: tool('update_storyboard', 'Sửa một phân cảnh của phim hiện tại', z.object({
      id: z.number(),
      dialogue: z.string().optional(),
      action: z.string().optional(),
      description: z.string().optional(),
      imagePrompt: z.string().optional(),
    }), async (input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeUpdateStoryboard(appDb, appLog, scope.dramaId, input);
    }),
    generate_image: tool('generate_image', 'Tạo ảnh cho nhân vật, bối cảnh hoặc phân cảnh', z.object({
      type: z.enum(['character', 'scene', 'storyboard']),
      id: z.number(),
      view: z.enum(['single', 'four']).optional(),
      prompt: z.string().optional(),
    }), async (input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeGenerateImage(appDb, appLog, appConfig, scope.dramaId, input, generationDeps());
    }),
    get_task: tool('get_task', 'Tra cứu một tác vụ tạo nội dung của phim hiện tại', z.object({
      taskId: z.string(),
    }), async (input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeGetTask(appDb, scope.dramaId, input);
    }),
    delete_item: tool('delete_item', 'Xoá nhân vật, bối cảnh hoặc phân cảnh của phim hiện tại, bắt buộc chờ người dùng cho phép', z.object({
      type: z.enum(['character', 'scene', 'storyboard']),
      id: z.number(),
    }), async (input, ctx) => {
      const scope = readScope(ctx);
      return tools.executeDeleteItem(appDb, appLog, scope.dramaId, input);
    }, {
      requireApproval: true,
      beforeApproval(input, ctx) {
        const scope = readScope(ctx);
        const guard = guardDeleteApproval(appDb, scope.dramaId, input);
        if (guard.action === 'decline') return { proceed: false, output: { ok: false, error: guard.error } };
      },
    }),
  };
}

function messageText(message) {
  const content = message && message.content;
  if (typeof content === 'string') return content;
  const parts = Array.isArray(content) ? content : (content && Array.isArray(content.parts) ? content.parts : []);
  return parts.map((part) => (part && part.type === 'text' ? part.text || '' : '')).join('');
}

async function emitStream(output, dramaId, writeEvent) {
  const stream = output && output.fullStream ? output.fullStream : output;
  try {
    for await (const chunk of stream) {
      if (chunk.type === 'error' && textProvider.current() === 'chatgpt') {
        const failure = chunk.payload?.error || chunk.error;
        const error = chatgptText.displayError(failure);
        if (error?.message) {
          writeEvent({ type: 'error', message: error.message });
          return;
        }
      }
      const event = toAgentSseEvent(chunk);
      if (!event) continue;
      if (event.type === 'tool-call-approval') {
        const guard = guardDeleteApproval(appDb, dramaId, { type: event.itemType, id: event.id });
        if (guard.action === 'ask') event.label = guard.label;
      }
      writeEvent(event);
    }
  } catch (error) {
    throw chatgptText.displayError(error);
  }
  writeEvent({ type: 'done' });
}

function activeThread(dramaId) {
  const thread = dramaThreadId(dramaId);
  return textProvider.current() === 'claude' ? thread + ':claude' : thread;
}

function threadOptions(dramaId, requestContext) {
  const thread = activeThread(dramaId);
  const source = textProvider.current();
  return {
    requestContext,
    memory: { thread, resource: thread },
    ...(source === 'chatgpt' ? { providerOptions: chatgptText.providerOptions, maxRetries: 0 } : {}),
    ...(source === 'claude' ? { activeTools: [], maxRetries: 0 } : {}),
  };
}

export function isAgentReady() {
  return ready;
}

export async function initAgent({ db, log, config, dataDir }) {
  ready = false;
  appDb = db;
  appLog = log;
  appConfig = config || {};
  try {
    const dir = dataDir || path.join(process.cwd(), 'data');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'agent.db').replace(/\\/g, '/');
    const storage = new LibSQLStore({ id: 'drama-agent', url: `file:${file}` });
    memory = new Memory({ storage, options: { lastMessages: 20, semanticRecall: false } });
    const builtinDir = path.resolve(here, '../../skills/short-drama');
    const userSkillsDir = path.join(dir, 'skills');
    agent = new Agent({
      id: 'drama-assistant',
      name: 'Trợ lý phim ngắn',
      instructions: 'Bạn là trợ lý phim ngắn chạy cục bộ. Chỉ thao tác trên phim ngắn đang mở. Muốn xoá phải gọi delete_item và chờ người dùng cho phép. Không có công cụ xuất video, nhập xuất, đạo cụ, tạo mới hay xoá cả bộ phim. Luôn trả lời bằng tiếng Việt.',
      model: () => {
        const source = textProvider.current();
        if (source === 'chatgpt') return chatgptText.getModel();
        if (source === 'claude') return claudeTextModel(textProvider.client());
        const resolved = resolveTextModel(appDb);
        if (!resolved.ok) throw new Error(resolved.error);
        return resolved.model;
      },
      tools: buildTools(),
      skills: () => listSkillDirectories({
        builtinDir,
        userSkillsDir,
        log: appLog || { warn() {} },
        validate: validateSkillMarkdown,
      }),
      memory,
      requestContextSchema: z.object({
        dramaId: z.number(),
        episodeId: z.number().nullable(),
      }),
    });
    new Mastra({ agents: { dramaAssistant: agent }, storage });
    ready = true;
  } catch (err) {
    ready = false;
    agent = undefined;
    memory = undefined;
    warn('Khởi tạo trợ lý thất bại', err);
  }
}

export async function streamChat({ dramaId, episodeId, message, writeEvent }) {
  if (!ready) throw new Error('Trợ lý chưa sẵn sàng');
  const requestContext = new RequestContext();
  requestContext.set('dramaId', Number(dramaId));
  requestContext.set('episodeId', episodeId == null ? null : Number(episodeId));
  const output = await agent.stream(message, threadOptions(dramaId, requestContext));
  await emitStream(output, dramaId, writeEvent);
}

export async function resumeApproval({ dramaId, episodeId, runId, toolCallId, approved, writeEvent }) {
  if (!ready) throw new Error('Trợ lý chưa sẵn sàng');
  const requestContext = new RequestContext();
  requestContext.set('dramaId', Number(dramaId));
  // Lượt chạy khôi phục dùng tập người dùng đang chọn; không truyền thì giữ null (công cụ sẽ nhắc "Vui lòng chỉ định tập")
  requestContext.set('episodeId', episodeId == null ? null : Number(episodeId));
  const options = { runId, toolCallId, ...threadOptions(dramaId, requestContext) };
  const output = approved
    ? await agent.approveToolCall(options)
    : await agent.declineToolCall({ ...options, reason: 'Người dùng đã từ chối lần xoá này' });
  await emitStream(output, dramaId, writeEvent);
}

export async function getHistory(dramaId) {
  const thread = activeThread(dramaId);
  const messages = [];
  const pendingApprovals = [];
  if (memory) {
    try {
      const recalled = await memory.recall({ threadId: thread, resourceId: thread });
      for (const message of recalled.messages || []) {
        messages.push({ role: message.role || '', text: messageText(message) });
      }
    } catch (_) {
      /* luồng mới chưa có bản ghi */
    }
  }
  if (agent) {
    try {
      const listed = await agent.listSuspendedRuns({ threadId: thread, resourceId: thread });
      for (const run of listed.runs || []) {
        for (const call of run.toolCalls || []) {
          if (!call.requiresApproval) continue;
          const args = call.args || {};
          const guard = guardDeleteApproval(appDb, dramaId, args);
          pendingApprovals.push({
            runId: run.runId,
            toolCallId: call.toolCallId,
            toolName: call.toolName,
            type: args.type,
            id: args.id,
            label: guard.action === 'ask' ? guard.label : '',
          });
        }
      }
    } catch (_) {
      /* chưa có thao tác chờ xác nhận */
    }
  }
  return { messages, pendingApprovals };
}
