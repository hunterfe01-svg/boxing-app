'use strict';

/* ---------- Drill catalog ---------- */
const DRILL_GROUPS = [
  { name: 'Bag work', items: ['Heavy bag', 'Double-end bag', 'Slip bag', 'Uppercut bag', 'Speed bag'] },
  { name: 'Movement', items: ['Shadowboxing', 'Footwork drills', 'Slips & head movement'] },
  { name: 'Partner', items: ['Mitts with coach', 'Sparring'] },
  { name: 'Conditioning', items: ['Jump rope', 'Air bike', 'Weights'] },
];
const ALL_DRILLS = DRILL_GROUPS.flatMap(g => g.items);
const LOCATION_LABEL = { Home: 'Home gym', Gym: 'Gym', Coach: 'Coach' };

/* ---------- Storage (local now; sync layer plugs in here later) ---------- */
const KEY = 'corner.sessions.v1';
const TIMER_KEY = 'corner.timer.v1';
const store = {
  all() {
    try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
  },
  saveAll(list) { localStorage.setItem(KEY, JSON.stringify(list)); },
  upsert(s) {
    const list = store.all();
    const i = list.findIndex(x => x.id === s.id);
    if (i >= 0) list[i] = s; else list.push(s);
    store.saveAll(list);
  },
  remove(id) { store.saveAll(store.all().filter(x => x.id !== id)); },
};

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtClock = sec => { sec = Math.max(0, Math.ceil(sec)); return `${Math.floor(sec / 60)}:${pad(sec % 60)}`; };
const fmtMin = m => m >= 60 ? `${Math.floor(m / 60)}h ${Math.round(m % 60)}m` : `${Math.round(m)}m`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const weekStart = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._h);
  toast._h = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- Tabs ---------- */
function showTab(name) {
  $$('.view').forEach(v => v.classList.toggle('hidden', v.dataset.view !== name));
  $$('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'history') renderHistory();
  if (name === 'progress') renderProgress();
  window.scrollTo(0, 0);
}
$$('.tabbar button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.tab === 'log' && !$('#f-id').value && !formDirty) resetForm();
  showTab(b.dataset.tab);
}));

/* ---------- Sound ---------- */
let audioCtx;
function beep(freq = 880, dur = 0.15, when = 0, vol = 0.5) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime + when;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  } catch { /* no audio */ }
}
const bell = { start: () => { beep(1046, .25, 0); beep(1046, .25, .3); beep(1046, .4, .6); vibrate([200, 100, 200, 100, 300]); },
  end: () => { beep(659, .35, 0); beep(523, .6, .4); vibrate([400, 150, 400]); },
  warn: () => { beep(1318, .08, 0, .35); beep(1318, .08, .15, .35); vibrate(100); },
  tick: () => beep(1568, .05, 0, .25),
  done: () => { [0, .3, .6, .9, 1.2].forEach(w => beep(1046, .2, w)); vibrate([300, 100, 300, 100, 600]); } };
function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch { } }

/* ---------- Timer ---------- */
const WORK_OPTS = [60, 90, 120, 150, 180, 240, 300];
const REST_OPTS = [15, 30, 45, 60, 90, 120];
const PREP = 10;
const timer = { phase: 'idle', round: 0, endsAt: 0, remaining: 0, paused: false, raf: 0, startedAt: null, completedRounds: 0, warned: false, lastTick: -1, wakeLock: null };

function fillTimerSelects() {
  $('#t-work').innerHTML = WORK_OPTS.map(s => `<option value="${s}">${fmtClock(s)}</option>`).join('');
  $('#t-rest').innerHTML = REST_OPTS.map(s => `<option value="${s}">${fmtClock(s)}</option>`).join('');
  $('#t-drill').innerHTML = DRILL_GROUPS.map(g => `<optgroup label="${g.name}">${g.items.map(i => `<option>${i}</option>`).join('')}</optgroup>`).join('');
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(TIMER_KEY)) || {}; } catch { }
  $('#t-rounds').value = saved.rounds || 6;
  $('#t-work').value = saved.work || 180;
  $('#t-rest').value = saved.rest || 60;
  $('#t-drill').value = saved.drill || 'Heavy bag';
  $('#t-warn').checked = saved.warn !== false;
}
function timerCfg() {
  return {
    rounds: Math.min(30, Math.max(1, parseInt($('#t-rounds').value, 10) || 1)),
    work: +$('#t-work').value, rest: +$('#t-rest').value,
    drill: $('#t-drill').value, warn: $('#t-warn').checked,
  };
}
function saveTimerCfg() { localStorage.setItem(TIMER_KEY, JSON.stringify(timerCfg())); renderTimer(); }
['#t-rounds', '#t-work', '#t-rest', '#t-drill', '#t-warn'].forEach(s => $(s).addEventListener('change', saveTimerCfg));
$$('.stepper button').forEach(b => b.addEventListener('click', () => {
  const inp = b.parentElement.querySelector('input');
  inp.value = Math.min(+inp.max, Math.max(+inp.min, (parseInt(inp.value, 10) || 0) + +b.dataset.step));
  saveTimerCfg();
}));

function enterPhase(phase, seconds, base) {
  timer.phase = phase;
  timer.remaining = seconds;
  timer.endsAt = (base ?? performance.now()) + seconds * 1000;
  timer.warned = false;
  timer.lastTick = -1;
  window.Music && Music.phase(phase);
}
function nextPhase(carry = false) {
  const c = timerCfg();
  const base = carry ? timer.endsAt : undefined; // keep exact timing if we fell behind (screen off etc.)
  if (timer.phase === 'prep') { timer.round = 1; enterPhase('work', c.work, base); bell.start(); }
  else if (timer.phase === 'work') {
    timer.completedRounds = timer.round;
    if (timer.round >= c.rounds) return finishTimer();
    enterPhase('rest', c.rest, base); bell.end();
  } else if (timer.phase === 'rest') { timer.round++; enterPhase('work', c.work, base); bell.start(); }
}
function loop() {
  if (timer.phase === 'idle' || timer.phase === 'done') { clearInterval(timer.raf); return; }
  if (!timer.paused) {
    timer.remaining = (timer.endsAt - performance.now()) / 1000;
    const c = timerCfg();
    const secs = Math.ceil(timer.remaining);
    if (timer.phase === 'work' && c.warn && !timer.warned && timer.remaining <= 10 && c.work > 20) { timer.warned = true; bell.warn(); }
    if ((timer.phase === 'rest' || timer.phase === 'prep') && secs <= 3 && secs > 0 && secs !== timer.lastTick) { timer.lastTick = secs; bell.tick(); }
    while (['prep', 'work', 'rest'].includes(timer.phase) && timer.endsAt - performance.now() <= 0) nextPhase(true);
    if (timer.phase !== 'done') timer.remaining = (timer.endsAt - performance.now()) / 1000;
  }
  renderTimer();
}
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) timer.wakeLock = await navigator.wakeLock.request('screen');
    else if (!on && timer.wakeLock) { await timer.wakeLock.release(); timer.wakeLock = null; }
  } catch { }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ['prep', 'work', 'rest'].includes(timer.phase) && !timer.paused) keepAwake(true);
});

function startPause() {
  if (timer.phase === 'idle' || timer.phase === 'done') {
    beep(1, .01, 0, .001); // unlock audio on tap
    $('#timer-done').classList.add('hidden');
    timer.startedAt = new Date();
    timer.completedRounds = 0;
    timer.round = 0;
    timer.paused = false;
    enterPhase('prep', PREP);
    document.body.classList.add('running');
    keepAwake(true);
    clearInterval(timer.raf);
    timer.raf = setInterval(loop, 100);
    loop();
    return;
  }
  timer.paused = !timer.paused;
  window.Music && Music.pause(timer.paused, timer.phase);
  if (timer.paused) { timer.remaining = (timer.endsAt - performance.now()) / 1000; keepAwake(false); }
  else { timer.endsAt = performance.now() + timer.remaining * 1000; keepAwake(true); }
  renderTimer();
}
function resetTimer() {
  clearInterval(timer.raf);
  window.Music && Music.end();
  Object.assign(timer, { phase: 'idle', round: 0, paused: false, completedRounds: 0 });
  document.body.classList.remove('running');
  $('#timer-done').classList.add('hidden');
  keepAwake(false);
  renderTimer();
}
function skipPhase() {
  if (['prep', 'work', 'rest'].includes(timer.phase)) {
    if (timer.paused) { timer.paused = false; }
    nextPhase();
    renderTimer();
  }
}
function finishTimer() {
  clearInterval(timer.raf);
  timer.phase = 'done';
  window.Music && Music.end();
  document.body.classList.remove('running');
  keepAwake(false);
  bell.done();
  const c = timerCfg();
  const mins = Math.max(1, Math.round((Date.now() - timer.startedAt.getTime()) / 60000));
  $('#done-summary').textContent = `${timer.completedRounds} rounds of ${c.drill.toLowerCase()} done. ${mins} min.`;
  $('#timer-done').classList.remove('hidden');
  renderTimer();
}
function renderTimer() {
  const c = timerCfg();
  const face = $('#timer-face');
  face.dataset.phase = timer.phase;
  const labels = { idle: 'Ready', prep: 'Get ready', work: 'Fight', rest: 'Rest', done: 'Done' };
  $('#timer-phase').textContent = timer.paused ? 'Paused' : labels[timer.phase];
  let clock, round, frac = 0;
  if (timer.phase === 'idle') {
    clock = fmtClock(c.work);
    const total = c.rounds * c.work + (c.rounds - 1) * c.rest;
    round = `${c.rounds} rounds · ${fmtMin(total / 60)} total`;
  } else if (timer.phase === 'done') {
    clock = '0:00'; round = `${timer.completedRounds} of ${c.rounds} rounds`; frac = 1;
  } else {
    clock = fmtClock(timer.remaining);
    const len = timer.phase === 'work' ? c.work : timer.phase === 'rest' ? c.rest : PREP;
    frac = 1 - Math.max(0, timer.remaining) / len;
    round = timer.phase === 'prep' ? `Round 1 of ${c.rounds} up next`
      : timer.phase === 'rest' ? `Round ${timer.round + 1} of ${c.rounds} up next`
        : `Round ${timer.round} of ${c.rounds}`;
  }
  $('#timer-clock').textContent = clock;
  $('#timer-round').textContent = round;
  $('#timer-bar').style.width = `${(frac * 100).toFixed(1)}%`;
  face.classList.toggle('warn', timer.phase === 'work' && timer.remaining <= 10 && !timer.paused);
  const running = ['prep', 'work', 'rest'].includes(timer.phase);
  $('#timer-start').textContent = !running ? (timer.phase === 'done' ? 'Again' : 'Start') : timer.paused ? 'Resume' : 'Pause';
  $('#timer-skip').disabled = !running;
}
$('#timer-start').addEventListener('click', startPause);
$('#timer-reset').addEventListener('click', resetTimer);
$('#timer-skip').addEventListener('click', skipPhase);
$('#timer-log').addEventListener('click', () => {
  const c = timerCfg();
  const mins = Math.max(1, Math.round((Date.now() - timer.startedAt.getTime()) / 60000));
  resetForm({
    date: isoDate(timer.startedAt), start: `${pad(timer.startedAt.getHours())}:${pad(timer.startedAt.getMinutes())}`,
    minutes: mins, activities: [{ type: c.drill, rounds: timer.completedRounds, minutes: Math.round(timer.completedRounds * c.work / 60) }],
    location: c.drill === 'Mitts with coach' ? 'Coach' : undefined,
  });
  resetTimer();
  showTab('log');
});

/* ---------- Log form ---------- */
let formActs = new Map(); // type -> {rounds, minutes}
let formDirty = false;

function renderActivityPicker() {
  const extra = [...formActs.keys()].filter(t => !ALL_DRILLS.includes(t));
  const groups = extra.length ? [...DRILL_GROUPS, { name: 'Other', items: extra }] : DRILL_GROUPS;
  $('#f-activities').innerHTML = groups.map(g => `
    <div class="act-group"><h4>${esc(g.name)}</h4><div class="chips">
      ${g.items.map(i => `<button type="button" class="chip" data-act="${esc(i)}" aria-pressed="${formActs.has(i)}">${esc(i)}</button>`).join('')}
    </div></div>`).join('') +
    `<div class="act-details">${[...formActs.entries()].map(([t, v]) => `
      <div class="act-detail" data-act="${esc(t)}"><span>${esc(t)}</span>
        <input type="number" min="0" max="99" inputmode="numeric" placeholder="Rounds" aria-label="${esc(t)} rounds" data-k="rounds" value="${v.rounds ?? ''}">
        <input type="number" min="0" max="600" inputmode="numeric" placeholder="Min" aria-label="${esc(t)} minutes" data-k="minutes" value="${v.minutes ?? ''}">
      </div>`).join('')}</div>`;
}
$('#f-activities').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const t = chip.dataset.act;
  if (formActs.has(t)) formActs.delete(t); else formActs.set(t, {});
  formDirty = true;
  renderActivityPicker();
});
$('#f-activities').addEventListener('input', e => {
  const row = e.target.closest('.act-detail');
  if (!row) return;
  const v = formActs.get(row.dataset.act);
  const n = e.target.value === '' ? undefined : Math.max(0, parseInt(e.target.value, 10) || 0);
  v[e.target.dataset.k] = n;
  formDirty = true;
});
$('#log-form').addEventListener('input', () => { formDirty = true; });
$('#f-rpe').addEventListener('input', e => { $('#f-rpe-label').textContent = `${e.target.value} / 10`; });

function resetForm(s = {}) {
  const now = new Date();
  $('#f-id').value = s.id || '';
  $('#f-date').value = s.date || isoDate(now);
  $('#f-start').value = s.start || `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  $('#f-minutes').value = s.minutes || '';
  const loc = s.location || 'Home';
  $$('#f-location input').forEach(r => { r.checked = r.value === loc; });
  formActs = new Map((s.activities || []).map(a => [a.type, { rounds: a.rounds || undefined, minutes: a.minutes || undefined }]));
  $('#f-rpe').value = s.rpe || 6;
  $('#f-rpe-label').textContent = `${$('#f-rpe').value} / 10`;
  $('#f-notes').value = s.notes || '';
  $('#log-title').textContent = s.id ? 'Edit session' : 'Log a session';
  $('#f-cancel').textContent = s.id ? 'Cancel' : 'Clear';
  formDirty = false;
  renderActivityPicker();
}
$('#f-cancel').addEventListener('click', () => {
  const wasEdit = !!$('#f-id').value;
  resetForm();
  if (wasEdit) showTab('history');
});
$('#log-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!formActs.size) { toast('Pick at least one drill'); return; }
  const id = $('#f-id').value || uid();
  const existing = store.all().find(x => x.id === id);
  const session = {
    id,
    date: $('#f-date').value,
    start: $('#f-start').value || '',
    minutes: Math.max(1, parseInt($('#f-minutes').value, 10) || 1),
    location: $('#f-location input:checked').value,
    activities: [...formActs.entries()].map(([type, v]) => ({ type, ...(v.rounds ? { rounds: v.rounds } : {}), ...(v.minutes ? { minutes: v.minutes } : {}) })),
    rpe: +$('#f-rpe').value,
    notes: $('#f-notes').value.trim(),
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  store.upsert(session);
  toast(existing ? 'Session updated' : 'Session saved');
  resetForm();
  showTab('history');
});

/* ---------- History ---------- */
function sortedSessions() {
  return store.all().sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
}
function renderHistory() {
  const filter = $('#h-filter').value;
  const list = sortedSessions().filter(s => !filter || s.location === filter);
  if (!list.length) {
    $('#history-list').innerHTML = `<div class="empty">${filter ? 'No sessions here yet.' : 'No sessions yet. Use the timer or tap Log to add your first one.'}</div>`;
    return;
  }
  let lastMonth = '';
  $('#history-list').innerHTML = list.map(s => {
    const d = parseDate(s.date);
    const month = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const head = month !== lastMonth ? `<div class="month">${month}</div>` : '';
    lastMonth = month;
    const time = s.start ? ` · ${fmtTime(s.start)}` : '';
    return `${head}<article class="entry">
      <div class="entry-top">
        <div class="entry-date">${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}<span class="muted">${time}</span></div>
        <div class="entry-meta">${fmtMin(s.minutes)} · ${LOCATION_LABEL[s.location] || esc(s.location)} · RPE ${s.rpe}</div>
      </div>
      <div class="entry-acts">${s.activities.map(a => `<span class="tag">${esc(a.type)}${a.rounds ? ` ×${a.rounds}` : ''}${a.minutes ? ` · ${a.minutes}m` : ''}</span>`).join('')}</div>
      ${s.notes ? `<p class="entry-notes">${esc(s.notes)}</p>` : ''}
      <div class="entry-actions">
        <button class="btn small" data-edit="${s.id}">Edit</button>
        <button class="btn small ghost danger" data-del="${s.id}">Delete</button>
      </div>
    </article>`;
  }).join('');
}
function fmtTime(hm) {
  const [h, m] = hm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
$('#h-filter').addEventListener('change', renderHistory);
$('#history-list').addEventListener('click', e => {
  const ed = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');
  if (ed) {
    const s = store.all().find(x => x.id === ed.dataset.edit);
    if (s) { resetForm(s); showTab('log'); }
  } else if (del) {
    if (del.dataset.confirm) {
      store.remove(del.dataset.del);
      renderHistory();
      toast('Session deleted');
    } else {
      del.dataset.confirm = '1';
      del.textContent = 'Tap again to delete';
      setTimeout(() => { if (del.isConnected) { delete del.dataset.confirm; del.textContent = 'Delete'; } }, 3000);
    }
  }
});

/* ---------- Progress ---------- */
function drillMinutes(s) {
  // Per-drill minutes: use what was entered; split leftover session time evenly across drills without minutes.
  const known = s.activities.reduce((t, a) => t + (a.minutes || 0), 0);
  const unknown = s.activities.filter(a => !a.minutes);
  const share = unknown.length ? Math.max(0, s.minutes - known) / unknown.length : 0;
  return s.activities.map(a => [a.type, a.minutes || share]);
}
function dayStreak(sessions) {
  const days = new Set(sessions.map(s => s.date));
  let d = new Date();
  if (!days.has(isoDate(d))) d = addDays(d, -1); // today not trained yet doesn't break streak
  let n = 0;
  while (days.has(isoDate(d))) { n++; d = addDays(d, -1); }
  return n;
}
function weekStreak(sessions, minPerWeek = 3) {
  const counts = {};
  sessions.forEach(s => { const k = isoDate(weekStart(parseDate(s.date))); counts[k] = (counts[k] || 0) + 1; });
  let w = weekStart(new Date());
  if ((counts[isoDate(w)] || 0) < minPerWeek) w = addDays(w, -7); // current week still in progress
  let n = 0;
  while ((counts[isoDate(w)] || 0) >= minPerWeek) { n++; w = addDays(w, -7); }
  return n;
}
function renderProgress() {
  const all = store.all();
  const now = new Date();
  const thisWeek = weekStart(now), lastWeek = addDays(thisWeek, -7);
  const inRange = (s, from, to) => { const d = parseDate(s.date); return d >= from && d < to; };
  const tw = all.filter(s => inRange(s, thisWeek, addDays(thisWeek, 7)));
  const lw = all.filter(s => inRange(s, lastWeek, thisWeek));
  const sum = (arr, f) => arr.reduce((t, x) => t + f(x), 0);
  const twMin = sum(tw, s => s.minutes), lwMin = sum(lw, s => s.minutes);
  const rounds30 = sum(all.filter(s => parseDate(s.date) >= addDays(now, -30)), s => sum(s.activities, a => a.rounds || 0));
  const avgRpe = tw.length ? (sum(tw, s => s.rpe) / tw.length).toFixed(1) : '–';
  const diff = twMin - lwMin;
  const cmp = !lw.length && !tw.length ? '' : diff >= 0 ? `<div class="stat-sub up">+${fmtMin(diff)} vs last week</div>` : `<div class="stat-sub down">${fmtMin(-diff)} behind last week</div>`;

  $('#stats').innerHTML = `
    <div class="stat"><div class="stat-value">${tw.length}</div><div class="stat-label">Sessions this week</div><div class="stat-sub">${lw.length} last week</div></div>
    <div class="stat"><div class="stat-value">${fmtMin(twMin)}</div><div class="stat-label">Training time this week</div>${cmp}</div>
    <div class="stat"><div class="stat-value">${weekStreak(all)}</div><div class="stat-label">Weeks in a row with 3+ sessions</div><div class="stat-sub">${dayStreak(all)}-day streak</div></div>
    <div class="stat"><div class="stat-value">${rounds30}</div><div class="stat-label">Rounds, last 30 days</div><div class="stat-sub">Avg effort this week: ${avgRpe}</div></div>`;

  // Weekly minutes, last 12 weeks
  const weeks = [];
  for (let i = 11; i >= 0; i--) {
    const ws = addDays(thisWeek, -7 * i);
    weeks.push({ ws, min: sum(all.filter(s => inRange(s, ws, addDays(ws, 7))), s => s.minutes) });
  }
  $('#chart-weeks').innerHTML = weekChart(weeks);

  // Time by drill
  const range = +$('#p-range').value;
  const from = range ? addDays(now, -range) : new Date(0);
  const byDrill = {};
  all.filter(s => parseDate(s.date) >= from).forEach(s => drillMinutes(s).forEach(([t, m]) => { byDrill[t] = (byDrill[t] || 0) + m; }));
  $('#chart-drills').innerHTML = hbars(Object.entries(byDrill), fmtMin) || '<div class="empty">Log a few sessions to see this.</div>';

  // Places
  const byPlace = {};
  all.forEach(s => { const k = LOCATION_LABEL[s.location] || s.location; byPlace[k] = (byPlace[k] || 0) + 1; });
  $('#chart-places').innerHTML = hbars(Object.entries(byPlace), n => `${n} session${n === 1 ? '' : 's'}`) || '<div class="empty">No sessions yet.</div>';
}
function hbars(entries, fmt) {
  entries = entries.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return '';
  const max = entries[0][1];
  return entries.map(([k, v]) => `<div class="hbar-row"><span>${esc(k)}</span><span class="hbar-val">${fmt(v)}</span>
    <div class="hbar-track"><div class="hbar-fill" style="width:${(v / max * 100).toFixed(1)}%"></div></div></div>`).join('');
}
function weekChart(weeks) {
  const W = 320, H = 150, padL = 28, padB = 20, padT = 14;
  const max = Math.max(60, ...weeks.map(w => w.min));
  const niceMax = Math.ceil(max / 60) * 60;
  const bw = (W - padL) / weeks.length;
  const y = v => padT + (H - padT - padB) * (1 - v / niceMax);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Minutes trained per week for the last 12 weeks">`;
  const step = niceMax <= 240 ? 60 : niceMax <= 600 ? 120 : 300;
  for (let v = 0; v <= niceMax; v += step) {
    svg += `<line x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#dfe2e5" stroke-width="1"/>`;
    svg += `<text x="${padL - 4}" y="${y(v) + 3}" text-anchor="end">${v / 60}h</text>`;
  }
  weeks.forEach((w, i) => {
    const x = padL + i * bw + bw * 0.18, bwi = bw * 0.64;
    const isNow = i === weeks.length - 1;
    if (w.min > 0) svg += `<rect x="${x}" y="${y(w.min)}" width="${bwi}" height="${y(0) - y(w.min)}" rx="3" fill="${isNow ? '#d7262e' : '#f0a3a6'}"><title>Week of ${w.ws.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${fmtMin(w.min)}</title></rect>`;
    if (i % 2 === 1 || isNow) svg += `<text x="${x + bwi / 2}" y="${H - 5}" text-anchor="middle">${isNow ? 'now' : `${w.ws.getMonth() + 1}/${w.ws.getDate()}`}</text>`;
  });
  return svg + '</svg>';
}
$('#p-range').addEventListener('change', renderProgress);

/* ---------- Backup ---------- */
$('#settings-btn').addEventListener('click', () => {
  const n = store.all().length;
  $('#data-count').textContent = `${n} session${n === 1 ? '' : 's'} saved on this device.`;
  $('#settings-dialog').showModal();
});
$('#export-btn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ app: 'corner', version: 1, exportedAt: new Date().toISOString(), sessions: store.all() }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `corner-backup-${isoDate(new Date())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('#import-file').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.sessions;
    if (!Array.isArray(incoming)) throw new Error('bad file');
    const map = new Map(store.all().map(s => [s.id, s]));
    let added = 0;
    incoming.forEach(s => {
      if (!s || !s.id || !s.date || !Array.isArray(s.activities)) return;
      const cur = map.get(s.id);
      if (!cur || (s.updatedAt || '') > (cur.updatedAt || '')) { map.set(s.id, s); added++; }
    });
    store.saveAll([...map.values()]);
    toast(`Restored ${added} session${added === 1 ? '' : 's'}`);
    $('#settings-dialog').close();
    renderHistory(); renderProgress();
  } catch {
    toast('That file is not a Corner backup');
  }
  e.target.value = '';
});

/* ---------- Boot ---------- */
fillTimerSelects();
renderTimer();
resetForm();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { });
}
