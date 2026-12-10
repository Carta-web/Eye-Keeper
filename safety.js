'use strict';
/* Timekeep data protection.
   - Safety copies in IndexedDB, a storage area separate from the app's main storage:
     "latest" after every change, plus one copy per day (14 kept).
   - Offers to restore when the app opens empty, or with much less tracked time than its latest copy.
   - Settings lists the copies with Restore buttons; a weekly reminder suggests downloading a backup file. */

const SafeDB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('no indexedDB'));
    const r = indexedDB.open('timekeep-safety', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('copies');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = (mode, fn) => open().then(db => new Promise((res, rej) => {
    const t = db.transaction('copies', mode); fn(t.objectStore('copies'));
    t.oncomplete = () => res(); t.onerror = () => rej(t.error);
  }));
  return {
    put: (k, v) => run('readwrite', s => s.put(v, k)),
    del: k => run('readwrite', s => s.delete(k)),
    all: () => open().then(db => new Promise((res, rej) => {
      const out = [], c = db.transaction('copies').objectStore('copies').openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push({ key: cur.key, ...cur.value }); cur.continue(); } else res(out); };
      c.onerror = () => rej(c.error);
    })),
  };
})();

function dataSummary(st) {
  let secsAll = 0; const days = new Set();
  for (const k in st.log || {}) for (const id in st.log[k]) { const v = st.log[k][id] || 0; if (v > 0) { secsAll += v; days.add(k); } }
  return { acts: (st.activities || []).length, secs: secsAll, days: days.size };
}
const copyLabel = c => new Date(c.at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const copyWhat = c => `${c.acts} ${c.acts === 1 ? 'activity' : 'activities'} · ${short(c.secs)} tracked · ${c.days} ${c.days === 1 ? 'day' : 'days'}`;

/* Take a copy after changes (debounced). Never stores an empty app as a copy. */
let snapT = null;
function snapshot() {
  if (!state.activities.length) return Promise.resolve();
  const sum = dataSummary(state), copy = { at: Date.now(), data: JSON.stringify(state), ...sum };
  const dayKey = 'day:' + todayKey();
  return SafeDB.put('latest', copy).then(() => SafeDB.put(dayKey, copy)).then(pruneCopies).catch(() => {});
}
function pruneCopies() {
  return SafeDB.all().then(list => {
    const days = list.filter(c => String(c.key).startsWith('day:')).sort((a, b) => b.at - a.at);
    return Promise.all(days.slice(14).map(c => SafeDB.del(c.key)));
  });
}
const _saveRaw = save;
save = function () { _saveRaw(); clearTimeout(snapT); snapT = setTimeout(snapshot, 4000); };

/* Restore a copy (the current data is kept as its own copy first, so a restore can be undone). */
function restoreCopy(c) {
  const before = state.activities.length ? SafeDB.put('before-restore', { at: Date.now(), data: JSON.stringify(state), ...dataSummary(state) }) : Promise.resolve();
  return before.catch(() => {}).then(() => {
    state = migrate(Object.assign(blank(), JSON.parse(c.data)));
    _saveRaw(); applyTheme(); restoreOffer = null; renderAll(); tickFloat();
    toast(`Restored the copy from ${copyLabel(c)}`);
  });
}

/* ---------- Banners on Today: restore offer, weekly backup reminder ---------- */
let restoreOffer = null;
function safetyBannersHTML(part) {
  let html = '';
  if (restoreOffer && part !== 'bottom') {
    const c = restoreOffer;
    html += `<div class="w safety warn">
      <div><b>Your data looks ${state.activities.length ? 'smaller than before' : 'empty'}</b>
      <div class="lbl">We found a safety copy from ${esc(copyLabel(c))}: ${esc(copyWhat(c))}.</div></div>
      <div class="row"><button class="btn dark" data-safety="restore">Restore it</button><button class="btn" data-safety="dismiss">Not now</button></div>
    </div>`;
  }
  const sum = dataSummary(state), week = 7 * 864e5;
  const due = state.activities.length && sum.days >= 3 && (!state.lastExport || Date.now() - state.lastExport > week) && (!state.exportSnooze || Date.now() > state.exportSnooze);
  if (due && !restoreOffer && part !== 'top') {
    html += `<div class="w safety">
      <div><b>Save a backup copy</b><div class="lbl">Your data lives only in this browser. A downloaded copy keeps it safe even if the browser is cleared.${state.lastExport ? ` Last one: ${Math.floor((Date.now() - state.lastExport) / 864e5)} days ago.` : ''}</div></div>
      <div class="row"><button class="btn dark" data-do="backup">Download backup</button><button class="btn" data-safety="later">Later</button></div>
    </div>`;
  }
  return html;
}
const _renderTodayRaw = renderToday;
renderToday = function () {
  _renderTodayRaw();
  const v = document.getElementById('v-today'), top = safetyBannersHTML('top'), bottom = safetyBannersHTML('bottom');
  if (top) { const h = v.querySelector('.tilesw') || v.querySelector('.todayhead'); (h || v).insertAdjacentHTML(h ? 'afterend' : 'afterbegin', `<div class="safety-wrap">${top}</div>`); }
  if (bottom) v.insertAdjacentHTML('beforeend', `<div class="safety-wrap">${bottom}</div>`);
};
document.querySelector('main').addEventListener('click', e => {
  const b = e.target.closest('[data-safety]');
  if (b) {
    const what = b.dataset.safety;
    if (what === 'restore' && restoreOffer) return restoreCopy(restoreOffer);
    if (what === 'dismiss') { state.safetyDismiss = restoreOffer.at; restoreOffer = null; _saveRaw(); return renderToday(); }
    if (what === 'later') { state.exportSnooze = Date.now() + 3 * 864e5; save(); return renderToday(); }
  }
  if (e.target.closest('[data-do="backup"]')) {
    state.lastExport = Date.now(); delete state.exportSnooze;
    setTimeout(() => { save(); if (!document.getElementById('v-today').hidden) renderToday(); if (!document.getElementById('v-settings').hidden) renderSettings(); }, 0);
  }
});

/* ---------- Settings: list of safety copies ---------- */
const _renderSettingsRaw = renderSettings;
renderSettings = function () {
  _renderSettingsRaw();
  const v = document.getElementById('v-settings');
  v.insertAdjacentHTML('beforeend', `<div class="w" id="safetybox">
    <div class="w-title"><span>Safety copies</span><span class="lbl">Automatic</span></div>
    <p class="note" style="margin-top:4px">The app keeps a copy after every change and one per day for two weeks, in a separate part of this browser.
    Restore one if something goes wrong. ${state.lastExport ? `Last downloaded backup: ${esc(new Date(state.lastExport).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}.` : 'You haven’t downloaded a backup file yet.'}</p>
    <div id="safetylist" class="lbl" style="margin-top:8px">Looking for copies…</div>
  </div>`);
  SafeDB.all().then(list => {
    const box = document.getElementById('safetylist'); if (!box) return;
    list.sort((a, b) => b.at - a.at);
    if (!list.length) { box.textContent = 'No copies yet. The first one is made a few seconds after your next change.'; return; }
    box.className = '';
    box.innerHTML = list.map((c, i) => `<div class="setrow"><div style="min-width:0"><div class="t">${esc(copyLabel(c))}${c.key === 'latest' ? ' · latest' : c.key === 'before-restore' ? ' · before last restore' : ''}</div>
      <div class="d">${esc(copyWhat(c))}</div></div><button class="btn" data-restore="${i}">Restore</button></div>`).join('');
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-restore]'); if (!b) return;
      if (!b.classList.contains('armed')) { b.classList.add('armed', 'dark'); b.textContent = 'Yes, restore'; return; }
      restoreCopy(list[+b.dataset.restore]);
    });
  }).catch(() => { const box = document.getElementById('safetylist'); if (box) box.textContent = 'Safety copies aren’t available in this browser. Download a backup file instead.'; });
};

/* ---------- Start-up check ---------- */
function safetyStart() {
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  let storageOK = true;
  try { localStorage.setItem('timekeep.probe', '1'); localStorage.removeItem('timekeep.probe'); } catch (e) { storageOK = false; }
  if (!storageOK) setTimeout(() => toast('This browser is blocking storage, so nothing will be saved. Try a normal (not private) window.'), 1200);
  SafeDB.all().then(list => {
    const best = list.filter(c => c.acts > 0).sort((a, b) => b.at - a.at)[0];
    if (!best) return snapshot();
    const cur = dataSummary(state);
    const lost = !state.activities.length || (best.secs >= 3600 && cur.secs < best.secs * 0.5);
    if (lost && best.at > (state.safetyDismiss || 0)) { restoreOffer = best; if (!document.getElementById('v-today').hidden) renderToday(); else toast('Some data looks missing. Open Today to restore a safety copy.'); }
    else if (!lost) snapshot();
  }).catch(() => {});
}
