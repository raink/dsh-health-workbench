// Local JSON storage for the health workbench.
//
// Control files stay in ~/.dsh/storages/health-workbench:
//   settings.json  { dataDir?: string }   (this plugin's settings)
//   health.json    / layout.json          (data when the default dir is used)
// A custom dataDir holds health.json and layout.json only; it never moves
// settings.json. The environment variable HEALTH_WORKBENCH_DATA_DIR, when set,
// always wins and disables in-app switching.
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const CONTROL_DIR = path.join(os.homedir(), '.dsh', 'storages', 'health-workbench');
const DATA_FILES = ['health.json', 'layout.json'];

export function defaultDataDir() { return CONTROL_DIR; }
export function settingsFile() { return path.join(CONTROL_DIR, 'settings.json'); }

export function expandHomePath(p) {
  const raw = String(p ?? '').trim();
  if (!raw) return '';
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/')) return path.join(os.homedir(), raw.slice(2));
  if (path.isAbsolute(raw)) return path.normalize(raw);
  return path.resolve(os.homedir(), raw);
}

export function envDataDir() {
  const raw = process.env.HEALTH_WORKBENCH_DATA_DIR;
  if (!raw || !raw.trim()) return null;
  return path.resolve(expandHomePath(raw));
}

/** Resolve the active data directory: env > settings.json > default. */
export async function resolveDataDir() {
  const env = envDataDir();
  if (env) return env;
  try {
    const settings = await readJson(settingsFile(), null);
    if (settings && typeof settings.dataDir === 'string' && settings.dataDir.trim()) {
      return path.resolve(expandHomePath(settings.dataDir));
    }
  } catch { /* a malformed settings file must not hide the default data */ }
  return CONTROL_DIR;
}

export function files(dir) {
  return {
    health: path.join(dir, 'health.json'),
    layout: path.join(dir, 'layout.json'),
    chat: path.join(dir, 'chat.json'),
  };
}

export async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true });
}

export async function readJson(file, fallback = null) {
  try {
    const raw = await fsp.readFile(file, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err && err.code === 'ENOENT') return fallback;
    throw err;
  }
}

export async function writeJson(file, value) {
  const dir = path.dirname(file);
  await fsp.mkdir(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
  await fsp.rename(tmp, file);
}

async function dirFor(dir) {
  return dir || await resolveDataDir();
}

export async function loadData(dir) {
  const data = await readJson(files(await dirFor(dir)).health, null);
  if (!data || !data.meta || !Array.isArray(data.days)) return null;
  return data;
}

export async function saveData(data, dir) {
  await writeJson(files(await dirFor(dir)).health, data);
}

export async function loadLayout(dir) {
  const layout = await readJson(files(await dirFor(dir)).layout, null);
  if (!layout || !Array.isArray(layout.cards)) return null;
  return layout;
}

export async function saveLayout(layout, dir) {
  await writeJson(files(await dirFor(dir)).layout, layout);
}

// chat.json only belongs to the retired in-page mock chat; kept for file
// compatibility, never used by the native DSH conversation UI.
export async function loadChat(dir) {
  const chat = await readJson(files(await dirFor(dir)).chat, []);
  return Array.isArray(chat) ? chat : [];
}

export async function saveChat(chat, dir) {
  await writeJson(files(await dirFor(dir)).chat, chat.slice(-60));
}

export async function clearData(dir) {
  for (const file of Object.values(files(await dirFor(dir)))) await fsp.rm(file, { force: true });
}

async function pathExists(file) {
  try { await fsp.stat(file); return true; } catch { return false; }
}

/** Settings snapshot for the in-page settings dialog. */
export async function getSettingsInfo() {
  const dataDir = await resolveDataDir();
  const env = envDataDir();
  let saved = null;
  try { saved = await readJson(settingsFile(), null); } catch { /* report via dataDir unchanged */ }
  const exists = {};
  for (const name of ['health.json', 'layout.json']) {
    exists[name] = await pathExists(path.join(dataDir, name));
  }
  return {
    dataDir,
    defaultDataDir: CONTROL_DIR,
    envOverride: env !== null,
    settingsFile: settingsFile(),
    savedDataDir: saved && typeof saved.dataDir === 'string' ? saved.dataDir : null,
    hasDataFiles: exists['health.json'] || exists['layout.json'],
    exists,
  };
}

/**
 * Move health.json and layout.json from the current directory to a new one,
 * persist the setting, then remove the old copies. Refuses to overwrite an
 * existing data file in the destination. All local, no raw source data moves.
 */
export async function changeDataDir(input) {
  if (envDataDir()) {
    throw new Error('当前由环境变量 HEALTH_WORKBENCH_DATA_DIR 指定目录；要改目录请先移除这个环境变量。');
  }
  const raw = String(input ?? '').trim();
  if (!raw) throw new Error('请输入新的健康数据目录');
  const target = path.resolve(expandHomePath(raw));
  const oldDir = await resolveDataDir();
  if (target === oldDir) return { changed: false, dataDir: target, moved: [], previousDir: oldDir };

  const targetStat = await fsp.stat(target).catch(() => null);
  if (targetStat && !targetStat.isDirectory()) throw new Error('目标路径不是目录：' + target);
  await fsp.mkdir(target, { recursive: true });

  const moves = [];
  for (const name of DATA_FILES) {
    const from = path.join(oldDir, name);
    const to = path.join(target, name);
    if (await pathExists(from) && await pathExists(to)) {
      throw new Error(`目标目录里已经有 ${name}，为避免覆盖没有迁移。请先移走那个文件，或选择其他目录。`);
    }
    if (await pathExists(from)) moves.push(name);
  }

  const copied = [];
  const temps = [];
  try {
    for (const name of moves) {
      const from = path.join(oldDir, name);
      const to = path.join(target, name);
      const tmp = path.join(target, `.${name}.migrating-${process.pid}-${Date.now()}`);
      await fsp.copyFile(from, tmp);
      const a = await fsp.stat(from);
      const b = await fsp.stat(tmp);
      if (a.size !== b.size) throw new Error(`${name} 复制后大小不一致，已取消迁移。`);
      await fsp.rename(tmp, to);
      copied.push(name);
    }
    let saved = {};
    try { saved = (await readJson(settingsFile(), {})) || {}; } catch { saved = {}; }
    await writeJson(settingsFile(), {
      ...saved,
      dataDir: target === CONTROL_DIR ? null : target,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    for (const tmp of temps) await fsp.rm(tmp, { force: true }).catch(() => {});
    for (const name of copied) await fsp.rm(path.join(target, name), { force: true }).catch(() => {});
    throw err;
  }

  // Settings now point at the new directory. Remove the old data files only
  // after the pointer is committed.
  for (const name of copied) {
    const leftover = path.join(oldDir, name);
    if (leftover !== path.join(target, name)) await fsp.rm(leftover, { force: true }).catch(() => {});
  }
  return { changed: true, dataDir: target, moved: copied, previousDir: oldDir };
}
