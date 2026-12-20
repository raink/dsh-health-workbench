// Apple Health export parser for the DSH health workbench.
// Reads Apple's export.xml (directly or from export.zip) as a stream and keeps
// only bounded per-day aggregates and workouts in memory.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const TAR = '/usr/bin/tar';
const ZIP_HEAD_BYTES = 128 * 1024;

function assertSafeEntry(entry) {
  if (!entry || entry.startsWith('/') || entry.startsWith('-') || entry.includes('\\')
    || entry.split('/').some(part => part === '..')) {
    throw new Error(`压缩包里的条目路径异常：${entry}`);
  }
}

// bsdtar (macOS's /usr/bin/tar) decodes UTF-8 zip member names correctly even
// when the zip was made on a non-English iPhone (for example 导出.xml).
async function listZipEntries(zipPath) {
  try {
    const { stdout } = await execFileAsync(TAR, ['-tf', zipPath], { maxBuffer: 64 * 1024 * 1024 });
    return String(stdout).split(/\r?\n/).filter(Boolean);
  } catch (err) {
    const detail = String(err?.stderr || err?.message || err).trim().slice(0, 300);
    throw new Error(`无法读取这个 ZIP 的目录：${detail}`);
  }
}

function readZipEntryHead(zipPath, entry, maxBytes = ZIP_HEAD_BYTES) {
  return new Promise((resolve, reject) => {
    const child = spawn(TAR, ['-xOf', zipPath, entry], { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (value, error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(value);
    };
    child.stdout.on('data', (chunk) => {
      if (size >= maxBytes) return;
      chunks.push(chunk);
      size += chunk.length;
      // We only need the file signature. Stop decompressing a multi-hundred-MB
      // main XML as soon as enough bytes have arrived.
      if (size >= maxBytes) child.kill('SIGTERM');
    });
    child.on('error', (err) => finish(null, err));
    child.on('close', (code) => {
      if (chunks.length === 0 && code !== 0 && code !== null) {
        finish(null, new Error(`无法读取压缩包条目：${entry}`));
      } else {
        finish(Buffer.concat(chunks).subarray(0, maxBytes).toString('utf8'));
      }
    });
  });
}

// Never rely on the exported XML's file name: a localized iPhone may call the
// main file 导出.xml, exporter.xml, etc. Identify it by its content instead.
async function findMainHealthXmlEntry(zipPath) {
  const entries = await listZipEntries(zipPath);
  const candidates = entries.filter(e =>
    !e.endsWith('/')
    && !e.startsWith('__MACOSX/')
    && /\.xml$/i.test(e)
    && !/(^|\/)export_cda\.xml$/i.test(e));
  for (const entry of candidates) {
    assertSafeEntry(entry);
    const head = await readZipEntryHead(zipPath, entry);
    if (head.includes('<HealthData') && (head.includes('<Record') || head.includes('<Workout') || head.includes('<ActivitySummary'))) {
      return entry;
    }
  }
  const xmlNames = candidates.map(e => path.basename(e)).slice(0, 8).join('、');
  throw new Error(`压缩包里没有找到 Apple 健康主导出 XML（应为包含 <HealthData> 的 .xml 文件）。检查过的 XML：${xmlNames || '（没有 .xml 文件）'}`);
}

const QUANTITY = {
  HKQuantityTypeIdentifierStepCount: { key: 'steps', mode: 'maxSource' },
  HKQuantityTypeIdentifierActiveEnergyBurned: { key: 'activeEnergyKcal', mode: 'maxSource', convert: 'energy' },
  HKQuantityTypeIdentifierAppleExerciseTime: { key: 'exerciseMinutes', mode: 'maxSource' },
  HKQuantityTypeIdentifierRestingHeartRate: { key: 'restingHeartRate', mode: 'avg' },
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: { key: 'hrvMs', mode: 'avg' },
  HKQuantityTypeIdentifierBodyMass: { key: 'weightKg', mode: 'latest', convert: 'mass' },
  HKQuantityTypeIdentifierVO2Max: { key: 'vo2Max', mode: 'latest' },
};

const WORKOUT_LABELS = {
  Running: '跑步', Walking: '步行', Cycling: '骑行', Swimming: '游泳', Hiking: '徒步',
  Yoga: '瑜伽', Elliptical: '椭圆机', Rowing: '划船', Dance: '舞蹈',
  HIIT: '高强度间歇', HighIntensityIntervalTraining: '高强度间歇',
  TraditionalStrengthTraining: '力量训练', FunctionalStrengthTraining: '功能性力量',
  CoreTraining: '核心训练', Pilates: '普拉提', StairClimbing: '爬楼',
  JumpRope: '跳绳', Badminton: '羽毛球', Basketball: '篮球', Soccer: '足球',
  Tennis: '网球', TableTennis: '乒乓球', Golf: '高尔夫', Climbing: '攀岩',
  Skating: '滑冰', Skiing: '滑雪', Snowboarding: '单板滑雪', Surfing: '冲浪',
  Boxing: '拳击', Kickboxing: '踢拳', MartialArts: '武术', Nutrition: '饮食记录',
  MindAndBody: '身心训练', MixedCardio: '混合有氧', CrossTraining: '交叉训练',
  Other: '其他训练',
};

const ENERGY_UNIT = { kcal: 1, Cal: 1, cal: 1, kJ: 0.239005736, J: 0.000239005736 };
const MASS_UNIT = { kg: 1, lb: 0.45359237, g: 0.001, oz: 0.0283495231 };
const DIST_UNIT = { km: 1, mi: 1.609344, m: 0.001, yd: 0.0009144 };

function decodeXml(s) {
  return s
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"').replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

function parseAttrs(text) {
  const out = {};
  const re = /([A-Za-z_][\w:.-]*)="([^"]*)"/g;
  let m;
  while ((m = re.exec(text)) !== null) out[m[1]] = decodeXml(m[2]);
  return out;
}

export function toMs(value) {
  if (!value) return NaN;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?\s*([+-]\d{2}:?\d{2}|Z)?/.exec(value);
  if (!m) return Date.parse(value);
  let zone = m[3] || '';
  if (/^[+-]\d{4}$/.test(zone)) zone = `${zone.slice(0, 3)}:${zone.slice(3)}`;
  return Date.parse(`${m[1]}T${m[2]}${zone || 'Z'}`);
}

export function localDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function convert(value, kind, unit) {
  if (kind === 'energy') {
    const f = ENERGY_UNIT[unit || 'kcal'] ?? 1;
    return value * f;
  }
  if (kind === 'mass') {
    const f = MASS_UNIT[unit || 'kg'] ?? 1;
    return value * f;
  }
  return value;
}

function unionHours(intervals) {
  if (!intervals || intervals.length === 0) return null;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let curStart = sorted[0][0];
  let curEnd = sorted[0][1];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    if (s > curEnd) { total += curEnd - curStart; curStart = s; curEnd = e; }
    else if (e > curEnd) curEnd = e;
  }
  total += curEnd - curStart;
  return round(total / 3600000, 2);
}

/**
 * Parse an Apple Health export.xml or export.zip file.
 * @param {string} filePath absolute path to the export file
 * @param {{ displayName?: string }} [options]
 */
export async function parseAppleHealthExport(filePath, options = {}) {
  const stat = await fsp.stat(filePath);
  const first = Buffer.alloc(4);
  const fh = await fsp.open(filePath, 'r');
  try { await fh.read(first, 0, 4, 0); } finally { await fh.close(); }
  const isZip = (first[0] === 0x50 && first[1] === 0x4b) || filePath.toLowerCase().endsWith('.zip');
  let tempDir = null;
  let xmlPath = filePath;
  if (isZip) {
    tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dsh-health-'));
    const entry = await findMainHealthXmlEntry(filePath);
    assertSafeEntry(entry);
    try {
      await execFileAsync(TAR, ['-xf', filePath, '-C', tempDir, entry], { maxBuffer: 32 * 1024 * 1024 });
    } catch (err) {
      const detail = String(err?.stderr || err?.message || err).trim().slice(0, 300);
      throw new Error(`无法从压缩包解出主健康 XML：${detail}`);
    }
    xmlPath = path.join(tempDir, entry);
  }
  try {
    return await parseXmlFile(xmlPath, {
      displayName: options.displayName || path.basename(filePath),
      fileSize: stat.size,
      isZip,
    });
  } finally {
    if (tempDir) await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function parseXmlFile(xmlPath, base) {
  const maxSources = {}; // key -> day -> source -> sum
  const sums = {}; // key -> day -> sum
  const counts = {}; // key -> day -> count
  const avgBySource = {}; // key -> day -> source -> { sum, count }
  const latest = {}; // key -> day -> { t, value }
  const latestBySource = {}; // key -> day -> source -> { t, value }
  const sleep = {}; // day -> source -> intervals
  const workouts = [];
  const typeCounts = {};
  const sourceCounts = {};
  let recordCount = 0;
  let usedRecords = 0;
  let firstSeen = null;
  let lastSeen = null;
  let profile = null;
  let latestHeight = null;

  for (const key of Object.keys(QUANTITY)) {
    const k = QUANTITY[key].key;
    maxSources[k] = {};
    sums[k] = {};
    counts[k] = {};
    latest[k] = {};
    if (QUANTITY[key].mode === 'avg') avgBySource[k] = {};
    if (QUANTITY[key].mode === 'latest') latestBySource[k] = {};
  }

  const rl = readline.createInterface({
    input: fs.createReadStream(xmlPath, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });
  try {
    for await (const line of rl) {
      const meIndex = line.indexOf('<Me ');
      if (meIndex !== -1) {
        const meEnd = line.indexOf('>', meIndex);
        const me = parseAttrs(line.slice(meIndex + 4, meEnd === -1 ? undefined : meEnd));
        const dob = me.HKCharacteristicTypeIdentifierDateOfBirth;
        const m = typeof dob === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(dob) : null;
        if (m) {
          const now = new Date();
          let age = now.getFullYear() - Number(m[1]);
          if (now.getMonth() + 1 < Number(m[2]) || (now.getMonth() + 1 === Number(m[2]) && now.getDate() < Number(m[3]))) age--;
          if (age >= 0 && age < 130) {
            const sexRaw = String(me.HKCharacteristicTypeIdentifierBiologicalSex || '');
            const sex = /female/i.test(sexRaw) ? 'female' : /male/i.test(sexRaw) ? 'male' : null;
            profile = { birthYear: Number(m[1]), ageYears: age, ...(sex ? { sex } : {}) };
          }
        }
      }
      if (line.indexOf('<Record ') === -1 && line.indexOf('<Workout ') === -1) continue;
      const chunks = line.split(/(?=<Record |<Workout )/);
      for (const chunk of chunks) {
      const c = chunk.trimStart();
      if (c.startsWith('<Record ')) {
        const end = c.indexOf('>');
        const a = parseAttrs(c.slice(8, end === -1 ? undefined : end));
        const t = a.type || '';
        recordCount++;
        if (a.sourceName) sourceCounts[a.sourceName] = (sourceCounts[a.sourceName] || 0) + 1;
        typeCounts[t] = (typeCounts[t] || 0) + 1;
        if (localDay(a.startDate)) {
          if (!firstSeen || a.startDate.slice(0, 10) < firstSeen) firstSeen = a.startDate.slice(0, 10);
          if (!lastSeen || a.startDate.slice(0, 10) > lastSeen) lastSeen = a.startDate.slice(0, 10);
        }
        if (t === 'HKQuantityTypeIdentifierHeight') {
          const hv = Number(a.value);
          if (Number.isFinite(hv) && hv > 0) {
            const hUnit = String(a.unit || 'cm').toLowerCase();
            const cm = hUnit === 'm' ? hv * 100 : hUnit === 'in' ? hv * 2.54 : hUnit === 'ft' ? hv * 30.48 : hv;
            const ht = toMs(a.endDate || a.startDate) || 0;
            if (!latestHeight || ht >= latestHeight.t) latestHeight = { t: ht, cm, date: (a.startDate || '').slice(0, 10) };
          }
          usedRecords++;
          continue;
        }
        if (t === 'HKCategoryTypeIdentifierSleepAnalysis') {
          const v = a.value || '';
          if (v.includes('Asleep') && !v.includes('InBed')) {
            const s = toMs(a.startDate);
            const e = toMs(a.endDate);
            const day = localDay(a.endDate);
            if (day && Number.isFinite(s) && Number.isFinite(e) && e > s) {
              const bySource = sleep[day] || (sleep[day] = {});
              const sleepSrc = a.sourceName || '未知来源';
              (bySource[sleepSrc] || (bySource[sleepSrc] = [])).push([s, e]);
              usedRecords++;
            }
          }
          continue;
        }
        const spec = QUANTITY[t];
        if (!spec) continue;
        const value = Number(a.value);
        if (!Number.isFinite(value)) continue;
        const day = localDay(a.startDate) || localDay(a.endDate);
        if (!day) continue;
        const val = convert(value, spec.convert, a.unit);
        if (!Number.isFinite(val)) continue;
        const src = a.sourceName || '未知来源';
        if (spec.mode === 'maxSource') {
          const bySource = maxSources[spec.key][day] || (maxSources[spec.key][day] = {});
          bySource[src] = (bySource[src] || 0) + val;
        } else if (spec.mode === 'avg') {
          sums[spec.key][day] = (sums[spec.key][day] || 0) + val;
          counts[spec.key][day] = (counts[spec.key][day] || 0) + 1;
          const bySource = avgBySource[spec.key][day] || (avgBySource[spec.key][day] = {});
          const acc = bySource[src] || (bySource[src] = { sum: 0, count: 0 });
          acc.sum += val;
          acc.count += 1;
        } else if (spec.mode === 'latest') {
          const t = toMs(a.endDate || a.startDate) || 0;
          const prev = latest[spec.key][day];
          if (!prev || t >= prev.t) latest[spec.key][day] = { t, value: val };
          const lprev = latestBySource[spec.key][day]?.[src];
          if (!lprev || t >= lprev.t) {
            const bySource = latestBySource[spec.key][day] || (latestBySource[spec.key][day] = {});
            bySource[src] = { t, value: val };
          }
        }
        usedRecords++;
      } else if (c.startsWith('<Workout ')) {
        const end = c.indexOf('>');
        const a = parseAttrs(c.slice(9, end === -1 ? undefined : end));
        const s = toMs(a.startDate);
        const e = toMs(a.endDate);
        const day = localDay(a.startDate);
        if (!day) continue;
        let duration = Number(a.duration);
        const unit = (a.durationUnit || 'min').toLowerCase();
        if (Number.isFinite(duration) && duration > 0) {
          if (unit === 's' || unit === 'sec' || unit === 'seconds') duration /= 60;
          else if (unit === 'hr' || unit === 'hour' || unit === 'hours') duration *= 60;
        } else if (Number.isFinite(s) && Number.isFinite(e)) duration = (e - s) / 60000;
        else duration = 0;
        const rawType = (a.workoutActivityType || '').replace(/^HKWorkoutActivityType/, '') || 'Other';
        const energy = Number(a.totalEnergyBurned);
        const distance = Number(a.totalDistance);
        const distanceUnit = a.totalDistanceUnit || 'km';
        const w = {
          type: rawType,
          label: WORKOUT_LABELS[rawType] || rawType,
          start: a.startDate || null,
          end: a.endDate || null,
          day,
          durationMin: round(Math.max(0, duration || 0), 1),
          sourceName: a.sourceName || null,
        };
        if (Number.isFinite(energy) && energy > 0) w.energyKcal = round(energy * (ENERGY_UNIT[a.totalEnergyBurnedUnit || 'kcal'] ?? 1), 0);
        if (Number.isFinite(distance) && distance > 0) w.distanceKm = round(distance * (DIST_UNIT[distanceUnit] ?? 1), 2);
        workouts.push(w);
        usedRecords++;
        if (a.sourceName) sourceCounts[a.sourceName] = (sourceCounts[a.sourceName] || 0) + 1;
      }
      }
    }
  } finally {
    rl.close();
  }

  if (recordCount === 0 && workouts.length === 0) {
    throw new Error('文件里没有识别到 Apple 健康记录；请选择「健康」App 导出的 export.xml 或 export.zip');
  }

  const daysMap = new Map();
  const ensureDay = (day) => {
    let d = daysMap.get(day);
    if (!d) { d = { date: day }; daysMap.set(day, d); }
    return d;
  };

  // Steps / active energy / exercise time: per day take the single largest
  // source total. This is a transparent approximation that avoids adding
  // iPhone and Apple Watch samples together.
  for (const key of ['steps', 'activeEnergyKcal', 'exerciseMinutes']) {
    for (const [day, bySource] of Object.entries(maxSources[key])) {
      let best = 0;
      for (const v of Object.values(bySource)) if (v > best) best = v;
      if (best > 0) ensureDay(day)[key] = key === 'steps' ? Math.round(best) : round(best, 1);
    }
  }
  for (const key of ['restingHeartRate', 'hrvMs']) {
    for (const [day, sum] of Object.entries(sums[key])) {
      const c = counts[key][day] || 0;
      if (c > 0) ensureDay(day)[key] = round(sum / c, 1);
    }
  }
  for (const key of ['weightKg', 'vo2Max']) {
    for (const [day, rec] of Object.entries(latest[key])) {
      ensureDay(day)[key] = round(rec.value, 1);
    }
  }
  for (const [day, bySource] of Object.entries(sleep)) {
    // `sleep` is grouped by source so the per-source view below stays possible.
    // For the merged daily value, union every source so overlapping records
    // from Watch and iPhone do not get counted twice.
    const h = unionHours(Object.values(bySource).flat());
    if (h !== null && h > 0) ensureDay(day).sleepHours = h;
  }
  workouts.sort((a, b) => String(a.start).localeCompare(String(b.start)));
  for (const w of workouts) {
    const d = ensureDay(w.day);
    d.workoutCount = (d.workoutCount || 0) + 1;
  }

  // Per-source daily values (day.src) let the page view one device's records on
  // their own. The merged day values above keep the existing dedup semantics.
  const putSrc = (day, src, key, value) => {
    const d = daysMap.get(day);
    if (!d || !(value > 0)) return;
    const bucket = d.src || (d.src = {});
    (bucket[src] || (bucket[src] = {}))[key] = value;
  };
  for (const key of ['steps', 'activeEnergyKcal', 'exerciseMinutes']) {
    for (const [day, bySource] of Object.entries(maxSources[key])) {
      for (const [src, v] of Object.entries(bySource)) {
        putSrc(day, src, key, key === 'steps' ? Math.round(v) : round(v, 1));
      }
    }
  }
  for (const key of ['restingHeartRate', 'hrvMs']) {
    for (const [day, bySource] of Object.entries(avgBySource[key])) {
      for (const [src, acc] of Object.entries(bySource)) {
        if (acc.count > 0) putSrc(day, src, key, round(acc.sum / acc.count, 1));
      }
    }
  }
  for (const key of ['weightKg', 'vo2Max']) {
    for (const [day, bySource] of Object.entries(latestBySource[key])) {
      for (const [src, rec] of Object.entries(bySource)) {
        putSrc(day, src, key, round(rec.value, 1));
      }
    }
  }
  for (const [day, bySource] of Object.entries(sleep)) {
    for (const [src, intervals] of Object.entries(bySource)) {
      putSrc(day, src, 'sleepHours', unionHours(intervals));
    }
  }
  const usedSources = new Set();
  for (const d of daysMap.values()) for (const src of Object.keys(d.src || {})) usedSources.add(src);
  for (const w of workouts) if (w.sourceName) usedSources.add(w.sourceName);
  const sources = [...usedSources].sort((a, b) => (sourceCounts[b] || 0) - (sourceCounts[a] || 0) || a.localeCompare(b, 'zh'));

  const days = [...daysMap.values()].filter(d => Object.keys(d).length > 1).sort((a, b) => a.date.localeCompare(b.date));

  const metricKeys = ['steps', 'sleepHours', 'restingHeartRate', 'hrvMs', 'steps', 'activeEnergyKcal', 'exerciseMinutes', 'weightKg', 'vo2Max'];
  const coverage = {};
  for (const key of [...new Set(metricKeys)]) {
    const stat = { days: 0, first: null, last: null };
    for (const d of days) if (d[key] !== undefined && d[key] !== null) {
      stat.days++;
      if (!stat.first) stat.first = d.date;
      stat.last = d.date;
    }
    coverage[key] = stat;
  }
  if (days.length === 0) throw new Error('导出文件里没有可用于看板的指标（步数、睡眠、心率、HRV、体重、训练等）');

  if (latestHeight) {
    profile = { ...(profile || {}), heightCm: round(latestHeight.cm, 1), heightDate: latestHeight.date };
  }
  const topTypes = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]).slice(0, 30)
    .map(([type, count]) => ({ type, count }));
  const topSources = Object.entries(sourceCounts).sort((a, b) => b[1] - a[1]).slice(0, 12)
    .map(([name, count]) => ({ name, count }));
  const workoutTypes = {};
  for (const w of workouts) workoutTypes[w.label] = (workoutTypes[w.label] || 0) + 1;

  return {
    version: 2,
    meta: {
      importedAt: new Date().toISOString(),
      sourceFile: base.displayName,
      fileSize: base.fileSize,
      isZip: base.isZip,
      recordCount,
      usedRecords,
      dayCount: days.length,
      firstDate: days[0].date,
      lastDate: days[days.length - 1].date,
      workoutCount: workouts.length,
      coverage,
      topTypes,
      topSources,
      sources,
      workoutTypes,
      profile,
      notes: [
        '步数、活动能量与锻炼分钟按「单日最高来源合计」近似去重，不把 iPhone 与 Apple Watch 直接相加。',
        '睡眠只计实睡分期，按醒来日期归档，同一天的分期区间先合并再计时；清醒与卧床不计。',
        '静息心率、HRV 是当日所有记录的平均值；体重与最大摄氧量取当日最后一条。',
        '按来源查看时，各指标只显示该来源自己的记录；「全部」视图仍按单日最高来源合计去重。',
        '没有记录的日期保持缺失，不视为 0。',
      ],
    },
    days,
    workouts,
  };
}
