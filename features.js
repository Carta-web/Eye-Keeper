'use strict';
/* Timekeep: plans, weekly review, week stats, badges, records, reminder, pop-out timer.
   Loaded after app.js; also owns the clock tick and start-up. */

I.pop = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="15" rx="2.5"/><rect x="11.5" y="11" width="6.5" height="5" rx="1" fill="currentColor"/></svg>';
I.check = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

const sumArr = arr => arr.reduce((s, x) => s + x, 0);
const shortDate = k => fmtDate(k, { day: 'numeric', month: 'short' });

/* ---------- Host bridge for the packaged app ----------
   A native wrapper (Electron, Tauri, Capacitor…) can define window.TimekeepHost with
   notify(title, body), scheduleReminder({ on, time }) and popOut(). When present, those
   replace the browser versions below, so reminders also fire while the app is closed. */
const host = window.TimekeepHost || null;

/* ---------- Week helpers ---------- */
function weekTotals(w) {
  const days = [...Array(7)].map((_, i) => nextKey(w, i));
  const per = state.activities.map(a => { const daily = days.map(k => secs(a.id, k)); return { a, daily, total: sumArr(daily) }; });
  return { days, per, totals: days.map((k, i) => sumArr(per.map(p => p.daily[i]))) };
}
const weekRange = w => `${shortDate(w)} – ${shortDate(nextKey(w, 6))}`;

/* Line chart: total per day (thick) plus a thin line per activity; best day highlighted. */
function lineSVG(days, items, totals) {
  const W = 640, H = 230, L = 44, R = 22, T = 32, B = 28, n = days.length, tk = todayKey();
  const { step, top } = niceScale(Math.max(...totals, 60) / 60);
  const x = i => L + (W - L - R) * i / (n - 1), y = sec => T + (H - T - B) * (1 - sec / 60 / top);
  const upto = days.filter(k => k <= tk).length;
  let g = '';
  for (let t = 0; t <= top; t += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t * 60)}" y2="${y(t * 60)}" stroke-width="1"/><text x="${L - 8}" y="${y(t * 60) + 4}" text-anchor="end">${t ? short(t * 60) : '0'}</text>`;
  days.forEach((k, i) => { g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle"${k === tk ? ' style="fill:var(--ink);font-weight:700"' : ''}>${esc(fmtDate(k, { weekday: 'short' }))}</text>`; });
  if (!upto) return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Time per day">${g}</svg>`;
  const pts = vals => vals.slice(0, upto).map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  let lines = '';
  items.slice(0, 6).forEach(p => { lines += `<polyline points="${pts(p.daily).join(' ')}" fill="none" stroke="${p.a.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" stroke-opacity=".7"/>`; });
  const tp = pts(totals);
  lines += `<path d="M${x(0).toFixed(1)},${y(0).toFixed(1)} L${tp.join(' L')} L${x(upto - 1).toFixed(1)},${y(0).toFixed(1)} Z" style="fill:var(--ink)" fill-opacity=".06"/>`;
  lines += `<polyline points="${tp.join(' ')}" fill="none" style="stroke:var(--ink)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  const shown = totals.slice(0, upto), best = Math.max(...shown), bi = shown.indexOf(best);
  shown.forEach((v, i) => {
    const isBest = i === bi && best > 0;
    lines += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${isBest ? 6.5 : 4}" style="fill:${isBest ? 'var(--ink)' : 'var(--surface)'};stroke:var(--ink)" stroke-width="2"><title>${esc(fmtDate(days[i], { weekday: 'long' }))}: ${short(v)}</title></circle>`;
  });
  if (best > 0) {
    const anchor = bi === 0 ? 'start' : bi === n - 1 ? 'end' : 'middle';
    lines += `<text x="${x(bi).toFixed(1)}" y="${(y(best) - 13).toFixed(1)}" text-anchor="${anchor}" style="fill:var(--ink);font-weight:700">Best · ${short(best)}</text>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Time per day, best day highlighted">${g}${lines}</svg>`;
}
const legendHTML = items => `<div class="legendrow"><span><i style="background:var(--ink);height:4px"></i>Total</span>${items.slice(0, 6).map(p => `<span><i style="background:${p.a.color}"></i>${esc(p.a.name)}</span>`).join('')}</div>`;

/* ---------- Stats: week view ---------- */
let statWeek = weekStartKey(todayKey());
function statsWeek() {
  const w = statWeek, tk = todayKey(), cur = weekTotals(w), thisW = weekStartKey(tk);
  const items = cur.per.filter(p => p.total >= 1).sort((p, q) => q.total - p.total);
  const total = sumArr(cur.totals), elapsed = cur.days.filter(k => k <= tk).length || 7;
  const active = cur.totals.filter(x => x >= 60).length;
  let goalHits = 0;
  state.activities.forEach(a => {
    if (a.goal) goalHits += cur.days.filter(k => secs(a.id, k) >= a.goal * 60 && goalInfo(a, k)).length;
    if (a.weekGoal && weekSecs(a.id, w) >= a.weekGoal * 60) goalHits++;
  });
  const title = w === thisW ? 'This week' : w === nextKey(thisW, -7) ? 'Last week' : 'Week';
  return `
    <div class="w">
      <div class="navrow">
        <h2>${title} <span style="color:var(--muted);font-weight:600;font-size:15px">${esc(weekRange(w))}</span></h2>
        <button class="iconbtn" data-sweek="-1" aria-label="Previous week">${I.left}</button>
        ${w !== thisW ? '<button class="btn" data-sweek="0">Now</button>' : ''}
        <button class="iconbtn" data-sweek="1" aria-label="Next week" ${w >= thisW ? 'disabled style="opacity:.35"' : ''}>${I.right}</button>
      </div>
      ${total < 1 ? '<div class="empty">Nothing tracked this week.</div>' : `<div class="donutbox">${donutSVG(items, total, 'this week')}</div>`}
    </div>
    ${total < 1 ? '' : `
    <div class="kpis">
      <div class="w kpi"><div class="lbl">Total</div><div class="v">${short(total)}</div></div>
      <div class="w kpi"><div class="lbl">Daily average</div><div class="v">${short(total / elapsed)}</div></div>
      <div class="w kpi"><div class="lbl">Active days</div><div class="v">${active}<span style="color:var(--muted);font-size:18px">/7</span></div></div>
      <div class="w kpi"><div class="lbl">Goals reached</div><div class="v">${goalHits}</div></div>
    </div>
    <div class="w">
      <div class="w-title"><span>Day by day</span><span class="lbl">Hover or tap a colour</span></div>
      <div class="chartwrap">${weekBarsSVG(cur.days, items, cur.totals)}</div>
      ${actLegendHTML(items)}
    </div>
    <div class="w">
      <div class="w-title" style="margin-bottom:14px"><span>Breakdown</span><span class="lbl">${short(total)}</span></div>
      ${breakdownHTML(items, total, p => {
        const days = p.daily.filter(x => x >= 60).length;
        const wg = p.a.weekGoal ? (weekSecs(p.a.id, w) >= p.a.weekGoal * 60 ? ' · weekly goal reached' : ` · ${short(p.a.weekGoal * 60 - weekSecs(p.a.id, w))} left to weekly goal`) : '';
        return `${days} ${days === 1 ? 'day' : 'days'} · ${short(p.total / elapsed)}/day${wg}`;
      })}
    </div>`}`;
}
renderStats = function () {
  const v = document.getElementById('v-stats');
  const seg = `<div class="seg">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([m, l]) => `<button data-smode="${m}" aria-pressed="${statMode === m}">${l}</button>`).join('')}</div>`;
  v.innerHTML = seg + (statMode === 'day' ? statsDay() + planCompareHTML(statDay) : statMode === 'week' ? statsWeek() : statsMonth());
};

/* ---------- Day plans (with repeating plans) ----------
   state.plans[day]  = a plan for one day only (overrides any repeating plan; {} = no plan that day)
   state.planRules   = repeating plans: { id, repeat: 'daily'|'weekdays'|'weekly', days: [0-6], from, until|null, mins } */
const DOW_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const dow = k => (new Date(dayStart(k)).getDay() + 6) % 7;
function ruleMatches(r, k) {
  if (k < r.from || (r.until && k > r.until)) return false;
  const d = dow(k);
  return r.repeat === 'daily' || (r.repeat === 'weekdays' && d < 5) || (r.repeat === 'weekly' && (r.days || []).includes(d));
}
function activeRule(k) { const rs = (state.planRules || []).filter(r => ruleMatches(r, k)); return rs[rs.length - 1] || null; }
function ruleDesc(r) {
  const ds = (r.days || [0]).slice().sort();
  const what = r.repeat === 'daily' ? 'Every day' : r.repeat === 'weekdays' ? 'Monday to Friday' : ds.length === 1 ? 'Every ' + DOW_NAMES[ds[0]] : 'Every ' + ds.map(d => DOW_NAMES[d].slice(0, 3)).join(', ');
  const from = r.from > '2001' ? ` from ${shortDate(r.from)}` : '';
  return `${what}${from}${r.until ? ` until ${shortDate(r.until)}` : ', no end date'}`;
}
function endRuleBefore(r, k) {
  if (r.from >= k) state.planRules = state.planRules.filter(x => x !== r);
  else r.until = nextKey(k, -1);
}
function planFor(k) {
  const plans = state.plans || {};
  const p = k in plans ? plans[k] : (activeRule(k) || {}).mins;
  if (!p) return null;
  const e = Object.entries(p).filter(([id, m]) => act(id) && m > 0);
  return e.length ? Object.fromEntries(e) : null;
}
const planTotal = k => { const p = planFor(k); return p ? sumArr(Object.values(p)) : 0; };
function planProgress(k) {
  const p = planFor(k); if (!p) return null;
  let planned = 0, done = 0;
  const rows = Object.entries(p).map(([id, m]) => { const a = act(id), s = secs(id, k), t = m * 60; planned += t; done += Math.min(s, t); return { a, s, t }; });
  return { rows, planned, done, pct: planned ? done / planned : 0 };
}
/* Five rounded blocks, 20% each; the block in progress fills partly. */
function planBlocksHTML(p, big) {
  return `<span class="pb${big ? ' big' : ''}${p >= 1 ? ' full' : ''}" data-f="${Math.min(5, Math.floor(p * 5 + 1e-9))}" role="img" aria-label="${Math.round(p * 100)}% of plan">${[0, 1, 2, 3, 4].map(i => `<i><b style="width:${(Math.max(0, Math.min(1, p * 5 - i)) * 100).toFixed(0)}%"></b></i>`).join('')}</span>`;
}
function planMeta(id, k) {
  const p = planFor(k); if (!p || !p[id]) return '';
  const s = secs(id, k), t = p[id] * 60;
  return `<span>${s >= t ? 'Plan done' : `${short(s)} of ${short(t)} planned`}</span>`;
}
function openPlan(k = todayKey()) {
  const tk = todayKey(), p = planFor(k) || {}, own = k in (state.plans || {}), rule = own ? null : activeRule(k);
  let rep = rule ? (rule.repeat === 'weekly' && !(rule.days.length === 1 && rule.days[0] === dow(k)) ? 'custom' : rule.repeat) : 'none';
  let cdays = rule && rule.repeat === 'weekly' ? [...rule.days] : [dow(k)];
  const until0 = rule ? rule.until || '' : '';
  const title = k === tk ? 'Today' : k === nextKey(tk) ? 'Tomorrow' : k === nextKey(tk, -1) ? 'Yesterday' : fmtDate(k, { weekday: 'long' });
  const reps = [['none', 'Only this day'], ['daily', 'Every day'], ['weekdays', 'Monday to Friday'], ['weekly', `Every ${DOW_NAMES[dow(k)]}`], ['custom', 'Choose days']];
  openDlg(`${head('Plan your day')}
    <div class="navrow">
      <h2 style="font-size:18px">${esc(title)} <span style="color:var(--muted);font-weight:600">${esc(shortDate(k))}</span></h2>
      <button class="iconbtn" data-pk="${nextKey(k, -1)}" aria-label="Previous day">${I.left}</button>
      <button class="iconbtn" data-pk="${nextKey(k, 1)}" aria-label="Next day">${I.right}</button>
    </div>
    ${rule ? `<p class="note planrule">This day follows a repeating plan: ${esc(ruleDesc(rule))}. Saving with a repeat changes it from this day on; “Only this day” changes just today.</p>` : '<p class="note">Set how long you want to spend on each activity. The blocks on Today fill up as you go, 20% each.</p>'}
    <div class="editlist">${state.activities.map(a => `
      <div class="editrow" style="--c:${a.color}">
        <span class="icon">${ic(a.icon, 19)}</span>
        <span style="min-width:0;font-weight:600;align-self:center">${esc(a.name)}</span>
        <span class="ctl"><button type="button" data-pstep="-15" data-for="${a.id}" aria-label="Remove 15 minutes">−</button>
          <input type="number" min="0" max="1440" step="15" id="pm-${a.id}" value="${p[a.id] || ''}" placeholder="0" aria-label="Planned minutes of ${esc(a.name)}">
          <button type="button" data-pstep="15" data-for="${a.id}" aria-label="Add 15 minutes">+</button><span class="unit">min</span></span>
      </div>`).join('')}</div>
    <div class="row between"><span class="lbl">Planned in total</span><b id="ptotal">${short(planTotal(k) * 60)}</b></div>
    <div class="field">Repeat
      <div class="chips" id="preps">${reps.map(([v, l]) => `<button type="button" class="chip" data-rep="${v}" aria-pressed="${v === rep}">${esc(l)}</button>`).join('')}</div>
    </div>
    <div id="pdays" class="daypick" ${rep === 'custom' ? '' : 'hidden'} role="group" aria-label="Days to repeat">${DOW_NAMES.map((n, i) => `<button type="button" class="dchip" data-dow="${i}" aria-pressed="${cdays.includes(i)}" aria-label="${n}">${n.slice(0, 3)}</button>`).join('')}</div>
    <div id="puntilbox" class="untilrow" ${rep === 'none' ? 'hidden' : ''}>
      <label class="field" style="flex:1">Repeat until<input type="date" id="puntil" class="timeinp" min="${k}" value="${until0}" ${until0 ? '' : 'disabled'}></label>
      <label class="checkrow"><input type="checkbox" id="pnoend" ${until0 ? '' : 'checked'}> No end date</label>
    </div>
    <p class="note" id="pmsg" hidden></p>
    <div class="row end">
      <button class="btn danger" id="pclear" style="margin-right:auto">Clear</button>
      <button class="btn" data-close>Cancel</button>
      <button class="btn dark" id="psave">Save plan</button>
    </div>`, r => {
    const read = () => { const o = {}; state.activities.forEach(a => { const m = Math.max(0, Math.min(1440, Math.round(+r.querySelector('#pm-' + a.id).value || 0))); if (m) o[a.id] = m; }); return o; };
    const upd = () => { r.querySelector('#ptotal').textContent = short(sumArr(Object.values(read())) * 60); };
    const uin = r.querySelector('#puntil'), noend = r.querySelector('#pnoend');
    r.addEventListener('input', upd);
    noend.addEventListener('change', () => { uin.disabled = noend.checked; if (!noend.checked && !uin.value) { uin.value = nextKey(k, 30); } });
    r.addEventListener('click', e => {
      const b = e.target.closest('[data-pstep]');
      if (b) { const inp = r.querySelector('#pm-' + b.dataset.for); inp.value = Math.max(0, (+inp.value || 0) + +b.dataset.pstep) || ''; upd(); }
      const nk = e.target.closest('[data-pk]'); if (nk) openPlan(nk.dataset.pk);
      const rp = e.target.closest('[data-rep]');
      if (rp) { rep = rp.dataset.rep; r.querySelectorAll('[data-rep]').forEach(x => x.setAttribute('aria-pressed', x === rp)); r.querySelector('#puntilbox').hidden = rep === 'none'; r.querySelector('#pdays').hidden = rep !== 'custom'; }
      const dc = e.target.closest('[data-dow]');
      if (dc) { const d = +dc.dataset.dow; cdays = cdays.includes(d) ? cdays.filter(x => x !== d) : [...cdays, d]; dc.setAttribute('aria-pressed', cdays.includes(d)); }
    });
    r.querySelector('#psave').onclick = () => {
      const o = read(), msg = r.querySelector('#pmsg');
      state.plans = state.plans || {}; state.planRules = state.planRules || [];
      if (rep === 'none') state.plans[k] = o;
      else {
        const until = noend.checked ? null : uin.value || null;
        if (until && until < k) { msg.hidden = false; msg.textContent = 'The end date must be on or after this day.'; return; }
        if (rep === 'custom' && !cdays.length) { msg.hidden = false; msg.textContent = 'Choose at least one day to repeat on.'; return; }
        if (rule) endRuleBefore(rule, k);
        delete state.plans[k];
        if (Object.keys(o).length) state.planRules.push({ id: uid(), repeat: rep === 'custom' ? 'weekly' : rep, days: rep === 'weekly' ? [dow(k)] : rep === 'custom' ? cdays.slice().sort() : [], from: k, until, mins: o });
      }
      save(); closeDlg(); renderAll();
      toast(!Object.keys(o).length ? 'Plan cleared' : rep === 'none' ? 'Plan saved' : `Plan saved · ${ruleDesc(state.planRules[state.planRules.length - 1])}`);
    };
    r.querySelector('#pclear').onclick = () => {
      state.plans = state.plans || {};
      if (rep === 'none') state.plans[k] = {};
      else { if (rule) endRuleBefore(rule, k); delete state.plans[k]; }
      save(); closeDlg(); renderAll(); toast(rule && rep !== 'none' ? 'Repeating plan stopped from this day' : 'Plan cleared');
    };
  });
}
function repeatingPlansHTML() {
  const tk = todayKey(), rules = (state.planRules || []).filter(r => !r.until || r.until >= tk);
  if (!rules.length) return '';
  return `<div class="w">
    <div class="w-title" style="margin-bottom:6px"><span>Repeating plans</span><span class="lbl">${rules.length}</span></div>
    ${rules.map(r => `<div class="setrow"><div style="min-width:0"><div class="t">${esc(ruleDesc(r))}</div>
      <div class="d">${Object.entries(r.mins).filter(([id]) => act(id)).map(([id, m]) => `${esc(act(id).name)} ${short(m * 60)}`).join(' · ')}</div></div>
      <button class="btn" data-stoprule="${r.id}">Stop</button></div>`).join('')}
  </div>`;
}
document.getElementById('v-settings').addEventListener('click', e => {
  const b = e.target.closest('[data-stoprule]'); if (!b) return;
  const r = (state.planRules || []).find(x => x.id === b.dataset.stoprule); if (!r) return;
  endRuleBefore(r, todayKey()); save(); renderSettings(); toast('Repeating plan stopped');
});
function detailPlanHTML(id) {
  const tk = todayKey(), w = weekStartKey(tk);
  const days = [...Array(7)].map((_, i) => nextKey(w, i)).map(k => ({ k, t: ((planFor(k) || {})[id] || 0) * 60 })).filter(d => d.t);
  if (!days.length) return '';
  const a = act(id);
  return `<div class="w" style="--c:${a.color}">
    <div class="w-title" style="margin-bottom:10px"><span>Plan this week</span><span class="lbl">${days.filter(d => d.k <= tk && secs(id, d.k) >= d.t).length} of ${days.length} days done</span></div>
    ${days.map(d => { const s = secs(id, d.k), p = s / d.t; return `<div class="pweek${d.k === tk ? ' today' : ''}">
      <span class="pwd">${esc(fmtDate(d.k, { weekday: 'short' }))}</span>${planBlocksHTML(d.k > tk ? 0 : p)}
      <span class="pwv">${d.k > tk ? short(d.t) + ' planned' : `${short(s)} / ${short(d.t)}`}</span></div>`; }).join('')}
  </div>`;
}

function planCompareHTML(k) {
  const pp = planProgress(k); if (!pp) return '';
  const tk = todayKey(), live = k === tk, future = k > tk, plan = planFor(k);
  const max = Math.max(...pp.rows.map(r => Math.max(r.s, r.t)), 1);
  const unplanned = state.activities.filter(a => !plan[a.id] && secs(a.id, k) >= 60);
  const pct = Math.round(pp.pct * 100), complete = pp.pct >= 1;
  const status = complete ? 'Complete' : future ? 'Planned' : live ? 'In progress' : 'Final';
  return `
    <div class="w">
      <div class="pvhead">
        <div><div class="w-title"><span>Plan vs actual</span></div><div class="lbl">${short(pp.done)} of ${short(pp.planned)} planned</div></div>
        <span class="pvstate${complete ? ' ok' : live ? ' inprog' : ''}">${live && !complete ? '<i class="live"></i>' : ''}${status} · ${pct}%</span>
      </div>
      <div class="pvlegend"><span><i class="sw planned"></i>Planned</span><span><i class="sw done"></i>Done${live && !complete ? ' so far' : ''}</span></div>
      <div class="pv2">${pp.rows.map(r => {
        const p = r.s / r.t, ok = p >= 1, wip = live && !ok;
        const note = ok ? (r.s - r.t >= 60 ? `Done · +${short(r.s - r.t)} extra` : 'Done') : `${short(r.t - r.s)} to go`;
        return `
        <div class="pvrow${ok ? ' ok' : ''}" style="--c:${r.a.color}">
          <div class="pvtop"><span class="pvn">${esc(r.a.name)}</span><span class="pvv"><b>${short(r.s)}</b> / ${short(r.t)} · ${Math.min(999, Math.round(p * 100))}%</span></div>
          <div class="pvbar planned" style="width:${(r.t / max * 100).toFixed(1)}%"></div>
          <div class="pvbar done${wip ? ' wip' : ''}" style="width:${Math.max(r.s > 0 ? 1.5 : 0, r.s / max * 100).toFixed(1)}%"></div>
          <div class="pvnote">${ok ? I.check + ' ' : ''}${note}</div>
        </div>`; }).join('')}</div>
      ${unplanned.length ? `<p class="note" style="margin-top:12px">Also done, not planned: ${unplanned.map(a => `${esc(a.name)} ${short(secs(a.id, k))}`).join(', ')}</p>` : ''}
      <div class="row end" style="margin-top:12px"><button class="btn" data-plan="${k}">Edit plan</button></div>
    </div>`;
}

/* ---------- Today: quick actions, plan card, nudge ---------- */
function todayExtrasHTML(part) {
  if (part === 'top') return '<div id="nudge"></div>';
  const tk = todayKey(), pp = planProgress(tk), rw = reviewWeekKey(), unread = reviewUnread();
  const checked = (state.reviewed || []).includes(rw);
  return `
    ${pp ? `<div class="w plan planline" id="planw">
      <div class="row between">
        <div><b style="font-size:16px">Today’s plan</b><div class="lbl" id="plan-sub"></div></div>
        <div class="plan-pct" id="plan-pct"></div>
      </div>
      <div class="pbarline"><i id="plan-bar"></i></div>
    </div>` : ''}
    <div class="grid2">
      <button class="w qbtn" data-plan="${tk}">
        <span class="qi">${ic('list-checks', 20)}</span>
        <span><b>${pp ? 'Edit plan' : 'Plan today'}</b><span class="lbl">${pp ? `${short(pp.planned)} planned` : 'Set your goals for today'}</span></span>
      </button>
      <button class="w qbtn" data-review>
        <span class="qi">${ic('calendar-check', 20)}${unread ? '<i class="dotnew"></i>' : ''}</span>
        <span><b>Weekly review</b><span class="lbl">${unread ? 'New · tap to read' : checked ? 'Checked ✓' : 'Last week'}</span></span>
      </button>
    </div>`;
}
/* Update blocks in place so a block can "pop" the moment it fills. */
function setBlocks(box, p) {
  const pb = box.querySelector('.pb');
  if (!pb) { box.innerHTML = planBlocksHTML(p); return; }
  const f = Math.min(5, Math.floor(p * 5 + 1e-9)), prev = +pb.dataset.f;
  pb.querySelectorAll('b').forEach((b, i) => { b.style.width = (Math.max(0, Math.min(1, p * 5 - i)) * 100).toFixed(0) + '%'; });
  pb.classList.toggle('full', p >= 1);
  if (f > prev && f > 0) { const blk = pb.children[f - 1]; blk.classList.remove('pop'); void blk.offsetWidth; blk.classList.add('pop'); }
  pb.dataset.f = f;
}
function tickTodayExtras() {
  const tk = todayKey(), pp = planProgress(tk), w = document.getElementById('planw'), plan = planFor(tk) || {};
  if (pp && w) {
    const doneN = pp.rows.filter(r => r.s >= r.t).length;
    w.querySelector('#plan-pct').textContent = `${Math.round(pp.pct * 100)}%`;
    w.querySelector('#plan-sub').textContent = `${doneN} of ${pp.rows.length} done · ${short(pp.done)} of ${short(pp.planned)}`;
    const pbar = w.querySelector('#plan-bar'); if (pbar) pbar.style.width = (Math.min(1, pp.pct) * 100).toFixed(1) + '%';
    pp.rows.forEach(r => {
      const el = w.querySelector(`[data-qid="${r.a.id}"]`); if (!el) return;
      const p = r.s / r.t, done = p >= 1, on = !!state.running[r.a.id];
      el.classList.toggle('done', done); el.classList.toggle('running', on);
      el.querySelector('.qv').textContent = done ? (r.s - r.t >= 60 ? `+${short(r.s - r.t)} extra` : 'Done') : `${short(r.s)} / ${short(r.t)}`;
      el.querySelector('.qs').textContent = done ? (on ? 'Completed · still running' : 'Completed') : on ? `Running · ${short(r.t - r.s)} to go` : `${short(r.t - r.s)} to go · tap to start`;
      setBlocks(el.querySelector('.qbx'), p);
      const qp = el.querySelector('.qplay'), want = on ? 'pause' : 'play';
      if (qp.dataset.i !== want) { qp.innerHTML = I[want]; qp.dataset.i = want; }
    });
    w.classList.toggle('done', pp.pct >= 1);
    const c = celebSet('d');
    if (pp.pct >= 1 && !c.includes('plan')) { c.push('plan'); save(); toast('Plan complete! You did everything you planned today'); confettiBurst(innerWidth / 2, innerHeight / 3, 180); chime(true); }
  }
  const n = document.getElementById('nudge');
  if (n) { const show = reminderDue(); if (show !== !!n.firstElementChild) n.innerHTML = show ? nudgeHTML() : ''; }
}
document.getElementById('v-today').addEventListener('click', e => { const q = e.target.closest('[data-qid]'); if (q) toggle(q.dataset.qid); });

/* ---------- Reminder when nothing is tracked ---------- */
function reminderDue() {
  const r = state.reminder || {}; if (!r.on || !state.activities.length) return false;
  const [h, m] = (r.time || '18:00').split(':').map(Number), now = new Date();
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m && dayTotal(todayKey()) < 60;
}
function nudgeHTML() {
  const tk = todayKey(), last7 = a => { let s = 0; for (let i = 1; i <= 7; i++) s += secs(a.id, nextKey(tk, -i)); return s; };
  const top = [...state.activities].sort((a, b) => last7(b) - last7(a)).slice(0, 3);
  return `<div class="w nudge"><div><b>Nothing tracked yet today</b><div class="lbl">Even 10 minutes keeps your streaks alive. Start one?</div></div>
    <div class="row">${top.map(a => `<button class="btn" data-quick="${a.id}">${ic(a.icon, 16)} ${esc(a.name)}</button>`).join('')}</div></div>`;
}
function sysNotify(title, body) {
  if (host && host.notify) { try { host.notify(title, body); return; } catch (e) {} }
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      const n = new Notification(title, { body, tag: 'timekeep-reminder' });
      n.onclick = () => { window.focus(); location.hash = '#today'; n.close(); };
      return;
    }
  } catch (e) {}
  toast(body);
}
function checkReminder() {
  if (!reminderDue() || state.reminded === todayKey()) return;
  state.reminded = todayKey(); save();
  sysNotify('Eye-keeper', 'You haven’t tracked anything today. Want to get started?');
  chime(false);
}
function setReminder(on) {
  state.reminder = { time: '18:00', ...(state.reminder || {}), on };
  if (on) state.reminded = '';
  save(); renderSettings();
  if (host && host.scheduleReminder) try { host.scheduleReminder(state.reminder); } catch (e) {}
  if (on && 'Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().then(p => toast(p === 'granted' ? `Reminder set for ${state.reminder.time}` : 'Notifications are off, so the reminder will show inside the app.')).catch(() => {});
  } else if (on) toast(`Reminder set for ${state.reminder.time}`);
}
function reminderRowHTML() {
  const r = state.reminder || {}, on = !!r.on;
  return askNoteRowHTML() + `<div class="setrow"><div><div class="t">Daily reminder</div><div class="d">If nothing is tracked by this time, you get a notification and a nudge on Today.</div></div>
    <div class="row"><input type="time" id="remtime" class="timeinp" value="${esc(r.time || '18:00')}" ${on ? '' : 'disabled'} aria-label="Reminder time">
    <div class="seg"><button data-rem="1" aria-pressed="${on}">On</button><button data-rem="0" aria-pressed="${!on}">Off</button></div></div></div>`;
}
document.getElementById('v-settings').addEventListener('change', e => {
  if (e.target.id !== 'remtime' || !e.target.value) return;
  state.reminder = { ...(state.reminder || {}), time: e.target.value }; state.reminded = ''; save();
  if (host && host.scheduleReminder) try { host.scheduleReminder(state.reminder); } catch (err) {}
  toast(`Reminder set for ${e.target.value}`);
});

/* ---------- Weekly review ---------- */
const reviewWeekKey = () => nextKey(weekStartKey(todayKey()), -7);
function reviewUnread() { const w = reviewWeekKey(); return !(state.reviewed || []).includes(w) && sumArr(weekTotals(w).totals) >= 60; }
function openReview(w) {
  w = w || reviewWeekKey();
  const tk = todayKey(), thisW = weekStartKey(tk), cur = weekTotals(w), prev = weekTotals(nextKey(w, -7));
  const total = sumArr(cur.totals), ptotal = sumArr(prev.totals);
  const change = ptotal >= 60 ? Math.round((total - ptotal) / ptotal * 100) : null;
  const active = cur.totals.filter(x => x >= 60).length;
  const best = Math.max(...cur.totals), bi = cur.totals.indexOf(best);
  const items = cur.per.filter(p => p.total >= 60).sort((p, q) => q.total - p.total);
  const pmap = Object.fromEntries(prev.per.map(p => [p.a.id, p.total]));
  let dGoals = 0, wGoals = 0, wGoalsMet = 0;
  state.activities.forEach(a => {
    if (a.goal) dGoals += cur.days.filter(k => secs(a.id, k) >= a.goal * 60 && goalInfo(a, k)).length;
    if (a.weekGoal) { wGoals++; if (weekSecs(a.id, w) >= a.weekGoal * 60) wGoalsMet++; }
  });
  const plans = cur.days.map(planProgress).filter(Boolean);
  const planAvg = plans.length ? Math.round(sumArr(plans.map(p => p.pct)) / plans.length * 100) : null;
  const R = recordsSummary(), isBest = R.week && R.week.k === w && total >= 3600;
  const earned = allBadges().filter(b => state.badges[b.id] && state.badges[b.id] >= w && state.badges[b.id] <= nextKey(w, 6));
  const headline = !total ? 'A quiet week. A fresh one is always a good time to start.'
    : isBest ? 'Your best week ever. Outstanding.'
    : change === null ? 'Your first tracked week. Nice start.'
    : change >= 10 ? `Up ${change}% on the week before. Great work.`
    : change <= -10 ? `Down ${-change}% on the week before. Every week is a new chance.`
    : 'About the same as the week before. Nice and steady.';
  const checked = (state.reviewed || []).includes(w), inProgress = w === thisW;
  openDlg(`${head('Weekly review')}
    <div class="navrow">
      <span class="lbl" style="margin-right:auto;font-size:14px">${esc(weekRange(w))}${inProgress ? ' · in progress' : ''}</span>
      <button class="iconbtn" data-rw="${nextKey(w, -7)}" aria-label="Previous week">${I.left}</button>
      <button class="iconbtn" data-rw="${nextKey(w, 7)}" aria-label="Next week" ${w >= thisW ? 'disabled style="opacity:.35"' : ''}>${I.right}</button>
    </div>
    <div><div class="bigt">${short(total)}</div><div class="lbl" style="font-size:14px">${esc(headline)}</div></div>
    <div class="rv-k">
      <div><div class="lbl">Vs week before</div><div class="v">${change === null ? '–' : (change >= 0 ? '+' : '') + change + '%'}</div></div>
      <div><div class="lbl">Active days</div><div class="v">${active}/7</div></div>
      <div><div class="lbl">Best day</div><div class="v">${best >= 60 ? `${esc(fmtDate(cur.days[bi], { weekday: 'short' }))} · ${short(best)}` : '–'}</div></div>
      <div><div class="lbl">Goals reached</div><div class="v">${dGoals + wGoalsMet}${wGoals ? `<span class="lbl"> · weekly ${wGoalsMet}/${wGoals}</span>` : ''}</div></div>
      ${planAvg !== null ? `<div><div class="lbl">Plans followed</div><div class="v">${planAvg}%</div></div>` : ''}
      ${items[0] ? `<div><div class="lbl">Top activity</div><div class="v">${esc(items[0].a.name)}</div></div>` : ''}
    </div>
    ${total >= 60 ? `<div class="chartwrap" style="margin-top:0">${lineSVG(cur.days, items, cur.totals)}</div>` : ''}
    ${items.length ? `<div class="breakdown">${items.map(p => { const d = p.total - (pmap[p.a.id] || 0); return `
      <div class="brow" style="--c:${p.a.color}"><span class="icon">${ic(p.a.icon, 19)}</span>
        <div style="min-width:0"><div class="nm"><span>${esc(p.a.name)}</span><span class="delta ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${short(Math.abs(d))}</span></div>
        <div class="bar"><i style="width:${(p.total / items[0].total * 100).toFixed(1)}%"></i></div></div>
        <span class="val">${short(p.total)}</span></div>`; }).join('')}</div>` : ''}
    ${earned.length ? `<div><div class="lbl" style="margin-bottom:6px">Badges earned</div><div class="chips">${earned.map(b => `<span class="chip" style="display:inline-flex;gap:6px;align-items:center">${ic(b.icon, 15)} ${esc(b.name)}</span>`).join('')}</div></div>` : ''}
    <div class="row end">
      <button class="btn ${checked ? '' : 'dark'}" data-rcheck="${w}">${checked ? I.check + ' Checked' : 'Mark as checked'}</button>
    </div>`, r => r.addEventListener('click', e => {
      const nw = e.target.closest('[data-rw]'); if (nw && !nw.disabled) return openReview(nw.dataset.rw);
      const ck = e.target.closest('[data-rcheck]');
      if (ck) {
        const list = state.reviewed = state.reviewed || [], i = list.indexOf(w);
        if (i >= 0) list.splice(i, 1); else list.push(w);
        save(); if (!document.getElementById('v-today').hidden) renderToday();
        if (i < 0) toast('Review checked');
        openReview(w); checkBadges(false);
      }
    }));
}

/* ---------- Sessions and personal records ---------- */
function announceRecord(text) { toast('New record! ' + text); confettiBurst(innerWidth / 2, innerHeight * .3, 120, ['#F5A524']); chime(true); }
function onSessionEnd(id, start, end) {
  const len = (end - start) / 1000, a = act(id); if (!a || len < 600) return;
  const prev = state.sessions.slice(0, -1), prevA = prev.filter(x => x.a === id);
  const lenOf = x => (x.e - x.s) / 1000;
  if (prev.length >= 3 && len > Math.max(...prev.map(lenOf))) announceRecord(`Longest session ever · ${a.name} ${short(len)}`);
  else if (prevA.length >= 2 && len > Math.max(...prevA.map(lenOf))) announceRecord(`Longest ${a.name} session · ${short(len)}`);
}
let recCache = null;
function buildRecCache() {
  const tk = todayKey(), per = {}; let day = 0, days = 0;
  for (const k in state.log) {
    if (k >= tk) continue;
    let t = 0; days++;
    for (const a of state.activities) { const s = state.log[k][a.id] || 0; t += s; if (s > (per[a.id] || 0)) per[a.id] = s; }
    if (t > day) day = t;
  }
  recCache = { tk, day, per, days };
}
function checkDayRecords() {
  const tk = todayKey(); if (!recCache || recCache.tk !== tk) buildRecCache();
  if (recCache.days < 3) return;
  const c = celebSet('d'), t = dayTotal(tk);
  if (recCache.day >= 1800 && t > recCache.day && !c.includes('rec:day')) { c.push('rec:day'); save(); announceRecord(`Your best day ever · ${short(t)} and counting`); return; }
  for (const a of state.activities) {
    const best = recCache.per[a.id] || 0, s = secs(a.id, tk);
    if (best >= 900 && s > best && !c.includes('rec:' + a.id)) { c.push('rec:' + a.id); save(); announceRecord(`Most ${a.name} in one day · ${short(s)}`); return; }
  }
}
function recordsSummary(id) {
  const tk = todayKey(), now = Date.now();
  const sess = [...state.sessions, ...Object.entries(state.running).map(([a, s]) => ({ a, s, e: now }))].filter(x => act(x.a) && (!id || x.a === id));
  let ls = null; sess.forEach(x => { if (!ls || x.e - x.s > ls.e - ls.s) ls = x; });
  const keys = new Set([...Object.keys(state.log), tk]);
  let bd = null, bdv = 0; keys.forEach(k => { const v = id ? secs(id, k) : dayTotal(k); if (v > bdv) { bdv = v; bd = k; } });
  let bw = null, bwv = 0; new Set([...keys].map(weekStartKey)).forEach(w => { const v = id ? weekSecs(id, w) : sumArr(state.activities.map(a => weekSecs(a.id, w))); if (v > bwv) { bwv = v; bw = w; } });
  let st = 0, sta = null; (id ? [act(id)] : state.activities).forEach(a => { const b = bestStreak(a.id); if (b > st) { st = b; sta = a; } });
  return {
    session: ls && { s: (ls.e - ls.s) / 1000, a: act(ls.a), k: keyOf(new Date(ls.s)) },
    day: bd && bdv >= 60 ? { s: bdv, k: bd } : null,
    week: bw && bwv >= 60 ? { s: bwv, k: bw } : null,
    streak: st ? { n: st, a: sta } : null,
  };
}
function detailRecordsHTML(id) {
  const R = recordsSummary(id), n = state.sessions.filter(x => x.a === id).length;
  return `<div class="w kpi"><div class="lbl">Longest session</div><div class="v">${R.session ? short(R.session.s) : '–'}</div></div>
    <div class="w kpi"><div class="lbl">Best day</div><div class="v">${R.day ? short(R.day.s) : '–'}</div>${R.day ? `<div class="lbl">${esc(shortDate(R.day.k))}</div>` : ''}</div>
    <div class="w kpi"><div class="lbl">Timer sessions</div><div class="v">${n}</div></div>`;
}

/* ---------- Badges ---------- */
const BADGES = [
  { id: 'first', name: 'First steps', desc: 'Track your first 10 minutes', icon: 'footprints', p: S => [S.total / 60, 10] },
  { id: 'h1', name: 'First hour', desc: 'Track 1 hour in total', icon: 'clock', p: S => [S.total / 3600, 1] },
  { id: 'h10', name: 'Ten hours', desc: 'Track 10 hours in total', icon: 'hourglass', p: S => [S.total / 3600, 10] },
  { id: 'h50', name: 'Fifty hours', desc: 'Track 50 hours in total', icon: 'timer', p: S => [S.total / 3600, 50] },
  { id: 'h100', name: 'Centurion', desc: 'Track 100 hours in total', icon: 'medal', p: S => [S.total / 3600, 100] },
  { id: 'h500', name: 'Master of time', desc: 'Track 500 hours in total', icon: 'crown', p: S => [S.total / 3600, 500] },
  { id: 'st3', name: 'On a roll', desc: 'A 3-day streak on any activity', icon: 'flame', p: S => [S.bestStreak, 3] },
  { id: 'st7', name: 'One week strong', desc: 'A 7-day streak on any activity', icon: 'flame', p: S => [S.bestStreak, 7] },
  { id: 'st30', name: 'Unstoppable', desc: 'A 30-day streak on any activity', icon: 'zap', p: S => [S.bestStreak, 30] },
  { id: 'st100', name: 'Legend', desc: 'A 100-day streak on any activity', icon: 'gem', p: S => [S.bestStreak, 100] },
  { id: 'g1', name: 'Goal getter', desc: 'Reach a goal for the first time', icon: 'target', p: S => [S.goalHits, 1] },
  { id: 'g10', name: 'Sharpshooter', desc: 'Reach goals 10 times', icon: 'target', p: S => [S.goalHits, 10] },
  { id: 'g50', name: 'Bullseye', desc: 'Reach goals 50 times', icon: 'trophy', p: S => [S.goalHits, 50] },
  { id: 'perfect', name: 'Perfect day', desc: 'Reach every daily goal in one day (2 or more goals)', icon: 'star', p: S => [S.perfectDays, 1] },
  { id: 'perfect7', name: 'Seven perfect days', desc: 'Have 7 perfect days', icon: 'award', p: S => [S.perfectDays, 7] },
  { id: 'planner', name: 'Planner', desc: 'Complete a day plan', icon: 'list-checks', p: S => [S.plansDone, 1] },
  { id: 'planner7', name: 'Master planner', desc: 'Complete 7 day plans', icon: 'calendar-days', p: S => [S.plansDone, 7] },
  { id: 'deep', name: 'Deep focus', desc: 'One timer session of 90 minutes', icon: 'brain', p: S => [S.longest / 60, 90] },
  { id: 'marathon', name: 'Marathon', desc: 'One timer session of 3 hours', icon: 'mountain', p: S => [S.longest / 60, 180] },
  { id: 'bigday', name: 'Big day', desc: 'Track 6 hours in one day', icon: 'zap', p: S => [S.bestDay / 3600, 6] },
  { id: 'variety', name: 'All-rounder', desc: 'Do 4 different activities in one day', icon: 'shapes', p: S => [S.maxVariety, 4] },
  { id: 'early', name: 'Early bird', desc: 'Start a session before 7:00', icon: 'sunrise', p: S => [S.early, 1] },
  { id: 'owl', name: 'Night owl', desc: 'Be tracking at 23:00 or later', icon: 'moon', p: S => [S.owl, 1] },
  { id: 'weekend', name: 'Weekend warrior', desc: 'Track 2 hours on both Saturday and Sunday', icon: 'party-popper', p: S => [S.weekend, 1] },
  { id: 'notes10', name: 'Storyteller', desc: 'Write 10 notes', icon: 'notebook-pen', p: S => [S.notes, 10] },
  { id: 'comeback', name: 'Comeback', desc: 'Come back after a break of a week or more', icon: 'rocket', p: S => [S.comeback, 1] },
  { id: 'review4', name: 'Reflective', desc: 'Check 4 weekly reviews', icon: 'calendar-check', p: S => [S.reviews, 4] },
];
const MASTERY = [10, 50, 100, 250];
function allBadges() {
  const list = BADGES.slice();
  state.activities.forEach(a => MASTERY.forEach(h => list.push({ id: `m:${a.id}:${h}`, name: `${a.name} · ${h}h`, desc: `Spend ${h} hours on ${a.name}`, icon: a.icon, mastery: true, p: S => [(S.actTotal[a.id] || 0) / 3600, h] })));
  return list;
}
function badgeStats() {
  const tk = todayKey(), keys = [...new Set([...Object.keys(state.log), tk])].filter(k => k <= tk).sort();
  const S = { total: 0, bestStreak: 0, goalHits: 0, perfectDays: 0, early: 0, owl: 0, longest: 0, bestDay: 0, maxVariety: 0, weekend: 0, plansDone: 0, notes: 0, comeback: 0, reviews: (state.reviewed || []).length, actTotal: {} };
  const dailyGoals = state.activities.filter(a => a.goal).length, active = [];
  keys.forEach(k => {
    let t = 0, variety = 0, met = 0, appl = 0;
    state.activities.forEach(a => {
      const s = secs(a.id, k); t += s; S.actTotal[a.id] = (S.actTotal[a.id] || 0) + s;
      if (s >= 600) variety++;
      if (a.goal && goalInfo(a, k)) { appl++; if (s >= a.goal * 60) { S.goalHits++; met++; } }
    });
    S.total += t; S.bestDay = Math.max(S.bestDay, t); S.maxVariety = Math.max(S.maxVariety, variety);
    if (appl >= 2 && met === appl) S.perfectDays++;
    if (t >= 60) active.push(k);
    if (dow(k) === 5 && t >= 7200 && dayTotal(nextKey(k)) >= 7200) S.weekend = 1;
    const pp = planProgress(k); if (pp && pp.pct >= 1) S.plansDone++;
  });
  new Set(keys.map(weekStartKey)).forEach(w => state.activities.forEach(a => { if (a.weekGoal && weekSecs(a.id, w) >= a.weekGoal * 60) S.goalHits++; }));
  state.activities.forEach(a => { S.bestStreak = Math.max(S.bestStreak, bestStreak(a.id)); });
  [...state.sessions, ...Object.entries(state.running).map(([a, s]) => ({ a, s, e: Date.now() }))].forEach(x => {
    const len = (x.e - x.s) / 1000, sh = new Date(x.s).getHours(), eh = new Date(x.e).getHours();
    S.longest = Math.max(S.longest, len);
    if (len >= 600 && sh >= 4 && sh < 7) S.early = 1;
    if (len >= 600 && (sh >= 23 || eh >= 23 || keyOf(new Date(x.s)) !== keyOf(new Date(x.e)))) S.owl = 1;
  });
  for (const k in (state.notes || {})) S.notes += Object.keys(state.notes[k]).length;
  for (let i = 1; i < active.length; i++) if ((dayStart(active[i]) - dayStart(active[i - 1])) / 864e5 >= 8) S.comeback = 1;
  return S;
}
function checkBadges(quiet) {
  const S = badgeStats(), got = [];
  state.badges = state.badges || {};
  allBadges().forEach(b => { const [c, t] = b.p(S); if (c >= t && !state.badges[b.id]) { state.badges[b.id] = todayKey(); got.push(b); } });
  if (got.length) {
    save();
    if (!quiet) { toast(got.length === 1 ? `Badge unlocked · ${got[0].name}` : `${got.length} badges unlocked. See them in Awards`); confettiBurst(innerWidth / 2, innerHeight * .35, 140, ['#F5A524']); chime(true); }
    if (!document.getElementById('v-awards').hidden) renderAwards();
  }
  return S;
}

/* ---------- Awards page ---------- */
function renderAwards() {
  const v = document.getElementById('v-awards'), S = checkBadges(true), list = allBadges(), R = recordsSummary();
  const gen = list.filter(b => !b.mastery), n = list.filter(b => state.badges[b.id]).length;
  const rec = (label, val, sub) => `<div class="rec"><div class="lbl">${label}</div><div class="v">${val || '–'}</div><div class="lbl">${sub || 'Not set yet'}</div></div>`;
  const tile = b => {
    const [c, t] = b.p(S), on = !!state.badges[b.id], pct = Math.min(1, c / t);
    return `<div class="badge${on ? ' on' : ''}" title="${esc(b.desc)}">
      <div class="bi">${ic(b.icon, 22)}</div>
      <div class="bn">${esc(b.name)}</div>
      <div class="bd">${on ? 'Unlocked ' + esc(shortDate(state.badges[b.id])) : esc(b.desc)}</div>
      ${on ? '' : `<div class="gbar"><i style="width:${(pct * 100).toFixed(0)}%"></i></div>`}
    </div>`;
  };
  const sorted = [...gen.filter(b => state.badges[b.id]), ...gen.filter(b => !state.badges[b.id])];
  v.innerHTML = `
    <div class="w"><div class="row between">
      <div><div class="lbl">Awards</div><div class="bigt">${n}<span class="unitv"> of ${list.length} unlocked</span></div></div>
      <div class="qi" style="width:56px;height:56px;border-radius:16px">${ic('trophy', 28)}</div>
    </div></div>
    <div class="w">
      <div class="w-title" style="margin-bottom:12px"><span>Personal records</span></div>
      <div class="recs">
        ${rec('Longest session', R.session && short(R.session.s), R.session && `${R.session.a ? esc(R.session.a.name) + ' · ' : ''}${esc(shortDate(R.session.k))}`)}
        ${rec('Best day', R.day && short(R.day.s), R.day && esc(fmtDate(R.day.k, { weekday: 'short', day: 'numeric', month: 'short' })))}
        ${rec('Best week', R.week && short(R.week.s), R.week && 'Week of ' + esc(shortDate(R.week.k)))}
        ${rec('Longest streak', R.streak && `${R.streak.n} ${R.streak.n === 1 ? 'day' : 'days'}`, R.streak && esc(R.streak.a.name))}
      </div>
      <p class="note" style="margin-top:10px">Session records count timer sessions from this update on.</p>
    </div>
    <div class="w">
      <div class="w-title" style="margin-bottom:12px"><span>Badges</span><span class="lbl">${gen.filter(b => state.badges[b.id]).length}/${gen.length}</span></div>
      <div class="badges">${sorted.map(tile).join('')}</div>
    </div>
    ${state.activities.length ? `<div class="w">
      <div class="w-title" style="margin-bottom:6px"><span>Mastery</span><span class="lbl">Hours per activity</span></div>
      ${state.activities.map(a => { const h = (S.actTotal[a.id] || 0) / 3600, next = MASTERY.find(t => h < t); return `
        <div class="mrow" style="--c:${a.color}"><span class="icon sm">${ic(a.icon, 18)}</span>
          <div style="min-width:0">
            <div class="row between"><b>${esc(a.name)}</b><span class="lbl">${short(h * 3600)}</span></div>
            <div class="tiers">${MASTERY.map(t => `<span class="${h >= t ? 'on' : ''}">${t}h</span>`).join('')}</div>
            ${next ? `<div class="gbar"><i style="width:${(h / next * 100).toFixed(0)}%"></i></div><div class="lbl" style="font-size:12px;margin-top:3px">${short((next - h) * 3600)} to ${next}h</div>` : '<div class="lbl">Every tier reached</div>'}
          </div></div>`; }).join('')}
    </div>` : ''}`;
}

/* ---------- Pop-out timer ----------
   Document Picture-in-Picture (Chrome, Edge, installed desktop apps) gives a small
   always-on-top window with real buttons. Elsewhere (Safari, iPhone) a video
   picture-in-picture shows the timer, and its play/pause button pauses or resumes. */
let pip = null, pipSig = '', pipPaused = [];
const PIP_CSS = `
  *{box-sizing:border-box} html,body{margin:0;height:100%}
  body{background:#0B0B0C;color:#fff;font:15px/1.3 -apple-system,BlinkMacSystemFont,"Inter",system-ui,sans-serif;display:grid;align-content:center;padding:12px 16px;gap:10px;user-select:none}
  .pr{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 12px}
  .pl{display:flex;align-items:center;gap:7px;color:#B9B9BE;font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;grid-column:1}
  .pd{width:8px;height:8px;border-radius:50%;flex:none}
  .pt{font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums;line-height:1;grid-column:1}
  .one .pt{font-size:min(19vw,62px)} .many .pt{font-size:28px}
  .pb{grid-column:2;grid-row:1/span 2;width:44px;height:44px;border-radius:50%;border:0;background:#fff;color:#0B0B0C;display:grid;place-items:center;cursor:pointer}
  .pe .pl{margin-bottom:6px} .pq{display:flex;align-items:center;gap:8px;width:100%;border:0;background:#222225;color:#fff;border-radius:10px;padding:8px 10px;margin-top:6px;font:inherit;font-weight:600;cursor:pointer;text-align:left}
  .pq .pp{margin-left:auto;opacity:.7}`;
function pipBody() {
  const ids = Object.keys(state.running).filter(act), tk = todayKey();
  if (!ids.length) {
    const top = state.activities.slice(0, 3);
    return `<div class="pe"><div class="pl">Nothing running · tap to start</div>${top.map(a => `<button class="pq" data-pt="${a.id}"><span class="pd" style="background:${a.color}"></span>${esc(a.name)}<span class="pp">▶</span></button>`).join('')}</div>`;
  }
  return `<div class="${ids.length > 1 ? 'many' : 'one'}" style="display:grid;gap:12px">${ids.map(id => { const a = act(id); return `
    <div class="pr"><div class="pl"><span class="pd" style="background:${a.color}"></span>${esc(a.name)}</div>
    <div class="pt" data-ptime="${id}">${clock(secs(id, tk))}</div>
    <button class="pb" data-pt="${id}" aria-label="Pause ${esc(a.name)}">${I.pause}</button></div>`; }).join('')}</div>`;
}
function drawPip() {
  if (!pip) return;
  const tk = todayKey();
  if (pip.kind === 'doc') {
    const d = pip.win.document, sig = Object.keys(state.running).join(',') + '|' + state.activities.map(a => a.id + a.name).join(',');
    if (sig !== pipSig) { pipSig = sig; d.body.innerHTML = pipBody(); }
    else d.querySelectorAll('[data-ptime]').forEach(el => { el.textContent = clock(secs(el.dataset.ptime, tk)); });
    return;
  }
  const g = pip.canvas.getContext('2d'), ids = Object.keys(state.running).filter(act), font = '-apple-system, BlinkMacSystemFont, Inter, system-ui, sans-serif';
  g.fillStyle = '#0B0B0C'; g.fillRect(0, 0, 480, 270); g.textAlign = 'center';
  if (!ids.length) { g.fillStyle = '#8E8E94'; g.font = `600 30px ${font}`; g.fillText('Paused', 240, 130); g.font = `500 20px ${font}`; g.fillText('Press play to resume', 240, 168); return; }
  const a = act(ids[0]);
  g.font = `600 24px ${font}`; g.fillStyle = '#B9B9BE';
  g.fillText(a.name + (ids.length > 1 ? `  +${ids.length - 1}` : ''), 240, 86);
  g.fillStyle = a.color; g.beginPath(); g.arc(240 - g.measureText(a.name).width / 2 - 16, 78, 6, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = `700 92px ${font}`; g.fillText(clock(secs(a.id, tk)), 240, 186);
}
function updatePipBtn() { const b = document.getElementById('popbtn'); if (b) b.innerHTML = `${I.pop} ${pip ? 'Close pop-out' : 'Pop out'}`; }
function closePip() {
  if (!pip) return;
  try { if (pip.kind === 'doc') pip.win.close(); else document.exitPictureInPicture(); } catch (e) {}
  pip = null; updatePipBtn();
}
async function popOut() {
  if (host && host.popOut) { try { host.popOut(); return; } catch (e) {} }
  if (pip) return closePip();
  if ('documentPictureInPicture' in window) {
    try {
      const win = await documentPictureInPicture.requestWindow({ width: 300, height: 170 });
      const st = win.document.createElement('style'); st.textContent = PIP_CSS; win.document.head.append(st);
      win.document.title = 'Eye-keeper';
      win.document.body.addEventListener('click', e => { const b = e.target.closest('[data-pt]'); if (b) { toggle(b.dataset.pt); pipSig = ''; drawPip(); } });
      win.addEventListener('pagehide', () => { pip = null; updatePipBtn(); });
      pip = { kind: 'doc', win }; pipSig = ''; drawPip(); updatePipBtn();
      return;
    } catch (e) { /* fall back to video picture-in-picture */ }
  }
  const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 270;
  if (!canvas.captureStream || !document.pictureInPictureEnabled) { toast('Pop-out isn’t available here. It works in Chrome, Edge, Safari and the app.'); return; }
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.className = 'pipvideo';
  document.body.append(video);
  pip = { kind: 'video', canvas, video }; drawPip();
  video.srcObject = canvas.captureStream(2);
  video.addEventListener('pause', () => { if (!pip) return; pipPaused = Object.keys(state.running); pipPaused.forEach(id => stop(id)); save(); renderAll(); drawPip(); });
  video.addEventListener('play', () => { if (!pip || !pipPaused.length) return; pipPaused.forEach(id => { if (act(id) && !state.running[id]) state.running[id] = Date.now(); }); pipPaused = []; save(); renderAll(); });
  video.addEventListener('leavepictureinpicture', () => { pip = null; video.remove(); updatePipBtn(); });
  try { await video.play(); await video.requestPictureInPicture(); updatePipBtn(); }
  catch (e) { pip = null; video.remove(); toast('Could not open the pop-out timer.'); }
}

/* ---------- Clock tick and start-up ---------- */
let lastDay = todayKey(), lastStatTick = 0, slowTick = 0;
setInterval(() => {
  if (todayKey() !== lastDay) { lastDay = todayKey(); recCache = null; renderAll(); }
  if (!document.getElementById('v-today').hidden && document.getElementById('acts')) tickToday();
  // keep live stats fresh while a timer runs (every 15 s, so the page stays calm)
  if (!document.getElementById('v-stats').hidden && Object.keys(state.running).length && Date.now() - lastStatTick > 15000 && !dlg.open && !document.querySelector('.donut.hl')) { lastStatTick = Date.now(); renderStats(); }
  if (detailId && !document.getElementById('v-detail').hidden) { const dt = document.getElementById('dt-today'); if (dt) dt.textContent = clock(secs(detailId, todayKey())); }
  tickFloat(); drawPip(); checkDayRecords();
  if (slowTick % 30 === 29 && Object.keys(state.running).length && !dlg.open && (!document.getElementById('v-day').hidden || !document.getElementById('v-week').hidden)) route();
  if (++slowTick % 30 === 0) { recCache = null; checkBadges(false); checkReminder(); }
}, 1000);
window.addEventListener('storage', e => { if (e.key === STORE_KEY) { state = load(); renderAll(); } });

/* ---------- Day agenda: what you did, as blocks on a timeline ---------- */
function renderAgenda(k) {
  const v = document.getElementById('v-day'), tk = todayKey(), now = Date.now(), ds = dayStart(k), de = dayEnd(k);
  const sess = [...state.sessions.map((x, i) => ({ ...x, i })), ...Object.entries(state.running).map(([a, s]) => ({ a, s, e: now, i: -1, live: true }))]
    .filter(x => act(x.a) && x.e > ds && x.s < de)
    .map(x => ({ ...x, s0: Math.max(x.s, ds), e0: Math.min(x.e, de) }))
    .sort((p, q) => p.s0 - q.s0);
  const timed = {}; sess.forEach(x => { timed[x.a] = (timed[x.a] || 0) + (x.e0 - x.s0) / 1000; });
  const untimed = state.activities.map(a => ({ a, s: secs(a.id, k) - (timed[a.id] || 0) })).filter(p => p.s >= 60);
  const total = dayTotal(k), PX = 52;
  const h0 = 0, h1 = 24;
  const focusH = sess.length ? Math.max(0, Math.floor((sess[0].s0 - ds) / 36e5) - 1) : k === tk ? Math.max(0, new Date(now).getHours() - 2) : 7;
  const y = t => ((t - ds) / 36e5 - h0) * PX;
  // side-by-side lanes for sessions that overlap
  const clusters = []; let cur = null;
  sess.forEach(x => { if (!cur || x.s0 >= cur.end) { cur = { items: [], end: 0, lanes: [] }; clusters.push(cur); } const ln = cur.lanes.findIndex(e => e <= x.s0); x.lane = ln >= 0 ? ln : cur.lanes.length; cur.lanes[x.lane] = x.e0; cur.items.push(x); cur.end = Math.max(cur.end, x.e0); });
  clusters.forEach(c => c.items.forEach(x => { x.n = c.lanes.length; }));
  const blocks = sess.map(x => {
    const a = act(x.a), top = y(x.s0), h = Math.max(26, y(x.e0) - top - 2), len = (x.e0 - x.s0) / 1000, small = h < 46;
    const when = `${hhmm(x.s0)} – ${x.live ? 'now' : hhmm(x.e0)}`;
    return `<button class="ablk${small ? ' small' : ''}${x.live ? ' live' : ''}" ${x.i >= 0 ? `data-sess="${x.i}"` : 'disabled'} style="--c:${a.color};top:${top.toFixed(1)}px;height:${h.toFixed(1)}px;left:calc(${x.lane} * (100% / ${x.n}));width:calc(100% / ${x.n} - 4px)" aria-label="${esc(a.name)}, ${when}">
      <b>${esc(a.name)}</b><span>${when} · ${short(len)}</span>${x.note && h > 62 ? `<em>“${esc(x.note)}”</em>` : ''}
      ${MOODS[x.mood - 1] && !small ? `<i class="amood">${ic(MOODS[x.mood - 1][0], 16)}</i>` : ''}
    </button>`;
  }).join('');
  const hours = [...Array(h1 - h0 + 1)].map((_, i) => `<div class="hr" style="top:${i * PX}px"><span>${pad(h0 + i)}</span></div>`).join('');
  const nowLine = k === tk ? `<div class="nowline" style="top:${y(now).toFixed(1)}px"></div>` : '';
  const items = state.activities.map(a => ({ a, s: secs(a.id, k) })).filter(p => p.s >= 30).sort((p, q) => q.s - p.s);
  const pp = planProgress(k);
  const title = k === tk ? 'Today' : k === nextKey(tk, -1) ? 'Yesterday' : fmtDate(k, { weekday: 'long' });
  v.innerHTML = `
    <div class="navrow">
      <button class="iconbtn" data-back aria-label="Back">${I.left}</button>
      <h2 style="margin-left:4px">${esc(title)} <span style="color:var(--muted);font-weight:600">${esc(shortDate(k))}</span></h2>
      <button class="iconbtn" data-agenda="${nextKey(k, -1)}" aria-label="Previous day">${I.left}</button>
      <button class="iconbtn" data-agenda="${nextKey(k, 1)}" aria-label="Next day">${I.right}</button>
    </div>
    <div class="w">
      <div class="row between" style="align-items:flex-start">
        <div><div class="lbl">${k > tk ? 'Not happened yet' : 'Tracked'}</div><div class="bigt">${short(total)}</div></div>
        <div class="row"><button class="btn" data-week="${k}">View week</button><button class="btn" data-plan="${k}">${pp ? 'Edit plan' : 'Plan'}</button>${k > tk ? '' : `<button class="btn dark" data-day="${k}" data-what="time">Edit time</button>`}</div>
      </div>
      ${total >= 60 ? `<div class="splitbar">${items.map(p => `<i style="flex:${p.s.toFixed(0)};background:${p.a.color}" title="${esc(p.a.name)} ${short(p.s)}"></i>`).join('')}</div>
      <div class="legendrow">${items.map(p => `<span><i style="background:${p.a.color};height:8px;width:8px;border-radius:50%"></i>${esc(p.a.name)} ${short(p.s)}</span>`).join('')}</div>` : ''}
    </div>
    ${pp ? `<div class="w"><div class="w-title" style="margin-bottom:10px"><span>Plan</span><span class="lbl">${Math.round(pp.pct * 100)}% done</span></div>
      <div class="planrows" style="margin-top:0">${pp.rows.map(r => `<div class="prow${r.s >= r.t ? ' ok' : ''}" style="--c:${r.a.color}"><span class="pn">${esc(r.a.name)}</span><span class="pbx">${planBlocksHTML(k > tk ? 0 : r.s / r.t)}</span><span class="pv">${short(r.s)} / ${short(r.t)}</span></div>`).join('')}</div></div>` : ''}
    <div class="w">
      ${sess.length ? '' : `<p class="note" style="margin-bottom:6px">${k > tk ? 'This day hasn’t happened yet.' : 'No timer sessions on this day. Sessions you time appear here as blocks.'}</p>`}
      <div class="agscroll" id="agscroll"><div class="agenda" style="height:${(h1 - h0) * PX}px">${hours}${nowLine}${blocks}</div></div>
      ${untimed.length ? `<div class="untimed"><span class="lbl">Added by hand (no time of day)</span><div class="chips">${untimed.map(p => `<span class="chip" style="display:inline-flex;gap:6px;align-items:center"><i style="width:8px;height:8px;border-radius:50%;background:${p.a.color};display:inline-block"></i>${esc(p.a.name)} ${short(p.s)}</span>`).join('')}</div></div>` : ''}
      ${sess.some(x => x.i >= 0) ? '<p class="note" style="margin-top:10px">Tap a block to add a note or how it went.</p>' : ''}
    </div>`;
  const sc = document.getElementById('agscroll'); if (sc) sc.scrollTop = focusH * PX;
}
document.getElementById('v-day').addEventListener('click', e => { const b = e.target.closest('[data-sess]'); if (b) openSessionNote(+b.dataset.sess, false); });

/* ---------- Week agenda: what you did (blocks) and what you planned ---------- */
function renderWeekAgenda(w) {
  w = weekStartKey(w);
  const v = document.getElementById('v-week'), tk = todayKey(), now = Date.now(), thisW = weekStartKey(tk);
  const days = [...Array(7)].map((_, i) => nextKey(w, i)), ws = dayStart(w), we = dayStart(nextKey(w, 7));
  const all = [...state.sessions.map((x, i) => ({ ...x, i })), ...Object.entries(state.running).map(([a, s]) => ({ a, s, e: now, i: -1, live: true }))]
    .filter(x => act(x.a) && x.e > ws && x.s < we);
  const perDay = days.map(k => {
    const ds = dayStart(k), de = dayEnd(k);
    return all.filter(x => x.e > ds && x.s < de).map(x => ({ ...x, ds, s0: Math.max(x.s, ds), e0: Math.min(x.e, de) })).sort((p, q) => p.s0 - q.s0);
  });
  const h0 = 0, h1 = 24; let firstH = 24;
  perDay.forEach(list => list.forEach(x => { firstH = Math.min(firstH, Math.floor((x.s0 - x.ds) / 36e5)); }));
  const focusH = firstH < 24 ? Math.max(0, firstH - 1) : 7;
  const PX = 60, H = (h1 - h0) * PX;
  const cols = perDay.map((list, di) => {
    const k = days[di], ds = dayStart(k), y = t => ((t - ds) / 36e5 - h0) * PX;
    const clusters = []; let cur = null;
    list.forEach(x => { if (!cur || x.s0 >= cur.end) { cur = { items: [], end: 0, lanes: [] }; clusters.push(cur); } const ln = cur.lanes.findIndex(e => e <= x.s0); x.lane = ln >= 0 ? ln : cur.lanes.length; cur.lanes[x.lane] = x.e0; cur.items.push(x); cur.end = Math.max(cur.end, x.e0); });
    clusters.forEach(c => c.items.forEach(x => { x.n = c.lanes.length; }));
    const blocks = list.map(x => { const a = act(x.a), top = y(x.s0) + 1.5, h = Math.max(8, y(x.e0) - y(x.s0) - 3);
      const inner = (x.n === 1 || x.n === 2) && h >= 22 ? `${ic(a.icon, x.n === 1 ? 16 : 13)}${x.n === 1 && h >= 52 ? `<span>${hhmm(x.s0)}</span>` : ''}` : '';
      return `<button class="wblk${x.live ? ' live' : ''}" ${x.i >= 0 ? `data-sess="${x.i}"` : 'disabled'} data-tip="${esc(a.name)}" data-tv="${hhmm(x.s0)} – ${x.live ? 'now' : hhmm(x.e0)} · ${short((x.e0 - x.s0) / 1000)}" data-tc="${a.color}" aria-label="${esc(a.name)}, ${hhmm(x.s0)} to ${x.live ? 'now' : hhmm(x.e0)}" style="--c:${a.color};top:${top.toFixed(1)}px;height:${h.toFixed(1)}px;left:calc(3px + ${x.lane} * ((100% - 6px) / ${x.n}));width:calc((100% - 6px) / ${x.n} - ${x.n > 1 ? 2 : 0}px)">${inner}</button>`; }).join('');
    const nowLine = k === tk ? `<div class="nowline" style="top:${y(now).toFixed(1)}px;left:0"></div>` : '';
    return `<div class="wcol${k === tk ? ' today' : ''}" style="height:${H}px;background-size:100% ${PX}px">${nowLine}${blocks}</div>`;
  }).join('');
  const hours = [...Array(h1 - h0 + 1)].map((_, i) => `<span style="top:${i * PX - 7}px">${pad(h0 + i)}</span>`).join('');
  const heads = days.map(k => `<button class="whd${k === tk ? ' today' : ''}" data-agenda="${k}" aria-label="Open ${esc(fmtDate(k, { weekday: 'long', day: 'numeric', month: 'long' }))}">
    <span>${esc(fmtDate(k, { weekday: 'short' }).slice(0, 2))}</span><b>${+k.slice(8)}</b><small>${dayTotal(k) >= 60 ? short(dayTotal(k)) : ''}</small></button>`).join('');
  // plan grid: activities planned this week (or done without a plan)
  const rows = state.activities.map(a => ({ a, cells: days.map(k => ({ k, t: ((planFor(k) || {})[a.id] || 0) * 60, s: secs(a.id, k) })) }))
    .filter(r => r.cells.some(c => c.t || c.s >= 60));
  let planned = 0, doneP = 0, tracked = 0;
  rows.forEach(r => r.cells.forEach(c => { planned += c.t; doneP += Math.min(c.s, c.t); tracked += c.s; }));
  const planGrid = rows.length ? `<div class="w">
      <div class="w-title" style="margin-bottom:4px"><span>Planned and done</span>${planned ? `<span class="lbl">${Math.round(doneP / planned * 100)}% of plan</span>` : ''}</div>
      <p class="note" style="margin-bottom:12px">Boxes are planned time and fill as you go. Dots are time you did without a plan.</p>
      <div class="pgrid">
        <span></span>${days.map(k => `<span class="pgh${k === tk ? ' today' : ''}">${esc(fmtDate(k, { weekday: 'short' }).slice(0, 2))}</span>`).join('')}
        ${rows.map(r => `<span class="pgn" style="--c:${r.a.color}"><span class="icon sm">${ic(r.a.icon, 16)}</span><span>${esc(r.a.name)}</span></span>${r.cells.map(c => {
          if (c.t) { const p = Math.min(1, c.s / c.t); return `<span class="pgc" style="--c:${r.a.color}" title="${esc(r.a.name)}: ${short(c.s)} of ${short(c.t)}"><span class="pcell${p >= 1 ? ' ok' : ''}"><b style="height:${(p * 100).toFixed(0)}%"></b></span><small>${short(c.t)}</small></span>`; }
          if (c.s >= 60) return `<span class="pgc" title="${esc(r.a.name)}: ${short(c.s)}, not planned"><span class="pdot" style="background:${r.a.color}"></span><small>${short(c.s)}</small></span>`;
          return '<span class="pgc"></span>';
        }).join('')}`).join('')}
      </div>
    </div>` : '';
  const total = sumArr(days.map(dayTotal));
  v.innerHTML = `
    <div class="navrow">
      <button class="iconbtn" data-back aria-label="Back">${I.left}</button>
      <h2 style="margin-left:4px">${w === thisW ? 'This week' : w === nextKey(thisW, -7) ? 'Last week' : w === nextKey(thisW, 7) ? 'Next week' : 'Week'} <span style="color:var(--muted);font-weight:600;font-size:15px">${esc(weekRange(w))}</span></h2>
      <button class="iconbtn" data-week="${nextKey(w, -7)}" aria-label="Previous week">${I.left}</button>
      <button class="iconbtn" data-week="${nextKey(w, 7)}" aria-label="Next week">${I.right}</button>
    </div>
    <div class="w row between">
      <div><div class="lbl">Tracked</div><div class="bigt">${short(total)}</div></div>
      ${planned ? `<div style="text-align:right"><div class="lbl">Planned</div><div class="bigt" style="font-size:28px">${short(planned)}</div><div class="lbl">${Math.round(doneP / planned * 100)}% done</div></div>` : `<button class="btn" data-plan="${w >= weekStartKey(tk) && w <= tk ? tk : w}">Plan a day</button>`}
    </div>
    <div class="w">
      <div class="w-title" style="margin-bottom:10px"><span>Agenda</span><span class="lbl">Tap a day to open it</span></div>
      <div class="wgrid"><span></span>${heads}</div>
      ${all.length ? '' : '<p class="note" style="margin-bottom:6px">No timer sessions this week yet. Sessions you time appear here as coloured blocks.</p>'}
      <div class="agscroll" id="wkscroll"><div class="wgrid wbody"><div class="whours" style="height:${H}px">${hours}</div>${cols}</div></div>
    </div>`;
  const sc = document.getElementById('wkscroll'); if (sc) sc.scrollTop = focusH * PX;
}
document.getElementById('v-week').addEventListener('click', e => { const b = e.target.closest('[data-sess]'); if (b) openSessionNote(+b.dataset.sess, false); });

/* Week stats: one stacked column per day, an activity per coloured segment (hover or tap for details). */
function weekBarsSVG(days, items, totals) {
  const W = 380, H = 250, L = 34, R = 6, T = 34, B = 30, n = days.length, tk = todayKey();
  const { step, top } = niceScale(Math.max(...totals, 60) / 60);
  const y = sec => T + (H - T - B) * (1 - sec / 60 / top), bw = (W - L - R) / n, w = bw * .64;
  let g = '';
  for (let t = 0; t <= top; t += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t * 60)}" y2="${y(t * 60)}" stroke-width="1"/><text x="${L - 8}" y="${y(t * 60) + 4}" text-anchor="end">${t ? short(t * 60) : '0'}</text>`;
  const best = Math.max(...totals), bi = totals.indexOf(best);
  days.forEach((k, i) => {
    const x = L + i * bw + (bw - w) / 2, wd = fmtDate(k, { weekday: 'long' });
    if (k > tk) g += `<rect x="${x.toFixed(1)}" y="${y(0) - 4}" width="${w.toFixed(1)}" height="4" rx="2" style="fill:var(--line)"/>`;
    let acc = 0;
    items.forEach(p => {
      const v = p.daily[i]; if (v < 30) return;
      const y1 = y(acc + v), y0 = y(acc), h = Math.max(3, y0 - y1 - 2);
      g += `<rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${p.a.color}" data-tip="${esc(p.a.name)}" data-tv="${esc(wd)} · ${short(v)}" data-tc="${p.a.color}" style="cursor:pointer"/>`;
      acc += v;
    });
    const isBest = i === bi && best >= 60;
    if (totals[i] >= 60) g += `<text x="${(x + w / 2).toFixed(1)}" y="${(y(totals[i]) - 15).toFixed(1)}" text-anchor="middle" style="fill:${isBest ? 'var(--ink)' : 'var(--muted)'};font-weight:${isBest ? 800 : 600}">${isBest ? 'Best · ' : ''}${short(totals[i])}</text>`;
    g += `<text x="${(x + w / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle"${k === tk ? ' style="fill:var(--ink);font-weight:800"' : ''}>${esc(fmtDate(k, { weekday: 'short' }))} ${+k.slice(8)}</text>`;
  });
  const upto = days.filter(k => k <= tk).length;
  if (upto) {
    const cx = i => L + i * bw + bw / 2, shown = totals.slice(0, upto);
    g += `<polyline points="${shown.map((v, i) => `${cx(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" style="stroke:var(--ink)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`;
    shown.forEach((v, i) => { const big = i === bi && best >= 60; g += `<circle cx="${cx(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${big ? 6.5 : 4.5}" style="fill:${big ? 'var(--ink)' : 'var(--surface)'};stroke:var(--ink);cursor:pointer" stroke-width="2.2" data-tip="Total" data-tv="${esc(fmtDate(days[i], { weekday: 'long' }))} · ${short(v)}"/>`; });
  }
  return `<svg class="fit" viewBox="0 0 ${W} ${H}" role="img" aria-label="Time per day, split by activity, with a line for the daily total">${g}</svg>`;
}
const actLegendHTML = items => `<div class="legendrow"><span><i style="background:var(--ink);height:3px;width:16px"></i>Total</span>${items.map(p => `<span><i style="background:${p.a.color};height:10px;width:10px;border-radius:3px"></i>${esc(p.a.name)} ${short(p.total)}</span>`).join('')}</div>`;

/* One tooltip for every chart: hover (or tap) a bar, point or segment to see what it is. */
const ctip = document.createElement('div'); ctip.className = 'ctip'; ctip.hidden = true; document.body.append(ctip);
function chartTip(e) {
  const el = e.target.closest && e.target.closest('[data-tip], .chartwrap rect, .chartwrap circle');
  if (!el) { ctip.hidden = true; return; }
  if (!el.dataset.tip) {
    const t = el.querySelector('title'); if (!t) { ctip.hidden = true; return; }
    const [nm, ...rest] = t.textContent.split(': ');
    el.dataset.tip = nm; el.dataset.tv = rest.join(': '); el.dataset.tc = el.getAttribute('fill') || ''; t.remove();
  }
  const c = /^#[0-9a-fA-F]{3,8}$/.test(el.dataset.tc || '') ? el.dataset.tc : '';
  ctip.innerHTML = `<b>${c ? `<i style="background:${c}"></i>` : ''}${esc(el.dataset.tip)}</b>${el.dataset.tv ? `<span>${esc(el.dataset.tv)}</span>` : ''}`;
  ctip.hidden = false;
  const r = ctip.getBoundingClientRect(), x = Math.max(r.width / 2 + 8, Math.min(innerWidth - r.width / 2 - 8, e.clientX));
  ctip.style.left = x + 'px'; ctip.style.top = Math.max(r.height + 8, e.clientY - 14) + 'px';
}
document.addEventListener('pointermove', chartTip);
document.addEventListener('pointerdown', chartTip);
addEventListener('scroll', () => { ctip.hidden = true; }, { passive: true });

/* Scroll-wheel picker (hours / minutes): snaps to the middle row, like a phone clock picker. */
const WH = 44;
function wheelGet(el) { return +(el.dataset.val || 0); }
function wheelMark(el, i) { el.querySelectorAll('.wi').forEach((x, j) => { x.classList.toggle('on', j === i); x.setAttribute('aria-selected', j === i); }); }
function wheelSet(el, v, smooth) {
  const items = [...el.querySelectorAll('.wi')], i = Math.max(0, items.findIndex(x => +x.dataset.v === v));
  el.dataset.val = items[i].dataset.v; wheelMark(el, i);
  el._lock = Date.now() + (smooth ? 700 : 350);   // ignore our own scroll events while it moves
  if (smooth) el.scrollTo({ top: i * WH, behavior: 'smooth' });
  else { el.style.scrollSnapType = 'none'; el.scrollTop = i * WH; setTimeout(() => { el.style.scrollSnapType = ''; }, 30); }
  // A wheel inside a window that is still opening may not be laid out yet: put it in place again shortly.
  if (!smooth) [40, 120, 300].forEach(t => setTimeout(() => {
    const j = items.findIndex(x => x.dataset.v === el.dataset.val);
    if (el.clientHeight && Math.abs(el.scrollTop - j * WH) > 2) { el._lock = Date.now() + 200; el.style.scrollSnapType = 'none'; el.scrollTop = j * WH; setTimeout(() => { el.style.scrollSnapType = ''; }, 30); }
  }, t));
}
function wheelInit(el, v) {
  el.dataset.val = v; wheelMark(el, [...el.querySelectorAll('.wi')].findIndex(x => +x.dataset.v === v));
  setTimeout(() => wheelSet(el, v), 0);
  el.addEventListener('scroll', () => {
    if (!el.clientHeight || Date.now() < (el._lock || 0)) return;
    const items = el.querySelectorAll('.wi'), i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / WH)));
    el.dataset.val = items[i].dataset.v; wheelMark(el, i);
  }, { passive: true });
  const vals = [...el.querySelectorAll('.wi')].map(x => +x.dataset.v), step = vals[1] - vals[0], max = vals[vals.length - 1];
  const commit = n => wheelSet(el, Math.max(0, Math.min(max, Math.round(n / step) * step)), true);
  // Tap the selected number to type it
  el.addEventListener('click', e => {
    const it = e.target.closest('.wi'); if (!it || e.target.closest('input')) return;
    if (!it.classList.contains('on')) return wheelSet(el, +it.dataset.v, true);
    const label = it.textContent, inp = document.createElement('input');
    inp.type = 'number'; inp.inputMode = 'numeric'; inp.min = 0; inp.max = max; inp.step = step; inp.className = 'wi-inp'; inp.value = it.dataset.v;
    inp.setAttribute('aria-label', el.getAttribute('aria-label'));
    it.textContent = ''; it.append(inp); inp.focus(); inp.select();
    let cancel = false;
    inp.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); inp.blur(); } if (ev.key === 'Escape') { ev.preventDefault(); cancel = true; inp.blur(); } });
    inp.addEventListener('blur', () => { const n = parseInt(inp.value, 10); it.textContent = label; if (!cancel && !isNaN(n)) commit(n); el.focus({ preventScroll: true }); }, { once: true });
  });
  // Or just type digits while the wheel has focus (e.g. 1 then 5 = 15)
  let buf = '', bufT;
  el.addEventListener('keydown', e => {
    if (/^\d$/.test(e.key)) { e.preventDefault(); buf = (buf + e.key).slice(-2); clearTimeout(bufT); bufT = setTimeout(() => { buf = ''; }, 1200); commit(+buf); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...el.querySelectorAll('.wi')], i = items.findIndex(x => x.dataset.v === el.dataset.val) + (e.key === 'ArrowDown' ? 1 : -1);
    if (items[i]) wheelSet(el, +items[i].dataset.v, true);
  });
}

(function migratePlans() {
  state.planRules = state.planRules || [];
  const t = state.planTpl || {};
  Object.keys(t).forEach(d => { if (Object.keys(t[d] || {}).length) state.planRules.push({ id: uid(), repeat: 'weekly', days: [+d], from: '2000-01-01', until: null, mins: t[d] }); });
  state.planTpl = {}; save();
})();
applyTheme(); route();
safetyStart();
setTimeout(() => { checkBadges(false); checkReminder(); }, 1500);

/* ---------- Session notes: a friendly check-in after each timer session ---------- */
const MOODS = [['frown', 'Tough'], ['meh', 'Okay'], ['smile', 'Good'], ['laugh', 'Great'], ['flame', 'On fire']];
const SESSION_CHIPS = ['Felt focused', 'Got distracted', 'Learned something new', 'Hard but done', 'Personal best'];
const NOTE_HINTS = { life: 'e.g. Planted tomatoes, checked the monthly budget', fitness: 'e.g. 5k at an easy pace, legs felt strong', study: 'e.g. Chapter 4 and 20 practice questions', lang: 'e.g. 30 new words, talked about travel', code: 'e.g. Fixed the login bug, started the API', creative: 'e.g. Sketched two portraits', mind: 'e.g. 10 minutes of breathing, calmer after', work: 'e.g. Finished the report draft', read: 'e.g. Read 40 pages' };
const hhmm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function noteHint(a) {
  const ar = AREAS.find(x => x.items.some(([n]) => n.toLowerCase() === a.name.toLowerCase()));
  return (ar && NOTE_HINTS[ar.id]) || 'e.g. What you worked on and how it felt';
}
function openSessionNote(i, fresh) {
  const x = state.sessions[i]; if (!x) return;
  const a = act(x.a); if (!a) return;
  const len = (x.e - x.s) / 1000;
  const past = [...new Set(state.sessions.filter((y, j) => j !== i && y.a === x.a && y.note).map(y => y.note).reverse())].filter(n => n.length <= 40).slice(0, 3);
  const chips = [...past, ...SESSION_CHIPS.filter(c => !past.includes(c))].slice(0, 7);
  openDlg(`
    <div class="sess-head" style="--c:${a.color}">
      <span class="icon">${ic(a.icon, 22)}</span>
      <div style="min-width:0">
        <div class="lbl">${fresh ? 'Nice work. Session saved' : esc(fmtDate(keyOf(new Date(x.s)), { weekday: 'long', day: 'numeric', month: 'short' }))}</div>
        <div class="sess-t">${esc(a.name)} · ${short(len)}</div>
        <div class="lbl">${hhmm(x.s)} – ${hhmm(x.e)}</div>
      </div>
      <button class="iconbtn" data-close aria-label="Close">${I.close}</button>
    </div>
    <div><div class="q">How did it go?</div>
      <div class="moods">${MOODS.map(([icn, l], j) => `<button type="button" data-mood="${j + 1}" aria-pressed="${x.mood === j + 1}">${ic(icn, 26)}<span>${l}</span></button>`).join('')}</div></div>
    <div><div class="q">What did you do? <span class="lbl" style="font-weight:500">Optional</span></div>
      <textarea id="snote" rows="3" maxlength="400" placeholder="${esc(noteHint(a))}">${esc(x.note || '')}</textarea>
      <div class="chips">${chips.map(c => `<button type="button" class="chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
    ${fresh ? `<label class="checkrow" style="font-size:13px;color:var(--muted)"><input type="checkbox" id="snoask"> Don't ask after every session</label>` : ''}
    <div class="row end"><button class="btn ghost" data-close>${fresh ? 'Skip' : 'Cancel'}</button><button class="btn dark" id="ssave">Save</button></div>`, r => {
    let mood = x.mood || 0;
    const ta = r.querySelector('#snote');
    r.addEventListener('click', e => {
      const m = e.target.closest('[data-mood]');
      if (m) { mood = mood === +m.dataset.mood ? 0 : +m.dataset.mood; r.querySelectorAll('[data-mood]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.mood === mood)); }
      const c = e.target.closest('[data-chip]');
      if (c) { const v = ta.value.trim(); ta.value = v ? `${v}${/[.,!?]$/.test(v) ? '' : ','} ${c.dataset.chip.toLowerCase()}` : c.dataset.chip; ta.focus(); }
    });
    const na = r.querySelector('#snoask');
    if (na) na.addEventListener('change', () => { state.askNote = !na.checked; save(); if (na.checked) toast('Turn it back on any time in Settings'); });
    const doSave = () => {
      x.note = ta.value.trim().slice(0, 400) || undefined; x.mood = mood || undefined;
      save(); closeDlg(); toast(x.note || x.mood ? 'Note saved' : 'Saved');
      if (detailId && !document.getElementById('v-detail').hidden) renderDetail(detailId);
    };
    r.querySelector('#ssave').onclick = doSave;
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); doSave(); } });
    if (!fresh) ta.focus();
  });
}
function historyHTML(id, hist) {
  if (!hist.length) return '<div class="empty">Nothing tracked yet. Start the timer to build your history.</div>';
  const a = act(id);
  return `<div class="hist">${hist.map(k => {
    const s = secs(id, k), n = noteOf(k, id), ok = a.goal && s >= a.goal * 60;
    const ss = state.sessions.map((x, i) => ({ x, i })).filter(({ x }) => x.a === id && keyOf(new Date(x.s)) === k);
    return `<div class="hday">
      <button class="hrow" data-day="${k}" data-focus="${id}" data-what="note">
        <span class="hd">${esc(fmtDate(k, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>
        <span class="hn">${n ? esc(n) : `<span class="lbl">${ss.length ? 'Day note' : 'Add a note'}</span>`}</span>
        <span class="ht${ok ? ' ok' : ''}">${short(s)}</span>
      </button>
      ${ss.map(({ x, i }) => `<button class="hsess" data-sess="${i}" aria-label="Session at ${hhmm(x.s)}, edit note">
        <span class="hst">${hhmm(x.s)}</span>
        <span class="hsm">${MOODS[x.mood - 1] ? ic(MOODS[x.mood - 1][0], 16) : ''}</span>
        <span class="hsn">${x.note ? esc(x.note) : '<span class="lbl">How did it go? Add a note</span>'}</span>
        <span class="hsd">${short((x.e - x.s) / 1000)}</span>
      </button>`).join('')}
    </div>`; }).join('')}</div>`;
}
document.getElementById('v-detail').addEventListener('click', e => { const b = e.target.closest('[data-sess]'); if (b) openSessionNote(+b.dataset.sess, false); });
function askNoteRowHTML() {
  const on = state.askNote !== false;
  return `<div class="setrow"><div><div class="t">Session check-in</div><div class="d">When you stop a timer, ask how it went and what you did.</div></div>
    <div class="seg"><button data-asknote="1" aria-pressed="${on}">On</button><button data-asknote="0" aria-pressed="${!on}">Off</button></div></div>`;
}
document.getElementById('v-settings').addEventListener('click', e => { const b = e.target.closest('[data-asknote]'); if (b) { state.askNote = b.dataset.asknote === '1'; save(); renderSettings(); } });
