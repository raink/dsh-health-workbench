// Source + weekday filtering for the health workbench view.
//
// The stored health.json already has per-source daily values under `day.src`
// (written by parseXmlFile). This module only slices and re-merges those
// aggregates; it never changes the stored data or the user's card layout.

import { METRIC_ORDER } from './health-core.js';

export const WEEKDAY_OPTIONS = [
  { key: 1, label: '周一' },
  { key: 2, label: '周二' },
  { key: 3, label: '周三' },
  { key: 4, label: '周四' },
  { key: 5, label: '周五' },
  { key: 6, label: '周六' },
  { key: 0, label: '周日' },
];
export const ALL_WEEKDAYS = WEEKDAY_OPTIONS.map(o => o.key);

// How the parser aggregates each metric. Re-merging a *selected subset* of
// sources follows the same rules; the default all-sources view still returns
// the original stored day rows untouched.
const MAX_SOURCE_KEYS = ['steps', 'activeEnergyKcal', 'exerciseMinutes'];
const AVG_KEYS = ['restingHeartRate', 'hrvMs'];
const LATEST_KEYS = ['weightKg', 'vo2Max'];

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Parse `?source=a&source=b` and comma separated forms into a flat list. */
export function parseMultiParam(value) {
  if (value === undefined || value === null) return [];
  const list = Array.isArray(value) ? value : [value];
  const out = [];
  for (const part of list) {
    for (const piece of String(part).split(',')) {
      const s = piece.trim();
      if (s) out.push(s);
    }
  }
  return out;
}

/** 1=Monday … 6=Saturday, 0=Sunday (matching Date#getUTCDay). */
export function weekdayOfDay(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
}

export function shortSourceLabel(name) {
  const s = String(name || '');
  if (/apple\s*watch/i.test(s)) return 'Apple Watch';
  if (/iphone/i.test(s)) return 'iPhone';
  if (/ipad/i.test(s)) return 'iPad';
  return s || '未知来源';
}

/**
 * Sources that actually contribute dashboard metrics. Prefer sources still
 * active in the last year (ordered by recent day coverage, capped at 8).
 */
export function collectSourceOptions(data) {
  if (!data) return [];
  const lastDate = data.meta?.lastDate;
  const cutoff = lastDate ? addDaysStr(lastDate, -364) : null;
  const recentDays = new Map();
  const totalDays = new Map();
  for (const d of data.days || []) {
    for (const src of Object.keys(d.src || {})) {
      totalDays.set(src, (totalDays.get(src) || 0) + 1);
      if (cutoff && d.date >= cutoff) recentDays.set(src, (recentDays.get(src) || 0) + 1);
    }
  }
  let names = [...totalDays.keys()].filter(n => (recentDays.get(n) || 0) > 0);
  if (names.length === 0) names = [...totalDays.keys()];
  names.sort((a, b) => (recentDays.get(b) || 0) - (recentDays.get(a) || 0)
    || (totalDays.get(b) || 0) - (totalDays.get(a) || 0)
    || a.localeCompare(b, 'zh'));
  names = names.slice(0, 8);
  const labels = new Map();
  const labelCounts = new Map();
  for (const name of names) {
    const label = shortSourceLabel(name);
    labels.set(name, label);
    labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
  }
  return names.map(name => ({ name, label: (labelCounts.get(labels.get(name)) || 0) > 1 ? name : labels.get(name) }));
}

function addDaysStr(day, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
  if (!m) return day;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + n * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function normalizeFilterSelection(data, selection = {}) {
  const sourceOptions = collectSourceOptions(data);
  const allNames = sourceOptions.map(o => o.name);
  const rawSources = parseMultiParam(selection.sources);
  let selectedSources;
  if (rawSources.length === 0 || rawSources.includes('all')) selectedSources = allNames.slice();
  else {
    const wanted = new Set(rawSources);
    selectedSources = allNames.filter(n => wanted.has(n));
    if (selectedSources.length === 0) selectedSources = allNames.slice();
  }

  const rawDays = parseMultiParam(selection.weekdays);
  let selectedWeekdays;
  if (rawDays.length === 0 || rawDays.includes('all')) selectedWeekdays = ALL_WEEKDAYS.slice();
  else {
    const wanted = new Set(rawDays.map(String));
    selectedWeekdays = ALL_WEEKDAYS.filter(k => wanted.has(String(k)));
    if (selectedWeekdays.length === 0) selectedWeekdays = ALL_WEEKDAYS.slice();
  }
  return { sourceOptions, selectedSources, selectedWeekdays };
}

function coverageFromDays(days) {
  const coverage = {};
  for (const key of METRIC_ORDER) {
    const stat = { days: 0, first: null, last: null };
    for (const d of days) {
      if (isNum(d[key])) {
        stat.days++;
        if (!stat.first) stat.first = d.date;
        stat.last = d.date;
      }
    }
    coverage[key] = stat;
  }
  return coverage;
}

function viewMeta(baseMeta, days, workouts) {
  return {
    ...baseMeta,
    firstDate: days.length ? days[0].date : baseMeta.firstDate,
    lastDate: days.length ? days[days.length - 1].date : baseMeta.lastDate,
    dayCount: days.length,
    workoutCount: workouts.length,
    coverage: coverageFromDays(days),
  };
}

/** Single-source view: promote that source's per-day values to day level. */
export function filterDataBySource(data, source) {
  const workouts = (data.workouts || []).filter(w => w.sourceName === source);
  const workoutsByDay = new Map();
  for (const w of workouts) workoutsByDay.set(w.day, (workoutsByDay.get(w.day) || 0) + 1);
  const days = [];
  for (const d of data.days || []) {
    const src = d.src?.[source];
    if (!src) continue;
    const viewDay = { date: d.date, ...src };
    const count = workoutsByDay.get(d.date);
    if (count) viewDay.workoutCount = count;
    days.push(viewDay);
  }
  const meta = {
    ...data.meta,
    ...viewMeta(data.meta, days, workouts),
    sourceView: source,
  };
  return { version: data.version, meta, days, workouts };
}

/**
 * Merge 2+ selected sources using the stored per-source daily aggregates.
 *  - maxSource metrics (steps/energy/exercise): single highest selected source
 *    for that day, never a sum across devices.
 *  - average metrics (RHR/HRV): arithmetic mean of the selected sources' daily
 *    averages. (In this dataset those metrics only come from one source, so
 *    this branch does not alter current values.)
 *  - latest metrics (weight/VO2max): value from the first selected source that
 *    reports it; the day aggregate has no per-source timestamps.
 *  - sleep: the longer single-source duration, not a sum (avoids double count).
 */
export function filterDataBySources(data, sources) {
  const names = (sources || []).filter(Boolean);
  if (names.length === 1) return filterDataBySource(data, names[0]);
  const wanted = new Set(names);
  const workouts = (data.workouts || []).filter(w => wanted.has(w.sourceName));
  const workoutsByDay = new Map();
  for (const w of workouts) workoutsByDay.set(w.day, (workoutsByDay.get(w.day) || 0) + 1);
  const days = [];
  for (const d of data.days || []) {
    const buckets = names.map(n => d.src?.[n]).filter(Boolean);
    if (!buckets.length) continue;
    const out = { date: d.date };
    for (const key of MAX_SOURCE_KEYS) {
      const vals = buckets.map(b => b[key]).filter(isNum);
      if (vals.length) out[key] = Math.max(...vals);
    }
    for (const key of AVG_KEYS) {
      const vals = buckets.map(b => b[key]).filter(isNum);
      if (vals.length) out[key] = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    }
    for (const key of LATEST_KEYS) {
      for (const b of buckets) if (isNum(b[key])) { out[key] = b[key]; break; }
    }
    {
      const vals = buckets.map(b => b.sleepHours).filter(isNum);
      if (vals.length) out.sleepHours = Math.max(...vals);
    }
    const count = workoutsByDay.get(d.date);
    if (count) out.workoutCount = count;
    days.push(out);
  }
  const meta = {
    ...data.meta,
    ...viewMeta(data.meta, days, workouts),
    sourceView: names.slice(),
  };
  return { version: data.version, meta, days, workouts };
}

/** Keep only the selected ISO weekdays (0=Sunday … 6=Saturday). */
export function filterDataByWeekdays(data, weekdays) {
  const wanted = new Set((weekdays || []).map(Number));
  if (wanted.size === 0) return data;
  const days = (data.days || []).filter(d => wanted.has(weekdayOfDay(d.date)));
  const workouts = (data.workouts || []).filter(w => wanted.has(weekdayOfDay(w.day)));
  const meta = viewMeta(data.meta, days, workouts);
  return { version: data.version, meta, days, workouts };
}

export function buildFilteredView(data, selection = {}) {
  const norm = normalizeFilterSelection(data, selection);
  const allSources = norm.selectedSources.length === norm.sourceOptions.length;
  const allWeekdays = norm.selectedWeekdays.length === ALL_WEEKDAYS.length;
  let view = data;
  if (!allSources) {
    view = norm.selectedSources.length === 1
      ? filterDataBySource(data, norm.selectedSources[0])
      : filterDataBySources(data, norm.selectedSources);
  }
  if (!allWeekdays) view = filterDataByWeekdays(view, norm.selectedWeekdays);
  return {
    view,
    sources: norm.selectedSources,
    sourceOptions: norm.sourceOptions,
    weekdays: norm.selectedWeekdays,
    weekdayOptions: WEEKDAY_OPTIONS,
    sourceFiltered: !allSources,
    weekdayFiltered: !allWeekdays,
  };
}
