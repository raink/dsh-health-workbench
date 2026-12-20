#!/usr/bin/env node
// Generate a deterministic, fully synthetic 30-day Apple Health fixture.
// The output is for screenshots and UI demos only; it contains no real health data.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays, defaultLayout } from '../lib/health-core.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const endDate = option('end', addDays(new Date().toISOString().slice(0, 10), -1));
const outDir = path.resolve(option('out', path.join(root, 'examples', 'demo-30d')));
const dayCount = 30;
const seed = 20261220;

function mulberry32(value) {
  return function next() {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), value | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(seed);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const round1 = (value) => Math.round(value * 10) / 10;
const round2 = (value) => Math.round(value * 100) / 100;

function iso(d) {
  return d.toISOString().slice(0, 10);
}

const dates = [];
const dateObjects = [];
for (let i = 0; i < dayCount; i++) {
  const d = new Date(`${addDays(endDate, i - dayCount + 1)}T12:00:00Z`);
  dates.push(iso(d));
  dateObjects.push(d);
}

const workouts = [];
const workoutByDate = new Map();
function addWorkout(i, type, label, startTime, durationMin, energyKcal, distanceKm) {
  const date = dates[i];
  const day = dateObjects[i];
  const [hour, minute] = startTime.split(':').map(Number);
  const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute));
  const end = new Date(start.getTime() + durationMin * 60000);
  const fmt = (d) => `${iso(d)} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:00 +0000`;
  const item = {
    type, label, start: fmt(start), end: fmt(end), day: date,
    durationMin, sourceName: 'Apple Watch',
  };
  if (energyKcal !== undefined) item.energyKcal = energyKcal;
  if (distanceKm !== undefined) item.distanceKm = distanceKm;
  workouts.push(item);
  if (!workoutByDate.has(date)) workoutByDate.set(date, []);
  workoutByDate.get(date).push(item);
}

for (let i = 0; i < dayCount; i++) {
  const dow = dateObjects[i].getUTCDay();
  if (dow === 2) addWorkout(i, 'FunctionalStrengthTraining', '力量训练', '19:00', 12 + Math.round(rand() * 6), 85 + Math.round(rand() * 30));
  if (dow === 4) addWorkout(i, 'Running', '户外跑步', '07:20', 14 + Math.round(rand() * 5), 120 + Math.round(rand() * 30), round1(1.8 + rand() * 0.4));
  if (dow === 6) addWorkout(i, 'Walking', '户外步行', '10:10', 16 + Math.round(rand() * 4), 60 + Math.round(rand() * 20), round1(1.2 + rand() * 0.3));
}

const days = [];
for (let i = 0; i < dayCount; i++) {
  const date = dates[i];
  const d = dateObjects[i];
  const dow = d.getUTCDay();
  const weekend = dow === 0 || dow === 6;
  const recovering = i >= 27;
  const workoutsToday = workoutByDate.get(date) || [];

  // Intentionally below the 8,000-step reference: this is a 'needs attention' demo month.
  const stepBase = 5900 + (weekend ? 450 : 0) + Math.sin(i * 0.82) * 420 + (rand() - 0.5) * 900 - (dow === 1 ? 350 : 0);
  const steps = Math.round(clamp(stepBase, 3800, 7600));
  const watchSteps = steps;
  const phoneSteps = Math.round(watchSteps * (0.70 + 0.05 * Math.sin(i * 0.7) + rand() * 0.06));

  // Every night is 5.8 hours: a clear, consistent sleep-deficit demo.
  const sleepHours = 5.8;
  const restingHeartRate = Math.round(recovering ? [62, 64, 66][i - 27] : clamp(56 + Math.sin(i * 0.5) * 1.3 + (rand() - 0.5) * 1.8, 51, 62));
  const hrvMs = round1(recovering ? [49, 45, 42][i - 27] : clamp(56 + Math.sin(i * 0.62) * 3.3 + (rand() - 0.5) * 4.2, 46, 66));
  const activeEnergyKcal = Math.round(clamp(steps * 0.026 + 40 + (weekend ? 10 : 0) + (rand() - 0.5) * 14, 120, 230));
  // Below the 150 min/week (about 21.4 min/day) reference in every window.
  const exerciseBase = 11 + (weekend ? 2 : 0) + (workoutsToday.length ? 4 : 0) + Math.sin(i * 0.47) * 2.5 + (rand() - 0.5) * 3;
  const exerciseMinutes = Math.round(clamp(exerciseBase, 5, 20));
  const weightKg = round1(62.4 - i * 0.018 + (rand() - 0.5) * 0.16);
  const hasVo2 = i % 3 === 0 || i === dayCount - 1;
  const vo2Max = hasVo2 ? round1(clamp(41.7 + i * 0.018 + (rand() - 0.5) * 0.25, 40.8, 43.0)) : null;

  const day = {
    date, steps, sleepHours, restingHeartRate, hrvMs,
    activeEnergyKcal, exerciseMinutes, weightKg,
  };
  if (vo2Max !== null) day.vo2Max = vo2Max;
  if (workoutsToday.length) day.workoutCount = workoutsToday.length;
  day.src = {
    'Apple Watch': {
      steps: watchSteps, sleepHours, restingHeartRate, hrvMs,
      activeEnergyKcal, exerciseMinutes, weightKg,
      ...(vo2Max !== null ? { vo2Max } : {}),
    },
    'iPhone': { steps: phoneSteps },
  };
  days.push(day);
}

const coverage = {};
for (const key of ['steps', 'sleepHours', 'restingHeartRate', 'hrvMs', 'activeEnergyKcal', 'exerciseMinutes', 'weightKg', 'vo2Max']) {
  const present = days.filter(d => typeof d[key] === 'number');
  coverage[key] = {
    days: present.length,
    first: present.length ? present[0].date : null,
    last: present.length ? present[present.length - 1].date : null,
  };
}

const workoutTypes = {};
for (const w of workouts) workoutTypes[w.label] = (workoutTypes[w.label] || 0) + 1;
const valueCount = days.reduce((sum, d) => sum + ['steps', 'sleepHours', 'restingHeartRate', 'hrvMs', 'activeEnergyKcal', 'exerciseMinutes', 'weightKg', 'vo2Max'].filter(k => typeof d[k] === 'number').length, 0);

const data = {
  version: 2,
  meta: {
    importedAt: new Date().toISOString(),
    sourceFile: 'demo-health-30d（合成演示）',
    fileSize: 0,
    isZip: false,
    recordCount: valueCount + workouts.length,
    usedRecords: valueCount + workouts.length,
    dayCount,
    firstDate: dates[0],
    lastDate: dates[dates.length - 1],
    workoutCount: workouts.length,
    coverage,
    topTypes: [
      { type: 'HKQuantityTypeIdentifierStepCount', count: coverage.steps.days },
      { type: 'HKCategoryTypeIdentifierSleepAnalysis', count: coverage.sleepHours.days },
      { type: 'HKQuantityTypeIdentifierRestingHeartRate', count: coverage.restingHeartRate.days },
      { type: 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN', count: coverage.hrvMs.days },
      { type: 'HKQuantityTypeIdentifierActiveEnergyBurned', count: coverage.activeEnergyKcal.days },
      { type: 'HKQuantityTypeIdentifierAppleExerciseTime', count: coverage.exerciseMinutes.days },
    ],
    topSources: [
      { name: 'Apple Watch', count: coverage.steps.days + coverage.sleepHours.days + coverage.restingHeartRate.days + coverage.hrvMs.days + coverage.activeEnergyKcal.days + coverage.exerciseMinutes.days + coverage.weightKg.days + coverage.vo2Max.days },
      { name: 'iPhone', count: days.length },
    ],
    sources: ['Apple Watch', 'iPhone'],
    workoutTypes,
    profile: { birthYear: 1984, ageYears: 42, sex: 'female', heightCm: 165, heightDate: '2026-11-02' },
    notes: [
      '本数据为完全合成的 30 天演示记录，仅用于展示界面，不代表任何真实个人健康状况。',
      '步数、活动能量与锻炼分钟按「单日最高来源合计」近似去重，不把 iPhone 与 Apple Watch 直接相加。',
      '睡眠只计实睡分期，按醒来日期归档，同一天的分期区间先合并再计时；清醒与卧床不计。',
      '静息心率、HRV 是当日所有记录的平均值；体重和最大摄氧量取当日最后一条记录。',
      '没有记录的日期保持缺失，不视为 0。',
    ],
  },
  days,
  workouts,
};

data.meta.fileSize = Buffer.byteLength(JSON.stringify(data));

const layout = defaultLayout(data);
layout.title = '健康工作台 · 30 天演示';
layout.subtitle = 'Apple 健康 · 合成演示数据（非真实健康记录）';
layout.updatedAt = new Date().toISOString();

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, 'health.json'), JSON.stringify(data, null, 2) + '\n');
await fs.writeFile(path.join(outDir, 'layout.json'), JSON.stringify(layout, null, 2) + '\n');

const firstScreen = layout.firstScreen.map(c => c.metric).join(', ');
console.log(`Wrote ${outDir}`);
console.log(`Range: ${dates[0]} .. ${dates[dates.length - 1]} (${dayCount} days, ${workouts.length} workouts)`);
console.log(`First screen: ${firstScreen}`);
console.log(`Workout types: ${JSON.stringify(workoutTypes)}`);
