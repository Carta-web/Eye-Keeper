'use strict';
/* Extra icon: a running figure (the icon set has no runner). Added before the data loads so saved activities keep it. */
const RUNNER_SVG = '<circle cx="14.5" cy="4" r="2"/><path d="M5.5 11.5l3-3 4-.5 3 3.5h3.5"/><path d="M12.5 8l-2 5.5 3.5 2.5-1 5"/><path d="M10.5 13.5L8 17.5H4.5"/>';
try {
  if (!ICON_SVG['person-running']) ICON_SVG['person-running'] = RUNNER_SVG;
  if (Array.isArray(ICON_ALL) && !ICON_ALL.includes('person-running')) ICON_ALL.unshift('person-running');
  if (Array.isArray(ICON_POPULAR) && !ICON_POPULAR.includes('person-running')) ICON_POPULAR.unshift('person-running');
  if (typeof ICON_WORDS === 'object' && ICON_WORDS) ICON_WORDS['person-running'] = 'run running runner jog jogging sprint marathon sport fitness';
  const _icRaw = ic;
  ic = function (name, size) {
    if (name !== 'person-running') return _icRaw.apply(this, arguments);
    const s = size || 22;
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RUNNER_SVG}</svg>`;
  };
} catch (e) {}
/* ---------- Data ---------- */
const AREAS = [
  { id: 'fitness', name: 'Fitness', items: [['Running','person-running'],['Gym','dumbbell'],['Yoga','person-standing'],['Cycling','bike'],['Swimming','waves'],['Stretching','activity'],['Walking','route']] },
  { id: 'study', name: 'Studying', items: [['Study session','book-open'],['Homework','pencil-line'],['Exam prep','clipboard-check'],['Revising notes','notebook-pen'],['Research','flask-conical']] },
  { id: 'lang', name: 'Language learning', items: [['Vocabulary','languages'],['Listening','headphones'],['Speaking practice','message-circle'],['Grammar','book-a'],['Language app','smartphone'],['Watching in the language','tv']] },
  { id: 'code', name: 'Coding', items: [['Coding','code'],['Side project','rocket'],['Learning to code','terminal'],['Algorithms','puzzle'],['Debugging','bug']] },
  { id: 'creative', name: 'Creative', items: [['Drawing','palette'],['Music practice','guitar'],['Writing','pen-tool'],['Photography','camera'],['Video editing','clapperboard'],['Painting','paintbrush']] },
  { id: 'mind', name: 'Mind & health', items: [['Meditation','flower2'],['Journaling','notebook-text'],['Cooking','cooking-pot'],['Cleaning','sparkles'],['Screen-free time','leaf'],['Chess and puzzles','crown']] },
  { id: 'work', name: 'Work', items: [['Deep work','target'],['Emails','mail'],['Meetings','users'],['Planning','calendar-days'],['Admin','paperclip']] },
  { id: 'read', name: 'Reading', items: [['Reading a book','book'],['Articles','newspaper'],['Audiobook','audio-lines'],['Podcast','podcast']] },
  { id: 'life', name: 'Home & money', items: [['Gardening','sprout'],['Budgeting and finance','piggy-bank']] },
];
const COLORS = ['#3D63F5','#E5484D','#12A594','#F5A524','#8E4EC6','#E5489A','#3E9B4F','#F76B15','#0091FF','#7C7C84'];
const STORE_KEY = 'timekeep.v1';

let state = load();
/* Running activities that still use the footprints icon get the new runner. */
if (state.activities.some(a => /^(running|run|jogging)$/i.test(a.name.trim()) && a.icon === 'footprints')) {
  state.activities.forEach(a => { if (/^(running|run|jogging)$/i.test(a.name.trim()) && a.icon === 'footprints') a.icon = 'person-running'; });
  try { localStorage.setItem('timekeep.v1', JSON.stringify(state)); } catch (e) {}
}
function blank() { return { activities: [], log: {}, running: {}, theme: 'system', onboarded: false, celebrated: {}, sound: true, notes: {}, sessions: [], plans: {}, planTpl: {}, planRules: [], badges: {}, reviewed: [], reminder: { on: false, time: '18:00' }, reminded: '', askNote: true }; }
function load() {
  try { const s = JSON.parse(localStorage.getItem(STORE_KEY)); if (s && Array.isArray(s.activities)) return migrate(Object.assign(blank(), s)); } catch (e) {}
  return blank();
}
function migrate(st) { st.activities.forEach(a => { if (!ICON_SVG[a.icon]) a.icon = EMOJI_TO_ICON[a.icon] || 'clock'; }); return st; }
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }

/* ---------- Time helpers ---------- */
const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => keyOf(new Date());
function dayStart(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }
function nextKey(key, delta = 1) { const [y, m, d] = key.split('-').map(Number); return keyOf(new Date(y, m - 1, d + delta)); }
function dayEnd(key) { return dayStart(nextKey(key)); }
function runningPart(id, key, now = Date.now()) {
  const st = state.running[id]; if (!st) return 0;
  const a = Math.max(st, dayStart(key)), b = Math.min(now, dayEnd(key));
  return b > a ? (b - a) / 1000 : 0;
}
function secs(id, key) { return ((state.log[key] || {})[id] || 0) + runningPart(id, key); }
function dayTotal(key) { return state.activities.reduce((s, a) => s + secs(a.id, key), 0); }
function clock(s) { s = Math.floor(s); const h = Math.floor(s / 3600); return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; }
function short(s) {
  const m = Math.round(s / 60); if (s > 0 && m === 0) return '<1m';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}
const fmtDate = (key, o) => new Date(dayStart(key)).toLocaleDateString('en-GB', o);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const act = id => state.activities.find(a => a.id === id);

/* ---------- Timer actions ---------- */
function addRange(id, from, to) {
  let k = keyOf(new Date(from));
  while (from < to) {
    const end = Math.min(to, dayEnd(k));
    state.log[k] = state.log[k] || {};
    state.log[k][id] = (state.log[k][id] || 0) + (end - from) / 1000;
    from = end; k = nextKey(k);
  }
}
function stop(id) {
  const st = state.running[id]; if (!st) return;
  const now = Date.now(); addRange(id, st, now); delete state.running[id];
  if (now - st >= 60000) { state.sessions.push({ a: id, s: st, e: now }); onSessionEnd(id, st, now); }
}
function toggle(id) {
  const was = !!state.running[id];
  if (was) stop(id); else state.running[id] = Date.now();
  save(); renderToday(); tickFloat();
  if (was && state.askNote !== false && !dlg.open) {
    const i = state.sessions.length - 1, x = state.sessions[i];
    if (x && x.a === id && Date.now() - x.e < 3000) openSessionNote(i, true);
  }
}

function streak(id) {
  let k = todayKey(), n = 0;
  if (secs(id, k) < 60) k = nextKey(k, -1);
  while (secs(id, k) >= 60 && n < 3660) { n++; k = nextKey(k, -1); }
  return n;
}
function bestStreak(id) {
  const keys = Object.keys(state.log).filter(k => secs(id, k) >= 60);
  if (secs(id, todayKey()) >= 60 && !keys.includes(todayKey())) keys.push(todayKey());
  keys.sort();
  let best = 0, cur = 0, prev = null;
  for (const k of keys) { cur = prev && nextKey(prev) === k ? cur + 1 : 1; best = Math.max(best, cur); prev = k; }
  return best;
}

let toastT;
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2200); }

const I = {
  play: '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
  pause: '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.2"/><rect x="14" y="4" width="5" height="16" rx="1.2"/></svg>',
  more: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  left: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
  right: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
  plus: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

/* ---------- Today ---------- */
function renderToday() {
  const v = document.getElementById('v-today');
  if (!state.activities.length) { renderOnboarding(v); return; }
  const now = new Date();
  v.innerHTML = `
    <div class="hero">
    <div class="todayhead">
      <h1>${esc(now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}</h1>
        <a class="gear" href="#settings" aria-label="Settings" title="Settings"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></a>
    </div>
    <div class="herototal">
      <div class="row between">
        <span class="lbl">Tracked today</span>
        <div class="row"><button class="btn" data-do="popout" id="popbtn" title="A small timer window that stays on top of other apps">${I.pop} ${pip ? 'Close pop-out' : 'Pop out'}</button></div>
      </div>
      <div class="big" id="todaytotal"></div>
      <div class="lbl" id="todaysum"></div>
    </div>
    </div>
    <div class="w tilesw">
      <div class="acts tiles" id="acts">
        ${(() => { const pl = planFor(todayKey()) || {}; return state.activities.map((a, i) => ({ a, i })).sort((p, q) => !!pl[q.a.id] - !!pl[p.a.id] || p.i - q.i).map(x => x.a); })().map(a => `
          <article class="act" data-id="${a.id}" role="button" tabindex="0" aria-label="Start or pause ${esc(a.name)}">
            <button class="more" data-do="menu" aria-label="Options for ${esc(a.name)}">${I.more}</button>
            <div class="ring">
              ${LEDS_SVG}
              <div class="disc"><span class="ricon">${ic(a.icon, 52)}</span></div>
              <span class="goalchk" hidden><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
            </div>
            <div class="name">${esc(a.name)}</div>
            <div class="tt pt"></div>
            <div class="meta"></div>
          </article>`).join('')}
        <button class="act-add" data-do="add" aria-label="Add activity"><span class="ring"><span class="disc">${I.plus}</span></span><span class="name">Add</span></button>
      </div>
    </div>
    <p class="note" style="text-align:center">Tap a circle to start or pause. Several can run together.</p>
    ${todayExtrasHTML('top')}
    ${todayExtrasHTML('bottom')}`;
  tickToday();
}

/* Neon ring around each activity button: a glowing tube that fills as the goal fills. */
const NEON_C = 2 * Math.PI * 53;
const LEDS_SVG = `<svg class="neon" viewBox="0 0 120 120" aria-hidden="true">
  <circle class="nt" cx="60" cy="60" r="53"/>
  <circle class="np" cx="60" cy="60" r="53" transform="rotate(-90 60 60)" stroke-dasharray="${NEON_C.toFixed(2)}" stroke-dashoffset="${NEON_C.toFixed(2)}"/>
  <circle class="ni" cx="60" cy="60" r="46"/></svg>`;
function setLeds(el, p, on) {
  const np = el.querySelector('.np'); if (!np) return;
  np.style.strokeDashoffset = (NEON_C * (1 - Math.max(0, Math.min(1, p)))).toFixed(2);
}
function weekStartKey(key) { const d = new Date(dayStart(key)); return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7)); }
function weekSecs(id, key) { let k = weekStartKey(key), s = 0; for (let i = 0; i < 7; i++) { s += secs(id, k); k = nextKey(k); } return s; }
function goalInfo(a, k = todayKey()) {
  if (a.goal) { if (a.goalDays && a.goalDays.length && !a.goalDays.includes((new Date(dayStart(k)).getDay() + 6) % 7)) return null; const s = secs(a.id, k), t = a.goal * 60; return { week: false, s, t, p: Math.min(1, s / t) }; }
  if (a.weekGoal) { const s = weekSecs(a.id, k), t = a.weekGoal * 60; return { week: true, s, t, p: Math.min(1, s / t) }; }
  return null;
}
const goalDesc = a => a.goal ? (a.goalDays && a.goalDays.length ? `Goal ${short(a.goal * 60)} on ${a.goalDays.slice().sort().map(d => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][d]).join(', ')}` : `Goal ${short(a.goal * 60)} a day`) : a.weekGoal ? `Goal ${short(a.weekGoal * 60)} a week` : 'No goal';
const noteOf = (k, id) => ((state.notes || {})[k] || {})[id] || '';

function tickToday() {
  const k = todayKey(), now = new Date();
  const frac = (now - dayStart(k)) / 864e5;
  const pct = document.getElementById('daypct'); if (pct) pct.textContent = Math.floor(frac * 100) + '%';
  document.querySelectorAll('#daydots i').forEach((d, i) => d.classList.toggle('on', i < Math.floor(frac * 24)));
  let running = 0, goals = 0, met = 0;
  document.querySelectorAll('#acts .act').forEach(el => {
    const a = act(el.dataset.id); if (!a) return;
    const s = secs(a.id, k), on = !!state.running[a.id];
    if (on) running++;
    el.classList.toggle('running', on);
    el.querySelector('.pt').textContent = clock(s);
    const pi = el.querySelector('.pi'), want = on ? 'pause' : 'play';
    if (pi && pi.dataset.i !== want) { pi.innerHTML = I[want]; pi.dataset.i = want; }
    const parts = [];
    if (on) parts.push('<span><span class="live"></span>Running</span>');
    const g = goalInfo(a, k), chk = el.querySelector('.goalchk'), bar = el.querySelector('.gbar i');
    if (g) {
      goals++; const done = g.p >= 1; if (done) met++;
      el.classList.toggle('done', done); chk.hidden = !done;
      if (bar) { bar.parentElement.hidden = false; bar.style.width = (g.p * 100).toFixed(1) + '%'; }
      setLeds(el, g.p, on);
      parts.push(`<span>${done ? `${g.week ? 'Weekly goal' : 'Goal'} reached · ${short(g.s)}` : `${short(g.s)} of ${short(g.t)}${g.week ? ' this week' : ''}`}</span>`);
      const c = celebSet(g.week ? 'w' : 'd');
      if (done && !c.includes(a.id)) { c.push(a.id); save(); celebrate(el, a, g.week); }
      else if (!done && c.includes(a.id)) { c.splice(c.indexOf(a.id), 1); save(); }
    } else { el.classList.remove('done'); chk.hidden = true; if (bar) bar.parentElement.hidden = true; setLeds(el, 0, on); }
    /* A plan for today wins over the daily goal: the ring and the blocks show the plan. */
    const plm = (planFor(k) || {})[a.id];
    if (plm) {
      const pt = plm * 60, pp = s / pt;
      setLeds(el, pp, on);
      if (pp >= 1) el.classList.add('done');
      if (!g) parts.push(`<span>${pp >= 1 ? 'Plan done' : `${short(pt - s)} left`}</span>`);
    }
    const st = streak(a.id); if (st >= 2) parts.push(`<span>🔥 ${st}</span>`);
    if (noteOf(k, a.id)) parts.push('<span>✎ Note</span>');
    const html = parts.join('') || '<span>Not started</span>';
    const meta = el.querySelector('.meta'); if (meta.innerHTML !== html) meta.innerHTML = html;
  });
  if (goals > 1) {
    const c = celebSet('d');
    if (met === goals && !c.includes('*')) { c.push('*'); save(); setTimeout(() => { toast('Perfect day! Every goal reached'); confettiBurst(innerWidth / 2, innerHeight / 3, 200); chime(true); }, 900); }
    else if (met < goals && c.includes('*')) { c.splice(c.indexOf('*'), 1); save(); }
  }
  const tt = document.getElementById('todaytotal'); if (tt) tt.textContent = short(dayTotal(k));
  const sum = document.getElementById('todaysum');
  if (sum) sum.textContent = [running ? `${running} running` : 'Nothing running', goals ? `${met} of ${goals} goals reached` : ''].filter(Boolean).join(' · ');
  tickTodayExtras();
}

/* ---------- Celebration ---------- */
function celebSet(scope) {
  const tk = todayKey(), dk = 'd:' + tk, wk = 'w:' + weekStartKey(tk), c = state.celebrated || (state.celebrated = {});
  for (const x in c) if (x !== dk && x !== wk) delete c[x];
  const key = scope === 'w' ? wk : dk; return c[key] || (c[key] = []);
}
function celebrate(el, a, week) {
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  const r = el.getBoundingClientRect();
  confettiBurst(r.right - 70, r.top + r.height / 2, week ? 150 : 90, [a.color]);
  chime(week);
  toast(`${week ? 'Weekly goal' : 'Goal'} reached · ${a.name}`);
}
let confettiPs = [], confettiRunning = false;
function confettiBurst(x, y, n, extra = []) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let cv = document.getElementById('confetti');
  if (!cv) { cv = document.createElement('canvas'); cv.id = 'confetti'; document.body.append(cv); }
  const cols = [...extra, '#18925A', '#F5A524', '#3D63F5', '#E5484D', '#8E4EC6'];
  for (let i = 0; i < n; i++) {
    const ang = -Math.PI / 2 + (Math.random() - .5) * Math.PI * 1.4, sp = 5 + Math.random() * 9;
    confettiPs.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: Math.random() * 6.3, vr: (Math.random() - .5) * .45,
      w: 5 + Math.random() * 6, h: 3 + Math.random() * 4, c: cols[i % cols.length], life: 1 });
  }
  if (!confettiRunning) { confettiRunning = true; requestAnimationFrame(confettiFrame); }
}
function confettiFrame() {
  const cv = document.getElementById('confetti'), dpr = devicePixelRatio || 1;
  if (cv.width !== innerWidth * dpr) { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
  confettiPs.forEach(p => {
    p.vy += .3; p.vx *= .985; p.vy *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= .009;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2)); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
  });
  confettiPs = confettiPs.filter(p => p.life > 0 && p.y < innerHeight + 40);
  if (confettiPs.length) requestAnimationFrame(confettiFrame); else { confettiRunning = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}
let actx = null;
document.addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) {} });
function chime(big) {
  if (state.sound === false || !actx) return;
  try {
    const notes = big ? [523.25, 659.25, 783.99, 1046.5] : [783.99, 1174.66];
    notes.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * .1;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .015); g.gain.exponentialRampToValueAtTime(.001, t + .6);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + .65);
    });
  } catch (e) {}
}

/* ---------- Floating timer ---------- */
function tickFloat() {
  const ids = Object.keys(state.running).filter(act), f = document.getElementById('float');
  const onToday = !document.getElementById('v-today').hidden;
  if (!ids.length) { f.hidden = true; document.title = 'Eye-keeper'; return; }
  const a = act(ids[0]), t = clock(secs(a.id, todayKey()));
  document.title = `${t} · ${a.name}`;
  f.hidden = onToday;
  f.innerHTML = `<small>${esc(a.name)}${ids.length > 1 ? ` +${ids.length - 1}` : ''}</small>${t}`;
}
document.getElementById('float').onclick = () => { location.hash = '#today'; };
document.querySelector('.dock-add').onclick = () => openAdd('sugg');
document.querySelector('main').addEventListener('keydown', e => {
  const card = e.target.matches('#acts .act') && e.target;
  if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(card.dataset.id); }
});

/* ---------- Suggestion picker ---------- */
function pickerHTML(selectedAreas, picked) {
  const existing = new Set(state.activities.map(a => a.name.toLowerCase()));
  const areas = AREAS.filter(a => selectedAreas.has(a.id));
  return `
    <div class="chips" role="group" aria-label="Areas">
      ${AREAS.map(a => `<button class="chip" data-area="${a.id}" aria-pressed="${selectedAreas.has(a.id)}">${esc(a.name)}</button>`).join('')}
    </div>
    <div class="sugg">
      ${areas.length ? areas.map(ar => `<div class="sugg-area">${esc(ar.name)}</div>` + ar.items.map(([n, icn]) => {
        const has = existing.has(n.toLowerCase()), on = picked.has(n);
        return `<button data-pick="${esc(n)}" data-icon="${esc(icn)}" aria-pressed="${on}" ${has ? 'disabled' : ''}><span class="icon">${ic(icn, 18)}</span>${esc(n)}<span class="tick">${has ? 'Added' : on ? '✓' : ''}</span></button>`;
      }).join('')).join('') : '<div class="sugg-area">Pick one or more areas above to see suggestions.</div>'}
    </div>`;
}
function wirePicker(root, selectedAreas, picked, onChange) {
  root.addEventListener('click', e => {
    const ch = e.target.closest('[data-area]');
    if (ch) { const id = ch.dataset.area; selectedAreas.has(id) ? selectedAreas.delete(id) : selectedAreas.add(id); onChange(); return; }
    const p = e.target.closest('[data-pick]');
    if (p && !p.disabled) { const n = p.dataset.pick; picked.has(n) ? picked.delete(n) : picked.set(n, p.dataset.icon); onChange(); }
  });
}
function addPicked(picked) {
  for (const [name, icon] of picked) state.activities.push({ id: uid(), name, icon, color: COLORS[state.activities.length % COLORS.length], goal: 0, created: todayKey() });
  state.onboarded = true; save();
}
function renderOnboarding(v) {
  const areas = new Set(['fitness', 'study']), picked = new Map();
  v.innerHTML = `
    <div class="w hello welcome">
      <img src="icon.svg" alt="" width="64" height="64" class="welcome-icon">
      <div class="lbl">Welcome to Eye-keeper</div>
      <h1 style="margin-top:6px">What do you want to spend your time on?</h1>
      <p class="lead">Tap a round button to start a timer, set goals, plan your day and watch your progress fill up.</p>
      <div class="welcome-facts">
        <div><b>Private</b><span>Everything stays on this device. Nothing is sent anywhere, and there is no account.</span></div>
        <div><b>Keep a backup</b><span>Now and then, go to Settings → Backup → Download. Clearing your browser data would erase the app’s data.</span></div>
        ${!(matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) && /iPhone|iPad|Android/i.test(navigator.userAgent) ?`<div><b>Add it to your home screen</b><span>${/Android/i.test(navigator.userAgent) ? 'In Chrome: ⋮ → Add to Home screen.' : 'In Safari: Share → Add to Home Screen.'} It then opens like an app.</span></div>` : ''}
      </div>
    </div>
    <div class="lbl" style="padding:4px 4px 0">Choose areas, then tap the activities to track. You can add your own and set goals later.</div>
    <div class="w" style="display:grid;gap:12px"><div id="picker" style="display:grid;gap:12px"></div></div>
    <div class="row end">
      <button class="btn ghost" data-do="custom">Create my own</button>
      <button class="btn dark" id="startbtn" disabled>Start tracking</button>
    </div>`;
  const pk = v.querySelector('#picker'), btn = v.querySelector('#startbtn');
  const draw = () => { pk.innerHTML = pickerHTML(areas, picked); btn.disabled = !picked.size; btn.textContent = picked.size ? `Add ${picked.size} ${picked.size === 1 ? 'activity' : 'activities'}` : 'Start tracking'; };
  wirePicker(pk, areas, picked, draw); draw();
  btn.onclick = () => { addPicked(picked); renderToday(); toast('Added. Tap one to start.'); };
}

/* ---------- Dialogs ---------- */
const dlg = document.getElementById('dlg'), dlgBody = document.getElementById('dlg-body');
function openDlg(html, wire) { dlgBody.innerHTML = html; wire && wire(dlgBody); if (!dlg.open) dlg.showModal(); }
function closeDlg() { dlg.close(); }
dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) closeDlg(); });
const head = t => `<div class="dlg-head"><h2>${esc(t)}</h2><button class="iconbtn" data-close aria-label="Close">${I.close}</button></div>`;

function openAdd(tab = 'sugg') {
  const areas = new Set([AREAS[0].id]), picked = new Map();
  openDlg(`${head('Add activities')}
    <div class="seg"><button data-tab="sugg">Suggestions</button><button data-tab="custom">Create your own</button></div>
    <div id="tabbody"></div>`, root => {
    const body = root.querySelector('#tabbody');
    const show = t => {
      root.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === t));
      if (t === 'custom') { body.innerHTML = editorHTML(null); wireEditor(body, null); return; }
      body.innerHTML = `<div id="pk" style="display:grid;gap:12px"></div><div class="row end" style="margin-top:14px"><button class="btn dark" id="addbtn" disabled>Add</button></div>`;
      const pk = body.querySelector('#pk'), btn = body.querySelector('#addbtn');
      const draw = () => { pk.innerHTML = pickerHTML(areas, picked); btn.disabled = !picked.size; btn.textContent = picked.size ? `Add ${picked.size}` : 'Add'; };
      wirePicker(pk, areas, picked, draw); draw();
      btn.onclick = () => { const n = picked.size; addPicked(picked); closeDlg(); renderAll(); toast(`${n} added`); };
    };
    root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
    show(tab);
  });
}

function editorHTML(a) {
  const d = a || { name: '', icon: 'book-open', color: COLORS[state.activities.length % COLORS.length], goal: 0, weekGoal: 0 };
  const gt = d.goal ? (d.goalDays && d.goalDays.length && d.goalDays.length < 7 ? 'days' : 'day') : d.weekGoal ? 'week' : 'none';
  const gdays = d.goalDays && d.goalDays.length ? d.goalDays : [0, 1, 2, 3, 4], gmin = Math.round((d.goal || 0) / 5) * 5, gh = Math.floor(gmin / 60), gmn = gmin % 60;
  return `
    <div style="display:grid;gap:14px" data-icon="${esc(d.icon)}" data-color="${d.color}" data-gt="${gt}" id="ed">
      <label class="field">Name<input type="text" id="ed-name" maxlength="40" placeholder="e.g. Piano practice" value="${esc(d.name)}"></label>
      <div class="field">Icon
        <input type="text" id="ed-isearch" placeholder="Search ${ICON_ALL.length} icons: music, gym, money, dog…" autocomplete="off">
        <div class="icongrid" id="ed-igrid"></div>
        <p class="note" id="ed-inone" hidden>No icon matches that word. Try another one, like “sport” or “food”.</p>
      </div>
      <div class="field">Color (used in charts)<div class="swatches">${COLORS.map(c => `<button type="button" data-col="${c}" aria-pressed="${c === d.color}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div></div>
      <div class="field">Goal
        <div class="seg">${[['none', 'No goal'], ['day', 'Daily'], ['days', 'Choose days']].map(([v, l]) => `<button type="button" data-gt="${v}" aria-pressed="${v === gt}">${l}</button>`).join('')}</div>
        ${gt === 'week' ? `<p class="note">Current goal: ${short(d.weekGoal * 60)} a week. Pick an option to change it.</p>` : ''}
      </div>
      <div id="ed-gbox" style="display:grid;gap:12px" ${gt === 'none' || gt === 'week' ? 'hidden' : ''}>
        <div id="ed-gdays" class="daypick" ${gt === 'days' ? '' : 'hidden'} role="group" aria-label="Days with this goal">${DOW_NAMES.map((n, i) => `<button type="button" class="dchip" data-gdow="${i}" aria-pressed="${gdays.includes(i)}" aria-label="${n}">${n.slice(0, 3)}</button>`).join('')}</div>
        <div class="hmwheel">
          <div class="wheel" id="ed-gh" tabindex="0" role="listbox" aria-label="Hours"><div class="wsp"></div>${[...Array(24)].map((_, h) => `<div class="wi" data-v="${h}">${h}</div>`).join('')}<div class="wsp"></div></div><span class="wu">h</span>
          <div class="wheel" id="ed-gm" tabindex="0" role="listbox" aria-label="Minutes"><div class="wsp"></div>${[...Array(12)].map((_, i) => `<div class="wi" data-v="${i * 5}">${pad(i * 5)}</div>`).join('')}<div class="wsp"></div></div><span class="wu">min</span>
        </div>
        <p class="note" style="text-align:center;margin-top:-4px">Scroll, or tap the number to type it</p>
        <div class="chips" style="justify-content:center">${[15, 30, 45, 60, 90, 120].map(m => `<button type="button" class="chip" data-goal="${m}">${short(m * 60)}</button>`).join('')}</div>
      </div>
      <div class="row end">
        ${a ? `<button type="button" class="btn danger" id="ed-del" style="margin-right:auto">Delete</button>` : ''}
        <button type="button" class="btn" data-close>Cancel</button>
        <button type="button" class="btn dark" id="ed-save">${a ? 'Save' : 'Create'}</button>
      </div>
      <p class="note" id="ed-msg" hidden></p>
    </div>`;
}
function wireEditor(root, a) {
  const ed = root.querySelector('#ed'), grid = ed.querySelector('#ed-igrid'), isr = ed.querySelector('#ed-isearch');
  const nm = ed.querySelector('#ed-name'), gh = ed.querySelector('#ed-gh'), gm = ed.querySelector('#ed-gm');
  let gdays = a && a.goalDays && a.goalDays.length ? [...a.goalDays] : [0, 1, 2, 3, 4];
  let showAll = false;
  const drawIcons = () => {
    const q = isr.value.trim().toLowerCase();
    let list = q ? ICON_ALL.filter(i => iconWords(i).includes(q)) : showAll ? ICON_ALL : ICON_POPULAR;
    if (!q && !list.includes(ed.dataset.icon)) list = [ed.dataset.icon, ...list];
    grid.innerHTML = list.map(i => `<button type="button" data-ic="${i}" aria-pressed="${i === ed.dataset.icon}" aria-label="${i.replace(/-/g, ' ')}" title="${i.replace(/-/g, ' ')}">${ic(i, 20)}</button>`).join('')
      + (!q && !showAll ? `<button type="button" class="allicons" data-allicons>Show all ${ICON_ALL.length}</button>` : '');
    ed.querySelector('#ed-inone').hidden = list.length > 0;
  };
  const pickIcon = name => { ed.dataset.icon = name; grid.querySelectorAll('[data-ic]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ic === name)); };
  const drawGoal = () => {
    const g = ed.dataset.gt;
    ed.querySelector('#ed-gbox').hidden = g === 'none' || g === 'week';
    ed.querySelector('#ed-gdays').hidden = g !== 'days';
    ed.querySelectorAll('[data-gt]').forEach(b => b.setAttribute('aria-pressed', b.dataset.gt === g));
    setTimeout(() => { wheelSet(gh, wheelGet(gh)); wheelSet(gm, wheelGet(gm)); }, 0);
  };
  const g0 = a && a.goal ? Math.round(a.goal / 5) * 5 : 30;
  wheelInit(gh, Math.min(23, Math.floor(g0 / 60))); wheelInit(gm, g0 % 60);
  drawIcons(); drawGoal();
  isr.addEventListener('input', drawIcons);
  if (!a) nm.addEventListener('input', () => {
    if (ed.dataset.manual) return;
    const words = nm.value.toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 3);
    if (!words.length) return;
    const match = i => (i.replace(/-|\d/g, ' ') + ' ' + (ICON_WORDS[i] || '')).split(' ').some(k => k.length >= 3 && words.some(w => k.startsWith(w) || w.startsWith(k)));
    const hit = ICON_POPULAR.find(match) || ICON_ALL.find(match);
    if (hit && hit !== ed.dataset.icon) { ed.dataset.icon = hit; drawIcons(); }
  });
  ed.addEventListener('click', e => {
    const b = e.target.closest('[data-ic]'); if (b) { ed.dataset.manual = '1'; pickIcon(b.dataset.ic); }
    if (e.target.closest('[data-allicons]')) { showAll = true; drawIcons(); }
    const col = e.target.closest('[data-col]');
    if (col) { ed.dataset.color = col.dataset.col; ed.querySelectorAll('[data-col]').forEach(x => x.setAttribute('aria-pressed', x === col)); }
    const gtb = e.target.closest('[data-gt]');
    if (gtb && gtb.dataset.gt !== ed.dataset.gt) { ed.dataset.gt = gtb.dataset.gt; drawGoal(); }
    const g = e.target.closest('[data-goal]'); if (g) { const m = +g.dataset.goal; wheelSet(gh, Math.floor(m / 60), true); wheelSet(gm, m % 60, true); }
    const gd = e.target.closest('[data-gdow]'); if (gd) { const dd = +gd.dataset.gdow; gdays = gdays.includes(dd) ? gdays.filter(x => x !== dd) : [...gdays, dd]; gd.setAttribute('aria-pressed', gdays.includes(dd)); }
  });
  ed.querySelector('#ed-save').onclick = () => {
    const name = nm.value.trim(), msg = ed.querySelector('#ed-msg'), gt = ed.dataset.gt;
    const fail = t => { msg.hidden = false; msg.textContent = t; };
    if (!name) { fail('Give the activity a name.'); nm.focus(); return; }
    const gv = wheelGet(gh) * 60 + wheelGet(gm);
    if ((gt === 'day' || gt === 'days') && !gv) { fail('Set how long, or choose No goal.'); gh.focus(); return; }
    if (gt === 'days' && !gdays.length) { fail('Choose at least one day for the goal.'); return; }
    const fields = gt === 'week' ? { name, icon: ed.dataset.icon, color: ed.dataset.color }
      : { name, icon: ed.dataset.icon, color: ed.dataset.color, goal: gt === 'none' ? 0 : gv, weekGoal: 0, goalDays: gt === 'days' && gdays.length < 7 ? gdays.slice().sort() : null };
    if (a) Object.assign(a, fields); else state.activities.push({ id: uid(), ...fields, created: todayKey() });
    state.onboarded = true; save(); closeDlg(); renderAll(); toast(a ? 'Saved' : `${name} added`);
  };
  const del = ed.querySelector('#ed-del');
  if (del) del.onclick = () => {
    if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = 'Delete with its history'; return; }
    delete state.running[a.id];
    for (const k in state.log) delete state.log[k][a.id];
    for (const k in state.notes) delete state.notes[k][a.id];
    state.activities = state.activities.filter(x => x.id !== a.id);
    save(); closeDlg();
    if (location.hash === '#a-' + a.id) location.hash = '#' + lastMain; else renderAll();
    tickFloat(); toast(`${a.name} deleted`);
  };
}
function openEdit(id) { const a = act(id); openDlg(head('Edit activity') + editorHTML(a), r => wireEditor(r, a)); }
function openCreate() { openDlg(head('New activity') + editorHTML(null), r => wireEditor(r, null)); }

function openMenu(id) {
  const a = act(id);
  openDlg(`${head(a.name)}
    <div class="menu">
      <button data-m="detail">See details and history</button>
      <button data-m="note">${noteOf(todayKey(), id) ? 'Edit today’s note' : 'Write a note for today'}</button>
      <button data-m="time">Fix today's time</button>
      <button data-m="edit">Edit</button>
      ${state.running[id] ? '<button data-m="discard">Stop and discard this session</button>' : ''}
    </div>`, r => r.querySelector('.menu').addEventListener('click', e => {
      const m = e.target.closest('[data-m]')?.dataset.m;
      if (m === 'detail') { closeDlg(); location.hash = '#a-' + id; }
      if (m === 'edit') openEdit(id);
      if (m === 'time') openDay(todayKey(), id, 'time');
      if (m === 'note') openDay(todayKey(), id, 'note');
      if (m === 'discard') { delete state.running[id]; save(); closeDlg(); renderToday(); tickFloat(); toast('Session discarded'); }
    }));
}

/* Day editor: fix minutes and write a note per activity */
function openDay(key, focusId, focusWhat) {
  const future = key > todayKey(), isToday = key === todayKey();
  const list = state.activities.map((a, i) => ({ a, i, s: secs(a.id, key) })).sort((p, q) => (q.s >= 60) - (p.s >= 60) || p.i - q.i);
  const rows = list.map(({ a, s }) => `
    <div class="editrow" style="--c:${a.color}">
      <span class="icon">${ic(a.icon, 19)}</span>
      <span style="min-width:0;display:grid;gap:1px">
        <span style="font-weight:600">${esc(a.name)}${state.running[a.id] && isToday ? ' <span class="live"></span>' : ''}</span>
        <input type="text" class="noteinp" id="dn-${a.id}" maxlength="280" placeholder="${future ? '' : '✎ Add a note about this day'}" value="${esc(noteOf(key, a.id))}" ${future ? 'disabled' : ''} aria-label="Note for ${esc(a.name)}">
      </span>
      <span class="ctl"><button type="button" data-step="-5" data-for="${a.id}" aria-label="Remove 5 minutes">−</button>
        <input type="number" min="0" max="1440" id="dm-${a.id}" value="${Math.round(s / 60)}" ${future ? 'disabled' : ''} aria-label="Minutes of ${esc(a.name)}">
        <button type="button" data-step="5" data-for="${a.id}" aria-label="Add 5 minutes">+</button><span class="unit">min</span></span>
    </div>`).join('');
  openDlg(`${head(fmtDate(key, { weekday: 'long', day: 'numeric', month: 'long' }))}
    <p class="note">Total ${short(dayTotal(key))}. ${future ? 'This day has not happened yet.' : 'Fix the minutes or write a note about what you did.'}</p>
    <div class="editlist">${rows || '<div class="empty">No activities yet.</div>'}</div>
    <div class="row end">
      <button class="btn" data-stats-day="${key}" style="margin-right:auto">See in Stats</button>
      <button class="btn" data-plan="${key}">${planFor(key) ? 'Edit plan' : 'Plan'}</button>
      ${future ? '' : '<button class="btn dark" id="daysave">Save</button>'}
    </div>`, r => {
    r.addEventListener('click', e => {
      const b = e.target.closest('[data-step]');
      if (b && !future) { const inp = r.querySelector('#dm-' + b.dataset.for); inp.value = Math.max(0, (+inp.value || 0) + +b.dataset.step); }
      const pl = e.target.closest('[data-plan]'); if (pl) return openPlan(pl.dataset.plan);
      const sd = e.target.closest('[data-stats-day]');
      if (sd) { statMode = 'day'; statDay = sd.dataset.statsDay; closeDlg(); if (location.hash === '#stats') renderStats(); else { keepStat = true; location.hash = '#stats'; } }
    });
    r.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input') && !future) { e.preventDefault(); r.querySelector('#daysave').click(); } });
    const sv = r.querySelector('#daysave');
    if (sv) sv.onclick = () => {
      state.log[key] = state.log[key] || {};
      state.notes = state.notes || {};
      const notes = state.notes[key] = state.notes[key] || {};
      state.activities.forEach(a => {
        const want = Math.max(0, Math.min(1440, +r.querySelector('#dm-' + a.id).value || 0)) * 60;
        if (Math.round(secs(a.id, key) / 60) * 60 !== want) state.log[key][a.id] = Math.max(0, want - runningPart(a.id, key));
        const nt = r.querySelector('#dn-' + a.id).value.trim();
        if (nt) notes[a.id] = nt; else delete notes[a.id];
      });
      if (!Object.keys(notes).length) delete state.notes[key];
      save(); closeDlg(); renderAll(); toast('Day saved');
    };
    if (focusId) r.querySelector((focusWhat === 'note' ? '#dn-' : '#dm-') + focusId)?.focus();
  });
}

/* ---------- Calendar ---------- */
const thisMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); };
let calMonth = thisMonth();
const monthLabel = d => d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const heatLevel = s => s < 60 ? 0 : s < 1800 ? 1 : s < 3600 ? 2 : s < 7200 ? 3 : s < 14400 ? 4 : 5;
function renderCalendar() {
  const v = document.getElementById('v-calendar');
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  const tk = todayKey();
  let cells = '', monthTotal = 0;
  for (let i = 0; i < first; i++) cells += '<span aria-hidden="true"></span>';
  for (let d = 1; d <= days; d++) {
    const k = keyOf(new Date(y, m, d)), tot = dayTotal(k); monthTotal += tot;
    const hasNote = state.notes && state.notes[k] && Object.keys(state.notes[k]).length > 0;
    const pt = k >= tk && tot < 60 ? planTotal(k) : 0;
    cells += `<button class="cell h${heatLevel(tot)}${k === tk ? ' today' : ''}${k > tk ? ' future' : ''}${pt ? ' planned' : ''}" data-agenda="${k}" aria-label="${d}, ${tot >= 60 ? short(tot) : 'nothing tracked'}${hasNote ? ', has notes' : ''}">
      <span class="dn">${d}</span>
      <span class="tot">${tot >= 60 ? short(tot) : pt ? 'plan ' + short(pt * 60) : ''}</span>
      ${hasNote ? '<span class="nd" title="Has notes"></span>' : ''}
    </button>`;
  }
  v.innerHTML = `
    <div class="w">
      <div class="navrow">
        <h2>${esc(calMonth.toLocaleDateString('en-GB', { month: 'long' }))} <span style="color:var(--muted);font-weight:600">${y}</span></h2>
        <button class="iconbtn" data-cal="-1" aria-label="Previous month">${I.left}</button>
        <button class="btn" data-cal="0">Today</button>
        <button class="iconbtn" data-cal="1" aria-label="Next month">${I.right}</button>
      </div>
      <div class="cal">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(w => `<div class="wd">${w}</div>`).join('')}${cells}</div>
      <div class="legend" title="Under 30m · 30m–1h · 1–2h · 2–4h · 4h or more"><span>Less</span>${[0, 1, 2, 3, 4, 5].map(l => `<i class="h${l}"></i>`).join('')}<span>More</span></div>
    </div>
    <div class="w row between"><span class="lbl">Tracked this month</span><span style="font-weight:700;font-size:20px">${short(monthTotal)}</span></div>`;
}

/* ---------- Stats ---------- */
let statMode = 'day', statDay = todayKey(), statMonth = thisMonth();

let donutData = [];
function donutSVG(items, total, label) {
  const R = 78, SW = 26, C = 2 * Math.PI * R, gap = items.length > 1 ? 3 : 0;
  let off = 0, segs = '';
  donutData = [];
  items.forEach((p, i) => {
    const len = p.total / total * C;
    donutData.push({ name: p.a.name, color: p.a.color, total: p.total, pct: p.total / total, mid: (off + len / 2) / C });
    segs += `<circle class="seg" data-i="${i}" cx="100" cy="100" r="${R}" fill="none" stroke="${p.a.color}" stroke-width="${SW}" stroke-dasharray="${Math.max(0.5, len - gap).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"></circle>`;
    off += len;
  });
  return `<svg class="donut" viewBox="0 0 200 200" role="img" aria-label="Time split by activity">
    <g transform="rotate(-90 100 100)"><circle cx="100" cy="100" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="${SW}"/>${segs}</g>
    <text class="t1" x="100" y="102" text-anchor="middle">${short(total)}</text>
    <text class="t2" x="100" y="122" text-anchor="middle">${esc(label)}</text></svg><div class="tip" hidden></div>`;
}
function breakdownHTML(items, total, subFn) {
  const max = items[0]?.total || 1;
  return `<div class="breakdown">${items.map((p, i) => `
    <div class="brow" data-i="${i}" data-act="${p.a.id}" style="--c:${p.a.color}">
      <span class="icon">${ic(p.a.icon, 19)}</span>
      <div style="min-width:0">
        <div class="nm"><span>${esc(p.a.name)}</span><span class="sub">${Math.round(p.total / total * 100)}%</span></div>
        <div class="bar"><i style="width:${(p.total / max * 100).toFixed(1)}%"></i></div>
        ${subFn ? `<div class="sub" style="margin-top:4px">${subFn(p)}</div>` : ''}
      </div>
      <span class="val">${short(p.total)}</span>
    </div>`).join('')}</div>`;
}

function renderStats() {
  const v = document.getElementById('v-stats');
  const seg = `<div class="seg"><button data-smode="day" aria-pressed="${statMode === 'day'}">Day</button><button data-smode="month" aria-pressed="${statMode === 'month'}">Month</button></div>`;
  v.innerHTML = seg + (statMode === 'day' ? statsDay() : statsMonth());
}

function statsDay() {
  const k = statDay, tk = todayKey();
  const items = state.activities.map(a => ({ a, total: secs(a.id, k) })).filter(p => p.total >= 1).sort((p, q) => q.total - p.total);
  const total = items.reduce((s, p) => s + p.total, 0);
  const title = k === tk ? 'Today' : k === nextKey(tk, -1) ? 'Yesterday' : fmtDate(k, { weekday: 'long' });
  const gl = state.activities.map(a => goalInfo(a, k)).filter(Boolean);
  const met = gl.filter(g => g.p >= 1).length;
  return `
    <div class="w">
      <div class="navrow">
        <h2>${esc(title)} <span style="color:var(--muted);font-weight:600">${esc(fmtDate(k, { day: 'numeric', month: 'short' }))}</span></h2>
        <button class="iconbtn" data-sday="-1" aria-label="Previous day">${I.left}</button>
        ${k !== tk ? '<button class="btn" data-sday="0">Today</button>' : ''}
        <button class="iconbtn" data-sday="1" aria-label="Next day" ${k >= tk ? 'disabled style="opacity:.35"' : ''}>${I.right}</button>
      </div>
      ${total < 1 ? '<div class="empty">Nothing tracked on this day.</div>' : `<div class="donutbox">${donutSVG(items, total, items.length === 1 ? '1 activity' : items.length + ' activities')}</div>`}
    </div>
    ${total < 1 ? '' : `
    <div class="kpis">
      <div class="w kpi"><div class="lbl">Top activity</div><div class="v" style="font-size:20px;margin-top:4px">${esc(items[0].a.name)}</div></div>
      <div class="w kpi"><div class="lbl">Goals reached</div><div class="v">${gl.length ? `${met}<span style="color:var(--muted);font-size:18px">/${gl.length}</span>` : '–'}</div></div>
    </div>
    <div class="w">
      <div class="w-title" style="margin-bottom:14px"><span>Breakdown</span><span class="lbl">${short(total)}</span></div>
      ${breakdownHTML(items, total, p => {
        const g = goalInfo(p.a, k), n = noteOf(k, p.a.id);
        return [g ? (g.p >= 1 ? (g.week ? 'Weekly goal reached' : 'Goal reached') : `${short(g.t - g.s)} left to ${g.week ? 'weekly ' : ''}goal`) : '', n ? `<span class="notetxt">“${esc(n)}”</span>` : ''].filter(Boolean).join(' · ');
      })}
    </div>`}
    <div class="row between"><p class="note">Tap an activity for its details and history.</p><button class="btn" data-day="${k}">Times and notes</button></div>`;
}

function statsMonth() {
  const y = statMonth.getFullYear(), m = statMonth.getMonth(), days = new Date(y, m + 1, 0).getDate();
  const tk = todayKey(), keys = [];
  for (let d = 1; d <= days; d++) keys.push(keyOf(new Date(y, m, d)));
  const past = keys.filter(k => k <= tk);
  const mondays = keys.filter(k => k <= tk && weekStartKey(k) === k);
  const per = state.activities.map(a => {
    const daily = keys.map(k => secs(a.id, k));
    return { a, daily, total: daily.reduce((s, x) => s + x, 0), active: daily.filter(x => x >= 60).length,
      goalDays: a.goal ? daily.filter((x, i) => x >= a.goal * 60 && goalInfo(a, keys[i])).length : 0,
      weekHits: a.weekGoal ? mondays.filter(w => weekSecs(a.id, w) >= a.weekGoal * 60).length : 0 };
  });
  const totals = keys.map((k, i) => per.reduce((s, p) => s + p.daily[i], 0));
  const total = totals.reduce((s, x) => s + x, 0);
  const activeDays = totals.filter(x => x >= 60).length;
  const avg = past.length ? total / past.length : 0;
  const goalHits = per.reduce((s, p) => s + p.goalDays + p.weekHits, 0);
  const items = per.filter(p => p.total >= 1).sort((p, q) => q.total - p.total);
  return `
    <div class="w">
      <div class="navrow">
        <h2>${esc(statMonth.toLocaleDateString('en-GB', { month: 'long' }))} <span style="color:var(--muted);font-weight:600">${y}</span></h2>
        <button class="iconbtn" data-smonth="-1" aria-label="Previous month">${I.left}</button>
        <button class="btn" data-smonth="0">Now</button>
        <button class="iconbtn" data-smonth="1" aria-label="Next month">${I.right}</button>
      </div>
      ${total < 1 ? '<div class="empty">Nothing tracked this month yet.</div>' : `<div class="donutbox">${donutSVG(items, total, 'this month')}</div>`}
    </div>
    ${total < 1 ? '' : `
    <div class="kpis">
      <div class="w kpi"><div class="lbl">Daily average</div><div class="v">${short(avg)}</div></div>
      <div class="w kpi"><div class="lbl">Active days</div><div class="v">${activeDays}<span style="color:var(--muted);font-size:18px">/${past.length || days}</span></div></div>
      <div class="w kpi"><div class="lbl">Goals reached</div><div class="v">${goalHits}</div></div>
      <div class="w kpi"><div class="lbl">Best day</div><div class="v" style="font-size:22px">${short(Math.max(...totals))}</div><div class="lbl">${esc(fmtDate(keys[totals.indexOf(Math.max(...totals))], { weekday: 'short', day: 'numeric' }))}</div></div>
    </div>
    <div class="w">
      <div class="w-title"><span>Per day</span></div>
      <div class="chartwrap">${chartSVG(keys, per, totals)}</div>
    </div>
    <div class="w">
      <div class="w-title" style="margin-bottom:14px"><span>Breakdown</span><span class="lbl">${short(total)}</span></div>
      ${breakdownHTML(items, total, p => `${p.active} active ${p.active === 1 ? 'day' : 'days'} · ${short(past.length ? p.total / past.length : 0)}/day${p.a.goal ? ` · daily goal ${p.goalDays}×` : ''}${p.a.weekGoal ? ` · weekly goal ${p.weekHits}/${mondays.length} weeks` : ''} · best streak ${bestStreak(p.a.id)}`)}
    </div>`}`;
}

function niceScale(maxMin) {
  const step = [15, 30, 60, 120, 180, 240, 360, 480, 600, 900, 1200].find(s => Math.ceil(maxMin / s) <= 4) || 1800;
  return { step, top: Math.max(step, step * Math.ceil(maxMin / step)) };
}
function barsSVG(vals, labels, color, goal) {
  const W = 640, H = 170, L = 44, R = 8, T = 14, B = 22, n = vals.length;
  const { step, top } = niceScale(Math.max(...vals, goal || 0) / 60);
  const y = min => T + (H - T - B) * (1 - min / top), bw = (W - L - R) / n;
  let g = '', bars = '';
  for (let t = 0; t <= top; t += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke-width="1"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t ? short(t * 60) : '0'}</text>`;
  vals.forEach((v, i) => {
    const x = L + i * bw + bw * .18, w = bw * .64, yy = y(v / 60);
    if (v > 0) bars += `<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, y(0) - yy).toFixed(1)}" rx="${Math.min(3, w / 2).toFixed(1)}" fill="${color}"${goal && v < goal ? ' fill-opacity=".55"' : ''}><title>${esc(labels[i].full)}: ${short(v)}</title></rect>`;
    if (labels[i].tick) bars += `<text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle">${esc(labels[i].tick)}</text>`;
  });
  const gl = goal ? `<line x1="${L}" x2="${W - R}" y1="${y(goal / 60)}" y2="${y(goal / 60)}" style="stroke:var(--ink)" stroke-width="1.2" stroke-dasharray="4 4"/><text x="${W - R}" y="${y(goal / 60) - 5}" text-anchor="end" style="fill:var(--ink)">goal ${short(goal)}</text>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Time per period">${g}${bars}${gl}</svg>`;
}

/* ---------- Activity detail ---------- */
function renderDetail(id) {
  const a = act(id), v = document.getElementById('v-detail'), tk = todayKey();
  const keys = new Set([...Object.keys(state.log), ...Object.keys(state.notes || {}), tk]);
  const days = [...keys].filter(k => k <= tk).sort().reverse();
  let total = 0, active = 0;
  days.forEach(k => { const s = secs(id, k); total += s; if (s >= 60) active++; });
  const l30 = [], lab30 = [];
  for (let i = 29; i >= 0; i--) { const k = nextKey(tk, -i); l30.push(secs(id, k)); lab30.push({ full: fmtDate(k, { weekday: 'short', day: 'numeric', month: 'short' }), tick: i === 0 ? 'today' : i % 7 === 0 ? fmtDate(k, { day: 'numeric', month: 'short' }) : '' }); }
  const ws = weekStartKey(tk), w12 = [], lab12 = [];
  for (let i = 11; i >= 0; i--) { const k = nextKey(ws, -7 * i); w12.push(weekSecs(id, k)); lab12.push({ full: 'Week of ' + fmtDate(k, { day: 'numeric', month: 'short' }), tick: i === 0 ? 'this week' : i % 3 === 0 ? fmtDate(k, { day: 'numeric', month: 'short' }) : '' }); }
  const g = goalInfo(a, tk), on = !!state.running[id];
  const hist = days.filter(k => secs(id, k) >= 60 || noteOf(k, id)).slice(0, 60);
  const sum = arr => arr.reduce((s, x) => s + x, 0);
  v.innerHTML = `
    <div class="row between">
      <button class="btn" data-back>${I.left} Back</button>
      <button class="btn" data-edit="${id}">Edit</button>
    </div>
    <div class="w" style="--c:${a.color}">
      <div class="dhead">
        <div class="icon big">${ic(a.icon, 30)}</div>
        <div style="min-width:0"><h1>${esc(a.name)}</h1><div class="lbl">${esc(goalDesc(a))}</div></div>
      </div>
      <div class="row between" style="margin-top:18px">
        <div><div class="lbl">Today</div><div class="bigt" id="dt-today">${clock(secs(id, tk))}</div></div>
        <button class="btn ${on ? '' : 'dark'}" data-dtoggle="${id}" style="padding:12px 22px;font-size:15px">${on ? I.pause + ' Pause' : I.play + ' Start'}</button>
      </div>
      ${g ? `<div style="margin-top:14px"><div class="row between lbl"><span>${g.week ? 'This week' : 'Today'}: ${short(g.s)} of ${short(g.t)}</span><span>${Math.round(g.p * 100)}%</span></div><div class="gbar big${g.p >= 1 ? ' full' : ''}"><i style="width:${(g.p * 100).toFixed(1)}%"></i></div></div>` : ''}
    </div>
    ${detailPlanHTML(id)}
    <div class="kpis three">
      <div class="w kpi"><div class="lbl">All time</div><div class="v">${short(total)}</div></div>
      <div class="w kpi"><div class="lbl">This week</div><div class="v">${short(weekSecs(id, tk))}</div></div>
      <div class="w kpi"><div class="lbl">Active days</div><div class="v">${active}</div></div>
      <div class="w kpi"><div class="lbl">Current streak</div><div class="v">${streak(id)}<span class="unitv"> days</span></div></div>
      <div class="w kpi"><div class="lbl">Best streak</div><div class="v">${bestStreak(id)}<span class="unitv"> days</span></div></div>
      <div class="w kpi"><div class="lbl">Avg. active day</div><div class="v">${short(active ? total / active : 0)}</div></div>
      ${detailRecordsHTML(id)}
    </div>
    <div class="w"><div class="w-title"><span>Last 30 days</span><span class="lbl">${short(sum(l30))}</span></div><div class="chartwrap">${barsSVG(l30, lab30, a.color, (a.goal || 0) * 60)}</div></div>
    <div class="w"><div class="w-title"><span>Last 12 weeks</span><span class="lbl">${short(sum(w12))}</span></div><div class="chartwrap">${barsSVG(w12, lab12, a.color, (a.weekGoal || 0) * 60)}</div></div>
    <div class="w">
      <div class="w-title" style="margin-bottom:6px;align-items:center"><span>History and notes</span><button class="btn" data-day="${tk}" data-focus="${id}" data-what="note">Note for today</button></div>
      ${historyHTML(id, hist)}
    </div>`;
}

function chartSVG(keys, per, totals) {
  const W = 640, H = 210, L = 40, R = 6, T = 10, B = 22, n = keys.length;
  const maxMin = Math.max(...totals) / 60;
  const step = [15, 30, 60, 120, 180, 240, 360, 480].find(s => Math.ceil(maxMin / s) <= 4) || 600;
  const top = Math.max(step, step * Math.ceil(maxMin / step));
  const y = min => T + (H - T - B) * (1 - min / top);
  const bw = (W - L - R) / n;
  let g = '';
  for (let t = 0; t <= top; t += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke-width="1"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t ? short(t * 60) : '0'}</text>`;
  let bars = '';
  keys.forEach((k, i) => {
    let acc = 0; const x = L + i * bw + bw * 0.2, w = bw * 0.6;
    per.forEach(p => {
      const s = p.daily[i] / 60; if (s <= 0) return;
      const y1 = y(acc + s), y0 = y(acc);
      bars += `<rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0, y0 - y1).toFixed(1)}" fill="${p.a.color}"><title>${esc(p.a.name)}: ${short(p.daily[i])} on day ${i + 1}</title></rect>`;
      acc += s;
    });
    const d = i + 1;
    if (d === 1 || d % 5 === 0) bars += `<text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle">${d}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Minutes tracked per day, stacked by activity">${g}${bars}</svg>`;
}

const vStats = document.getElementById('v-stats');
function highlight(i, ev) {
  const svg = vStats.querySelector('.donut'), tip = vStats.querySelector('.tip');
  if (!svg || !tip) return;
  svg.classList.toggle('hl', i != null);
  svg.querySelectorAll('.seg').forEach(c => c.classList.toggle('on', +c.dataset.i === i));
  vStats.querySelectorAll('.brow').forEach(r => r.classList.toggle('on', +r.dataset.i === i));
  if (i == null || !donutData[i]) { tip.hidden = true; return; }
  const d = donutData[i], pct = d.pct * 100;
  tip.innerHTML = `<b><i style="background:${d.color}"></i>${esc(d.name)}</b>${short(d.total)} <span>· ${pct < 1 ? '<1' : Math.round(pct)}%</span>`;
  const box = svg.parentElement.getBoundingClientRect(), sr = svg.getBoundingClientRect();
  let x, y;
  if (ev) { x = ev.clientX - box.left; y = ev.clientY - box.top; }
  else { const ang = -Math.PI / 2 + d.mid * 2 * Math.PI, rad = sr.width * 78 / 200; x = sr.left - box.left + sr.width / 2 + Math.cos(ang) * rad; y = sr.top - box.top + sr.height / 2 + Math.sin(ang) * rad; }
  tip.style.left = Math.max(80, Math.min(box.width - 80, x)) + 'px'; tip.style.top = y + 'px'; tip.hidden = false;
}
vStats.addEventListener('pointermove', e => {
  const sg = e.target.closest('.seg'), br = e.target.closest('.brow');
  if (sg) highlight(+sg.dataset.i, e); else if (br) highlight(+br.dataset.i); else highlight(null);
});
vStats.addEventListener('pointerdown', e => { const sg = e.target.closest('.seg'); if (sg) highlight(+sg.dataset.i, e); });
vStats.addEventListener('pointerleave', () => highlight(null));

/* ---------- Settings ---------- */
function renderSettings() {
  const v = document.getElementById('v-settings');
  v.innerHTML = `
    <div class="w">
      <div class="w-title" style="margin-bottom:8px"><span>Activities</span><span class="lbl">${state.activities.length}</span></div>
      <div class="manage">${state.activities.map(a => `<div class="item" style="--c:${a.color}"><span class="icon">${ic(a.icon, 19)}</span><span class="n">${esc(a.name)}${a.goal || a.weekGoal ? ` <span class="lbl">· ${esc(goalDesc(a).replace('Goal ', ''))}</span>` : ''}</span><button class="btn" data-detail="${a.id}">Details</button><button class="btn" data-edit="${a.id}">Edit</button></div>`).join('') || '<p class="note">No activities yet.</p>'}</div>
      <div class="row" style="margin-top:12px"><button class="btn dark" data-do="add">${I.plus} From suggestions</button><button class="btn" data-do="custom">Create your own</button></div>
    </div>
    ${repeatingPlansHTML()}
    <div class="w">
      <div class="setrow"><div><div class="t">Appearance</div><div class="d">System follows your Mac's light or dark mode.</div></div>
        <div class="seg">${['system', 'light', 'dark'].map(t => `<button data-theme-set="${t}" aria-pressed="${state.theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
      <div class="setrow"><div><div class="t">Sounds</div><div class="d">A short chime when you reach a goal.</div></div>
        <div class="seg"><button data-sound="1" aria-pressed="${state.sound !== false}">On</button><button data-sound="0" aria-pressed="${state.sound === false}">Off</button></div></div>
      ${reminderRowHTML()}
    </div>
    <div class="w">
      <div class="w-title"><span>Your data</span></div>
      <p class="note" style="margin-top:4px">Saved in this browser on this Mac. Download a backup now and then. Clearing the browser's website data would erase it.</p>
      <div class="setrow"><div><div class="t">Spreadsheet</div><div class="d">CSV with minutes per day and activity.</div></div><button class="btn" data-do="csv">Download CSV</button></div>
      <div class="setrow"><div><div class="t">Backup</div><div class="d">A full copy you can load back later.</div></div>
        <div class="row"><button class="btn" data-do="backup">Download</button><button class="btn" data-do="import">Load</button></div></div>
      <div class="setrow"><div><div class="t">Start over</div><div class="d">Deletes every activity and all tracked time.</div></div><button class="btn danger" id="resetbtn">Delete everything</button></div>
    </div>`;
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function exportCSV() {
  const keys = new Set([...Object.keys(state.log), ...Object.keys(state.notes || {}), todayKey()]);
  const rows = [['date', 'activity', 'minutes', 'note']];
  [...keys].sort().forEach(k => state.activities.forEach(a => { const s = secs(a.id, k), n = noteOf(k, a.id); if (s >= 1 || n) rows.push([k, a.name, (s / 60).toFixed(1), n]); }));
  download(`eye-keeper-${todayKey()}.csv`, rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\n'), 'text/csv');
}
document.getElementById('importfile').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  f.text().then(t => {
    const d = JSON.parse(t);
    if (!d || !Array.isArray(d.activities) || typeof d.log !== 'object') throw new Error();
    state = migrate(Object.assign(blank(), d)); save(); applyTheme(); renderAll(); tickFloat(); toast('Backup loaded');
  }).catch(() => toast('That file is not an Eye-keeper backup.'));
  e.target.value = '';
});

function applyTheme() {
  if (state.theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', state.theme);
}

/* ---------- Routing & events ---------- */
const ROUTES = ['today', 'calendar', 'stats', 'awards', 'settings'];
let detailId = null, lastMain = 'today';
function route() {
  const h = location.hash.slice(1);
  detailId = h.startsWith('a-') && act(h.slice(2)) ? h.slice(2) : null;
  const dayView = /^d-\d{4}-\d{2}-\d{2}$/.test(h) ? h.slice(2) : null;
  const weekView = /^w-\d{4}-\d{2}-\d{2}$/.test(h) ? h.slice(2) : null;
  const r = detailId ? 'detail' : dayView ? 'day' : weekView ? 'week' : ROUTES.includes(h) ? h : 'today';
  if (!['detail', 'day', 'week'].includes(r)) lastMain = r;
  [...ROUTES, 'detail', 'day', 'week'].forEach(x => document.getElementById('v-' + x).hidden = x !== r);
  const dockOn = ['detail', 'day', 'week'].includes(r) ? lastMain : r;
  document.querySelectorAll('.dock a').forEach(a => { if (a.dataset.route === dockOn) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (r === 'week') renderWeekAgenda(weekView); else if (r === 'day') renderAgenda(dayView); else if (r === 'detail') renderDetail(detailId); else ({ today: renderToday, calendar: renderCalendar, stats: renderStats, awards: renderAwards, settings: renderSettings })[r]();
  tickFloat();
}
const renderAll = route;
let keepStat = false;
window.addEventListener('hashchange', () => { if (location.hash === '#stats' && !keepStat) { statMode = 'day'; statDay = todayKey(); } keepStat = false; route(); scrollTo(0, 0); });

document.querySelector('main').addEventListener('click', e => {
  const t = e.target;
  const d = t.closest('[data-do]')?.dataset.do;
  const card = t.closest('.act');
  if (d === 'menu' && card) return openMenu(card.dataset.id);
  if (card) return toggle(card.dataset.id);
  if (d === 'add') return openAdd('sugg');
  if (d === 'custom') return openCreate();
  if (d === 'csv') return exportCSV();
  if (d === 'backup') return download(`eye-keeper-backup-${todayKey()}.json`, JSON.stringify(state, null, 1), 'application/json');
  if (d === 'import') return document.getElementById('importfile').click();
  if (d === 'popout') return popOut();
  const pl = t.closest('[data-plan]'); if (pl) return openPlan(pl.dataset.plan);
  if (t.closest('[data-review]')) return openReview();
  const qk = t.closest('[data-quick]'); if (qk) return toggle(qk.dataset.quick);
  const rm = t.closest('[data-rem]'); if (rm) return setReminder(rm.dataset.rem === '1');
  const swk = t.closest('[data-sweek]');
  if (swk && !swk.disabled) { const n = +swk.dataset.sweek, cur = weekStartKey(todayKey()); statWeek = n ? nextKey(statWeek, 7 * n) : cur; if (statWeek > cur) statWeek = cur; return renderStats(); }
  if (t.closest('[data-back]')) { location.hash = '#' + lastMain; return; }
  const dt = t.closest('[data-dtoggle]'); if (dt) { toggle(dt.dataset.dtoggle); return renderDetail(dt.dataset.dtoggle); }
  const go = t.closest('[data-act], [data-detail]'); if (go) { location.hash = '#a-' + (go.dataset.act || go.dataset.detail); return; }
  const ed = t.closest('[data-edit]'); if (ed) return openEdit(ed.dataset.edit);
  const wk = t.closest('[data-week]'); if (wk) { location.hash = '#w-' + weekStartKey(wk.dataset.week); return; }
  const ag = t.closest('[data-agenda]'); if (ag) { location.hash = '#d-' + ag.dataset.agenda; return; }
  const day = t.closest('[data-day]'); if (day) return openDay(day.dataset.day, day.dataset.focus, day.dataset.what);
  const cm = t.closest('[data-cal]');
  if (cm) { const n = +cm.dataset.cal; calMonth = n ? new Date(calMonth.getFullYear(), calMonth.getMonth() + n, 1) : thisMonth(); return renderCalendar(); }
  const sm = t.closest('[data-smode]'); if (sm) { statMode = sm.dataset.smode; return renderStats(); }
  const sd = t.closest('[data-sday]');
  if (sd && !sd.disabled) { const n = +sd.dataset.sday; statDay = n ? nextKey(statDay, n) : todayKey(); if (statDay > todayKey()) statDay = todayKey(); return renderStats(); }
  const smo = t.closest('[data-smonth]');
  if (smo) { const n = +smo.dataset.smonth; statMonth = n ? new Date(statMonth.getFullYear(), statMonth.getMonth() + n, 1) : thisMonth(); return renderStats(); }
  const so = t.closest('[data-sound]'); if (so) { state.sound = so.dataset.sound === '1'; save(); if (state.sound) chime(false); return renderSettings(); }
  const th = t.closest('[data-theme-set]'); if (th) { state.theme = th.dataset.themeSet; save(); applyTheme(); return renderSettings(); }
  const rb = t.closest('#resetbtn');
  if (rb) {
    if (!rb.classList.contains('armed')) { rb.classList.add('armed'); rb.textContent = 'Yes, delete everything'; return; }
    const theme = state.theme; state = blank(); state.theme = theme; save(); location.hash = '#today'; route(); toast('Everything deleted');
  }
});
