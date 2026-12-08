'use strict';
/* ---------- Training programs ----------
   A program runs for N weeks. Each program has training days (weekday + workout).
   A workout is an ordered list of blocks: { drillId, rounds, work, rest } taken from DRILLS (drills.js).
   Progression ('standard') repeats a 4-week wave: base, +1 round, +1 round and shorter rest, easy week.
   Every new 4-week wave starts one round higher than the last.
   User programs live in localStorage under PROGRAM_KEY (the sync layer can plug into programStore later).
   Uses globals from app.js ($, $$, esc, uid, isoDate, parseDate, fmtClock, fmtMin, toast, showTab, beep, bell,
   vibrate, resetForm, timer) and window.CornerDrills from drills-ui.js. */
{
  const PROGRAM_KEY = 'corner.programs.v1';
  const WEEKDAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const WEEKDAYS_LONG = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const PLACE = { Home: 'Home gym', Gym: 'Gym', Coach: 'Coach' };
  const SWITCH_SECS = 30; // time between drills to change equipment
  const PREP_SECS = 10;
  const drillById = id => DRILLS.find(d => d.id === id);

  /* ----- Ready-made programs (copied into the user's list when started) ----- */
  const b = (drillId, rounds, work, rest) => ({ drillId, rounds, work, rest });
  const TEMPLATES = [
    {
      key: 'foundations', name: 'Foundations', weeks: 8, level: 'Beginner',
      description: 'Four days a week: two home bag days, one gym day for speed and engine, and Saturday with your coach. Builds clean basics, defense and conditioning.',
      days: [
        { weekday: 1, name: 'Bag fundamentals', location: 'Home', blocks: [b('sh-warmup', 2, 180, 30), b('hbc-jab-variations', 2, 180, 60), b('hbc-two-punch', 3, 180, 60), b('hbc-three-punch', 2, 180, 60), b('sb-slip-basic', 2, 120, 60), b('co-core-circuit', 3, 60, 30)] },
        { weekday: 3, name: 'Speed and engine', location: 'Gym', blocks: [b('jr-boxer-skip', 3, 180, 60), b('spb-alternating', 3, 120, 60), b('hbc-step-in-combos', 3, 180, 60), b('hbc-body-attack', 2, 180, 60), b('co-bike-sprints', 8, 20, 40)] },
        { weekday: 5, name: 'Defense and movement', location: 'Home', blocks: [b('sh-warmup', 1, 180, 30), b('fw-pivots', 2, 120, 30), b('sb-roll', 2, 120, 60), b('deb-jab-rhythm', 2, 120, 60), b('deb-1-2-rebound', 3, 120, 60), b('hbc-block-counter', 2, 180, 60), b('st-neck-shoulder', 2, 60, 30)] },
        { weekday: 6, name: 'Coach day', location: 'Coach', blocks: [b('sh-warmup', 2, 180, 30), b('cm-mitts-combos', 4, 180, 60), b('cm-weekly-review', 1, 600, 0)] },
      ],
    },
    {
      key: 'fight-shape', name: 'Fight Shape', weeks: 8, level: 'Intermediate',
      description: 'Five days a week with more volume: power and pressure, a gym engine day, defense and counters, a volume day, and Saturday with your coach.',
      days: [
        { weekday: 1, name: 'Power and pressure', location: 'Home', blocks: [b('sh-opponent', 2, 180, 60), b('hbc-four-punch', 3, 180, 60), b('hbc-power-finish', 3, 120, 60), b('ub-hook-uppercut', 3, 180, 60), b('sb-slip-counter', 3, 120, 60), b('co-core-circuit', 3, 60, 30)] },
        { weekday: 2, name: 'Gym engine', location: 'Gym', blocks: [b('jr-intervals', 3, 180, 60), b('spb-endurance', 3, 180, 60), b('hbc-speed-combos', 3, 120, 60), b('co-bike-sprints', 10, 20, 40), b('st-lower', 4, 60, 90)] },
        { weekday: 4, name: 'Defense and counters', location: 'Home', blocks: [b('fw-circle', 2, 180, 60), b('sb-roll-counter', 3, 120, 60), b('deb-slip-counter', 3, 120, 60), b('hbc-slip-combos', 3, 180, 60), b('hbc-pull-counters', 2, 180, 60), b('st-rotation', 3, 45, 60)] },
        { weekday: 5, name: 'Volume day', location: 'Gym', blocks: [b('jr-alt-feet', 3, 180, 60), b('hb-volume', 2, 180, 60), b('hbc-head-body-head', 3, 180, 60), b('hb-burnout-intervals', 2, 180, 60), b('st-upper', 4, 60, 90)] },
        { weekday: 6, name: 'Coach day', location: 'Coach', blocks: [b('sh-warmup', 2, 180, 30), b('cm-mitts-defense', 4, 180, 60), b('cm-weekly-review', 1, 600, 0)] },
      ],
    },
    {
      key: 'home-bag', name: 'Home bag block', weeks: 6, level: 'Beginner',
      description: 'Three home-gym days a week using your heavy, double-end, slip and uppercut bags. Good for weeks you can\'t get to the gym.',
      days: [
        { weekday: 1, name: 'Combos and uppercuts', location: 'Home', blocks: [b('sh-warmup', 2, 180, 30), b('hbc-three-punch', 3, 180, 60), b('hbc-lead-hand-doubles', 3, 180, 60), b('ub-uppercut-mechanics', 2, 120, 60), b('sb-slip-basic', 2, 120, 60)] },
        { weekday: 3, name: 'Timing and footwork', location: 'Home', blocks: [b('fw-box-step', 2, 120, 30), b('deb-combos', 3, 180, 60), b('deb-footwork', 2, 180, 60), b('hbc-exit-combos', 3, 180, 60), b('co-sprawl-shadow', 3, 120, 60)] },
        { weekday: 5, name: 'Defense and grit', location: 'Home', blocks: [b('sh-defense-only', 2, 180, 60), b('hbc-ladder', 3, 180, 60), b('hb-in-and-out', 3, 180, 60), b('co-burpee-bag', 2, 180, 60), b('st-neck-shoulder', 2, 60, 30)] },
      ],
    },
  ];

  /* ----- Storage ----- */
  const programStore = {
    load() {
      try { const v = JSON.parse(localStorage.getItem(PROGRAM_KEY)); if (v && Array.isArray(v.programs)) return v; } catch { }
      return { programs: [], activeId: null };
    },
    save(state) { localStorage.setItem(PROGRAM_KEY, JSON.stringify(state)); },
  };
  let state = programStore.load();
  const save = () => programStore.save(state);
  const getProgram = id => state.programs.find(p => p.id === id);
  const active = () => getProgram(state.activeId);

  /* ----- Dates and weeks ----- */
  const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const mondayOf = d => weekStart(d);
  const weekdayNum = d => ((d.getDay() + 6) % 7) + 1; // Mon=1 … Sun=7
  function weekOf(p, d = today()) {
    const diff = Math.floor((mondayOf(d) - parseDate(p.startDate)) / (7 * 864e5));
    return diff + 1; // can be <1 (not started) or >weeks (finished)
  }
  const doneKey = (week, dayId) => `w${week}-${dayId}`;

  /* ----- Progression ----- */
  const PHASES = [
    { name: 'Base week', note: 'Starting numbers.' },
    { name: 'Build week', note: 'One more round on each drill.' },
    { name: 'Push week', note: 'One more round and 15 seconds less rest.' },
    { name: 'Easy week', note: 'One round less so you recover.' },
  ];
  const phaseOf = (p, week) => p.progression === 'none' ? null : PHASES[(week - 1) % 4];
  function blockForWeek(p, blk, week) {
    const out = { ...blk };
    if (p.progression === 'none' || week < 1) return out;
    const steady = blk.rounds <= 1 || blk.work > 300; // long single efforts stay as written
    if (steady) return out;
    const c = (week - 1) % 4, wave = Math.floor((week - 1) / 4);
    const step = blk.work <= 60 ? 2 : 1; // short intervals (sprints, sets) move in bigger steps
    let r = blk.rounds + wave * step;
    if (c === 1) r += step;
    if (c === 2) { r += step; if (out.rest >= 45) out.rest -= 15; }
    if (c === 3) r = Math.max(1, r - step);
    out.rounds = r;
    return out;
  }
  const blockSecs = k => k.rounds * k.work + Math.max(0, k.rounds - 1) * k.rest;
  const workoutSecs = blocks => blocks.reduce((t, k) => t + blockSecs(k), 0) + Math.max(0, blocks.length - 1) * SWITCH_SECS + PREP_SECS;
  const fmtLen = s => s >= 60 ? (s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s / 60} min`) : `${s}s`;
  const rxText = k => k.rounds > 1 ? `${k.rounds} × ${fmtLen(k.work)}${k.rest ? ` · ${fmtLen(k.rest)} rest` : ''}` : fmtLen(k.work);

  /* ----- Starting and copying programs ----- */
  function startTemplate(t) {
    const p = {
      id: uid(), name: t.name, description: t.description, level: t.level, weeks: t.weeks, progression: 'standard',
      startDate: isoDate(mondayOf(today())), completed: {}, template: t.key,
      days: t.days.map(d => ({ ...d, id: uid(), blocks: d.blocks.map(x => ({ ...x })) })),
    };
    state.programs.push(p); state.activeId = p.id; save();
    return p;
  }
  function newProgram() {
    const p = { id: uid(), name: 'My program', description: '', weeks: 8, progression: 'standard', startDate: isoDate(mondayOf(today())), completed: {},
      days: [{ id: uid(), weekday: 1, name: 'Day 1', location: 'Home', blocks: [] }] };
    state.programs.push(p); if (!state.activeId) state.activeId = p.id; save();
    return p;
  }

  /* ----- Train tab: sub-views ----- */
  let pane = 'today';
  let editingId = null;
  function setPane(name) {
    pane = name;
    $$('#train-switch input').forEach(r => { r.checked = r.value === name; });
    $('#train-today').classList.toggle('hidden', name !== 'today');
    $('#train-programs').classList.toggle('hidden', name !== 'programs');
    $('#train-drills').classList.toggle('hidden', name !== 'drills');
    if (name === 'today') renderToday();
    if (name === 'programs') renderPrograms();
    if (name === 'drills') window.CornerDrills && window.CornerDrills.render();
  }
  $('#train-switch').addEventListener('change', e => { if (e.target.name === 'train') { if (e.target.value !== 'drills') endPick(); setPane(e.target.value); } });
  $$('.tabbar button[data-tab=drills]').forEach(btn => btn.addEventListener('click', () => setPane(pane)));

  /* ----- Today ----- */
  function workoutCard(p, day, week, { primary = false } = {}) {
    const blocks = day.blocks.map(k => blockForWeek(p, k, week));
    const done = p.completed[doneKey(week, day.id)];
    return `<div class="card workout${primary ? ' primary-workout' : ''}">
      <div class="workout-head">
        <div><div class="workout-day">${WEEKDAYS_LONG[day.weekday]} · ${esc(PLACE[day.location] || day.location)}</div>
        <h3 class="workout-name">${esc(day.name)}</h3></div>
        <div class="workout-len">${done ? '<span class="done-mark">Done</span>' : `${Math.round(workoutSecs(blocks) / 60)} min`}</div>
      </div>
      <ol class="block-list">${blocks.map(k => { const d = drillById(k.drillId); return `<li><span>${esc(d ? d.name : k.drillId)}</span><span class="rx">${rxText(k)}</span></li>`; }).join('')}</ol>
      ${blocks.length ? `<button type="button" class="btn ${primary && !done ? 'primary' : ''} wide" data-start="${esc(day.id)}" data-week="${week}">${done ? 'Do it again' : 'Start workout'}</button>` : '<p class="hint">No drills yet. Add some in Programs.</p>'}
    </div>`;
  }
  function renderToday() {
    const el = $('#train-today');
    const p = active();
    if (!p) {
      el.innerHTML = `<div class="card"><h2>Pick a program</h2><p class="hint">Each program runs for several weeks and gets a little harder each week, with an easy week every fourth week. You can change any of it.</p></div>
        ${TEMPLATES.map(templateCard).join('')}
        <button type="button" class="btn wide" data-new>Build my own from scratch</button>`;
      return;
    }
    const wk = weekOf(p);
    const days = [...p.days].sort((a, b) => a.weekday - b.weekday);
    const total = p.weeks * p.days.length;
    const doneCount = Object.keys(p.completed).length;
    let body;
    if (wk < 1) {
      body = `<div class="card"><p>Starts on ${parseDate(p.startDate).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}.</p></div>${days[0] ? workoutCard(p, days[0], 1, { primary: true }) : ''}`;
    } else if (wk > p.weeks) {
      body = `<div class="card"><h3>Program complete</h3><p>You finished ${doneCount} of ${total} workouts. Start it again for another round, or pick a new program.</p>
        <button type="button" class="btn primary wide" data-restart="${esc(p.id)}">Start again from week 1</button></div>`;
    } else {
      const wd = weekdayNum(today());
      const todays = days.filter(d => d.weekday === wd);
      const next = days.find(d => d.weekday > wd && !p.completed[doneKey(wk, d.id)]);
      const missed = days.filter(d => d.weekday < wd && !p.completed[doneKey(wk, d.id)]);
      const phase = phaseOf(p, wk);
      body = `
        ${phase ? `<p class="hint phase-note"><strong>${phase.name}.</strong> ${phase.note}</p>` : ''}
        ${todays.length ? todays.map(d => workoutCard(p, d, wk, { primary: true })).join('')
          : `<div class="card"><h3>Rest day</h3><p class="hint">${next ? `Next up: ${esc(next.name)} on ${WEEKDAYS_LONG[next.weekday]}.` : 'Nothing else scheduled this week.'}</p></div>`}
        ${missed.length ? `<div class="month">Not done yet this week</div>${missed.map(d => workoutCard(p, d, wk)).join('')}` : ''}
        ${next && todays.length ? `<div class="month">Coming up</div>${workoutCard(p, next, wk)}` : (!todays.length && next ? workoutCard(p, next, wk) : '')}`;
    }
    const w = Math.min(Math.max(wk, 1), p.weeks);
    el.innerHTML = `
      <div class="program-head">
        <div><div class="muted small">Your program</div><h2>${esc(p.name)}</h2></div>
        <div class="week-badge">Week ${w}<small> of ${p.weeks}</small></div>
      </div>
      <div class="week-strip">${[1, 2, 3, 4, 5, 6, 7].map(n => {
        const d = days.find(x => x.weekday === n);
        const isToday = n === weekdayNum(today()) && wk >= 1 && wk <= p.weeks;
        const done = d && p.completed[doneKey(w, d.id)];
        return `<div class="ws-day${d ? ' has' : ''}${done ? ' done' : ''}${isToday ? ' today' : ''}"><span>${WEEKDAYS[n][0]}</span><i></i></div>`;
      }).join('')}</div>
      <div class="prog-track"><div style="width:${total ? Math.round(doneCount / total * 100) : 0}%"></div></div>
      <p class="hint">${doneCount} of ${total} workouts done</p>
      ${body}`;
  }
  function templateCard(t) {
    const mins = Math.round(t.days.reduce((s, d) => s + workoutSecs(d.blocks), 0) / t.days.length / 60);
    return `<div class="card template">
      <div class="workout-head"><div><div class="workout-day">${t.weeks} weeks · ${t.days.length} days a week · ${t.level}</div><h3 class="workout-name">${esc(t.name)}</h3></div><div class="workout-len">~${mins} min</div></div>
      <p>${esc(t.description)}</p>
      <div class="tpl-days">${t.days.map(d => `<span class="tag">${WEEKDAYS[d.weekday]} · ${esc(d.name)}</span>`).join('')}</div>
      <button type="button" class="btn primary wide" data-template="${t.key}">Start this program</button>
    </div>`;
  }

  /* ----- Programs list + editor ----- */
  function renderPrograms() {
    const el = $('#train-programs');
    const p = editingId && getProgram(editingId);
    if (p) { el.innerHTML = editorHtml(p); return; }
    el.innerHTML = `
      <div class="history-head"><h2>Programs</h2></div>
      ${state.programs.length ? `<div class="month">Yours</div>${state.programs.map(x => {
        const wk = weekOf(x);
        const status = x.id === state.activeId ? (wk > x.weeks ? 'Active · finished' : wk < 1 ? 'Active · starts soon' : `Active · week ${wk} of ${x.weeks}`) : `${x.weeks} weeks · ${x.days.length} days a week`;
        return `<div class="card prog-row"><div><div class="workout-name">${esc(x.name)}</div><div class="muted small">${status}</div></div>
          <div class="row-btns">${x.id !== state.activeId ? `<button type="button" class="btn small" data-activate="${esc(x.id)}">Make active</button>` : ''}<button type="button" class="btn small" data-edit="${esc(x.id)}">Edit</button></div></div>`;
      }).join('')}` : ''}
      <div class="month">Ready-made</div>
      ${TEMPLATES.map(templateCard).join('')}
      <button type="button" class="btn wide" data-new>Build my own from scratch</button>`;
  }
  const opt = (vals, cur, label = v => v) => vals.map(v => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${label(v)}</option>`).join('');
  const WORK_CHOICES = [20, 30, 45, 60, 90, 120, 150, 180, 240, 300, 600, 900, 1200];
  const REST_CHOICES = [0, 15, 20, 30, 40, 45, 60, 90, 120];
  const withCur = (list, v) => list.includes(v) ? list : [...list, v].sort((a, b) => a - b);
  function editorHtml(p) {
    const days = [...p.days].sort((a, b) => a.weekday - b.weekday);
    return `
      <div class="history-head"><button type="button" class="btn small ghost" data-back>‹ Programs</button>${p.id === state.activeId ? '<span class="muted small">Active program</span>' : `<button type="button" class="btn small" data-activate="${esc(p.id)}">Make active</button>`}</div>
      <div class="card form">
        <div class="setting"><label for="pe-name">Program name</label><input id="pe-name" data-field="name" value="${esc(p.name)}"></div>
        <div class="setting-row pe-row">
          <div class="setting"><label for="pe-weeks">Weeks</label><select id="pe-weeks" data-field="weeks">${opt([4, 6, 8, 10, 12, 16], p.weeks)}</select></div>
          <div class="setting"><label for="pe-start">Starts (week of)</label><input type="date" id="pe-start" data-field="startDate" value="${esc(p.startDate)}"></div>
        </div>
        <div class="setting"><label for="pe-prog">Progression</label><select id="pe-prog" data-field="progression">${opt(['standard', 'none'], p.progression, v => v === 'standard' ? 'Builds each week' : 'Same every week')}</select>
          <p class="hint">${p.progression === 'none' ? 'Every week uses the numbers below.' : 'Week 2 adds a round to each drill, week 3 adds a round and cuts rest by 15 seconds, week 4 is an easy week. Each 4-week block starts a round higher.'}</p></div>
      </div>
      ${days.map(d => dayEditor(p, d)).join('')}
      <button type="button" class="btn wide" data-add-day>Add a training day</button>
      <button type="button" class="btn ghost danger wide" data-delete-program="${esc(p.id)}">Delete this program</button>`;
  }
  function dayEditor(p, d) {
    return `<div class="card day-edit" data-day="${esc(d.id)}">
      <div class="setting-row">
        <div class="setting"><label>Day</label><select data-dfield="weekday">${opt([1, 2, 3, 4, 5, 6, 7], d.weekday, v => WEEKDAYS_LONG[v])}</select></div>
        <div class="setting"><label>Where</label><select data-dfield="location">${opt(['Home', 'Gym', 'Coach'], d.location, v => PLACE[v])}</select></div>
      </div>
      <div class="setting"><label>Workout name</label><input data-dfield="name" value="${esc(d.name)}"></div>
      <ol class="block-edit">${d.blocks.map((k, i) => { const dr = drillById(k.drillId); return `<li data-i="${i}">
        <div class="be-top"><span class="be-name">${esc(dr ? dr.name : k.drillId)}</span>
          <span class="be-btns"><button type="button" data-move="-1" aria-label="Move up"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" data-move="1" aria-label="Move down"${i === d.blocks.length - 1 ? ' disabled' : ''}>↓</button><button type="button" data-remove aria-label="Remove">✕</button></span></div>
        <div class="be-fields">
          <label>Rounds<select data-bfield="rounds">${opt(Array.from({ length: 20 }, (_, n) => n + 1), k.rounds)}</select></label>
          <label>Work<select data-bfield="work">${opt(withCur(WORK_CHOICES, k.work), k.work, fmtLen)}</select></label>
          <label>Rest<select data-bfield="rest">${opt(withCur(REST_CHOICES, k.rest), k.rest, v => v ? fmtLen(v) : 'None')}</select></label>
        </div></li>`; }).join('')}</ol>
      <p class="hint">${d.blocks.length ? `About ${Math.round(workoutSecs(d.blocks) / 60)} min in week 1.` : 'No drills yet.'}</p>
      <div class="row-btns"><button type="button" class="btn small primary" data-add-drill>Add drills</button><button type="button" class="btn small ghost danger" data-remove-day>Remove day</button></div>
    </div>`;
  }
  const dayOf = (p, el) => { const card = el.closest('[data-day]'); return card && p.days.find(d => d.id === card.dataset.day); };

  /* ----- Picking drills from the library ----- */
  function startPick(p, day) {
    window.drillPick = {
      label: day.name,
      onPick: id => {
        const dr = drillById(id);
        day.blocks.push({ drillId: id, rounds: dr.rounds, work: dr.work, rest: dr.rest });
        save();
        $('#pick-label').textContent = `${day.name}: ${day.blocks.length} drill${day.blocks.length === 1 ? '' : 's'}`;
      },
    };
    $('#pick-label').textContent = `${day.name}: ${day.blocks.length} drill${day.blocks.length === 1 ? '' : 's'}`;
    $('#pick-banner').classList.remove('hidden');
    setPane('drills');
  }
  function endPick() {
    if (!window.drillPick) return;
    window.drillPick = null;
    $('#pick-banner').classList.add('hidden');
    window.CornerDrills && window.CornerDrills.render();
  }
  $('#pick-done').addEventListener('click', () => { endPick(); setPane('programs'); });

  /* ----- Events for Today + Programs ----- */
  $('#view-drills').addEventListener('click', e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.template) {
      const tpl = TEMPLATES.find(x => x.key === t.dataset.template);
      if (active() && !confirmInline(t, 'Replace your active program?')) return;
      startTemplate(tpl); editingId = null; toast(`${tpl.name} started`); setPane('today'); return;
    }
    if (t.hasAttribute('data-new')) { const p = newProgram(); editingId = p.id; setPane('programs'); return; }
    if (t.dataset.activate) { state.activeId = t.dataset.activate; save(); toast('Active program changed'); renderPrograms(); return; }
    if (t.dataset.edit) { editingId = t.dataset.edit; renderPrograms(); window.scrollTo(0, 0); return; }
    if (t.hasAttribute('data-back')) { editingId = null; renderPrograms(); return; }
    if (t.dataset.restart) { const p = getProgram(t.dataset.restart); p.startDate = isoDate(mondayOf(today())); p.completed = {}; save(); renderToday(); return; }
    if (t.dataset.start) { const p = active(); const day = p.days.find(d => d.id === t.dataset.start); startWorkout(p, day, +t.dataset.week); return; }
    const p = editingId && getProgram(editingId);
    if (!p) return;
    if (t.dataset.deleteProgram) {
      if (!confirmInline(t, 'Tap again to delete')) return;
      state.programs = state.programs.filter(x => x.id !== p.id);
      if (state.activeId === p.id) state.activeId = state.programs[0] ? state.programs[0].id : null;
      editingId = null; save(); renderPrograms(); return;
    }
    if (t.hasAttribute('data-add-day')) {
      const used = p.days.map(d => d.weekday); const wd = [1, 2, 3, 4, 5, 6, 7].find(n => !used.includes(n)) || 1;
      p.days.push({ id: uid(), weekday: wd, name: `Day ${p.days.length + 1}`, location: 'Home', blocks: [] }); save(); renderPrograms(); return;
    }
    const day = dayOf(p, t);
    if (!day) return;
    if (t.hasAttribute('data-add-drill')) { startPick(p, day); window.scrollTo(0, 0); return; }
    if (t.hasAttribute('data-remove-day')) { if (!confirmInline(t, 'Tap again to remove')) return; p.days = p.days.filter(d => d !== day); save(); renderPrograms(); return; }
    const li = t.closest('[data-i]');
    if (!li) return;
    const i = +li.dataset.i;
    if (t.dataset.move) { const j = i + +t.dataset.move; [day.blocks[i], day.blocks[j]] = [day.blocks[j], day.blocks[i]]; }
    if (t.hasAttribute('data-remove')) day.blocks.splice(i, 1);
    save(); renderPrograms();
  });
  $('#view-drills').addEventListener('change', e => {
    const p = editingId && getProgram(editingId);
    if (!p) return;
    const f = e.target;
    if (f.dataset.field) {
      const v = f.dataset.field === 'weeks' ? +f.value : f.value;
      if (f.dataset.field === 'startDate') { if (!f.value) return; p.startDate = isoDate(mondayOf(parseDate(f.value))); }
      else p[f.dataset.field] = f.dataset.field === 'name' ? (v.trim() || 'My program') : v;
      save(); if (f.dataset.field !== 'name') renderPrograms(); return;
    }
    const day = dayOf(p, f);
    if (!day) return;
    if (f.dataset.dfield) { day[f.dataset.dfield] = f.dataset.dfield === 'weekday' ? +f.value : (f.value.trim() || day.name); save(); if (f.dataset.dfield === 'weekday') renderPrograms(); return; }
    const li = f.closest('[data-i]');
    if (li && f.dataset.bfield) { day.blocks[+li.dataset.i][f.dataset.bfield] = +f.value; save(); renderPrograms(); }
  });
  // Two-tap confirm without browser dialogs.
  function confirmInline(btn, text) {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = text;
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; } }, 3000);
    return false;
  }

  /* ----- Workout player: runs every drill back to back, hands-free ----- */
  const player = { segs: [], i: 0, endsAt: 0, remaining: 0, paused: false, iv: 0, startedAt: null, ctx: null, warned: false, lastTick: -1, wakeLock: null };
  let voiceOn = true;
  try { voiceOn = localStorage.getItem('corner.voice') !== 'off'; } catch { }
  $('#pl-voice').checked = voiceOn;
  $('#pl-voice').addEventListener('change', e => { voiceOn = e.target.checked; try { localStorage.setItem('corner.voice', voiceOn ? 'on' : 'off'); } catch { } });
  function say(text) {
    if (!voiceOn || !('speechSynthesis' in window)) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.05; speechSynthesis.speak(u); } catch { }
  }
  const spokenLen = s => { const m = Math.floor(s / 60), r = s % 60; return s < 60 ? `${s} seconds` : r ? `${m} minute ${r}` : `${m} minute${m > 1 ? 's' : ''}`; };

  function buildSegments(blocks) {
    const segs = [];
    blocks.forEach((k, bi) => {
      const d = drillById(k.drillId);
      segs.push({ kind: bi === 0 ? 'prep' : 'switch', len: bi === 0 ? PREP_SECS : SWITCH_SECS, bi, k, d });
      for (let r = 1; r <= k.rounds; r++) {
        segs.push({ kind: 'work', len: k.work, bi, k, d, round: r });
        if (r < k.rounds && k.rest > 0) segs.push({ kind: 'rest', len: k.rest, bi, k, d, round: r });
      }
    });
    return segs;
  }
  async function wake(on) {
    try {
      if (on && 'wakeLock' in navigator) player.wakeLock = await navigator.wakeLock.request('screen');
      else if (!on && player.wakeLock) { await player.wakeLock.release(); player.wakeLock = null; }
    } catch { }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && player.iv && !player.paused) wake(true); });

  function startWorkout(p, day, week) {
    if (['prep', 'work', 'rest'].includes(timer.phase)) { toast('Stop the round timer first'); return; }
    const blocks = day.blocks.map(k => blockForWeek(p, k, week)).filter(k => drillById(k.drillId));
    if (!blocks.length) return;
    beep(1, .01, 0, .001); // unlock audio on tap
    Object.assign(player, { segs: buildSegments(blocks), i: -1, paused: false, startedAt: new Date(), ctx: { p, day, week, blocks } });
    $('#player').classList.remove('hidden');
    document.body.classList.add('playing');
    wake(true);
    enter(0);
    clearInterval(player.iv);
    player.iv = setInterval(tick, 100);
    renderPlayer();
  }
  function enter(i, base) {
    player.i = i;
    const s = player.segs[i];
    if (!s) return finishWorkout(true);
    player.remaining = s.len;
    player.endsAt = (base ?? performance.now()) + s.len * 1000;
    player.warned = false; player.lastTick = -1;
    window.Music && Music.phase(s.kind);
    if (s.kind === 'prep' || s.kind === 'switch') say(`${s.kind === 'prep' ? 'First up' : 'Next'}: ${s.d.name}. ${s.k.rounds > 1 ? `${s.k.rounds} rounds of ${spokenLen(s.k.work)}` : spokenLen(s.k.work)}.`);
    if (s.kind === 'work') bell.start();
    if (s.kind === 'rest' || (s.kind === 'switch' && i > 0)) bell.end();
  }
  function tick() {
    if (player.paused) return;
    while (player.i < player.segs.length && player.endsAt - performance.now() <= 0) {
      const base = player.endsAt;
      if (player.i + 1 >= player.segs.length) { finishWorkout(true); return; }
      enter(player.i + 1, base);
    }
    player.remaining = (player.endsAt - performance.now()) / 1000;
    const s = player.segs[player.i];
    const secs = Math.ceil(player.remaining);
    if (s.kind === 'work' && !player.warned && player.remaining <= 10 && s.len > 20) { player.warned = true; bell.warn(); }
    if (s.kind !== 'work' && secs <= 3 && secs > 0 && secs !== player.lastTick) { player.lastTick = secs; bell.tick(); }
    renderPlayer();
  }
  function renderPlayer() {
    const s = player.segs[player.i];
    if (!s) return;
    const { blocks, p, week, day } = player.ctx;
    const labels = { prep: 'Get ready', switch: 'Next drill', work: 'Fight', rest: 'Rest' };
    $('#pl-face').dataset.phase = s.kind === 'switch' ? 'prep' : s.kind;
    $('#pl-phase').textContent = player.paused ? 'Paused' : labels[s.kind];
    $('#pl-prog').textContent = `${p.name} · Week ${week}`;
    $('#pl-block').textContent = `${day.name} · Drill ${s.bi + 1} of ${blocks.length}`;
    $('#pl-drill').textContent = s.d.name;
    $('#pl-clock').textContent = fmtClock(player.remaining);
    $('#pl-round').textContent = s.kind === 'work' ? (s.k.rounds > 1 ? `Round ${s.round} of ${s.k.rounds}` : '')
      : s.kind === 'rest' ? `Round ${s.round + 1} of ${s.k.rounds} up next` : rxText(s.k);
    $('#pl-combos').innerHTML = (s.d.combos || []).map(c => `<span>${esc(c)}</span>`).join('');
    $('#pl-face').classList.toggle('warn', s.kind === 'work' && player.remaining <= 10 && !player.paused);
    $('#pl-bar').style.width = `${(Math.min(1, 1 - Math.max(0, player.remaining) / s.len) * 100).toFixed(1)}%`;
    const nextBlock = blocks[s.bi + 1];
    const nd = nextBlock && drillById(nextBlock.drillId);
    $('#pl-next').innerHTML = s.kind === 'prep' || s.kind === 'switch'
      ? `<ul class="cue-list">${s.d.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`
      : nd ? `Then: <strong>${esc(nd.name)}</strong>` : 'Last drill';
    $('#pl-pause').textContent = player.paused ? 'Resume' : 'Pause';
  }
  function finishWorkout(complete) {
    clearInterval(player.iv); player.iv = 0;
    window.Music && Music.end();
    wake(false);
    try { speechSynthesis.cancel(); } catch { }
    $('#player').classList.add('hidden');
    document.body.classList.remove('playing');
    const { p, day, week, blocks } = player.ctx;
    // Rounds actually finished per drill.
    const doneRounds = blocks.map(() => 0);
    player.segs.forEach((s, i) => { if (s.kind === 'work' && (i < player.i || (complete && i === player.i))) doneRounds[s.bi]++; });
    if (!doneRounds.some(Boolean)) { toast('Workout ended'); return; }
    if (complete) { bell.done(); p.completed[doneKey(week, day.id)] = isoDate(today()); save(); }
    const acts = new Map();
    blocks.forEach((k, i) => {
      if (!doneRounds[i]) return;
      const type = window.CornerDrills ? window.CornerDrills.activityFor(drillById(k.drillId)) : 'Heavy bag';
      const a = acts.get(type) || { type, rounds: 0, minutes: 0 };
      a.rounds += doneRounds[i]; a.minutes += Math.round(doneRounds[i] * k.work / 60);
      acts.set(type, a);
    });
    const mins = Math.max(1, Math.round((Date.now() - player.startedAt.getTime()) / 60000));
    const t0 = player.startedAt;
    resetForm({
      date: isoDate(t0), start: `${pad(t0.getHours())}:${pad(t0.getMinutes())}`, minutes: mins, location: day.location,
      activities: [...acts.values()].map(a => ({ type: a.type, ...(a.rounds ? { rounds: a.rounds } : {}), ...(a.minutes ? { minutes: a.minutes } : {}) })),
      notes: `${p.name} · Week ${week} · ${day.name}${complete ? '' : ' (ended early)'}\n` + blocks.map((k, i) => `${drillById(k.drillId).name}: ${doneRounds[i]}/${k.rounds} rounds`).join('\n'),
    });
    showTab('log');
    toast(complete ? 'Workout done. Check the details and save.' : 'Saved what you did. Check and save.');
    renderToday();
  }
  $('#pl-pause').addEventListener('click', () => {
    player.paused = !player.paused;
    window.Music && Music.pause(player.paused, player.segs[player.i].kind);
    if (player.paused) { player.remaining = (player.endsAt - performance.now()) / 1000; wake(false); try { speechSynthesis.cancel(); } catch { } }
    else { player.endsAt = performance.now() + player.remaining * 1000; wake(true); }
    renderPlayer();
  });
  $('#pl-skip').addEventListener('click', () => {
    if (player.i + 1 >= player.segs.length) { finishWorkout(true); return; }
    if (player.paused) player.paused = false;
    enter(player.i + 1); renderPlayer();
  });
  $('#pl-back').addEventListener('click', () => {
    // Restart the current segment, or go to the previous one if we are in its first 3 seconds.
    const s = player.segs[player.i];
    const into = s.len - player.remaining;
    enter(into < 3 && player.i > 0 ? player.i - 1 : player.i);
    if (player.paused) player.paused = false;
    renderPlayer();
  });
  $('#pl-close').addEventListener('click', e => { if (!confirmInline(e.currentTarget, 'End?')) return; finishWorkout(false); });

  setPane('today');
}
