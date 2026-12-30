import '@fontsource-variable/bricolage-grotesque';
import './style.css';
import * as db from './db.js';
import { parseDebty } from './import.js';

const $ = document.getElementById('app');
const COLORS = ['#3b3fd8', '#f2b33d', '#c23a5e', '#2f9fd8', '#8a5cd6', '#e87d3e'];
const fmt = n => '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dShort = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const dLong = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const month = d => new Date(d).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const dayInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const stats = ts => {
  const borrowed = -ts.filter(t => t.amount < 0).reduce((a, t) => a + t.amount, 0);
  const paid = ts.filter(t => t.amount > 0).reduce((a, t) => a + t.amount, 0);
  const lastPaid = ts.filter(t => t.amount > 0).map(t => t.date).sort().pop();
  return { borrowed, paid, owed: borrowed - paid, pct: borrowed > 0 ? Math.min(100, paid / borrowed * 100) : 0, lastPaid };
};
const state = { view: 'home', personId: null, sheet: null, note: '' };
// Every screen and sheet is a history entry, so the phone's back swipe steps back inside the app.
const idx = () => history.state?.idx ?? 0;
const push = () => history.pushState({ view: state.view, personId: state.personId, sheet: state.sheet, idx: idx() + 1 }, '');
const go = (view, o = {}) => { Object.assign(state, { view, sheet: null }, o); push(); render(); scrollTo(0, 0); };
const openSheet = s => { state.sheet = s; push(); render(); };
const closeSheet = () => { if (history.state?.sheet) history.back(); else { state.sheet = null; render(); } };
const finish = () => closeSheet();
addEventListener('popstate', e => { const h = e.state || { view: 'home' }; Object.assign(state, { view: h.view, personId: h.personId ?? null, sheet: h.sheet ?? null }); render(); });
if (history.state) Object.assign(state, { view: history.state.view, personId: history.state.personId ?? null, sheet: null });
history.replaceState({ view: state.view, personId: state.personId, sheet: null, idx: idx() }, '');

async function render() {
  const [people, txns] = await Promise.all([db.all('people'), db.all('txns')]);
  const html = state.view === 'person' && people.some(p => p.id === state.personId) ? personView(people, txns) : homeView(people, txns);
  $.innerHTML = html + sheetHtml(people, txns);
  const dlg = $.querySelector('dialog');
  if (dlg) { dlg.addEventListener('close', () => { if (state.sheet) closeSheet(); }); dlg.showModal(); dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); }
  bind(people, txns);
}

function homeView(people, txns) {
  state.view = 'home';
  const rows = people.map((p, i) => ({ p, i, s: stats(txns.filter(t => t.personId === p.id)) }));
  const total = rows.reduce((a, r) => a + Math.max(0, r.s.owed), 0);
  const note = state.note; state.note = '';
  return `<main><div class="bar"><h1>Debtii</h1><button class="icon" data-act="tools">Backup &amp; import</button></div>
  ${note ? `<div class="note" role="status">${esc(note)}</div>` : ''}
  <section class="hero"><div class="lbl">${total > 0 ? 'You owe' : 'You are debt-free'}</div><div class="big num">${fmt(total)}</div>
  ${total > 0 ? `<div class="share" aria-hidden="true">${rows.filter(r => r.s.owed > 0).map(r => `<i style="flex:${r.s.owed};background:${COLORS[r.i % COLORS.length]}"></i>`).join('')}</div>` : ''}</section>
  <div class="list">${rows.map(({ p, i, s }) => `<button class="row" data-p="${p.id}"><span class="dot" style="background:${COLORS[i % COLORS.length]}"></span>
    <span class="name">${esc(p.name)}</span><span class="amt num ${s.owed <= 0 ? 'settled' : ''}">${s.owed > 0 ? fmt(s.owed) : s.owed < 0 ? fmt(s.owed) + ' owed to you' : 'Settled'}</span>
    ${s.borrowed > 0 ? `<span class="meta"><span>${Math.round(s.pct)}% paid off</span><span>${s.lastPaid ? 'Last payment ' + dShort(s.lastPaid) : 'No payments yet'}</span></span><span class="mini"><i style="width:${s.pct}%"></i></span>` : ''}</button>`).join('')
    || '<div class="empty">No loans or people yet.<br>Add one, or import your Debty export from Backup &amp; import.</div>'}</div>
  <button class="fab" data-act="newperson"><b>+</b> Add person</button></main>`;
}

function personView(people, all) {
  const p = people.find(x => x.id === state.personId);
  const ts = all.filter(t => t.personId === p.id).sort((a, b) => a.date.localeCompare(b.date));
  const s = stats(ts); let run = 0;
  const withBal = ts.map(t => ({ ...t, bal: (run -= t.amount) })).reverse();
  const groups = []; withBal.forEach(t => { const m = month(t.date); (groups.at(-1)?.m === m ? groups.at(-1).items : (groups.push({ m, items: [] }), groups.at(-1).items)).push(t); });
  return `<main><div class="bar"><button class="back" data-act="home">‹ All debts</button><button class="icon" data-act="delperson" style="color:var(--rose)">Delete</button></div>
  <section class="hero"><div class="lbl">${esc(p.name)}</div><div class="big num">${s.owed > 0 ? fmt(s.owed) : s.owed < 0 ? fmt(s.owed) : 'Settled'}</div>
  ${s.borrowed > 0 ? `<div class="prog" aria-hidden="true"><i style="width:${s.pct}%"></i></div><div class="prog-lbl"><span>${fmt(s.paid)} paid of ${fmt(s.borrowed)}</span><span>${Math.round(s.pct)}%</span></div>` : ''}</section>
  ${groups.map(g => `<h2 class="month">${g.m}</h2><div class="list">${g.items.map(t => `<button class="tx" data-t="${t.id}"><span class="d">${dShort(t.date)}</span>
    <span class="a num ${t.amount > 0 ? 'paid' : 'added'}">${t.amount > 0 ? 'Paid ' : 'Added '}${fmt(t.amount)}</span>
    ${t.description ? `<span class="desc">${esc(t.description)}</span>` : ''}<span class="bal num">Balance ${t.bal > 0 ? fmt(t.bal) : t.bal < 0 ? fmt(t.bal) + ' in credit' : '₹0'}</span></button>`).join('')}</div>`).join('') || '<div class="empty">No transactions yet. Tap Add to log a payment.</div>'}
  <button class="fab" data-act="newtx"><b>+</b> Add</button></main>`;
}

function sheetHtml(people, all) {
  const sh = state.sheet; if (!sh) return '';
  if (sh.type === 'person') return `<dialog><form class="sheet" id="pf" method="dialog"><h3>Add person or loan</h3>
    <label class="f">Name<input name="name" required autocomplete="off" placeholder="e.g. HDFC personal loan"></label>
    <div class="btns"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn main">Add</button></div></form></dialog>`;
  if (sh.type === 'tools') return `<dialog><div class="sheet"><h3>Backup &amp; import</h3>
    <label class="btn main">Import Debty .xlsx<input id="imp" type="file" accept=".xlsx" hidden></label>
    <button class="btn" id="exp">Save JSON backup</button>
    <label class="btn">Restore from JSON backup<input id="rest" type="file" accept=".json" hidden></label>
    <p style="margin:0;color:var(--mute);font-size:14px">Importing or restoring replaces everything stored on this phone. Your data never leaves the device.</p>
    <button class="btn" data-act="close">Close</button></div></dialog>`;
  const ed = sh.id ? all.find(t => t.id === sh.id) : null, kind = ed && ed.amount < 0 ? 'debit' : 'credit';
  return `<dialog><form class="sheet" id="tf" method="dialog"><h3>${ed ? 'Edit transaction' : 'Add transaction'}</h3>
    <div class="seg"><label><input type="radio" name="kind" value="credit" ${kind === 'credit' ? 'checked' : ''}>I paid</label><label><input type="radio" name="kind" value="debit" ${kind === 'debit' ? 'checked' : ''}>I borrowed more</label></div>
    <label class="f">Amount (₹)<input class="amount num" name="amount" type="number" inputmode="decimal" min="0.01" step="any" required value="${ed ? Math.abs(ed.amount) : ''}"></label>
    <label class="f">Date<input name="date" type="date" required value="${dayInput(ed ? ed.date : new Date())}"></label>
    <label class="f">Description<textarea name="description" rows="2" placeholder="What was this for? (optional)">${esc(ed?.description)}</textarea></label>
    <div class="btns"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn main">Save</button></div>
    ${ed ? '<button type="button" class="btn warn" data-act="deltx">Delete transaction</button>' : ''}</form></dialog>`;
}

function bind(people, all) {
  const on = (sel, fn) => $.querySelectorAll(sel).forEach(e => e.addEventListener('click', fn));
  on('[data-p]', e => go('person', { personId: +e.currentTarget.dataset.p }));
  on('[data-t]', e => openSheet({ type: 'tx', id: +e.currentTarget.dataset.t }));
  on('[data-act]', async e => {
    const a = e.currentTarget.dataset.act, sh = state.sheet;
    if (a === 'home') { if (idx() > 0) history.back(); else go('home'); }
    else if (a === 'tools') openSheet({ type: 'tools' });
    else if (a === 'newperson') openSheet({ type: 'person' });
    else if (a === 'newtx') openSheet({ type: 'tx' });
    else if (a === 'close') closeSheet();
    else if (a === 'delperson') { const p = people.find(x => x.id === state.personId); if (confirm(`Delete ${p.name} and all its transactions?`)) { await db.delPerson(p.id); go('home'); } }
    else if (a === 'deltx' && confirm('Delete this transaction?')) { await db.del('txns', sh.id); closeSheet(); }
  });
  $.querySelector('#pf')?.addEventListener('submit', async e => { const n = new FormData(e.target).get('name').trim(); if (n) await db.put('people', { name: n }); finish(); });
  $.querySelector('#tf')?.addEventListener('submit', async e => {
    const f = new FormData(e.target), a = Math.abs(+f.get('amount')), ed = all.find(t => t.id === state.sheet.id);
    const keep = ed && dayInput(ed.date) === f.get('date');
    const when = keep ? ed.date : new Date(f.get('date') + 'T12:00:00').toISOString();
    await db.put('txns', { ...(ed || {}), personId: state.personId, date: when, amount: f.get('kind') === 'credit' ? a : -a, description: f.get('description').trim() });
    finish();
  });
  $.querySelector('#imp')?.addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const r = await parseDebty(file);
      if (!confirm(`Import ${r.txns.length} transactions for ${r.people.length} people? This replaces existing data.`)) return;
      await db.replaceAll(r.people, r.txns);
      state.note = r.mismatches.length ? `Imported, but balances differ for: ${r.mismatches.join(', ')}` : `Imported ${r.txns.length} transactions. All balances match the file totals.`;
    } catch (err) { state.note = 'Import failed: ' + err.message + '. Choose the .xlsx exported from Debty.'; }
    finish();
  });
  $.querySelector('#exp')?.addEventListener('click', async () => {
    const [people, txns] = await Promise.all([db.all('people'), db.all('txns')]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ people, txns }, null, 1)], { type: 'application/json' }));
    a.download = `debtii-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  });
  $.querySelector('#rest')?.addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try { const j = JSON.parse(await file.text()); if (confirm('Restore this backup? This replaces existing data.')) { await db.replaceAll(j.people, j.txns); state.note = 'Backup restored.'; } } catch (err) { state.note = 'Restore failed: ' + err.message + '. Choose a Debtii JSON backup.'; }
    finish();
  });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
render();
