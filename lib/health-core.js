// Shared metrics, window statistics, data digest and page layout rules for the
// DSH health workbench. No I/O here so both Host routes and tests can use it.

export const METRICS = {
  steps: {
    key: 'steps', label: '步数', unit: '步', precision: 0, statKind: 'avg', tone: 'brand', group: 'activity', chart: 'bar',
    hint: '每天步数；多个来源时按单日最高来源合计近似去重',
  },
  sleepHours: {
    key: 'sleepHours', label: '睡眠', unit: '小时', precision: 1, statKind: 'avg', tone: 'success', group: 'recovery', chart: 'bar',
    hint: '实睡时长（按醒来日期归档，含各睡眠分期）',
  },
  restingHeartRate: {
    key: 'restingHeartRate', label: '静息心率', unit: '次/分', precision: 0, statKind: 'avg', tone: 'success', group: 'recovery', chart: 'line',
    hint: '当日静息心率记录的平均值',
  },
  hrvMs: {
    key: 'hrvMs', label: 'HRV (SDNN)', unit: '毫秒', precision: 0, statKind: 'avg', tone: 'success', group: 'recovery', chart: 'line',
    hint: '心率变异性 SDNN 的当日平均值',
  },
  activeEnergyKcal: {
    key: 'activeEnergyKcal', label: '活动能量', unit: '千卡', precision: 0, statKind: 'avg', tone: 'brand', group: 'activity', chart: 'bar',
    hint: '每日活动能量消耗',
  },
  exerciseMinutes: {
    key: 'exerciseMinutes', label: '锻炼分钟', unit: '分钟', precision: 0, statKind: 'avg', tone: 'brand', group: 'activity', chart: 'bar',
    hint: 'Apple「锻炼」分钟数',
  },
  weightKg: {
    key: 'weightKg', label: '体重', unit: 'kg', precision: 1, statKind: 'latest', tone: 'warn', group: 'body', chart: 'line',
    hint: '当日最后一次体重记录',
  },
  vo2Max: {
    key: 'vo2Max', label: '最大摄氧量', unit: 'mL/kg/min', precision: 1, statKind: 'latest', tone: 'brand', group: 'activity', chart: 'line',
    hint: '当日最后一条 VO2 Max 估算值',
  },
};

export const METRIC_ORDER = Object.keys(METRICS);

export function metricDefs() {
  return METRIC_ORDER.map(key => {
    const m = METRICS[key];
    return { key, label: m.label, unit: m.unit, precision: m.precision, statKind: m.statKind, tone: m.tone, group: m.group, chart: m.chart, hint: m.hint };
  });
}

export const DAY_MS = 86400000;

export function parseDay(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function fmtDay(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

export function addDays(day, n) {
  return fmtDay(parseDay(day) + n * DAY_MS);
}

function validNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function round(v, digits = 2) {
  if (!Number.isFinite(v)) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export function dayMap(data) {
  const map = new Map();
  for (const d of data?.days || []) map.set(d.date, d);
  return map;
}

export function seriesFor(data, metric, days) {
  if (!data?.meta?.lastDate) return [];
  const map = dayMap(data);
  const end = data.meta.lastDate;
  const n = Math.max(1, Math.min(365, Math.round(Number(days) || 30)));
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(end, -i);
    const v = map.get(date)?.[metric];
    out.push({ date, value: validNumber(v) ? v : null });
  }
  return out;
}

function mean(values) {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function computeStat(data, metric, days) {
  if (!data?.meta?.lastDate || !METRICS[metric]) return null;
  const map = dayMap(data);
  const n = Math.max(1, Math.min(365, Math.round(Number(days) || 7)));
  const end = data.meta.lastDate;
  const recent = [];
  const previous = [];
  for (let i = 0; i < n; i++) {
    const a = map.get(addDays(end, -i))?.[metric];
    if (validNumber(a)) recent.push(a);
    const b = map.get(addDays(end, -n - i))?.[metric];
    if (validNumber(b)) previous.push(b);
  }
  const kind = METRICS[metric].statKind;
  const value = kind === 'latest' ? (recent.at(-1) ?? null) : mean(recent);
  const prev = kind === 'latest' ? (previous.at(-1) ?? null) : mean(previous);
  const deltaPct = value !== null && prev !== null && prev !== 0 ? ((value - prev) / prev) * 100 : null;
  return {
    metric, days: n, value, previous: prev, deltaPct,
    recordedDays: recent.length, previousRecordedDays: previous.length,
    kind,
  };
}

/* ------------------------------------------------------------------ */
/* Age-aware change radar                                              */
/* ------------------------------------------------------------------ */

// Age bands only change the reading order and the short interpretation note.
// They never change numeric cutoffs and are not clinical risk calculators.
export const AGE_BANDS = {
  under18: {
    label: '18 岁以下',
    focus: ['sleepHours', 'steps', 'exerciseMinutes', 'hrvMs'],
    note: '以规律睡眠和日常活动为主；未成年人还在生长发育，变化请结合儿科医生意见。',
  },
  '18-39': {
    label: '18–39 岁',
    focus: ['sleepHours', 'hrvMs', 'restingHeartRate', 'steps', 'exerciseMinutes', 'activeEnergyKcal', 'weightKg', 'vo2Max'],
    note: '优先看睡眠、HRV 与静息心率等恢复信号，以及活动习惯的变化。',
  },
  '40-59': {
    label: '40–59 岁',
    focus: ['restingHeartRate', 'sleepHours', 'weightKg', 'steps', 'activeEnergyKcal', 'vo2Max', 'exerciseMinutes', 'hrvMs'],
    note: '优先看静息心率、体重、活动量与睡眠的持续变化。',
  },
  '60plus': {
    label: '60 岁及以上',
    focus: ['steps', 'exerciseMinutes', 'weightKg', 'restingHeartRate', 'sleepHours', 'vo2Max', 'hrvMs', 'activeEnergyKcal'],
    note: '优先看活动量下降、体重下降、睡眠与静息心率的变化。',
  },
  unknown: {
    label: '年龄未识别',
    focus: ['steps', 'sleepHours', 'restingHeartRate', 'hrvMs', 'activeEnergyKcal', 'exerciseMinutes', 'weightKg', 'vo2Max'],
    note: '未识别到年龄组，按全部指标的个人基线观察。',
  },
};

export function ageBandForAge(ageYears) {
  if (!validNumber(ageYears) || ageYears < 0) return 'unknown';
  if (ageYears < 18) return 'under18';
  if (ageYears < 40) return '18-39';
  if (ageYears < 60) return '40-59';
  return '60plus';
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function localToday(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const CHANGE_MIN_REL = {
  steps: 25, sleepHours: 10, restingHeartRate: 6, hrvMs: 20,
  activeEnergyKcal: 30, exerciseMinutes: 30, weightKg: 3, vo2Max: 7,
};

function needsAttention(metric, direction, ageBand) {
  if (metric === 'restingHeartRate') return direction === 'up';
  if (metric === 'hrvMs') return direction === 'down';
  if (metric === 'sleepHours') return direction === 'down';
  if (metric === 'steps' || metric === 'activeEnergyKcal' || metric === 'exerciseMinutes') return direction === 'down';
  if (metric === 'vo2Max') return direction === 'down';
  if (metric === 'weightKg') return direction === 'up' || (ageBand === '60plus' && direction === 'down');
  return false;
}

/**
 * Lightweight, explainable change detection against the user's own baseline:
 * latest recorded value vs the median of the 3–90 days before it. A flag needs
 * both a robust z-score and a minimum relative difference; sparse or aged
 * readings are reported as insufficient instead of being called abnormal.
 */
export function detectChanges(data, opts = {}) {
  const empty = {
    asOfDate: opts.today || localToday(),
    ageBand: 'unknown', ageLabel: AGE_BANDS.unknown.label, ageNote: AGE_BANDS.unknown.note,
    ageFocus: AGE_BANDS.unknown.focus, items: [], insufficient: [],
    attentionCount: 0, comparedCount: 0,
  };
  if (!data?.meta?.lastDate) return empty;
  const today = opts.today || localToday();
  const analysisEnd = data.meta.lastDate >= today ? addDays(today, -1) : data.meta.lastDate;
  const ageYears = data.meta.profile?.ageYears;
  const bandKey = ageBandForAge(ageYears);
  const band = AGE_BANDS[bandKey];
  const map = dayMap(data);
  const items = [];
  const insufficient = [];
  let comparedCount = 0;

  for (const metric of METRIC_ORDER) {
    if (!data.meta.coverage?.[metric]?.days) continue;
    let obs = null;
    for (let i = 0; i <= 14; i++) {
      const date = addDays(analysisEnd, -i);
      const v = map.get(date)?.[metric];
      if (validNumber(v)) { obs = { date, value: v }; break; }
    }
    if (!obs) { insufficient.push({ metric, label: METRICS[metric].label, reason: '近两周没有记录' }); continue; }
    const baseline = [];
    for (let i = 3; i <= 90; i++) {
      const v = map.get(addDays(obs.date, -i))?.[metric];
      if (validNumber(v)) baseline.push(v);
    }
    if (baseline.length < 8) {
      insufficient.push({ metric, label: METRICS[metric].label, reason: `基线只有 ${baseline.length} 条记录（至少需要 8 条）` });
      continue;
    }
    const med = median(baseline);
    const mad = median(baseline.map(v => Math.abs(v - med)));
    const sd = Math.sqrt(mean(baseline.map(v => (v - med) ** 2)));
    const scale = mad > 0 ? 1.4826 * mad : sd;
    const z = scale > 0 ? (obs.value - med) / scale : 0;
    const rel = med !== 0 ? ((obs.value - med) / Math.abs(med)) * 100 : null;
    comparedCount++;
    if (!Number.isFinite(z) || Math.abs(z) < 2.5 || rel === null || Math.abs(rel) < CHANGE_MIN_REL[metric]) continue;
    const direction = obs.value > med ? 'up' : 'down';
    items.push({
      metric, label: METRICS[metric].label, unit: METRICS[metric].unit, precision: METRICS[metric].precision,
      date: obs.date, value: round(obs.value, METRICS[metric].precision),
      baseline: round(med, METRICS[metric].precision), baselineDays: baseline.length,
      deltaPct: round(rel, 1), z: round(z, 1), direction,
      level: needsAttention(metric, direction, bandKey) ? 'attention' : 'change',
    });
  }

  const focusIndex = (k) => { const i = band.focus.indexOf(k); return i < 0 ? 99 : i; };
  items.sort((a, b) =>
    (a.level === 'attention' ? 0 : 1) - (b.level === 'attention' ? 0 : 1)
    || focusIndex(a.metric) - focusIndex(b.metric)
    || Math.abs(b.z) - Math.abs(a.z));
  return {
    asOfDate: analysisEnd,
    ageBand: bandKey, ageLabel: band.label, ageNote: band.note, ageFocus: band.focus,
    items, insufficient,
    attentionCount: items.filter(i => i.level === 'attention').length,
    comparedCount,
  };
}

function num(v, digits) {
  if (!validNumber(v)) return '';
  return String(Math.round(v * 10 ** digits) / 10 ** digits);
}

/** Compact yet honest data description for the in-page model. */
export function buildDigest(data, opts = {}) {
  if (!data?.meta?.lastDate) return '尚未导入任何健康数据。';
  const meta = data.meta;
  const lines = [];
  lines.push(`数据日期范围：${meta.firstDate} 至 ${meta.lastDate}，有记录 ${meta.dayCount} 天；最近日期 ${meta.lastDate}。`);
  lines.push(`数据来自：${meta.sourceFile || 'Apple 健康导出'}，导入于 ${meta.importedAt}；原始记录 ${meta.recordCount} 条，识别使用 ${meta.usedRecords} 条。`);
  lines.push('');
  lines.push('【指标覆盖与窗口统计】');
  for (const key of METRIC_ORDER) {
    const cov = meta.coverage?.[key];
    if (!cov || !cov.days) continue;
    const m = METRICS[key];
    const a = computeStat(data, key, 7);
    const b = computeStat(data, key, 28);
    const fmt = (x) => x === null ? '无数据' : `${num(x, m.precision)} ${m.unit}`;
    const delta = a.deltaPct === null ? '不可比' : `${a.deltaPct >= 0 ? '+' : ''}${a.deltaPct.toFixed(1)}%`;
    lines.push(`- ${m.label} [${key}]：覆盖 ${cov.days} 天（${cov.first} ~ ${cov.last}，共 ${meta.dayCount} 天有记录）；最近 7 天有记录日均/最新=${fmt(a.value)}，前 7 天=${fmt(a.previous)}，变化 ${delta}；最近 28 天=${fmt(b.value)}。`);
  }
  lines.push('');
  const tailDays = opts.tailDays || 45;
  const map = dayMap(data);
  lines.push(`【最近 ${tailDays} 天日值】（缺失为空，不代表 0；日期为导出记录的本机日期）`);
  lines.push(['date', ...METRIC_ORDER].join(','));
  for (let i = tailDays - 1; i >= 0; i--) {
    const date = addDays(meta.lastDate, -i);
    const d = map.get(date);
    lines.push([date, ...METRIC_ORDER.map(k => num(d?.[k], METRICS[k].precision))].join(','));
  }
  lines.push('');
  const ws = [...(data.workouts || [])].sort((a, b) => String(b.start).localeCompare(String(a.start))).slice(0, 10);
  lines.push(`【最近训练】（共 ${meta.workoutCount || (data.workouts || []).length} 次）`);
  if (ws.length === 0) lines.push('无训练记录');
  for (const w of ws) {
    const extras = [];
    if (validNumber(w.durationMin)) extras.push(`${w.durationMin} 分钟`);
    if (validNumber(w.energyKcal)) extras.push(`${w.energyKcal} 千卡`);
    if (validNumber(w.distanceKm)) extras.push(`${w.distanceKm} 公里`);
    lines.push(`- ${String(w.start || '').slice(0, 16)} ${w.label || w.type}${extras.length ? '，' + extras.join('，') : ''}`);
  }
  lines.push('');
  const change = detectChanges(data);
  lines.push(`【年龄组与变化提醒】年龄组：${change.ageLabel}。${change.ageNote}`);
  if (change.items.length === 0) {
    lines.push(`按个人基线暂无明显偏离（已比较 ${change.comparedCount} 项有足够基线的指标）。`);
  } else {
    for (const item of change.items) {
      lines.push(`- ${item.level === 'attention' ? '需要留意' : '变化'}：${item.label} ${item.direction === 'up' ? '高于' : '低于'}个人基线 ${Math.abs(item.deltaPct)}%（${item.date} 值 ${num(item.value, item.precision)} ${item.unit}；基线中位数 ${num(item.baseline, item.precision)}，前 90 天 ${item.baselineDays} 条）。`);
    }
  }
  if (change.insufficient.length) {
    lines.push('数据不足未比较：' + change.insufficient.map(i => `${i.label}（${i.reason}）`).join('；'));
  }
  lines.push('');
  lines.push('【口径】' + (meta.notes || []).join(' '));
  return lines.join('\n');
}

export function defaultLayout(data) {
  const cov = data?.meta?.coverage || {};
  const has = (k) => (cov[k]?.days || 0) > 0;
  const firstScreen = [];
  const cards = [];
  let n = 0;
  const id = () => `c${++n}`;
  const last = data?.meta?.lastDate;
  const map = dayMap(data);
  const countIn = (key, days) => {
    if (!last) return 0;
    let count = 0;
    for (let i = 0; i < days; i++) {
      if (validNumber(map.get(addDays(last, -i))?.[key])) count++;
    }
    return count;
  };
  const pickWindow = (key, candidates, minPoints) => {
    for (const days of candidates) if (countIn(key, days) >= minPoints) return days;
    return null;
  };
  // For the 40–59 band, the first screen is the age-band focus list itself,
  // in the same order the page explains it. Other bands keep the original four.
  const focusBand = ageBandForAge(data?.meta?.profile?.ageYears);
  const firstKeys = focusBand === '40-59'
    ? AGE_BANDS['40-59'].focus
    : ['steps', 'sleepHours', 'restingHeartRate', 'hrvMs'];
  for (const key of firstKeys) {
    if (!has(key)) continue;
    // Prefer the familiar 7-day card, but widen the window for sparse signals
    // rather than showing a default card with no data at all.
    const days = pickWindow(key, [7, 30, 90, 180, 365], 5)
      || pickWindow(key, [7, 30, 90, 180, 365], 1) || 7;
    firstScreen.push({ id: id(), type: 'stat', metric: key, title: METRICS[key].label, days, span: 'third' });
  }
  for (const key of ['steps', 'sleepHours', 'restingHeartRate', 'hrvMs', 'activeEnergyKcal', 'exerciseMinutes', 'weightKg', 'vo2Max']) {
    if (!has(key)) continue;
    const days = pickWindow(key, [30, 90, 180, 365], 5)
      || pickWindow(key, [30, 90, 180, 365], 2);
    if (!days) continue; // fewer than two points cannot draw a trend
    cards.push({
      id: id(), type: 'chart', metric: key,
      title: key === 'steps' ? '步数趋势' : key === 'sleepHours' ? '睡眠趋势' : `${METRICS[key].label}趋势`,
      days, span: 'half',
    });
  }
  if ((data?.meta?.workoutCount || 0) > 0) {
    cards.push({ id: id(), type: 'workouts', title: '最近训练', days: 30, limit: 5, span: 'full' });
  }
  return {
    version: 2,
    title: '健康工作台',
    subtitle: 'Apple 健康 · 本机数据分析',
    firstScreen,
    cards,
    updatedBy: 'default',
    updatedAt: new Date().toISOString(),
  };
}

/** Upgrade a v1 layout (flat cards) to the v2 first-screen + cards form. */
export function normalizeLayout(layout, data) {
  if (!layout || typeof layout !== 'object') return defaultLayout(data);
  if (Array.isArray(layout.firstScreen) && Array.isArray(layout.cards)) {
    return layout.version >= 2 ? layout : { ...layout, version: 2 };
  }
  const oldCards = Array.isArray(layout.cards) ? layout.cards : [];
  const firstScreen = oldCards.filter(c => c.type === 'stat').slice(0, 8);
  const cards = oldCards.filter(c => c.type !== 'stat');
  if (firstScreen.length === 0) {
    const fallback = defaultLayout(data);
    if (cards.length === 0) return fallback;
    return { ...layout, version: 2, firstScreen: fallback.firstScreen, cards };
  }
  return { ...layout, version: 2, firstScreen, cards };
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const s = value.replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max) : s;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Strictly validate model-authored card lists so a bad answer cannot break the
 * page. Both firstScreen and cards are full card lists; omitted lists inherit
 * the previous layout (a partial update), while [] clears that section.
 */
export function sanitizeLayout(candidate, data, previous = null) {
  const errors = [];
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { layout: null, errors: ['布局必须是一个 JSON 对象'] };
  }
  const hasFirst = Array.isArray(candidate.firstScreen);
  const hasCards = Array.isArray(candidate.cards);
  if (!hasFirst && !hasCards) {
    return { layout: null, errors: ['布局至少需要 firstScreen 或 cards 数组'] };
  }
  const prev = normalizeLayout(previous || defaultLayout(data), data);
  const cov = data?.meta?.coverage || {};
  const available = new Set(METRIC_ORDER.filter(k => (cov[k]?.days || 0) > 0));
  const allowMetrics = available.size > 0 ? available : new Set(METRIC_ORDER);
  const seen = new Set();
  const uniq = (raw) => {
    let base = cleanText(raw, 48).replace(/[^\w.-]+/g, '-') || 'card';
    let id = base;
    let i = 2;
    while (seen.has(id)) id = `${base}-${i++}`;
    seen.add(id);
    return id;
  };

  const parseList = (rawList, max, sectionLabel) => {
    const out = [];
    for (const raw of rawList.slice(0, max)) {
      if (!raw || typeof raw !== 'object') continue;
      const type = cleanText(raw.type, 16);
      if (type === 'stat' || type === 'chart') {
        const metric = cleanText(raw.metric, 40);
        if (!METRICS[metric]) { errors.push(`${sectionLabel}: 未知指标 ${metric || '(空)'}，已跳过`); continue; }
        if (!allowMetrics.has(metric)) { errors.push(`${sectionLabel}: 指标 ${metric} 暂无数据，已跳过`); continue; }
        out.push({
          id: uniq(raw.id || `${type}-${metric}`),
          type, metric,
          title: cleanText(raw.title, 60) || METRICS[metric].label,
          days: clampInt(raw.days, 1, 365, type === 'chart' ? 30 : 7),
          span: ['third', 'half', 'full'].includes(raw.span) ? raw.span : (type === 'chart' ? 'half' : 'third'),
        });
      } else if (type === 'workouts') {
        out.push({
          id: uniq(raw.id || 'workouts'), type: 'workouts',
          title: cleanText(raw.title, 60) || '最近训练',
          days: clampInt(raw.days, 1, 365, 30),
          limit: clampInt(raw.limit, 1, 20, 5),
          span: ['third', 'half', 'full'].includes(raw.span) ? raw.span : 'full',
        });
      } else if (type === 'note') {
        const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 1200) : '';
        if (!text) { errors.push(`${sectionLabel}: note 卡片没有文本，已跳过`); continue; }
        out.push({
          id: uniq(raw.id || 'note'), type: 'note',
          title: cleanText(raw.title, 60) || 'AI 备注', text,
          span: ['third', 'half', 'full'].includes(raw.span) ? raw.span : 'full',
        });
      } else {
        errors.push(`${sectionLabel}: 未知卡片类型 ${type || '(空)'}，已跳过`);
      }
    }
    return out;
  };

  const firstScreen = parseList(hasFirst ? candidate.firstScreen : prev.firstScreen, 8, 'firstScreen');
  const cards = parseList(hasCards ? candidate.cards : prev.cards, 24, 'cards');
  if (firstScreen.length + cards.length === 0) return { layout: null, errors: [...errors, '没有可用的卡片'] };
  return {
    layout: {
      version: 2,
      title: cleanText(candidate.title, 40) || prev.title || '健康工作台',
      subtitle: cleanText(candidate.subtitle, 80) || prev.subtitle || 'Apple 健康 · 本机数据分析',
      firstScreen, cards, updatedBy: 'ai', updatedAt: new Date().toISOString(),
    },
    errors,
  };
}
