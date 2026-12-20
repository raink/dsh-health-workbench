// DSH Health Workbench — Host half.
// Owns local Apple Health import, daily aggregates, the in-page assistant and
// the agent tool. The Client half (client.js) renders the page and chat.
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pipeline } from 'node:stream/promises';

import { parseAppleHealthExport } from './lib/health-parse.js';
import {
  METRICS, METRIC_ORDER, metricDefs, computeStat, seriesFor, buildDigest,
  defaultLayout, normalizeLayout, sanitizeLayout, detectChanges, addDays,
} from './lib/health-core.js';
import {
  resolveDataDir, getSettingsInfo, changeDataDir,
  loadData, saveData, loadLayout, saveLayout, loadChat, saveChat,
} from './lib/health-store.js';
import { WEEKDAY_OPTIONS, buildFilteredView } from './lib/health-filter.js';
import { healthBaselineForProfile } from './lib/health-baseline.js';

const PREFIX = '/health-workbench';
const CHAT_HISTORY_FOR_MODEL = 10;

export const inject = ['webServer', 'tools', 'llm'];

export function apply(ctx) {
  ctx.effect(() => registerRoutes(ctx), 'health-workbench: routes');
  ctx.effect(() => registerTools(ctx), 'health-workbench: tools');
}

/* ------------------------------------------------------------------ */
/* HTTP routes                                                         */
/* ------------------------------------------------------------------ */

function registerRoutes(ctx) {
  return ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    // Required is the webServer default; state it explicitly because these
    // routes read, import and move local health data.
    auth: 'required',
    handler: async (req, res) => {
      try {
        await route(ctx, req, res);
      } catch (err) {
        sendJson(res, 500, { ok: false, error: { code: 'internal', message: errorMessage(err) } });
      }
    },
  });
}

async function route(ctx, req, res) {
  const url = new URL(req.url ?? '/', 'http://dsh');
  const sub = url.pathname.slice(PREFIX.length) || '/';
  if (req.method === 'GET' && sub === '/state') {
    const selection = {
      sources: url.searchParams.getAll('source'),
      weekdays: url.searchParams.getAll('weekday'),
    };
    sendJson(res, 200, { ok: true, value: await buildClientState(ctx, selection) });
    return;
  }
  if (req.method === 'GET' && sub === '/revision') {
    sendJson(res, 200, { ok: true, value: { revision: await getRevision() } });
    return;
  }
  if (req.method === 'GET' && sub === '/settings') {
    sendJson(res, 200, { ok: true, value: await getSettingsInfo() });
    return;
  }
  if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: { code: 'method', message: '只支持 GET 或 POST' } }); return; }

  if (sub === '/import-upload') {
    await importUpload(ctx, req, res, url);
    return;
  }
  const body = await readJsonBody(req);

  if (sub === '/settings/data-dir') {
    const value = await changeDataDir(body.path);
    sendJson(res, 200, { ok: true, value });
    return;
  }
  if (sub === '/import-path') {
    const file = expandHome(String(body.path ?? '').trim());
    if (!file) throw userError('请输入导出文件的路径');
    const stat = await fsp.stat(file).catch(() => null);
    if (!stat || !stat.isFile()) throw userError(`找不到文件：${file}`);
    const value = await doImport(file, path.basename(file));
    sendJson(res, 200, { ok: true, value });
    return;
  }
  if (sub === '/chat') {
    const result = await chat(ctx, body);
    sendJson(res, 200, result);
    return;
  }
  if (sub === '/reset-layout') {
    const data = await loadData();
    const layout = defaultLayout(data);
    await saveLayout(layout);
    sendJson(res, 200, { ok: true, value: { layout } });
    return;
  }
  if (sub === '/clear-chat') {
    await saveChat([]);
    sendJson(res, 200, { ok: true, value: { chat: [] } });
    return;
  }
  sendJson(res, 404, { ok: false, error: { code: 'not-found', message: `未知接口 ${sub}` } });
}

async function importUpload(ctx, req, res, url) {
  const rawName = String(url.searchParams.get('filename') || 'export.zip').replace(/[\\/]/g, '_').slice(0, 180);
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dsh-health-upload-'));
  const tmpFile = path.join(tmpDir, rawName || 'export.zip');
  try {
    await pipeline(req, (await import('node:fs')).createWriteStream(tmpFile));
    const size = (await fsp.stat(tmpFile)).size;
    if (size === 0) throw userError('上传的文件是空的');
    const value = await doImport(tmpFile, rawName, size);
    sendJson(res, 200, { ok: true, value });
  } catch (err) {
    sendJson(res, 200, { ok: false, error: { code: 'import_failed', message: errorMessage(err) } });
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

function expandHome(p) {
  if (!p) return '';
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  if (p.startsWith('/')) return p;
  return path.resolve(os.homedir(), p);
}

async function doImport(filePath, displayName, sizeHint) {
  const data = await parseAppleHealthExport(filePath, { displayName });
  await saveData(data);
  const previous = await loadLayout();
  let layout;
  if (!previous || previous.updatedBy === 'default' || !Array.isArray(previous.cards) || previous.cards.length === 0) {
    layout = defaultLayout(data);
    await saveLayout(layout);
  } else {
    layout = previous;
  }
  return {
    meta: data.meta,
    imported: {
      records: data.meta.recordCount,
      used: data.meta.usedRecords,
      days: data.meta.dayCount,
      firstDate: data.meta.firstDate,
      lastDate: data.meta.lastDate,
      workouts: data.meta.workoutCount,
      fileSize: sizeHint ?? data.meta.fileSize,
    },
    layout,
  };
}

async function buildClientState(ctx, selection = {}) {
  const data = await loadData();
  const storePath = await resolveDataDir();
  await fsp.mkdir(storePath, { recursive: true }).catch(() => {});
  let layout = await loadLayout();
  if (!layout) {
    layout = defaultLayout(data);
    await saveLayout(layout);
  } else {
    const normalized = normalizeLayout(layout, data);
    if (normalized.version !== layout.version || normalized.firstScreen !== layout.firstScreen) {
      layout = normalized;
      await saveLayout(layout);
    } else {
      layout = normalized;
    }
  }
  const chat = await loadChat();
  // The source and weekday selectors only change which records the view shows.
  // Layout stays bound to the full dataset so filtering never rewrites cards.
  const filtered = data ? buildFilteredView(data, selection) : null;
  const view = filtered ? filtered.view : null;
  let days = [];
  if (view?.meta?.lastDate) {
    const cutoff = addDays(view.meta.lastDate, -730);
    days = (view.days || []).filter(d => d.date >= cutoff);
  }
  return {
    hasData: Boolean(data),
    meta: view ? view.meta : null,
    days,
    workouts: view ? view.workouts.slice(-80) : [],
    layout,
    insights: view ? detectChanges(view) : null,
    baseline: healthBaselineForProfile(data?.meta?.profile),
    chat: chat.slice(-30),
    metrics: metricDefs(),
    metricOrder: METRIC_ORDER,
    model: modelInfo(ctx),
    storePath,
    revision: await getRevision(),
    source: {
      selected: filtered ? filtered.sources : [],
      options: filtered ? filtered.sourceOptions : [],
    },
    weekday: {
      selected: filtered ? filtered.weekdays : WEEKDAY_OPTIONS.map(o => o.key),
      options: WEEKDAY_OPTIONS,
    },
  };
}

async function getRevision() {
  const dir = await resolveDataDir();
  const parts = await Promise.all(['health.json', 'layout.json'].map(name =>
    fsp.stat(path.join(dir, name)).then(s => String(s.mtimeMs)).catch(() => '0')));
  return parts.join(':');
}

function modelInfo(ctx) {
  try {
    const selection = ctx.get('agentDefaultModel')?.currentSelection?.();
    if (!selection || !selection.provider || !selection.model) return null;
    return {
      provider: selection.provider,
      model: selection.model,
      reasoningEffort: selection.reasoningEffort ?? null,
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* In-page assistant: one-shot model call + strict layout application   */
/* ------------------------------------------------------------------ */

let chatBusy = false;

const SYSTEM_PROMPT = [
  '你是一个内嵌在 DeepSeek Harness「健康工作台」页面里的私人健康数据助手。',
  '用户会把本机 Apple 健康导出的聚合数据和当前页面布局提供给你。你要帮助用户观察趋势、解释数字，也可以按用户的明确要求重新安排页面卡片。',
  '',
  '必须遵守：',
  '1. 只依据提供的数据摘要回答；摘要中没有的数字不要编造，可以说明数据不足。',
  '2. 不做诊断，不开药，不替代医生。可以做趋势描述，并谨慎提示值得咨询专业人士的观察。',
  '3. 没有记录不等于 0；区分“有记录日均值”和日历日均值，并提及数据覆盖或缺失。',
  '4. 回复用简体中文，简洁、有数字依据，避免空泛的健康建议。',
  '5. 你只能输出一个 JSON 对象，不要 Markdown 代码块，不要前后解释。格式恰好是：',
  '   {"reply":"给用户看的回答","layout":null}',
  '   需要调整页面时，layout 才是一个完整的布局对象；普通问答时必须为 null。',
  '',
  '页面布局对象结构（v2：firstScreen 是首屏，cards 是下方按主题分组的卡片）：',
  '{',
  '  "title": "健康工作台",',
  '  "subtitle": "Apple 健康 · 本机数据分析",',
  '  "firstScreen": [',
  '    {"type":"stat","metric":"steps","title":"步数","days":7,"span":"third"},',
  '    {"type":"stat","metric":"sleepHours","title":"睡眠","days":30,"span":"third"}',
  '  ],',
  '  "cards": [',
  '    {"type":"chart","metric":"sleepHours","title":"睡眠趋势","days":30,"span":"half"},',
  '    {"type":"workouts","title":"最近训练","days":30,"limit":5,"span":"full"},',
  '    {"type":"note","title":"观察","text":"一段文字","span":"full"}',
  '  ]',
  '}',
  '规则：',
  '- firstScreen 最多 8 张（首屏自定义），cards 最多 24 张（下方按 活动/睡眠与恢复/身体/训练 自动分组，按数组顺序显示）。',
  '- 返回的 layout 会按 firstScreen、cards 两个字段分别替换；省略某个字段表示沿用当前页面里的该部分，[] 表示清空。',
  '- span 只能是 third（约 1/3 行）、half（半行）、full（整行）。',
  '- stat 用单个 metric，days 1–365（默认 7）：展示窗口内有记录日均值（体重/最大摄氧量是窗口内最新值）和对比。',
  '- chart 用单个 metric，days 1–365（默认 30）：折线图，带日线与 7 日均线。',
  '- workouts 列出最近训练；limit 1–20。',
  '- note 只放简短文字；不要放 HTML。',
  '- metric 只能使用下面【可用指标】列出的 key。用户没提到的指标不要擅自添加；用户只问问题时不要改布局。',
  '- 用户要求“恢复默认布局”时，你无法读取默认值：请回复让用户点击页面顶部的「恢复默认布局」按钮。',
  '- 如果用户要求改变颜色、字体、尺寸等页面外壳样式，说明这个版本只支持增删卡片、调整指标、天数、顺序与标题，不要假装改了。',
  '',
  '用户的健康数据是私密的，只基于当前会话里给出的摘要回答。',
].join('\n');

function buildUserMessage({ data, layout, chat, text }) {
  const prior = chat.filter(m => !m.error).slice(-(CHAT_HISTORY_FOR_MODEL + 1), -1);
  const history = prior.map(m => `${m.role === 'user' ? '用户' : '助手'}：${m.text}`).join('\n').slice(-6000);
  return [
    '【健康数据摘要】',
    buildDigest(data, { tailDays: 45 }),
    '',
    '【当前页面布局 JSON】',
    JSON.stringify(layout),
    '',
    history ? '【最近对话】\n' + history : '',
    '',
    '【用户新消息】',
    text,
  ].join('\n');
}

async function chat(ctx, body) {
  const text = String(body?.message ?? '').trim().slice(0, 4000);
  if (!text) return { ok: false, error: { code: 'empty', message: '请输入想说的话' } };
  if (chatBusy) return { ok: false, error: { code: 'busy', message: '上一条消息还在回复中，请稍候' } };
  chatBusy = true;
  let chatLog = await loadChat();
  try {
    const data = await loadData();
    if (!data) return { ok: false, error: { code: 'no-data', message: '还没有导入健康数据，先在页面上导入 Apple 健康导出文件' } };
    let layout = normalizeLayout((await loadLayout()) || defaultLayout(data), data);
    chatLog.push({ role: 'user', text, at: new Date().toISOString() });
    await saveChat(chatLog);

    const model = modelInfo(ctx);
    if (!model) throw new Error('还没有可用的默认模型，请先在 DSH 设置里选择默认模型');
    let raw;
    try {
      raw = await callLlm(ctx, model, SYSTEM_PROMPT, buildUserMessage({ data, layout, chat: chatLog, text }));
    } catch (err) {
      const msg = `模型调用失败：${errorMessage(err)}`;
      chatLog.push({ role: 'assistant', text: msg, at: new Date().toISOString(), error: true });
      await saveChat(chatLog);
      return { ok: false, error: { code: 'llm', message: msg }, messages: chatLog.slice(-30) };
    }

    const parsed = parseModelJson(raw);
    let reply;
    let nextLayout = layout;
    let layoutChanged = false;
    let layoutError = null;
    if (parsed) {
      reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
      if (parsed.layout !== null && parsed.layout !== undefined) {
        let candidate = parsed.layout;
        if (typeof candidate === 'string') {
          try { candidate = JSON.parse(candidate); } catch { candidate = null; }
        }
        const res = sanitizeLayout(candidate, data, layout);
        if (res.layout) {
          nextLayout = res.layout;
          layoutChanged = JSON.stringify(comparableLayout(nextLayout)) !== JSON.stringify(comparableLayout(layout));
          await saveLayout(nextLayout);
          if (res.errors.length) layoutError = res.errors.join('；').slice(0, 400);
        } else {
          layoutError = res.errors.join('；').slice(0, 400) || '布局格式无效';
        }
      }
    } else {
      reply = raw.trim();
      if (looksLikeLayoutRequest(text)) layoutError = '模型没有返回可应用的布局指令，页面未改动';
    }
    if (!reply) reply = layoutChanged ? '已按你的要求更新页面布局。' : '（模型没有返回文字）';
    chatLog.push({
      role: 'assistant', text: reply, at: new Date().toISOString(),
      ...(layoutChanged ? { layoutChanged: true } : {}),
      ...(layoutError ? { layoutError } : {}),
    });
    await saveChat(chatLog);
    return {
      ok: true,
      reply,
      layout: nextLayout,
      layoutChanged,
      layoutError,
      messages: chatLog.slice(-30),
    };
  } catch (err) {
    const msg = errorMessage(err);
    chatLog.push({ role: 'assistant', text: `出错了：${msg}`, at: new Date().toISOString(), error: true });
    await saveChat(chatLog);
    return { ok: false, error: { code: 'chat', message: msg }, messages: chatLog.slice(-30) };
  } finally {
    chatBusy = false;
  }
}

function comparableLayout(layout) {
  return {
    title: layout.title, subtitle: layout.subtitle,
    firstScreen: (layout.firstScreen || []).map(c => ({ ...c, id: undefined })),
    cards: (layout.cards || []).map(c => ({ ...c, id: undefined })),
  };
}

function parseModelJson(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const candidates = [text];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced) candidates.unshift(fenced[1].trim());
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a !== -1 && b > a) candidates.unshift(text.slice(a, b + 1));
  for (const candidate of candidates) {
    try {
      const v = JSON.parse(candidate);
      if (v && typeof v === 'object' && !Array.isArray(v) && (typeof v.reply === 'string' || v.layout !== undefined)) return v;
    } catch { /* try the next candidate */ }
  }
  return null;
}

function looksLikeLayoutRequest(text) {
  return /布局|卡片|看板|图表|移到|放到|最前|最后|只保留|只显示|增加|加一[张个]|去掉|删掉|删除|改成|换成|排序|排列|首页|这一页|这页/.test(String(text || ''));
}

async function callLlm(ctx, model, system, userText) {
  let stream;
  const controller = new AbortController();
  let idleTimer;
  const arm = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(), 90000);
  };
  arm();
  try {
    stream = ctx.llm.stream({
      provider: model.provider,
      model: model.model,
      ...(model.reasoningEffort ? { reasoningEffort: model.reasoningEffort } : {}),
      system,
      messages: [{
        role: 'user',
        content: [{ type: 'text', text: userText }],
        source: { kind: 'plugin', plugin: 'dsh-health-workbench' },
      }],
      temperature: 0.2,
      signal: controller.signal,
    });
    let text = '';
    let blockText = '';
    let finishReason = '';
    for await (const chunk of stream) {
      arm();
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text;
      else if (chunk?.type === 'block-end' && chunk.block?.type === 'text' && typeof chunk.block.text === 'string') blockText += chunk.block.text;
      else if (chunk?.type === 'finish') finishReason = chunk.reason || '';
    }
    const out = text || blockText;
    if (!out.trim()) throw new Error(`模型没有返回文字${finishReason ? `（${finishReason}）` : ''}`);
    return out;
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
  }
}

/* ------------------------------------------------------------------ */
/* Agent tool — same operations available to ordinary DSH sessions      */
/* ------------------------------------------------------------------ */

const TOOL_NAME = 'health_workbench';

function registerTools(ctx) {
  const tool = {
    name: TOOL_NAME,
    description: '读取、导入或调整用户的 Apple 健康工作台。summary 返回数据覆盖与关键指标摘要；query 返回某个指标最近 days 天的统计与日值；get_layout 读取当前页面布局；set_layout 用完整的新 cards 数组替换页面布局（可在普通会话里帮用户改看板）；import 按本机路径导入 Apple 健康的导出 zip 或 xml（主 XML 文件名可以是任意语言）；set_data_dir 把健康数据目录迁到新路径（只有用户明确要改目录时使用）。数据只来自用户本机导入的 Apple 健康导出。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['summary', 'query', 'get_layout', 'set_layout', 'import', 'set_data_dir'], description: '要执行的操作。' },
        metric: { type: 'string', enum: METRIC_ORDER, description: 'query 使用的指标 key。' },
        days: { type: 'integer', minimum: 1, maximum: 365, description: 'query 的统计窗口天数，默认 30；也用于 summary 的日值表，默认 30。' },
        path: { type: 'string', description: 'import 使用的本机导出文件路径（例如 ~/Downloads/导出.zip），或 set_data_dir 使用的新健康数据目录。' },
        layout: {
          type: 'object',
          description: 'set_layout 使用的布局：{title?, subtitle?, firstScreen?, cards?}。firstScreen 是首屏（最多 8 张卡，用来放用户想先看到的核心指标），cards 是下方按主题分组的卡片（最多 24 张）；省略某个数组表示沿用当前内容，传 [] 表示清空。卡片 {type:"stat"|"chart"|"workouts"|"note", ...} 会被校验，未知指标或无数据的卡片会被忽略。用 layout 调整首屏时也要返回 firstScreen 数组。',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {},
      render(args, value) {
        let text;
        try { text = JSON.stringify(value); } catch { text = String(value); }
        if (text.length > 24000) text = text.slice(0, 24000) + '…（已截断）';
        return [{ type: 'text', text }];
      },
    },
    async execute(args, exec) {
      try {
        return await runTool(args || {}, exec);
      } catch (err) {
        return { error: errorMessage(err) };
      }
    },
  };
  return ctx.tools.register(tool);
}

async function runTool(args, exec) {
  const action = String(args.action || '');
  if (action === 'import') {
    const raw = String(args.path || '').trim();
    if (!raw) return { error: '请提供 path：本机 Apple 健康导出 zip 或 xml 的路径' };
    const file = expandHome(raw);
    const st = await fsp.stat(file).catch(() => null);
    if (!st || !st.isFile()) return { error: `找不到文件：${file}` };
    const value = await doImport(file, path.basename(file));
    return {
      imported: true,
      records: value.imported.records,
      days: value.imported.days,
      firstDate: value.imported.firstDate,
      lastDate: value.imported.lastDate,
      workouts: value.imported.workouts,
      layoutCards: value.layout.cards.length,
      layoutUpdatedBy: value.layout.updatedBy,
      message: '导入完成。页面刷新后可以看到最新数据。',
    };
  }
  if (action === 'set_data_dir') {
    const raw = String(args.path || '').trim();
    if (!raw) return { error: '请提供 path：新的健康数据目录' };
    const value = await changeDataDir(raw);
    return {
      changed: value.changed,
      dataDir: value.dataDir,
      moved: value.moved,
      previousDir: value.previousDir,
      message: value.changed ? '健康数据目录已切换并迁移完成。' : '这就是当前目录，没有改动。',
    };
  }
  if (action === 'summary') {
    const data = await loadData();
    if (!data) return { hasData: false, message: '还没有导入 Apple 健康数据。' };
    const overview = {};
    for (const key of METRIC_ORDER) {
      const cov = data.meta.coverage?.[key];
      if (!cov || !cov.days) continue;
      overview[key] = {
        label: METRICS[key].label, unit: METRICS[key].unit,
        coverageDays: cov.days, first: cov.first, last: cov.last,
        last7: computeStat(data, key, 7), last28: computeStat(data, key, 28),
      };
    }
    return {
      hasData: true,
      meta: {
        sourceFile: data.meta.sourceFile, importedAt: data.meta.importedAt,
        firstDate: data.meta.firstDate, lastDate: data.meta.lastDate,
        dayCount: data.meta.dayCount, workoutCount: data.meta.workoutCount,
      },
      metrics: overview,
      metricsDefinition: metricDefs(),
      notes: data.meta.notes,
      digest: buildDigest(data, { tailDays: Math.max(7, Math.min(45, Number(args.days) || 30)) }),
      layout: normalizeLayout((await loadLayout()) || defaultLayout(data), data),
    };
  }
  if (action === 'query') {
    const metric = String(args.metric || '');
    if (!METRICS[metric]) return { error: `未知指标：${metric || '(空)'}` };
    const data = await loadData();
    if (!data) return { hasData: false, message: '还没有导入 Apple 健康数据。' };
    const days = Math.max(1, Math.min(365, Math.round(Number(args.days) || 30)));
    return {
      metric,
      label: METRICS[metric].label,
      unit: METRICS[metric].unit,
      stat: computeStat(data, metric, days),
      statWindow: days,
      series: seriesFor(data, metric, days),
    };
  }
  if (action === 'get_layout') {
    const data = await loadData();
    return { layout: normalizeLayout((await loadLayout()) || defaultLayout(data), data), metrics: metricDefs() };
  }
  if (action === 'set_layout') {
    if (!args.layout || typeof args.layout !== 'object') return { updated: false, errors: ['layout 必须是对象'] };
    const data = await loadData();
    const previous = normalizeLayout((await loadLayout()) || defaultLayout(data), data);
    const result = sanitizeLayout(args.layout, data, previous);
    if (!result.layout) return { updated: false, errors: result.errors };
    await saveLayout(result.layout);
    return { updated: true, layout: result.layout, errors: result.errors };
  }
  return { error: `未知 action：${action || '(空)'}。可用：summary、query、get_layout、set_layout、import、set_data_dir。` };
}

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function userError(message) { const e = new Error(message); e.code = 'user'; return e; }
function errorMessage(err) { return err instanceof Error ? err.message : String(err); }

function sendJson(res, status, payload) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 2 * 1024 * 1024) throw userError('请求体太大');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text.trim()) return {};
  try { return JSON.parse(text); } catch { throw userError('请求体不是有效的 JSON'); }
}
