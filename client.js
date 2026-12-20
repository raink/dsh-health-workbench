window.__ModuleLoader__.load({
  id: 'dsh-health-workbench',
  factory(require) {
    const React = require('react');
    const { useState, useEffect, useMemo, useRef, useCallback } = React;
    const h = React.createElement;
    const PANEL_ID = 'health-workbench';
    const API = '/health-workbench';
    const DAY_MS = 86400000;
    const METRIC_GROUPS = [
      { key: 'activity', title: '活动', caption: '步数、活动能量、锻炼与心肺' },
      { key: 'recovery', title: '睡眠与恢复', caption: '睡眠、静息心率与 HRV' },
      { key: 'body', title: '身体', caption: '体重与身体成分' },
      { key: 'training', title: '训练', caption: '最近的体能训练' },
      { key: 'other', title: '备注', caption: '' },
    ];
    const RANGE_OPTIONS = [
      { key: 'auto', label: '自动' }, { key: '7', label: '7 天' }, { key: '30', label: '30 天' },
      { key: '90', label: '90 天' }, { key: '365', label: '365 天' },
    ];
    const WEEKDAY_OPTIONS = [
      { key: 1, label: '周一' }, { key: 2, label: '周二' }, { key: 3, label: '周三' },
      { key: 4, label: '周四' }, { key: 5, label: '周五' }, { key: 6, label: '周六' },
      { key: 0, label: '周日' },
    ];

    /* ------------------------------------------------------------ */
    /* styles — data accents follow Apple Health's metric palette
       (custom light/dark pairs); chrome keeps the host's theme tokens. */
    /* ------------------------------------------------------------ */
    const CSS = `
.hw-page {
  --hw-m-steps:#ff9500; --hw-m-sleep:#5e5ce6; --hw-m-rhr:#ff375f; --hw-m-hrv:#2eb8c6;
  --hw-m-active:#ff6b22; --hw-m-exercise:#8fcf23; --hw-m-weight:#af52de; --hw-m-vo2:#0a84ff;
  --hw-wash-a:rgba(255,190,150,.60); --hw-wash-b:rgba(188,203,255,.50); --hw-wash-c:rgba(226,188,255,.42);
  position:relative; height:100%; min-height:0; overflow-y:auto; color:var(--dsw-alias-label-primary); font-size:13px;
  background:
    radial-gradient(58% 42% at 2% -12%, var(--hw-wash-a) 0%, transparent 72%),
    radial-gradient(54% 40% at 58% -14%, var(--hw-wash-b) 0%, transparent 76%),
    radial-gradient(44% 36% at 101% -12%, var(--hw-wash-c) 0%, transparent 76%),
    var(--dsw-alias-bg-base);
}
body[data-ds-dark-theme] .hw-page {
  --hw-m-steps:#ffb340; --hw-m-sleep:#a7a2ff; --hw-m-rhr:#ff6b8a; --hw-m-hrv:#63d8e6;
  --hw-m-active:#ff8f5e; --hw-m-exercise:#b8ef5c; --hw-m-weight:#d0a3ff; --hw-m-vo2:#6baeff;
  --hw-wash-a:rgba(155,88,55,.24); --hw-wash-b:rgba(72,97,168,.24); --hw-wash-c:rgba(115,79,160,.24);
}
.hw-page, .hw-page *, .hw-page *::before, .hw-page *::after { box-sizing:border-box; }
.hw-page button, .hw-page textarea, .hw-page input { font-family:inherit; }
.hw-drag-band { display:none; }
html[data-platform='darwin'] .hw-drag-band { display:block; position:sticky; top:0; z-index:4; height:var(--dsh-frame-top-clearance, 48px); margin-bottom:calc(-1 * var(--dsh-frame-top-clearance, 48px)); }
.hw-shell { display:grid; grid-template-columns:minmax(0,1fr) 400px; gap:24px; align-items:start; width:100%; max-width:1560px; margin:0 auto; padding:0 30px 56px; }
@media (max-width: 1240px) { .hw-shell { grid-template-columns:minmax(0,1fr) 360px; gap:18px; padding-left:22px; padding-right:22px; } }
@media (max-width: 1000px) { .hw-shell { grid-template-columns:1fr; } .hw-chat { position:static !important; height:auto !important; } }
.hw-main { min-width:0; }
.hw-top { display:flex; align-items:flex-end; justify-content:space-between; gap:16px; flex-wrap:wrap; margin-bottom:14px; padding-top:calc(var(--dsh-frame-top-clearance, 48px) + 14px); }
.hw-kicker { font-size:10.5px; font-weight:700; letter-spacing:.14em; text-transform:uppercase; color:var(--dsw-alias-label-secondary); }
.hw-title { margin:5px 0 5px; font-size:32px; line-height:1.14; font-weight:700; letter-spacing:-.025em; }
.hw-subtitle { margin:0; font-size:14px; color:var(--dsw-alias-label-secondary); line-height:1.5; }
.hw-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.hw-btn { appearance:none; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:10px; padding:7px 12px; font-size:13px; font-weight:550; line-height:1.2; cursor:pointer; transition:background .12s ease, border-color .12s ease; }
.hw-btn:hover { background:var(--dsw-alias-bg-layer-2); }
.hw-btn:focus-visible { outline:2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 60%, transparent); outline-offset:2px; }
.hw-btn:disabled { opacity:.5; cursor:default; }
.hw-btn-primary { border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, var(--dsw-alias-border-l2)); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, var(--dsw-alias-bg-layer-1)); color:var(--dsw-alias-brand-primary); font-weight:650; }
.hw-btn-primary:hover { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 19%, var(--dsw-alias-bg-layer-1)); }
.hw-btn-quiet { border-color:transparent; background:transparent; color:var(--dsw-alias-label-secondary); padding:6px 8px; }
.hw-btn-quiet:hover { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.hw-strip { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:0 0 16px; font-size:12px; line-height:1.5; color:var(--dsw-alias-label-secondary); }
.hw-sep { opacity:.5; }
.hw-strip-ai { color:var(--dsw-alias-brand-primary); }
.hw-pill { display:inline-flex; align-items:center; gap:6px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:4px 10px; font-size:11.5px; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-1); white-space:nowrap; }
.hw-pill-dot { width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-state-success-primary); }
.hw-pill.aiedit { color:var(--dsw-alias-brand-primary); border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, var(--dsw-alias-border-l1)); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.hw-notice { display:flex; align-items:center; gap:8px; border:1px solid var(--dsw-alias-border-l2); background:var(--dsw-alias-bg-layer-1); border-radius:12px; padding:9px 12px; margin-bottom:14px; font-size:12.5px; line-height:1.45; }
.hw-notice.error { border-color:color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, var(--dsw-alias-border-l1)); }
.hw-notice.warn { border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, var(--dsw-alias-border-l1)); }
.hw-grid { display:grid; grid-template-columns:repeat(12, minmax(0,1fr)); gap:12px 14px; align-items:stretch; }
.hw-col-4 { grid-column:span 4; } .hw-col-6 { grid-column:span 6; } .hw-col-12 { grid-column:span 12; }
@media (max-width: 1240px) { .hw-grid { grid-template-columns:repeat(6, minmax(0,1fr)); } .hw-col-4 { grid-column:span 3; } .hw-col-6 { grid-column:span 6; } .hw-col-12 { grid-column:1 / -1; } }
@media (max-width: 760px) { .hw-grid { grid-template-columns:minmax(0,1fr); } .hw-col-4, .hw-col-6, .hw-col-12 { grid-column:1 / -1; } }
.hw-card { --hw-accent:var(--dsw-alias-brand-primary); min-width:0; display:flex; flex-direction:column; gap:9px; background:var(--dsw-alias-bg-layer-1); border:1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 72%, transparent); border-radius:18px; padding:16px 18px 14px; box-shadow:0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent), 0 8px 22px color-mix(in srgb, var(--dsw-alias-label-primary) 2%, transparent); }
.hw-metric-steps { --hw-accent:var(--hw-m-steps); }
.hw-metric-sleepHours { --hw-accent:var(--hw-m-sleep); }
.hw-metric-restingHeartRate { --hw-accent:var(--hw-m-rhr); }
.hw-metric-hrvMs { --hw-accent:var(--hw-m-hrv); }
.hw-metric-activeEnergyKcal { --hw-accent:var(--hw-m-active); }
.hw-metric-exerciseMinutes { --hw-accent:var(--hw-m-exercise); }
.hw-metric-weightKg { --hw-accent:var(--hw-m-weight); }
.hw-metric-vo2Max { --hw-accent:var(--hw-m-vo2); }
.hw-tone-brand { --hw-accent:var(--dsw-alias-brand-primary); }
.hw-tone-success { --hw-accent:var(--dsw-alias-state-success-primary); }
.hw-tone-warn { --hw-accent:var(--dsw-alias-state-warn-primary); }
.hw-tone-error { --hw-accent:var(--dsw-alias-state-error-primary); }
.hw-tone-idle { --hw-accent:var(--dsw-alias-state-idle-primary); }
.hw-card-head { display:flex; align-items:center; gap:7px; min-width:0; }
.hw-dot { width:8px; height:8px; border-radius:50%; background:var(--hw-accent, var(--dsw-alias-brand-primary)); flex:none; }
.hw-card-title { font-size:13.5px; font-weight:620; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; letter-spacing:.005em; }
.hw-card-meta { margin-left:auto; font-size:11.5px; color:var(--dsw-alias-label-secondary); white-space:nowrap; }
.hw-stat-value { display:flex; align-items:baseline; gap:5px; font-size:34px; line-height:1.04; font-weight:680; letter-spacing:-.035em; font-variant-numeric:tabular-nums; }
.hw-stat-unit { font-size:12.5px; font-weight:500; letter-spacing:0; color:var(--dsw-alias-label-secondary); }
.hw-stat-delta { display:flex; flex-wrap:wrap; align-items:center; gap:5px 9px; font-size:12px; color:var(--dsw-alias-label-secondary); line-height:1.4; }
.hw-stat-delta b { font-weight:650; color:var(--dsw-alias-label-primary); }
.hw-stat-value.is-alert .hw-stat-number { color:var(--dsw-alias-state-error-primary); }
.hw-stat-baseline { margin-top:-2px; font-size:11.5px; line-height:1.45; color:var(--dsw-alias-label-secondary); }
.hw-stat-baseline.alert { color:var(--dsw-alias-state-error-primary); font-weight:600; }
.hw-spark { margin-top:auto; height:42px; }
.hw-spark svg { display:block; width:100%; height:100%; overflow:visible; }
.hw-chart-headval { margin-left:auto; display:flex; align-items:baseline; gap:4px; white-space:nowrap; font-variant-numeric:tabular-nums; }
.hw-chart-headval b { font-size:18px; font-weight:650; letter-spacing:-.01em; }
.hw-chart-headval span { font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.hw-chart-wrap { position:relative; margin-top:1px; }
.hw-chart-wrap svg { display:block; width:100%; height:auto; touch-action:pan-y; }
.hw-chart-tip { position:absolute; top:2px; transform:translateX(-50%); pointer-events:none; white-space:nowrap; background:var(--dsw-alias-bg-overlay); border:1px solid var(--dsw-alias-border-l2); border-radius:8px; padding:4px 8px; font-size:11px; line-height:1.35; color:var(--dsw-alias-label-primary); box-shadow:0 6px 18px color-mix(in srgb, var(--dsw-alias-bg-base) 30%, transparent); z-index:2; font-variant-numeric:tabular-nums; }
.hw-nodata { display:flex; align-items:center; justify-content:center; min-height:110px; font-size:12px; color:var(--dsw-alias-label-secondary); border:1px dashed var(--dsw-alias-border-l1); border-radius:12px; padding:14px; text-align:center; }
.hw-workout { display:flex; align-items:center; gap:10px; padding:7px 0; border-top:1px solid var(--dsw-alias-border-l1); }
.hw-workout:first-of-type { border-top:0; padding-top:2px; }
.hw-workout-icon { width:30px; height:30px; border-radius:9px; display:flex; align-items:center; justify-content:center; flex:none; background:color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); color:var(--dsw-alias-brand-primary); }
.hw-workout-main { min-width:0; flex:1; }
.hw-workout-name { font-size:13.5px; font-weight:600; }
.hw-workout-date { margin-top:2px; font-size:11px; color:var(--dsw-alias-label-secondary); }
.hw-workout-meta { font-size:12px; color:var(--dsw-alias-label-secondary); text-align:right; white-space:nowrap; line-height:1.55; font-variant-numeric:tabular-nums; }
.hw-note-text { font-size:13px; line-height:1.65; white-space:pre-wrap; color:var(--dsw-alias-label-secondary); }
.hw-footer { margin-top:18px; padding-top:12px; border-top:1px solid var(--dsw-alias-border-l1); font-size:11.5px; line-height:1.65; color:var(--dsw-alias-label-secondary); }
.hw-footer p { margin:0 0 4px; }
.hw-section { margin-top:22px; }
.hw-section:first-of-type { margin-top:4px; }
.hw-rangebar { display:flex; align-items:center; gap:2px; flex-wrap:wrap; margin:0 0 2px; }
.hw-range-label { margin-right:5px; font-size:12px; color:var(--dsw-alias-label-secondary); }
.hw-range-btn { appearance:none; border:1px solid transparent; background:transparent; color:var(--dsw-alias-label-secondary); border-radius:8px; padding:4px 10px; font-size:12.5px; line-height:1.3; cursor:pointer; }
.hw-range-btn:hover { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.hw-range-btn.on { background:var(--dsw-alias-bg-layer-1); border-color:var(--dsw-alias-border-l1); color:var(--dsw-alias-label-primary); font-weight:600; }
.hw-range-btn:focus-visible { outline:2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 60%, transparent); outline-offset:1px; }
.hw-filter { position:relative; display:inline-flex; align-items:center; gap:2px; }
.hw-filter-btn { appearance:none; display:inline-flex; align-items:center; gap:5px; max-width:270px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); border-radius:8px; padding:4px 8px 4px 10px; font-size:12.5px; line-height:1.3; cursor:pointer; }
.hw-filter-btn:hover, .hw-filter-btn.open { background:var(--dsw-alias-bg-layer-2); }
.hw-filter-btn:focus-visible { outline:2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 60%, transparent); outline-offset:1px; }
.hw-filter-value { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.hw-filter-chevron { flex:none; font-size:10px; line-height:1; opacity:.65; }
.hw-filter-menu { position:absolute; top:calc(100% + 5px); left:0; z-index:30; min-width:230px; max-width:min(360px, 78vw); max-height:340px; overflow:auto; padding:6px; background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l2); border-radius:12px; box-shadow:0 12px 30px color-mix(in srgb, var(--dsw-alias-label-primary) 18%, transparent); }
.hw-filter-menu-head { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:4px 8px 6px; margin-bottom:4px; border-bottom:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); font-size:11.5px; white-space:nowrap; }
.hw-filter-link { appearance:none; border:0; background:none; color:var(--dsw-alias-brand-primary); padding:2px 4px; font-size:11.5px; cursor:pointer; border-radius:4px; }
.hw-filter-link:hover { background:var(--dsw-alias-bg-layer-2); }
.hw-filter-link:disabled { color:var(--dsw-alias-label-secondary); opacity:.6; cursor:default; }
.hw-filter-link:focus-visible { outline:2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 60%, transparent); outline-offset:1px; }
.hw-filter-opt { display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:8px; cursor:pointer; font-size:12.5px; line-height:1.35; white-space:nowrap; }
.hw-filter-opt:hover { background:var(--dsw-alias-bg-layer-2); }
.hw-filter-opt.on { color:var(--dsw-alias-label-primary); font-weight:600; }
.hw-filter-opt.locked { cursor:default; }
.hw-filter-opt input { flex:none; width:14px; height:14px; margin:0; accent-color:var(--dsw-alias-brand-primary); }
.hw-filter-opt-label { overflow:hidden; text-overflow:ellipsis; }
.hw-section-head { display:flex; align-items:flex-end; justify-content:space-between; flex-wrap:wrap; gap:6px 14px; margin-bottom:10px; }
.hw-section-title { margin:0; font-size:19px; font-weight:700; letter-spacing:-.012em; line-height:1.3; }
.hw-section-caption { margin:3px 0 0; font-size:12.5px; line-height:1.5; color:var(--dsw-alias-label-secondary); }
.hw-insights { margin-top:14px; background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l1); border-radius:16px; padding:15px 17px 13px; }
.hw-insights .hw-section-head { align-items:center; margin-bottom:6px; }
.hw-age-chip { font-size:11.5px; line-height:1.5; padding:2px 8px; border-radius:999px; border:1px solid var(--dsw-alias-border-l2); color:var(--dsw-alias-label-secondary); white-space:nowrap; }
.hw-signal-list { list-style:none; margin:0; padding:0; }
.hw-signal { display:flex; align-items:center; gap:10px; padding:9px 0; border-top:1px solid var(--dsw-alias-border-l1); }
.hw-signal:first-child { border-top:0; padding-top:3px; }
.hw-signal-icon { flex:none; display:flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:8px; background:color-mix(in srgb, var(--hw-accent, var(--dsw-alias-label-secondary)) 12%, var(--dsw-alias-bg-layer-2)); color:var(--hw-accent, var(--dsw-alias-label-secondary)); font-size:14px; font-weight:650; }
.hw-signal-attn .hw-signal-icon { color:var(--dsw-alias-state-warn-primary); background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); }
.hw-signal-body { min-width:0; flex:1; }
.hw-signal-title { margin:0; font-size:13.5px; font-weight:620; line-height:1.4; letter-spacing:0; }
.hw-signal-detail { margin-top:2px; font-size:11.5px; line-height:1.45; color:var(--dsw-alias-label-secondary); }
.hw-signal-tag { flex:none; font-size:11px; line-height:1.5; padding:2px 7px; border-radius:999px; border:1px solid var(--dsw-alias-border-l2); color:var(--dsw-alias-label-secondary); white-space:nowrap; }
.hw-signal-attn .hw-signal-tag { color:var(--dsw-alias-state-warn-primary); border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 36%, var(--dsw-alias-border-l1)); }
.hw-insight-empty { margin:2px 0 0; font-size:13px; line-height:1.6; color:var(--dsw-alias-label-secondary); }
.hw-insight-note { margin:8px 0 0; font-size:11.5px; line-height:1.55; color:var(--dsw-alias-label-secondary); }
.hw-focus-line { margin:6px 0 0; font-size:12px; line-height:1.55; color:var(--dsw-alias-label-secondary); }
.hw-first .hw-section-head { margin-bottom:8px; }
.hw-first .hw-card-title { color:color-mix(in srgb, var(--hw-accent) 56%, var(--dsw-alias-label-primary)); }
.hw-first .hw-dot { width:9px; height:9px; }
.hw-loading, .hw-errorpage { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; min-height:60vh; padding:48px 24px; text-align:center; color:var(--dsw-alias-label-secondary); font-size:13px; }
.hw-empty { border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); border-radius:20px; padding:34px 30px; display:flex; flex-direction:column; align-items:flex-start; gap:10px; }
.hw-empty h2 { margin:6px 0 0; font-size:20px; letter-spacing:-.02em; color:var(--dsw-alias-label-primary); }
.hw-empty p { margin:0; font-size:13px; line-height:1.68; color:var(--dsw-alias-label-secondary); max-width:62ch; }
.hw-empty ol { margin:6px 0 2px; padding-left:20px; font-size:12.5px; line-height:1.85; color:var(--dsw-alias-label-secondary); }
.hw-empty .hw-actions { margin-top:10px; }
.hw-empty-art { width:44px; height:44px; border-radius:13px; display:flex; align-items:center; justify-content:center; background:color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); color:var(--dsw-alias-brand-primary); }
.hw-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.hw-privacy { margin-top:2px; font-size:11px; color:var(--dsw-alias-label-secondary); }
.hw-chat { position:sticky; top:calc(var(--dsh-frame-top-clearance, 48px) + 12px); height:calc(100vh - var(--dsh-frame-top-clearance, 48px) - 30px); max-height:860px; display:flex; flex-direction:column; gap:10px; background:var(--dsw-alias-bg-layer-1); border:1px solid var(--dsw-alias-border-l1); border-radius:18px; padding:15px 14px 12px; min-height:0; }
.hw-chat-top { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
.hw-chat-title { margin-top:3px; font-size:16px; font-weight:650; letter-spacing:-.01em; }
.hw-model { margin-top:3px; font-size:11px; color:var(--dsw-alias-label-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:150px; }
.hw-chat-sub { margin:0; font-size:12px; line-height:1.55; color:var(--dsw-alias-label-secondary); }
.hw-chat-native { flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden; border-radius:12px; }
.hw-chat-native > * { flex:1; min-width:0; min-height:0; }
.hw-chat-fallback { display:flex; flex:1; flex-direction:column; align-items:center; justify-content:center; gap:10px; text-align:center; font-size:12px; line-height:1.6; color:var(--dsw-alias-label-secondary); padding:20px; }
.hw-chat-messages { flex:1; min-height:100px; overflow-y:auto; display:flex; flex-direction:column; gap:8px; padding:2px 2px 4px; scrollbar-width:thin; }
.hw-chat-empty { margin:auto 4px; display:flex; flex-direction:column; gap:8px; padding:18px 6px 10px; }
.hw-chat-empty-icon { width:34px; height:34px; border-radius:11px; background:color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, transparent); color:var(--dsw-alias-brand-primary); display:flex; align-items:center; justify-content:center; }
.hw-chat-empty b { font-size:13px; font-weight:650; }
.hw-chat-empty span { font-size:12px; line-height:1.65; color:var(--dsw-alias-label-secondary); }
.hw-msg { max-width:93%; padding:8px 11px; border-radius:13px; font-size:12.5px; line-height:1.62; white-space:pre-wrap; word-break:break-word; }
.hw-msg-user { align-self:flex-end; border-bottom-right-radius:4px; background:color-mix(in srgb, var(--dsw-alias-brand-primary) 15%, var(--dsw-alias-bg-layer-2)); }
.hw-msg-assistant { align-self:flex-start; border-bottom-left-radius:4px; background:var(--dsw-alias-bg-layer-2); }
.hw-msg-error { border:1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 35%, transparent); background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, transparent); }
.hw-msg-flag { display:inline-block; margin-top:6px; font-size:10px; padding:2px 6px; border-radius:5px; background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent); color:var(--dsw-alias-state-success-primary); }
.hw-msg-warn { display:block; margin-top:5px; font-size:10.5px; line-height:1.45; color:var(--dsw-alias-state-warn-primary); }
.hw-typing { display:inline-flex; align-items:center; gap:4px; color:var(--dsw-alias-label-secondary); }
.hw-typing i { width:5px; height:5px; border-radius:50%; background:currentColor; display:inline-block; animation:hw-pulse 1.1s infinite ease-in-out; }
.hw-typing i:nth-child(2) { animation-delay:.15s; } .hw-typing i:nth-child(3) { animation-delay:.3s; }
@keyframes hw-pulse { 0%,80%,100% { opacity:.25; transform:translateY(0); } 40% { opacity:1; transform:translateY(-2px); } }
.hw-suggest { display:flex; flex-wrap:wrap; gap:5px; }
.hw-suggest button { appearance:none; border:1px solid var(--dsw-alias-border-l1); background:transparent; color:var(--dsw-alias-label-secondary); border-radius:999px; padding:3px 9px; font-size:10.5px; line-height:1.5; cursor:pointer; }
.hw-suggest button:hover { background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-primary); }
.hw-chat-compose { display:flex; flex-direction:column; gap:7px; }
.hw-textarea { width:100%; resize:none; min-height:60px; max-height:140px; border:1px solid var(--dsw-alias-border-l2); border-radius:11px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); padding:8px 10px; font-size:12.5px; line-height:1.55; outline:none; }
.hw-textarea::placeholder { color:var(--dsw-alias-label-secondary); }
.hw-textarea:focus { border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, var(--dsw-alias-border-l2)); box-shadow:0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.hw-textarea:disabled { opacity:.55; }
.hw-compose-row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.hw-compose-hint { font-size:10.5px; color:var(--dsw-alias-label-secondary); line-height:1.45; }
.hw-overlay { position:fixed; inset:0; z-index:1000; display:flex; align-items:center; justify-content:center; padding:24px; background:color-mix(in srgb, var(--dsw-alias-bg-base) 62%, transparent); backdrop-filter:blur(6px); }
.hw-modal { width:min(620px, 100%); max-height:86vh; overflow-y:auto; background:var(--dsw-alias-bg-overlay); border:1px solid var(--dsw-alias-border-l2); border-radius:20px; padding:20px 22px 18px; box-shadow:0 24px 80px color-mix(in srgb, var(--dsw-alias-bg-base) 35%, transparent); color:var(--dsw-alias-label-primary); }
.hw-modal-head { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:6px; }
.hw-modal h3 { margin:0; font-size:17px; letter-spacing:-.015em; }
.hw-modal p { font-size:12.5px; color:var(--dsw-alias-label-secondary); line-height:1.65; margin:0 0 10px; }
.hw-modal ol { font-size:12.5px; color:var(--dsw-alias-label-secondary); line-height:1.8; padding-left:20px; margin:0 0 12px; }
.hw-drop { display:block; border:1px dashed var(--dsw-alias-border-l2); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, transparent); border-radius:14px; padding:20px 16px; text-align:center; cursor:pointer; transition:background .12s ease; }
.hw-drop:hover { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.hw-drop:focus-visible { outline:2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 60%, transparent); outline-offset:2px; }
.hw-drop input { display:none; }
.hw-drop b { display:block; font-size:13px; font-weight:650; margin-bottom:4px; }
.hw-drop span { font-size:11.5px; color:var(--dsw-alias-label-secondary); line-height:1.5; }
.hw-pathrow { display:flex; gap:7px; margin-top:10px; }
.hw-input { flex:1; min-width:0; border:1px solid var(--dsw-alias-border-l2); border-radius:9px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); padding:7px 9px; font-size:12px; outline:none; }
.hw-input:focus { border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, var(--dsw-alias-border-l2)); }
.hw-modal-err { margin-top:10px; border:1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1)); background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, transparent); border-radius:10px; padding:8px 10px; font-size:12px; line-height:1.55; color:var(--dsw-alias-label-primary); }
.hw-settings-block { margin:12px 0 0; }
.hw-settings-label { font-size:11px; font-weight:650; letter-spacing:.04em; text-transform:uppercase; color:var(--dsw-alias-label-secondary); margin-bottom:5px; }
.hw-code { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:11.5px; line-height:1.55; word-break:break-all; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-layer-2); border:1px solid var(--dsw-alias-border-l1); border-radius:9px; padding:7px 9px; }
.hw-settings-note { margin:10px 0 0; font-size:11.5px; line-height:1.6; color:var(--dsw-alias-label-secondary); }
.hw-settings-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:10px; }
.hw-busy { display:flex; align-items:center; gap:10px; margin-top:12px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; padding:10px 12px; font-size:12px; color:var(--dsw-alias-label-secondary); }
.hw-spinner { width:16px; height:16px; border-radius:50%; border:2px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); border-top-color:var(--dsw-alias-brand-primary); animation:hw-spin .8s linear infinite; flex:none; }
@keyframes hw-spin { to { transform:rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .hw-spinner, .hw-typing i { animation:none; } }
`.trim();

    /* ------------------------------------------------------------ */
    /* small icons (original, drawn for this plugin)                  */
    /* ------------------------------------------------------------ */
    function HeartGlyph({ size = 18 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true },
        h('path', {
          d: 'M12 20.2c-.3 0-.6-.1-.8-.3C6.3 16.3 3.2 13.3 3.2 9.4 3.2 6.6 5.3 4.6 7.9 4.6c1.6 0 3.1.8 4.1 2.1 1-1.3 2.5-2.1 4.1-2.1 2.6 0 4.7 2 4.7 4.8 0 3.9-3.1 6.9-8 10.5-.2.2-.5.3-.8.3Z',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round',
        }),
        h('path', { d: 'M5.3 11.1h3.3l1.5-2.5 2.1 4.7 1.4-2.2h5.1', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      );
    }
    function SidebarHealthIcon({ size = 16 }) {
      return h('span', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size }, 'aria-hidden': true },
        h('svg', { width: size, height: size, viewBox: '0 0 18 18', style: { display: 'block' } },
          h('path', { d: 'M9 15.1c-.2 0-.4-.1-.6-.2C4.9 12.2 2.6 10 2.6 7.1c0-2 1.5-3.5 3.4-3.5 1.2 0 2.3.6 3 1.6.7-1 1.8-1.6 3-1.6 1.9 0 3.4 1.5 3.4 3.5 0 2.9-2.3 5.1-5.8 7.8-.2.1-.4.2-.6.2Z', fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinejoin: 'round' }),
          h('path', { d: 'M4 8.1h2.3l1.1-1.9 1.5 3.5 1-1.6h4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        ));
    }
    function SmallIcon({ kind, size = 16 }) {
      const common = { width: size, height: size, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
      if (kind === 'send') return h('svg', common, h('path', { d: 'M3.2 10 16.8 3.5 13.7 16.8 9.6 11.9 3.2 10Z' }), h('path', { d: 'm9.6 11.9 7.2-8.4' }));
      if (kind === 'spark') return h('svg', common, h('path', { d: 'M10 2.4 11.9 7.4 16.9 9.3 11.9 11.2 10 16.2 8.1 11.2 3.1 9.3 8.1 7.4 10 2.4Z' }), h('path', { d: 'M15.7 13.6v3.2M14.1 15.2h3.2' }));
      if (kind === 'upload') return h('svg', common, h('path', { d: 'M10 13V4.2M6.6 7.4 10 4l3.4 3.4' }), h('path', { d: 'M4 13.5v1.6c0 .5.4.9.9.9h10.2c.5 0 .9-.4.9-.9v-1.6' }));
      if (kind === 'close') return h('svg', common, h('path', { d: 'm5.2 5.2 9.6 9.6M14.8 5.2l-9.6 9.6' }));
      if (kind === 'run') return h('svg', common, h('circle', { cx: 12.7, cy: 4.2, r: 1.5 }), h('path', { d: 'm10.4 7.1-2.2 3.6 2.6 2 1.5 3.9M8.2 10.7 4.5 11M11.1 7.5l2.7 1.7 2.3-.6M10.8 12.7l-2.7 3.4' }));
      if (kind === 'chat') return h('svg', common, h('path', { d: 'M16.8 9.4c0 3-2.9 5.4-6.5 5.4-.7 0-1.4-.1-2-.3L4.3 16l.8-3C4 12 3.2 10.8 3.2 9.4c0-3 2.9-5.4 6.5-5.4s7.1 2.4 7.1 5.4Z' }));
      return h('svg', common, h('circle', { cx: 10, cy: 10, r: 6.5 }));
    }

    /* ------------------------------------------------------------ */
    /* date / number helpers                                         */
    /* ------------------------------------------------------------ */
    function pad2(n) { return String(n).padStart(2, '0'); }
    function parseDayMs(day) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || '');
      return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
    }
    function fmtDay(ms) { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; }
    function addDays(day, n) { return fmtDay(parseDayMs(day) + n * DAY_MS); }
    function fmtNum(v, precision = 1) {
      if (v === null || v === undefined || !Number.isFinite(v)) return '—';
      try { return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: precision, minimumFractionDigits: 0 }).format(v); } catch { return String(Math.round(v * 10 ** precision) / 10 ** precision); }
    }
    function fmtAxis(v) {
      const a = Math.abs(v);
      if (a >= 10000) return (v / 10000).toFixed(a >= 100000 ? 0 : 1).replace(/\.0$/, '') + '万';
      if (a >= 100) return String(Math.round(v));
      if (a >= 10) return String(Math.round(v * 10) / 10);
      return String(Math.round(v * 100) / 100);
    }
    function fmtDateShort(date) { return date ? `${date.slice(5, 7)}-${date.slice(8, 10)}` : ''; }
    function fmtDateTime(start) {
      if (!start) return '';
      const a = String(start);
      return `${a.slice(5, 7)}月${a.slice(8, 10)}日 ${a.slice(11, 16)}`;
    }
    function fmtRelative(iso) {
      try { const d = new Date(iso); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; } catch { return String(iso || ''); }
    }
    function validNum(v) { return typeof v === 'number' && Number.isFinite(v); }
    function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null; }
    function medianNum(values) {
      if (!values.length) return null;
      const sorted = [...values].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }

    function baselineCheck(metric, value, desc, allDays, lastDate) {
      if (!desc) return null;
      const refText = desc.reference || '';
      const detail = desc.note || '';
      if (!validNum(value)) {
        return { alert: false, text: `参考基线：${refText}（当前窗口无数据）`, detail };
      }
      const flagged = (text) => ({ alert: true, text: '⚠ ' + text, detail });
      const normal = (suffix) => ({ alert: false, text: `参考基线：${refText}${suffix ? ' · ' + suffix : ''}`, detail });
      if (desc.kind === 'range' || desc.kind === 'min') {
        if ((desc.lowAlert || (desc.kind === 'min' && desc.lowAlert !== false)) && validNum(desc.low) && value < desc.low) {
          return flagged(`${desc.lowText || '低于参考范围'}（参考 ${refText}）`);
        }
        if (desc.highAlert && validNum(desc.high) && value > desc.high) {
          return flagged(`${desc.highText || '高于参考范围'}（参考 ${refText}）`);
        }
        if (desc.kind === 'range' && validNum(desc.high) && value > desc.high && !desc.highAlert) {
          return normal('高于参考区间；通常不是风险');
        }
        return normal();
      }
      if (desc.kind === 'bmi') {
        if (!validNum(desc.heightCm)) return normal('缺身高，暂不能判定');
        const bmi = value / ((desc.heightCm / 100) ** 2);
        const bmiText = `BMI ${bmi.toFixed(1)}`;
        if (validNum(desc.bmiHigh) && bmi > desc.bmiHigh) return flagged(`${desc.highText || 'BMI 高于参考范围'}（${bmiText}，参考 ${refText}）`);
        if (validNum(desc.bmiLow) && bmi < desc.bmiLow) return flagged(`${desc.lowText || 'BMI 低于参考范围'}（${bmiText}，参考 ${refText}）`);
        return normal(bmiText);
      }
      if (desc.kind === 'personal') {
        const cutoff = addDays(lastDate, -89);
        const vals = (allDays || []).filter(d => d.date >= cutoff && d.date <= lastDate && validNum(d[metric.key])).map(d => d[metric.key]);
        if (vals.length < 8) return { alert: false, text: `个人基线：近 90 天只有 ${vals.length} 条记录`, detail };
        const base = medianNum(vals);
        if (validNum(desc.alertBelowRatio) && value < base * desc.alertBelowRatio) {
          return flagged(`${desc.lowText || '低于个人基线'}（个人基线 ${fmtNum(base, 1)} ${metric.unit}，近 90 天中位数）`);
        }
        return { alert: false, text: `个人基线：${fmtNum(base, 1)} ${metric.unit}（近 90 天中位数，${vals.length} 天）`, detail };
      }
      return normal();
    }


    function denseSeries(allDays, lastDate, metric, n) {
      const map = new Map();
      for (const d of allDays || []) map.set(d.date, d);
      const out = [];
      for (let i = n - 1; i >= 0; i--) {
        const date = addDays(lastDate, -i);
        const v = map.get(date)?.[metric];
        out.push({ date, value: validNum(v) ? v : null });
      }
      return out;
    }

    function statFromSeries(series, kind, days) {
      const recent = series.slice(-days).map(s => s.value).filter(validNum);
      const previous = series.slice(-2 * days, -days).map(s => s.value).filter(validNum);
      const value = kind === 'latest' ? (recent.at(-1) ?? null) : mean(recent);
      const prev = kind === 'latest' ? (previous.at(-1) ?? null) : mean(previous);
      const deltaPct = value !== null && prev !== null && prev !== 0 ? ((value - prev) / prev) * 100 : null;
      return { value, previous: prev, deltaPct, recordedDays: recent.length, totalDays: days };
    }

    function rollingMean(values, win) {
      return values.map((v, i) => {
        if (v === null) return null;
        let sum = 0, c = 0;
        for (let j = Math.max(0, i - win + 1); j <= i; j++) if (values[j] !== null) { sum += values[j]; c++; }
        return c ? sum / c : null;
      });
    }

    /* ------------------------------------------------------------ */
    /* charts                                                        */
    /* ------------------------------------------------------------ */
    function pathFromPoints(points) {
      let d = '';
      let open = false;
      for (const p of points) {
        if (!p) { open = false; continue; }
        d += `${open ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
        open = true;
      }
      return d;
    }
    function areaFromPoints(points, baseY) {
      let d = '';
      let seg = [];
      const flush = () => {
        if (seg.length > 1) {
          d += `M${seg[0].x.toFixed(1)} ${baseY.toFixed(1)}` + seg.map(p => `L${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('') + `L${seg[seg.length - 1].x.toFixed(1)} ${baseY.toFixed(1)}Z`;
        }
        seg = [];
      };
      for (const p of points) { if (!p) flush(); else seg.push(p); }
      flush();
      return d;
    }

    function Sparkline({ series, kind }) {
      const values = series.map(s => s.value);
      const valid = values.filter(validNum);
      if (valid.length < 2) return h('div', { className: 'hw-spark' });
      const W = 240, H = 42;
      if (kind === 'bar') {
        const hi = Math.max(...valid) || 1;
        const step = (W - 4) / Math.max(1, values.length);
        const bw = Math.max(1, Math.min(6, step * 0.68));
        let lastValid = -1;
        values.forEach((v, i) => { if (v !== null) lastValid = i; });
        return h('div', { className: 'hw-spark' },
          h('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': true },
            values.map((v, i) => {
              if (v === null) return null;
              const bh = Math.max(1, (v / hi) * (H - 6));
              return h('rect', {
                key: i, x: 2 + i * step + (step - bw) / 2, y: H - 2 - bh, width: bw, height: bh,
                rx: Math.min(2, bw / 2), style: { fill: 'var(--hw-accent)', fillOpacity: i === lastValid ? 0.92 : 0.32 },
              });
            })));
      }
      const lo = Math.min(...valid), hi = Math.max(...valid);
      const span = hi - lo || Math.abs(hi) || 1;
      const yLo = lo - span * 0.25, yHi = hi + span * 0.25;
      const pts = values.map((v, i) => v === null ? null : { x: 2 + (i / Math.max(1, values.length - 1)) * (W - 4), y: 3 + (1 - (v - yLo) / (yHi - yLo)) * (H - 6) });
      const line = pathFromPoints(pts);
      const area = areaFromPoints(pts, H - 1);
      const last = [...pts].reverse().find(Boolean);
      return h('div', { className: 'hw-spark' },
        h('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': true },
          h('path', { d: area, style: { fill: 'var(--hw-accent, var(--dsw-alias-brand-primary))', fillOpacity: 0.10 } }),
          h('path', { d: line, style: { fill: 'none', stroke: 'var(--hw-accent, var(--dsw-alias-brand-primary))', strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round' }, vectorEffect: 'non-scaling-stroke' }),
          last ? h('circle', { cx: last.x, cy: last.y, r: 2.2, style: { fill: 'var(--hw-accent, var(--dsw-alias-brand-primary))' } }) : null,
        ));
    }

    function ChartCard({ card, allDays, lastDate, metric }) {
      const [hover, setHover] = useState(null);
      const series = useMemo(() => denseSeries(allDays, lastDate, metric.key, card.days), [allDays, lastDate, metric.key, card.days]);
      const stats = useMemo(() => {
        const vals = series.map(s => s.value);
        const valid = vals.filter(validNum);
        const ma = rollingMean(vals, 7);
        return { vals, valid, ma };
      }, [series]);
      const { vals, valid, ma } = stats;
      const latest = [...series].reverse().find(s => s.value !== null);
      const hasEnough = valid.length >= 2;
      const header = h('div', { className: 'hw-card-head' },
        h('span', { className: 'hw-dot' }),
        h('span', { className: 'hw-card-title' }, card.title || metric.label),
        h('span', { className: 'hw-chart-headval' },
          latest ? [h('b', { key: 'v' }, fmtNum(latest.value, metric.precision)), h('span', { key: 'u' }, metric.unit)] : h('span', null, '无记录')),
      );
      if (!hasEnough) {
        return h('div', { className: 'hw-card hw-metric-' + metric.key + ' hw-col-' + (card.span === 'half' ? 6 : card.span === 'third' ? 4 : 12) },
          header,
          h('div', { className: 'hw-nodata' }, valid.length === 1
            ? `最近 ${card.days} 天只有 1 条${metric.label}记录，无法画出趋势`
            : `最近 ${card.days} 天没有${metric.label}记录`));
      }
      const W = 560, H = 196;
      const P = { l: 38, r: 10, t: 12, b: 25 };
      const isBar = metric.chart === 'bar';
      const vMin = Math.min(...valid), vMax = Math.max(...valid);
      const span = vMax - vMin || Math.abs(vMax) || 1;
      const lo = isBar ? 0 : vMin - span * 0.16;
      const hi = isBar ? vMax + Math.max(vMax * 0.12, 1) : vMax + span * 0.16;
      const xAt = isBar
        ? (i) => P.l + ((i + 0.5) / Math.max(1, vals.length)) * (W - P.l - P.r)
        : (i) => P.l + (i / Math.max(1, vals.length - 1)) * (W - P.l - P.r);
      const barStep = (W - P.l - P.r) / Math.max(1, vals.length);
      const barW = Math.max(1, Math.min(9, barStep * 0.58));
      const yAt = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
      const pts = vals.map((v, i) => v === null ? null : { x: xAt(i), y: yAt(v) });
      const maPts = ma.map((v, i) => (v === null || vals[i] === null) ? null : { x: xAt(i), y: yAt(v) });
      const dailyPath = pathFromPoints(pts);
      const maPath = pathFromPoints(maPts);
      const area = areaFromPoints(pts, H - P.b);
      const gridVals = [0, 0.5, 1].map(f => hi - f * (hi - lo));
      const ticks = [...new Set([0, Math.floor((vals.length - 1) / 2), vals.length - 1])];
      const xTicks = ticks.map(i => series[i]?.date).filter(Boolean);

      const onMove = (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (!r.width) return;
        const fx = (e.clientX - r.left) / r.width;
        const rel = (fx * W - P.l) / (W - P.l - P.r);
        if (rel < -0.02 || rel > 1.02) { setHover(null); return; }
        const idx = isBar
          ? Math.max(0, Math.min(vals.length - 1, Math.floor(rel * vals.length)))
          : Math.max(0, Math.min(vals.length - 1, Math.round(rel * (vals.length - 1))));
        setHover(idx);
      };
      const hv = hover !== null ? series[hover] : null;

      return h('div', { className: 'hw-card hw-metric-' + metric.key + ' hw-col-' + (card.span === 'half' ? 6 : card.span === 'third' ? 4 : 12) },
        header,
        h('div', { className: 'hw-chart-wrap' },
          h('svg', {
            viewBox: `0 0 ${W} ${H}`, role: 'img',
            'aria-label': `${card.title || metric.label}${isBar ? '柱状图' : '折线图'}：近 ${card.days} 天，横轴为日期，纵轴为${metric.label}（${metric.unit}），最近值 ${latest ? fmtNum(latest.value, metric.precision) + ' ' + metric.unit : '无'}`,
            onMouseMove: onMove, onMouseLeave: () => setHover(null),
          },
            gridVals.map((v, i) => h('g', { key: 'g' + i },
              h('line', { x1: P.l, x2: W - P.r, y1: yAt(v), y2: yAt(v), style: { stroke: 'var(--dsw-alias-border-l1)', strokeWidth: 1 } }),
              h('text', { x: 0, y: yAt(v) + 3.5, fontSize: 10.5, style: { fill: 'var(--dsw-alias-label-secondary)' } }, fmtAxis(v)),
            )),
            xTicks.map((d, i) => h('text', {
              key: 'x' + i, x: xAt(series.findIndex(s => s.date === d)), y: H - 5, fontSize: 10.5,
              textAnchor: i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle',
              style: { fill: 'var(--dsw-alias-label-secondary)' },
            }, fmtDateShort(d))),
            isBar ? vals.map((v, i) => {
              if (v === null) return null;
              const top = yAt(v), bottom = yAt(0);
              const bh = Math.max(0, bottom - top);
              return h('rect', {
                key: 'bar' + i, x: xAt(i) - barW / 2, y: top, width: barW, height: bh,
                rx: Math.min(2.4, barW / 2), style: { fill: 'var(--hw-accent)', fillOpacity: hover === i ? 0.96 : 0.65 },
              });
            }) : null,
            isBar ? null : h('path', { d: area, style: { fill: 'var(--hw-accent, var(--dsw-alias-brand-primary))', fillOpacity: 0.085 } }),
            isBar ? null : h('path', { d: dailyPath, style: { fill: 'none', stroke: 'var(--hw-accent, var(--dsw-alias-brand-primary))', strokeWidth: 1.2, strokeOpacity: 0.34, strokeLinejoin: 'round' } }),
            h('path', { d: maPath, style: { fill: 'none', stroke: 'var(--hw-accent, var(--dsw-alias-brand-primary))', strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' } }),
            hover !== null && pts[hover] ? h('g', null,
              h('line', { x1: pts[hover].x, x2: pts[hover].x, y1: P.t, y2: H - P.b, style: { stroke: 'var(--dsw-alias-border-l2)', strokeWidth: 1, strokeDasharray: '3 3' } }),
              h('circle', { cx: pts[hover].x, cy: pts[hover].y, r: 3.2, style: { fill: 'var(--hw-accent, var(--dsw-alias-brand-primary))' } }),
            ) : null,
          ),
          hv && hv.value !== null ? h('div', { className: 'hw-chart-tip', style: { left: Math.min(78, Math.max(18, ((xAt(hover) / W) * 100))) + '%' } },
            `${hv.date} · ${fmtNum(hv.value, metric.precision)} ${metric.unit}`) : null,
        ),
        h('div', { className: 'hw-card-meta', style: { marginLeft: 0, display: 'flex', gap: 10, flexWrap: 'wrap' } },
          h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 4 } },
            isBar
              ? h('span', { style: { display: 'inline-block', width: 7, height: 11, borderRadius: 2, background: 'var(--hw-accent)', opacity: 0.65 } })
              : h('span', { style: { display: 'inline-block', width: 14, height: 0, borderTop: '2px solid var(--hw-accent)', opacity: 0.35 } }), '日值'),
          h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 4 } }, h('span', { style: { display: 'inline-block', width: 14, height: 0, borderTop: '2px solid var(--hw-accent)' } }), '7 日均值'),
          h('span', { style: { marginLeft: 'auto' } }, `近 ${card.days} 天 · 有记录 ${valid.length} 天`),
        ));
    }

    function StatCard({ card, metric, allDays, lastDate, baselineInfo }) {
      const series = useMemo(() => denseSeries(allDays, lastDate, metric.key, card.days * 2), [allDays, lastDate, metric.key, card.days]);
      const stat = useMemo(() => statFromSeries(series, metric.statKind, card.days), [series, metric.statKind, card.days]);
      const spark = useMemo(() => denseSeries(allDays, lastDate, metric.key, 30), [allDays, lastDate, metric.key]);
      const baseCheck = useMemo(() => baselineCheck(metric, stat.value, baselineInfo, allDays, lastDate), [metric, stat.value, baselineInfo, allDays, lastDate]);
      const arrow = stat.deltaPct === null ? '' : (stat.deltaPct > 0 ? '↑' : stat.deltaPct < 0 ? '↓' : '→');
      return h('div', { className: 'hw-card hw-metric-' + metric.key + ' hw-col-' + (card.span === 'half' ? 6 : card.span === 'third' ? 4 : 12) },
        h('div', { className: 'hw-card-head' },
          h('span', { className: 'hw-dot' }),
          h('span', { className: 'hw-card-title' }, card.title || metric.label),
          h('span', { className: 'hw-card-meta' }, `近 ${card.days} 天`),
        ),
        h('div', { className: 'hw-stat-value' + (baseCheck?.alert ? ' is-alert' : '') },
          stat.value === null ? '—' : h('span', { className: 'hw-stat-number' }, fmtNum(stat.value, metric.precision)),
          stat.value === null ? null : h('span', { className: 'hw-stat-unit' }, metric.unit),
        ),
        baseCheck ? h('div', {
          className: 'hw-stat-baseline' + (baseCheck.alert ? ' alert' : ''),
          role: baseCheck.alert ? 'note' : undefined,
          title: baseCheck.detail,
        }, baseCheck.text) : null,
        h('div', { className: 'hw-stat-delta' },
          stat.value === null ? h('span', null, '这个窗口内没有记录') : stat.deltaPct === null
            ? h('span', null, '上期数据不足，无法比较')
            : h('span', null, h('b', null, `${arrow} ${Math.abs(stat.deltaPct).toFixed(1)}%`), ` 较前 ${card.days} 天`),
          h('span', null, `有记录 ${stat.recordedDays}/${card.days} 天`),
        ),
        h(Sparkline, { series: spark, kind: metric.chart }),
      );
    }

    function WorkoutsCard({ card, workouts, lastDate }) {
      const cutoff = addDays(lastDate, -(card.days || 30) + 1);
      const list = (workouts || []).filter(w => w.day >= cutoff).sort((a, b) => String(b.start).localeCompare(String(a.start))).slice(0, card.limit || 5);
      return h('div', { className: 'hw-card hw-tone-brand hw-col-' + (card.span === 'half' ? 6 : card.span === 'third' ? 4 : 12) },
        h('div', { className: 'hw-card-head' },
          h('span', { className: 'hw-dot' }),
          h('span', { className: 'hw-card-title' }, card.title || '最近训练'),
          h('span', { className: 'hw-card-meta' }, `近 ${card.days || 30} 天 · ${list.length} 条`),
        ),
        list.length === 0 ? h('div', { className: 'hw-nodata' }, '这段时间没有训练记录') : list.map((w, i) => h('div', { className: 'hw-workout', key: w.start + '-' + i },
          h('div', { className: 'hw-workout-icon' }, h(SmallIcon, { kind: 'run', size: 15 })),
          h('div', { className: 'hw-workout-main' },
            h('div', { className: 'hw-workout-name' }, w.label || w.type || '训练'),
            h('div', { className: 'hw-workout-date' }, fmtDateTime(w.start)),
          ),
          h('div', { className: 'hw-workout-meta' },
            w.durationMin ? h('div', null, `${fmtNum(w.durationMin, 0)} 分钟`) : null,
            [w.energyKcal ? `${fmtNum(w.energyKcal, 0)} 千卡` : '', w.distanceKm ? `${fmtNum(w.distanceKm, 2)} 公里` : ''].filter(Boolean).join(' · ') || null,
          ),
        )));
    }

    function NoteCard({ card }) {
      return h('div', { className: 'hw-card hw-tone-idle hw-col-' + (card.span === 'half' ? 6 : card.span === 'third' ? 4 : 12) },
        h('div', { className: 'hw-card-head' },
          h('span', { className: 'hw-dot' }),
          h('span', { className: 'hw-card-title' }, card.title || 'AI 备注'),
        ),
        h('div', { className: 'hw-note-text' }, card.text || ''),
      );
    }

    /* ------------------------------------------------------------ */
    /* import modal                                                  */
    /* ------------------------------------------------------------ */
    function ImportModal({ onClose, onImported }) {
      const [pathInput, setPathInput] = useState('');
      const [busy, setBusy] = useState(false);
      const [busyText, setBusyText] = useState('');
      const [err, setErr] = useState('');
      const fileRef = useRef(null);
      const modalRef = useRef(null);
      useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [busy, onClose]);
      useEffect(() => {
        const previous = document.activeElement;
        modalRef.current?.focus?.();
        return () => { try { previous?.focus?.(); } catch { /* focus restore is best effort */ } };
      }, []);
      const trapTab = (e) => {
        if (e.key !== 'Tab') return;
        const root = modalRef.current;
        if (!root) return;
        const nodes = [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
          .filter(el => el.offsetParent !== null || el === document.activeElement);
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (document.activeElement === root) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }
        if (e.shiftKey) {
          if (document.activeElement === first || !root.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
        } else if (document.activeElement === last || !root.contains(document.activeElement)) {
          e.preventDefault(); first.focus();
        }
      };

      const acceptResult = (data, okValue) => {
        if (!data?.ok) { setErr(data?.error?.message || '导入失败'); return; }
        onImported(okValue ?? data.value);
      };
      const uploadFile = async (file) => {
        if (!file) return;
        setErr('');
        setBusy(true);
        setBusyText(`正在读取 ${file.name}…`);
        try {
          const resp = await fetch(`${API}/import-upload?filename=${encodeURIComponent(file.name)}`, {
            method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file,
          });
          const data = await resp.json().catch(() => null);
          if (!data) { setErr('服务器没有返回可读结果'); return; }
          acceptResult(data);
        } catch (e) { setErr(e?.message || String(e)); }
        finally { setBusy(false); setBusyText(''); }
      };
      const importPath = async () => {
        if (!pathInput.trim() || busy) return;
        setErr('');
        setBusy(true);
        setBusyText('正在解析 Apple 健康导出…');
        try {
          const resp = await fetch(`${API}/import-path`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: pathInput.trim() }) });
          const data = await resp.json().catch(() => null);
          if (!data) { setErr('服务器没有返回可读结果'); return; }
          acceptResult(data);
        } catch (e) { setErr(e?.message || String(e)); }
        finally { setBusy(false); setBusyText(''); }
      };

      return h('div', { className: 'hw-overlay', role: 'dialog', 'aria-modal': true, 'aria-label': '导入 Apple 健康数据', onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onClose(); } },
        h('div', { className: 'hw-modal', ref: modalRef, tabIndex: -1, onKeyDown: trapTab, style: { outline: 'none' } },
          h('div', { className: 'hw-modal-head' },
            h('h3', null, '导入 Apple 健康数据'),
            h('button', { className: 'hw-btn hw-btn-quiet', onClick: onClose, disabled: busy, 'aria-label': '关闭' }, h(SmallIcon, { kind: 'close', size: 16 })),
          ),
          h('p', null, '支持 iPhone「健康」App 的「导出所有健康数据」生成的压缩包（.zip）或解压后的 XML。手机是中文等非英文系统时，里面的主 XML 可能叫「导出.xml」之类的名字；工作台会按内容自动识别，不依赖文件名。文件只在本机解析和保存；不会上传原始文件。'),
          h('ol', null,
            h('li', null, 'iPhone「健康」→ 右上角头像 →「导出所有健康数据」'),
            h('li', null, '存到「文件」或通过 iPhone 镜像拖到 Mac'),
            h('li', null, '在这里导入那个 .zip 压缩包'),
          ),
          h('label', {
            className: 'hw-drop', tabIndex: 0, role: 'button', 'aria-label': '选择苹果健康的导出压缩包或 XML 文件',
            onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } },
          },
            h('input', {
              ref: fileRef, type: 'file', accept: '.zip,.xml,application/zip,text/xml',
              onChange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadFile(f); },
            }),
            h(SmallIcon, { kind: 'upload', size: 20 }),
            h('b', null, '选择导出文件'),
            h('span', null, '点击选择健康导出的 .zip 压缩包或 XML（文件名不限；也可能从 Finder 直接拖入文件对话框）'),
          ),
          h('p', { style: { marginTop: 12, marginBottom: 0 } }, '或者，文件已经在 Mac 上：'),
          h('div', { className: 'hw-pathrow' },
            h('input', { className: 'hw-input', 'aria-label': '导出文件的本机路径', value: pathInput, onChange: (e) => setPathInput(e.target.value), placeholder: '~/Downloads/导出.zip', spellCheck: false, onKeyDown: (e) => { if (e.key === 'Enter') importPath(); } }),
            h('button', { className: 'hw-btn hw-btn-primary', onClick: importPath, disabled: busy || !pathInput.trim() }, '从路径导入'),
          ),
          busy ? h('div', { className: 'hw-busy', role: 'status' }, h('span', { className: 'hw-spinner' }), h('span', null, `${busyText} 解析大文件可能需要几十秒，请保持此窗口打开。`)) : null,
          err ? h('div', { className: 'hw-modal-err', role: 'alert' }, err) : null,
          h('p', { className: 'hw-privacy' }, '提示：原始文件解析后只保存每日聚合与训练摘要；原始导出文件不会被保留。'),
        ));
    }

    /* ------------------------------------------------------------ */
    /* plugin settings — health data directory                       */
    /* ------------------------------------------------------------ */
    function SettingsModal({ onClose, onChanged }) {
      const [info, setInfo] = useState(null);
      const [infoErr, setInfoErr] = useState('');
      const [pathInput, setPathInput] = useState('');
      const [busy, setBusy] = useState(false);
      const [err, setErr] = useState('');
      const modalRef = useRef(null);

      const loadInfo = useCallback(async () => {
        setInfoErr('');
        try {
          const resp = await fetch(`${API}/settings`);
          const data = await resp.json().catch(() => null);
          if (!data?.ok) throw new Error(data?.error?.message || `读取设置失败（HTTP ${resp.status}）`);
          setInfo(data.value);
          setPathInput(data.value.dataDir);
        } catch (e) { setInfoErr(e?.message || String(e)); }
      }, []);
      useEffect(() => { loadInfo(); }, [loadInfo]);
      useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [busy, onClose]);
      useEffect(() => {
        const previous = document.activeElement;
        modalRef.current?.focus?.();
        return () => { try { previous?.focus?.(); } catch { /* best effort */ } };
      }, []);

      const trapTab = (e) => {
        if (e.key !== 'Tab') return;
        const root = modalRef.current;
        if (!root) return;
        const nodes = [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
          .filter(el => el.offsetParent !== null || el === document.activeElement);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (document.activeElement === root) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
        if (e.shiftKey) {
          if (document.activeElement === first || !root.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
        } else if (document.activeElement === last || !root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      };

      const apply = async () => {
        if (busy) return;
        const target = pathInput.trim();
        if (!target) { setErr('请输入健康数据目录'); return; }
        setErr('');
        setBusy(true);
        try {
          const resp = await fetch(`${API}/settings/data-dir`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: target }),
          });
          const data = await resp.json().catch(() => null);
          if (!data?.ok) throw new Error(data?.error?.message || '切换目录失败');
          if (!data.value.changed) { setErr('这就是当前健康数据目录。'); setBusy(false); return; }
          onChanged(data.value);
        } catch (e) { setErr(e?.message || String(e)); setBusy(false); }
      };

      return h('div', { className: 'hw-overlay', role: 'dialog', 'aria-modal': true, 'aria-label': '健康工作台设置', onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) onClose(); } },
        h('div', { className: 'hw-modal', ref: modalRef, tabIndex: -1, onKeyDown: trapTab, style: { outline: 'none' } },
          h('div', { className: 'hw-modal-head' },
            h('h3', null, '健康工作台设置'),
            h('button', { className: 'hw-btn hw-btn-quiet', onClick: onClose, disabled: busy, 'aria-label': '关闭' }, h(SmallIcon, { kind: 'close', size: 16 })),
          ),
          h('p', null, '健康数据目录保存 health.json（每日聚合）和 layout.json（看板布局）；右侧对话的独立会话也以这个目录为工作区。切换目录后，右侧会改用新目录对应的会话，旧目录的对话不会混入。'),
          infoErr ? h('div', { className: 'hw-modal-err', role: 'alert' }, infoErr) : null,
          !info && !infoErr ? h('div', { className: 'hw-busy', role: 'status' }, h('span', { className: 'hw-spinner' }), '正在读取设置…') : null,
          info ? h(React.Fragment, null,
            h('div', { className: 'hw-settings-block' },
              h('div', { className: 'hw-settings-label' }, '当前健康数据目录'),
              h('div', { className: 'hw-code' }, info.dataDir),
              info.envOverride ? h('div', { className: 'hw-modal-err' }, '当前目录由环境变量 HEALTH_WORKBENCH_DATA_DIR 指定；要在这里修改，请先移除该环境变量。') : null,
              h('p', { className: 'hw-settings-note' }, '目前文件状态：health.json ' + (info.exists?.['health.json'] ? '已有' : '无') + ' · layout.json ' + (info.exists?.['layout.json'] ? '已有' : '无')),
            ),
            h('div', { className: 'hw-settings-block' },
              h('div', { className: 'hw-settings-label' }, '新的健康数据目录'),
              h('div', { className: 'hw-pathrow' },
                h('input', {
                  className: 'hw-input', 'aria-label': '新的健康数据目录', value: pathInput, spellCheck: false,
                  disabled: busy || info.envOverride,
                  onChange: (e) => setPathInput(e.target.value),
                  onKeyDown: (e) => { if (e.key === 'Enter') apply(); },
                  placeholder: '~/Documents/DSH-Health',
                }),
                h('button', { className: 'hw-btn hw-btn-primary', onClick: apply, disabled: busy || info.envOverride || !pathInput.trim() }, busy ? '迁移中…' : '迁移并切换'),
              ),
              busy ? h('div', { className: 'hw-busy', role: 'status' }, h('span', { className: 'hw-spinner' }), '正在迁移 health.json 与 layout.json…') : null,
              err ? h('div', { className: 'hw-modal-err', role: 'alert' }, err) : null,
              h('p', { className: 'hw-settings-note' }, '「迁移并切换」会把两个 JSON 从旧目录移走（不是复制），然后立刻改用新目录。目标目录已有同名文件时会拒绝，不会覆盖；旧版 chat.json 不迁移。'),
              !info.envOverride && info.dataDir !== info.defaultDataDir
                ? h('div', { className: 'hw-settings-actions' },
                    h('button', { className: 'hw-btn hw-btn-quiet', type: 'button', disabled: busy, onClick: () => setPathInput(info.defaultDataDir) }, '填回默认目录'))
                : null,
            ),
            h('div', { className: 'hw-settings-block' },
              h('div', { className: 'hw-settings-label' }, '默认目录（设置文件固定在这里）'),
              h('div', { className: 'hw-code' }, info.defaultDataDir),
              h('p', { className: 'hw-settings-note' }, 'settings.json 始终在默认目录里，不随数据迁移。'),
            ),
          ) : null,
        ));
    }

    /* ------------------------------------------------------------ */
    /* embedded DSH conversation (native composer: model, files, permissions) */
    /* ------------------------------------------------------------ */
    function FixedChatConversationView(props) {
      return h(React.Fragment, null, props.renderSlot('conversation.session', { view: 'chat' }));
    }

    // Mirrors the official embedded Conversation pattern used by DSH's own
    // sidebar chat: render the shared conversation.content factory inside a
    // bound session. That keeps the real model picker, attachment intake,
    // permission control and transcript instead of a look-alike chat box.
    function HealthConversationHost(props) {
      const { renderFactorySlot, openWorkspace } = props;
      // Always use the bottom composer, never the blank-session hero. The hero
      // would show DSH's "选择工作区" picker, which belongs to a Session's
      // working directory — not to this plugin's health data directory — and
      // selecting there would open another Session in the main conversation.
      return renderFactorySlot('conversation.content', {
        variant: 'embedded', phase: 'active', hero: false, onWorkspaceSelected: openWorkspace,
      }, {
        slots: { views: FixedChatConversationView },
      });
    }

    /* ------------------------------------------------------------ */
    /* age-aware change radar                                        */
    /* ------------------------------------------------------------ */
    function InsightsPanel({ insights, md, filterLabel }) {
      if (!insights) return null;
      const items = insights.items || [];
      const insuff = insights.insufficient || [];
      const attention = items.filter(i => i.level === 'attention').length;
      return h('section', { className: 'hw-insights', 'aria-label': '关注变化' },
        h('div', { className: 'hw-section-head' },
          h('div', null,
            h('h2', { className: 'hw-section-title' }, attention ? `关注变化 · ${attention} 项值得留意` : '关注变化'),
            h('p', { className: 'hw-section-caption' }, `与你的个人基线比较 · 按 ${insights.ageLabel} 关注重点排序 · 截至 ${insights.asOfDate}（不含今天未完成的记录）${filterLabel ? ` · 仅看 ${filterLabel}` : ''}`),
          ),
          h('span', { className: 'hw-age-chip' }, `${insights.ageLabel} · 关注`),
        ),
        items.length
          ? h('ul', { className: 'hw-signal-list' }, items.map((it, i) => {
            const up = it.direction === 'up';
            const rel = Math.abs(it.deltaPct);
            const relText = rel >= 500 ? '>500%' : rel.toFixed(1) + '%';
            return h('li', { key: 'signal-' + it.metric + '-' + i, className: 'hw-signal hw-metric-' + it.metric + ' ' + (it.level === 'attention' ? 'hw-signal-attn' : '') },
              h('span', { className: 'hw-signal-icon', 'aria-hidden': true }, up ? '↑' : '↓'),
              h('div', { className: 'hw-signal-body' },
                h('p', { className: 'hw-signal-title' }, `${it.label} ${up ? '高于' : '低于'}个人基线 ${relText}`),
                h('div', { className: 'hw-signal-detail' }, `${it.date} 读数为 ${fmtNum(it.value, it.precision)} ${it.unit} · 前 90 天中位数 ${fmtNum(it.baseline, it.precision)} ${it.unit}（${it.baselineDays} 条）`),
              ),
              h('span', { className: 'hw-signal-tag' }, it.level === 'attention' ? '值得留意' : (up ? '高于基线' : '低于基线')),
            );
          }))
          : h('p', { className: 'hw-insight-empty' }, `按个人基线暂无明显偏离。已比较 ${insights.comparedCount} 项有足够基线记录的指标。`),
        insuff.length ? h('p', { className: 'hw-insight-note' }, `数据不足、未参与比较：${insuff.map(x => x.label + '（' + x.reason + '）').join('；')}。`) : null,
        h('p', { className: 'hw-insight-note' }, insights.ageNote + ' 年龄段只调整关注顺序，不改变数值判定；这是基于个人记录的变化提示，不是诊断。'),
      );
    }

    function FilterDropdown({ label, options, selected, onChange, allLabel = '全部' }) {
      const [open, setOpen] = useState(false);
      const rootRef = useRef(null);
      useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (e) => {
          if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
        };
        const onKeyDown = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open]);
      const keys = options.map(o => o.key);
      const picked = new Set(Array.isArray(selected) ? selected : []);
      const pickedOptions = options.filter(o => picked.has(o.key));
      const allSelected = keys.length > 0 && pickedOptions.length === keys.length;
      const pickedLabels = pickedOptions.map(o => o.label);
      const display = allSelected ? allLabel : (pickedLabels.join('、') || '未选择');
      const summary = allSelected ? allLabel
        : pickedLabels.length <= 2 ? display : `${pickedLabels[0]} 等 ${pickedLabels.length} 项`;
      const canDeselect = pickedOptions.length > 1;
      const toggle = (key) => {
        if (picked.has(key)) {
          if (!canDeselect) return;
          onChange(keys.filter(k => picked.has(k) && k !== key));
        } else {
          onChange(keys.filter(k => picked.has(k) || k === key));
        }
      };
      return h('div', { className: 'hw-filter', ref: rootRef },
        h('span', { className: 'hw-range-label' }, label),
        h('button', {
          type: 'button', className: 'hw-filter-btn' + (open ? ' open' : ''),
          'aria-haspopup': 'true', 'aria-expanded': open,
          'aria-label': `${label}筛选，当前${allSelected ? allLabel : '已选 ' + pickedOptions.length + ' 项：' + display}`,
          title: allSelected ? allLabel : pickedOptions.map(o => o.title || o.label).join('、'),
          onClick: () => setOpen(v => !v),
        },
          h('span', { className: 'hw-filter-value' }, summary),
          h('span', { className: 'hw-filter-chevron', 'aria-hidden': true }, '▾'),
        ),
        open ? h('div', { className: 'hw-filter-menu', role: 'group', 'aria-label': label + '选项' },
          h('div', { className: 'hw-filter-menu-head' },
            h('span', null, `已选 ${pickedOptions.length} / ${options.length}`),
            h('button', {
              type: 'button', className: 'hw-filter-link', onClick: () => onChange(keys.slice()),
              disabled: allSelected, title: allSelected ? '已全选' : '选择全部',
            }, '全选'),
          ),
          options.map(o => {
            const checked = picked.has(o.key);
            const locked = checked && !canDeselect;
            return h('label', {
              key: String(o.key), className: 'hw-filter-opt' + (checked ? ' on' : '') + (locked ? ' locked' : ''),
              title: locked ? '至少保留一项' : (o.title || o.label),
            },
              h('input', {
                type: 'checkbox', checked, disabled: locked,
                onChange: () => toggle(o.key),
              }),
              h('span', { className: 'hw-filter-opt-label' }, o.label),
            );
          }),
        ) : null,
      );
    }

    /* ------------------------------------------------------------ */
    /* main page                                                     */
    /* ------------------------------------------------------------ */
    function HealthPage(props) {
      const { SessionProvider, renderSlot, chatApi } = props;
      const [state, setState] = useState(null);
      const [loadErr, setLoadErr] = useState('');
      const [importOpen, setImportOpen] = useState(false);
      const [notice, setNotice] = useState(null);
      const [refreshing, setRefreshing] = useState(false);
      const [chatRef, setChatRef] = useState(null);
      const [chatId, setChatId] = useState(null);
      const [chatErr, setChatErr] = useState('');
      const [chatReload, setChatReload] = useState(0);
      const [settingsOpen, setSettingsOpen] = useState(false);
      const [timeRange, setTimeRange] = useState('auto');
      const noticeTimer = useRef(null);
      const seenRevision = useRef('');
      const sourceRef = useRef(null);
      const weekdayRef = useRef(null);
      const [pickedSources, setPickedSources] = useState(null);
      const [pickedWeekdays, setPickedWeekdays] = useState(null);
      const loadSeq = useRef(0);

      const flash = useCallback((text, tone = 'info') => {
        setNotice({ text, tone });
        if (noticeTimer.current) clearTimeout(noticeTimer.current);
        noticeTimer.current = setTimeout(() => setNotice(null), 7000);
      }, []);
      useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);

      const load = useCallback(async () => {
        const seq = ++loadSeq.current;
        setLoadErr('');
        try {
          const query = new URLSearchParams();
          if (Array.isArray(sourceRef.current)) for (const name of sourceRef.current) query.append('source', name);
          if (Array.isArray(weekdayRef.current)) for (const day of weekdayRef.current) query.append('weekday', String(day));
          const qs = query.toString();
          const resp = await fetch(`${API}/state${qs ? '?' + qs : ''}`);
          const data = await resp.json().catch(() => null);
          if (!data?.ok) throw new Error(data?.error?.message || `读取失败（HTTP ${resp.status}）`);
          if (seq !== loadSeq.current) return true; // a newer filter/refresh request superseded this one
          setState(data.value);
          if (data.value?.revision) seenRevision.current = data.value.revision;
          // Mirror the view the host actually served. It falls back to all
          // valid sources / all weekdays for a stale or invalid selection.
          const servedSources = data.value?.source?.selected;
          const servedWeekdays = data.value?.weekday?.selected;
          if (Array.isArray(servedSources)) { sourceRef.current = servedSources; setPickedSources(servedSources); }
          if (Array.isArray(servedWeekdays)) { weekdayRef.current = servedWeekdays; setPickedWeekdays(servedWeekdays); }
          return true;
        } catch (e) {
          if (seq !== loadSeq.current) return true;
          setLoadErr(e?.message || String(e)); return false;
        }
      }, []);
      useEffect(() => { load(); }, [load]);

      const changeSources = useCallback((next) => {
        sourceRef.current = next;
        setPickedSources(next);
        load();
      }, [load]);
      const changeWeekdays = useCallback((next) => {
        weekdayRef.current = next;
        setPickedWeekdays(next);
        load();
      }, [load]);

      // Layout edits made by the agent through the health_workbench tool land
      // on disk without a browser response. Poll a tiny revision endpoint so
      // the page reflects AI-driven layout changes without a manual refresh.
      useEffect(() => {
        let stopped = false;
        const tick = async () => {
          if (stopped || document.visibilityState === 'hidden') return;
          try {
            const resp = await fetch(`${API}/revision`);
            const data = await resp.json().catch(() => null);
            if (!data?.ok) return;
            const rev = data.value?.revision || '';
            if (!seenRevision.current) { seenRevision.current = rev; return; }
            if (rev && rev !== seenRevision.current) await load();
          } catch { /* transient polling failure — retry at next tick */ }
        };
        const timer = setInterval(() => { tick(); }, 2500);
        return () => { stopped = true; clearInterval(timer); };
      }, [load]);

      // One dedicated, real DSH Session backs the in-page chat. It gives the
      // page the native composer (model, attachments, permissions) and a
      // normal conversation history that can also be opened from the sidebar.
      useEffect(() => {
        let alive = true;
        let ref = null;
        setChatErr('');
        setChatRef(null);
        setChatId(null);
        if (!chatApi) { setChatErr('当前 DSH 没有提供会话服务'); return undefined; }
        const workspacePath = state?.storePath;
        if (!workspacePath) return undefined;
        (async () => {
          try {
            let saved = null;
            const pathKey = chatApi.storageKey + ':' + workspacePath;
            try { saved = localStorage.getItem(pathKey) || localStorage.getItem(chatApi.storageKey); } catch { /* ignore */ }
            const id = await chatApi.ensureSession(saved, workspacePath);
            try { localStorage.setItem(pathKey, id); localStorage.setItem(chatApi.storageKey, id); } catch { /* ignore */ }
            ref = chatApi.retain(id);
            await ref.ready;
            if (!alive) { try { ref.release(); } catch { /* ignore */ } return; }
            setChatId(id);
            setChatRef(ref);
          } catch (e) {
            if (alive) setChatErr(e?.message || String(e));
          }
        })();
        return () => {
          alive = false;
          if (ref) { try { ref.release(); } catch { /* ignore */ } }
        };
      }, [chatReload, state?.storePath]);

      const resetLayout = useCallback(async () => {
        try {
          const resp = await fetch(`${API}/reset-layout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
          const data = await resp.json().catch(() => null);
          if (!data?.ok) throw new Error(data?.error?.message || '恢复失败');
          setState(s => s ? { ...s, layout: data.value.layout } : s);
          flash('已恢复默认布局');
        } catch (e) { flash('恢复默认布局失败：' + (e?.message || String(e)), 'warn'); }
      }, [flash]);

      const refresh = useCallback(async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }, [load]);

      const onImported = useCallback(async (value) => {
        setImportOpen(false);
        const ok = await load();
        const m = value?.imported;
        if (!ok) {
          flash('导入已完成，但页面刷新失败；请点「刷新」重试', 'warn');
          return;
        }
        flash(m ? `导入完成：${m.records.toLocaleString('zh-CN')} 条记录，覆盖 ${m.firstDate} 至 ${m.lastDate}` : '导入完成');
      }, [load, flash]);

      const onSettingsChanged = useCallback(async (value) => {
        setSettingsOpen(false);
        await load();
        flash(`健康数据目录已切换到 ${value.dataDir}` + (value.moved?.length ? `（已迁移 ${value.moved.join('、')}）` : ''));
      }, [load, flash]);

      const page = (children) => h('div', { className: 'hw-page' }, h('style', null, CSS),
        h('div', { className: 'hw-drag-band', 'data-window-drag': '', 'aria-hidden': true }),
        children);

      if (!state) {
        if (loadErr) {
          return page(h('div', { className: 'hw-errorpage', role: 'alert' },
            h('div', null, '读取健康工作台失败：' + loadErr),
            h('button', { className: 'hw-btn', onClick: load }, '重试'),
          ));
        }
        return page(h('div', { className: 'hw-loading', role: 'status' }, h('span', { className: 'hw-spinner' }), '正在读取健康工作台…'));
      }

      const md = Object.fromEntries((state.metrics || []).map(m => [m.key, m]));
      const meta = state.meta;
      const baseline = state.baseline || null;
      const layout = state.layout || { title: '健康工作台', subtitle: 'Apple 健康 · 本机数据分析', firstScreen: [], cards: [] };
      const firstScreen = Array.isArray(layout.firstScreen) ? layout.firstScreen : [];
      const cards = Array.isArray(layout.cards) ? layout.cards : [];
      const aiEdited = layout.updatedBy === 'ai';
      const sourceInfo = state.source || { selected: [], options: [] };
      const sourceOptions = sourceInfo.options || [];
      const selectedSources = Array.isArray(pickedSources)
        ? pickedSources
        : (Array.isArray(sourceInfo.selected)
          ? sourceInfo.selected
          : (sourceInfo.selected && sourceInfo.selected !== 'all' ? [sourceInfo.selected] : sourceOptions.map(o => o.name)));
      const allSourcesOn = sourceOptions.length === 0 || selectedSources.length === sourceOptions.length;
      const selectedSourceLabels = selectedSources.map(n => sourceOptions.find(o => o.name === n)?.label || n);
      const sourceFilterLabel = allSourcesOn ? null
        : (selectedSourceLabels.length <= 2 ? selectedSourceLabels.join('、') : `${selectedSourceLabels[0]} 等 ${selectedSourceLabels.length} 项`);
      const weekdayInfo = state.weekday || {};
      const weekdayOptions = (weekdayInfo.options && weekdayInfo.options.length) ? weekdayInfo.options : WEEKDAY_OPTIONS;
      const allWeekdayKeys = weekdayOptions.map(o => o.key);
      const selectedWeekdays = Array.isArray(pickedWeekdays)
        ? pickedWeekdays
        : (Array.isArray(weekdayInfo.selected) ? weekdayInfo.selected : allWeekdayKeys);
      const allWeekdaysOn = allWeekdayKeys.length === 0 || selectedWeekdays.length === allWeekdayKeys.length;
      const selectedWeekdayLabels = allWeekdayKeys.filter(k => selectedWeekdays.includes(k)).map(k => weekdayOptions.find(o => o.key === k)?.label || '');
      const weekdayFilterLabel = allWeekdaysOn ? null
        : (selectedWeekdayLabels.length <= 2 ? selectedWeekdayLabels.join('、') : `${selectedWeekdayLabels[0]} 等 ${selectedWeekdayLabels.length} 天`);
      const filtersActive = !allSourcesOn || !allWeekdaysOn;
      const filterLabel = [sourceFilterLabel ? `来源：${sourceFilterLabel}` : null,
        weekdayFilterLabel ? `星期：${weekdayFilterLabel}` : null].filter(Boolean).join(' · ');

      const header = h('div', { className: 'hw-top', 'data-window-drag': '' },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: 'hw-kicker' }, 'Apple Health · Private Workbench'),
          h('h1', { className: 'hw-title' }, layout.title || '健康工作台'),
          h('p', { className: 'hw-subtitle' }, layout.subtitle || 'Apple 健康 · 本机数据分析'),
        ),
        h('div', { className: 'hw-actions' },
          refreshing ? h('span', { className: 'hw-pill' }, '刷新中…') : null,
          aiEdited ? h('button', { className: 'hw-btn', onClick: resetLayout, title: '丢弃 AI 调整，恢复默认卡片布局' }, '恢复默认布局') : null,
          h('button', { className: 'hw-btn', onClick: () => setSettingsOpen(true), title: '健康数据目录等插件设置' }, '设置'),
          h('button', { className: 'hw-btn hw-btn-primary', onClick: () => setImportOpen(true) }, h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } }, h(SmallIcon, { kind: 'upload', size: 14 }), state.hasData ? '重新导入' : '导入数据')),
        ),
      );

      const strip = state.hasData ? h('div', { className: 'hw-strip' },
        h('span', { className: 'hw-pill-dot' }),
        h('span', null, `数据截至 ${meta.lastDate}`),
        h('span', { className: 'hw-sep', 'aria-hidden': true }, '·'),
        h('span', null, `${meta.dayCount} 天有记录`),
        h('span', { className: 'hw-sep', 'aria-hidden': true }, '·'),
        h('span', null, `${meta.workoutCount || 0} 次训练`),
        h('span', { className: 'hw-sep', 'aria-hidden': true }, '·'),
        filtersActive
          ? h('span', null, `仅看 · ${filterLabel}`)
          : h('span', null, `${meta.recordCount?.toLocaleString('zh-CN') || '—'} 条原始记录`),
        aiEdited ? h('span', { className: 'hw-sep', 'aria-hidden': true }, '·') : null,
        aiEdited ? h('span', { className: 'hw-strip-ai' }, `AI 已调整布局 · ${fmtRelative(layout.updatedAt)}`) : null,
        h('span', { style: { flex: 1 } }),
        h('button', { className: 'hw-btn hw-btn-quiet', onClick: refresh, disabled: refreshing, title: '重新读取本机数据' }, '刷新'),
      ) : null;

      let body;
      if (!state.hasData) {
        body = h('div', { className: 'hw-empty' },
          h('div', { className: 'hw-empty-art' }, h(HeartGlyph, { size: 24 })),
          h('h2', null, '把 Apple 健康变成你的工作台'),
          h('p', null, '导入一次 iPhone「健康」App 的完整导出，就能在本机看到步数、睡眠、静息心率、HRV、体重和训练的长期趋势。导入之后，右侧的助手还能根据你的要求分析数据、重排看板。'),
          h('ol', null,
            h('li', null, 'iPhone「健康」→ 右上角头像 →「导出所有健康数据」'),
            h('li', null, '把导出的 .zip 压缩包存到「文件」，或用 iPhone 镜像拖到 Mac'),
            h('li', null, '点击下面的「导入数据」，选择文件或粘贴路径'),
          ),
          h('div', { className: 'hw-actions' },
            h('button', { className: 'hw-btn hw-btn-primary', onClick: () => setImportOpen(true) }, '导入数据'),
            h('span', { className: 'hw-privacy' }, '数据只保存在本机 · 首次解析可能需要几十秒'),
          ),
        );
      } else {
        const renderCard = (card, keyPrefix) => {
          const rangeDays = timeRange === 'auto' ? null : Number(timeRange);
          const viewCard = rangeDays && card.type !== 'note' ? { ...card, days: rangeDays } : card;
          if (card.type === 'stat' || card.type === 'chart') {
            const metric = md[card.metric];
            if (!metric) return null;
            if (card.type === 'stat') return h(StatCard, { key: keyPrefix + card.id, card: viewCard, metric, allDays: state.days, lastDate: meta.lastDate, baselineInfo: baseline?.metrics?.[card.metric] || null });
            return h(ChartCard, { key: keyPrefix + card.id, card: viewCard, metric, allDays: state.days, lastDate: meta.lastDate });
          }
          if (card.type === 'workouts') return h(WorkoutsCard, { key: keyPrefix + card.id, card: viewCard, workouts: state.workouts, lastDate: meta.lastDate });
          if (card.type === 'note') return h(NoteCard, { key: keyPrefix + card.id, card });
          return null;
        };
        const grouped = {};
        for (const card of cards) {
          const g = card.type === 'workouts' ? 'training' : card.type === 'note' ? 'other' : (md[card.metric]?.group || 'other');
          (grouped[g] || (grouped[g] = [])).push(card);
        }
        const sections = [];
        sections.push(h('div', { key: 'range', className: 'hw-rangebar', style: { gap: '2px 16px', rowGap: 6, alignItems: 'center' } },
          h('div', { role: 'group', 'aria-label': '全局时间范围', style: { display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' } },
            h('span', { className: 'hw-range-label' }, '时间范围'),
            RANGE_OPTIONS.map(o => h('button', {
              key: o.key, type: 'button', className: 'hw-range-btn' + (timeRange === o.key ? ' on' : ''),
              'aria-pressed': timeRange === o.key, onClick: () => setTimeRange(o.key),
            }, o.label)),
          ),
          sourceOptions.length > 0 ? h(FilterDropdown, {
            key: 'source-filter', label: '数据来源', allLabel: '全部',
            options: sourceOptions.map(o => ({ key: o.name, label: o.label, title: o.name })),
            selected: selectedSources, onChange: changeSources,
          }) : null,
          h(FilterDropdown, {
            key: 'weekday-filter', label: '星期', allLabel: '全部',
            options: weekdayOptions, selected: selectedWeekdays, onChange: changeWeekdays,
          }),
        ));
        if (firstScreen.length) {
          sections.push(h('section', { key: 'first', className: 'hw-section hw-first' },
            h('div', { className: 'hw-section-head' },
              h('div', null,
                h('h2', { className: 'hw-section-title' }, '概览'),
              ),
            ),
            h('div', { className: 'hw-grid' }, firstScreen.map(card => renderCard(card, 'first-'))),
          ));
        }
        sections.push(h(InsightsPanel, { key: 'insights', insights: state.insights, md, filterLabel: filterLabel || null }));
        for (const g of METRIC_GROUPS) {
          const list = grouped[g.key];
          if (!list || list.length === 0) continue;
          sections.push(h('section', { key: 'group-' + g.key, className: 'hw-section' },
            h('div', { className: 'hw-section-head' },
              h('div', null,
                h('h2', { className: 'hw-section-title' }, g.title),
                g.caption ? h('p', { className: 'hw-section-caption' }, g.caption) : null,
              ),
            ),
            h('div', { className: 'hw-grid' }, list.map(card => renderCard(card, g.key + '-'))),
          ));
        }
        if (firstScreen.length === 0 && cards.length === 0) {
          sections.push(h('div', { key: 'empty-layout', className: 'hw-card hw-col-12' }, h('div', { className: 'hw-nodata' }, '当前布局没有卡片。可以点「恢复默认布局」，或在右侧让 AI 添加卡片。')));
        }
        body = h('div', { className: 'hw-body' }, sections);
      }

      const footer = state.hasData ? h('div', { className: 'hw-footer' },
        h('p', null, `数据来源：${meta.sourceFile || 'Apple 健康导出'} · 解析 ${meta.recordCount?.toLocaleString('zh-CN')} 条 · 导入于 ${fmtRelative(meta.importedAt)} · 本机存储 ${state.storePath || ''}`),
        h('p', null, (meta.notes || []).join(' ')),
        h('p', null, '这只是对消费级设备记录的趋势观察，不构成医疗诊断或治疗建议；未标记异常不等于没有健康问题。'),
      ) : null;

      const chatPanel = h('aside', { className: 'hw-chat', 'aria-label': 'AI 助手' },
        h('div', { className: 'hw-chat-top' },
          h('div', null,
            h('div', { className: 'hw-kicker' }, 'DSH conversation'),
            h('div', { className: 'hw-chat-title' }, 'AI 助手'),
          ),
          chatId && chatApi?.openMain
            ? h('button', { className: 'hw-btn hw-btn-quiet', onClick: () => chatApi.openMain(chatId), title: '在主对话区打开这个会话' }, '打开会话')
            : null,
        ),
        h('p', { className: 'hw-chat-sub' }, '健康工作台自己的独立 DSH 会话。会话目录跟随设置里的健康数据目录；仍可切换模型、添加附件、调整权限。'),
        h('div', { className: 'hw-chat-native' },
          chatRef && SessionProvider && renderSlot
            ? h(SessionProvider, { session: chatRef }, renderSlot('health-workbench.conversation', {}))
            : chatErr
              ? h('div', { className: 'hw-chat-fallback', role: 'alert' },
                h('span', null, 'AI 对话准备失败：' + chatErr),
                h('button', { className: 'hw-btn', type: 'button', onClick: () => setChatReload(v => v + 1) }, '重试'))
              : h('div', { className: 'hw-chat-fallback' }, h('span', { className: 'hw-spinner' }), '正在准备 DSH 对话…'),
        ),
      );

      return page([
        h('div', { key: 'shell', className: 'hw-shell' },
          h('main', { key: 'main', className: 'hw-main' },
            header,
            strip,
            loadErr ? h('div', { key: 'loaderr', className: 'hw-notice error', role: 'alert' }, '刷新数据失败：' + loadErr) : null,
            notice ? h('div', { key: 'notice', className: 'hw-notice ' + (notice.tone === 'warn' ? 'warn' : notice.tone === 'error' ? 'error' : ''), role: 'status' }, notice.text) : null,
            body,
            footer,
          ),
          chatPanel,
        ),
        importOpen ? h(ImportModal, { key: 'import', onClose: () => setImportOpen(false), onImported }) : null,
        settingsOpen ? h(SettingsModal, { key: 'settings', onClose: () => setSettingsOpen(false), onChanged: onSettingsChanged }) : null,
      ]);
    }

    /* ------------------------------------------------------------ */
    /* module registration                                           */
    /* ------------------------------------------------------------ */
    return {
      inject: ['slots', 'sessions', 'uiWorkspace', 'workspaces'],
      apply(ctx) {
        const chatApi = {
          storageKey: 'dsh.health-workbench.chatSession.v1',
          async ensureSession(savedId, workspacePath) {
            await ctx.sessions.refresh().catch(() => {});
            const listWorkspaces = () => ctx.workspaces.list.getSnapshot()?.items || [];
            let workspace = workspacePath ? listWorkspaces().find(w => w.path === workspacePath) : undefined;
            if (!workspace && workspacePath) {
              try {
                workspace = await ctx.workspaces.create({ path: workspacePath });
              } catch (error) {
                workspace = listWorkspaces().find(w => w.path === workspacePath);
                if (!workspace) throw error;
              }
            }
            if (!workspace) throw new Error('无法准备健康工作台的独立对话工作区');
            if (savedId) {
              const row = ctx.sessions.list.getSnapshot()?.byId?.[savedId];
              const inWorkspace = Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(savedId);
              if (row && inWorkspace) return savedId;
            }
            return await ctx.sessions.create({ workspaceId: workspace.workspaceId });
          },
          retain(id) {
            return ctx.sessions.retain(id, { source: 'healthWorkbench', facets: { conversation: true } });
          },
          openMain(id) { ctx.uiWorkspace.openSession(id); },
        };
        const chatInjected = {
          openWorkspace: (workspaceId, adopt) => ctx.uiWorkspace.openWorkspace(workspaceId, adopt),
        };
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID,
          children: { 'health-workbench.conversation': { kind: 'single', scope: 'session', inject: chatInjected } },
          inject: () => ({ chatApi }),
        }, HealthPage));
        ctx.slots.inject('health-workbench.conversation', () => ctx.slots.register({
          name: 'health-workbench.conversation',
        }, HealthConversationHost));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 25, label: '健康',
        }, SidebarHealthIcon));
      },
    };
  },
});
