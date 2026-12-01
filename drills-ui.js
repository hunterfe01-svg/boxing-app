'use strict';
/* ---------- Drills tab: browse the library in drills.js, send a drill to the timer ----------
   Uses globals from app.js ($, $$, toast, showTab, timer, WORK_OPTS, REST_OPTS). Loaded after app.js. */
{
  const dEsc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dTime = s => s >= 60 ? (s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s / 60} min`) : `${s} s`;
  const prescription = d => d.rounds > 1 ? `${d.rounds} × ${dTime(d.work)}${d.rest ? ` · ${dTime(d.rest)} rest` : ''}` : dTime(d.work);
  const places = d => d.equipment.length ? [...new Set(d.equipment.flatMap(e => EQUIPMENT[e].where))] : ['Home', 'Gym'];
  const PLACE_LABEL = { Home: 'Home gym', Gym: 'Gym', Coach: 'Coach' };

  // Which timer/log activity a drill counts as (names must match DRILL_GROUPS in app.js).
  const SAME = ['Heavy bag', 'Double-end bag', 'Slip bag', 'Uppercut bag', 'Speed bag', 'Shadowboxing', 'Jump rope'];
  function activityFor(d) {
    if (SAME.includes(d.category)) return d.category;
    if (d.category === 'Heavy bag combos') return 'Heavy bag';
    if (d.category === 'Footwork') return 'Footwork drills';
    if (d.category === 'Head movement & defense') return 'Slips & head movement';
    if (d.category === 'Strength') return 'Weights';
    if (d.category === 'With coach') return 'Mitts with coach';
    if (d.equipment.includes('air-bike')) return 'Air bike';
    if (d.equipment.includes('heavy-bag')) return 'Heavy bag';
    return 'Shadowboxing';
  }
  const timerReady = d => WORK_OPTS.includes(d.work) && REST_OPTS.includes(d.rest);

  const st = { cat: '', lvl: '', where: '', q: '' };
  const view = $('#view-drills');
  $('#d-cat').innerHTML = '<option value="">All categories</option>' + DRILL_CATEGORIES.map(c => `<option value="${dEsc(c)}">${dEsc(c)} (${DRILLS.filter(d => d.category === c).length})</option>`).join('');

  function card(d) {
    const eq = d.equipment.length ? d.equipment.map(e => EQUIPMENT[e].label).join(', ') : 'No equipment';
    return `<details class="drill">
      <summary><span class="drill-name">${dEsc(d.name)}</span><span class="drill-rx">${prescription(d)}</span><span class="lvl lvl-${d.level}">${d.level}</span></summary>
      <div class="drill-body">
        <div class="drill-meta">${dEsc(eq)} · ${places(d).map(p => PLACE_LABEL[p]).join(', ')}</div>
        ${d.combos && d.combos.length ? `<div class="combos">${d.combos.map(c => `<span>${dEsc(c)}</span>`).join('')}</div>` : ''}
        <p>${dEsc(d.description)}</p>
        <ul>${d.cues.map(c => `<li>${dEsc(c)}</li>`).join('')}</ul>
        ${window.drillPick ? `<button type="button" class="btn small primary" data-pick="${dEsc(d.id)}">Add to ${dEsc(window.drillPick.label)}</button>`
          : timerReady(d) ? `<button type="button" class="btn small" data-use="${dEsc(d.id)}">Use in timer</button>` : ''}
      </div>
    </details>`;
  }

  function renderDrills() {
    const q = st.q.toLowerCase();
    const list = DRILLS.filter(d => (!st.cat || d.category === st.cat) && (!st.lvl || d.level === st.lvl) && (!st.where || places(d).includes(st.where))
      && (!q || [d.name, d.description, d.category, ...(d.combos || []), ...d.cues].join(' ').toLowerCase().includes(q)));
    $('#d-count').textContent = `${list.length} of ${DRILLS.length} drills`;
    const html = DRILL_CATEGORIES.map(c => {
      const g = list.filter(d => d.category === c);
      return g.length ? `<div class="month">${dEsc(c)}</div>${g.map(card).join('')}` : '';
    }).join('');
    $('#drill-list').innerHTML = html || '<div class="empty">No drills match. Try clearing a filter.</div>';
  }

  $('#d-cat').addEventListener('change', e => { st.cat = e.target.value; renderDrills(); });
  $('#d-lvl').addEventListener('change', e => { st.lvl = e.target.value; renderDrills(); });
  $('#d-where').addEventListener('change', e => { st.where = e.target.value; renderDrills(); });
  $('#d-q').addEventListener('input', e => { st.q = e.target.value.trim(); renderDrills(); });

  view.addEventListener('click', e => {
    const pk = e.target.closest('[data-pick]');
    if (pk && window.drillPick) { window.drillPick.onPick(pk.dataset.pick); return; }
    const b = e.target.closest('[data-use]');
    if (!b) return;
    const d = DRILLS.find(x => x.id === b.dataset.use);
    if (!d) return;
    if (!['idle', 'done'].includes(timer.phase)) { toast('Finish or reset the timer first'); return; }
    $('#t-rounds').value = d.rounds;
    $('#t-work').value = d.work;
    $('#t-rest').value = d.rest;
    $('#t-drill').value = activityFor(d);
    $('#t-rounds').dispatchEvent(new Event('change'));
    showTab('timer');
    toast(`${d.name}: ${prescription(d)}`);
  });

  renderDrills();
  window.CornerDrills = { activityFor, prescription, render: renderDrills, places };
}
