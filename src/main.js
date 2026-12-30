import './style.css';
import * as db from './db.js';
import { parseDebty } from './import.js';

const $ = document.getElementById('app');
const fmt = n => '₹' + Math.abs(n).toLocaleString('en-IN');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const owed = ts => -ts.reduce((a, t) => a + t.amount, 0); // >0 means you owe
const day = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const toLocalInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const state = { view: 'home', personId: null, editId: null, note: '' };
const go = (v, o = {}) => { Object.assign(state, { view: v, editId: null }, o); render(); };

async function render() {
  const [people, txns] = await Promise.all([db.all('people'), db.all('txns')]);
  if (state.view === 'person') return renderPerson(people, txns);
  const note = state.note; state.note = '';
  const total = people.reduce((a, p) => a + owed(txns.filter(t => t.personId === p.id)), 0);
  $.innerHTML = `<header><h1>Debtii</h1><button id="menu">Backup / Import</button></header><main>
    ${note ? `<div class="msg">${esc(note)}</div>` : ''}
    <div class="total ${total > 0 ? 'owed' : 'clear'}">${total > 0 ? 'You owe ' : 'Settled '}${fmt(total)}</div>
    ${people.map(p => { const o = owed(txns.filter(t => t.personId === p.id)); return `<div class="card" data-p="${p.id}"><div><b>${esc(p.name)}</b></div><div class="${o > 0 ? 'owed' : 'clear'}">${o > 0 ? fmt(o) : o < 0 ? 'owes you ' + fmt(o) : 'Settled'}</div></div>`; }).join('') || '<p>No people yet. Add one or import your Debty export.</p>'}
    <form id="addp"><input name="name" placeholder="Add person / loan name" required><button class="primary">Add</button></form>
    <div id="tools" hidden class="card" style="display:block">
      <label class="btn" style="display:block;text-align:center">Import Debty .xlsx (replaces data)<input id="imp" type="file" accept=".xlsx" hidden></label>
      <div class="row"><button class="ghost" id="exp">Export JSON backup</button><label class="btn ghost" style="background:#e5e7eb;color:#111">Restore JSON<input id="rest" type="file" accept=".json" hidden></label></div></div></main>`;
  $.querySelector('#menu').onclick = () => { const t = $.querySelector('#tools'); t.hidden = !t.hidden; };
  $.querySelectorAll('[data-p]').forEach(e => e.onclick = () => go('person', { personId: +e.dataset.p }));
  $.querySelector('#addp').onsubmit = async e => { e.preventDefault(); await db.put('people', { name: new FormData(e.target).get('name').trim() }); render(); };
  $.querySelector('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = await parseDebty(f);
      if (!confirm(`Import ${r.txns.length} transactions for ${r.people.length} people? This replaces existing data.`)) return;
      await db.replaceAll(r.people, r.txns);
      state.note = r.mismatches.length ? `Imported, but balances differ for: ${r.mismatches.join(', ')}` : `Imported ${r.txns.length} transactions. All balances match the file totals ✓`;
    } catch (err) { state.note = 'Import failed: ' + err.message; }
    render();
  };
  $.querySelector('#exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ people, txns }, null, 1)], { type: 'application/json' }));
    a.download = `debtii-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  $.querySelector('#rest').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (confirm('Restore backup? This replaces existing data.')) { await db.replaceAll(j.people, j.txns); state.note = 'Backup restored'; } } catch (err) { state.note = 'Restore failed: ' + err.message; }
    render();
  };
}

function renderPerson(people, all) {
  const p = people.find(x => x.id === state.personId); if (!p) return go('home');
  const ts = all.filter(t => t.personId === p.id).sort((a, b) => b.date.localeCompare(a.date));
  const o = owed(ts), ed = ts.find(t => t.id === state.editId);
  const amt = ed ? Math.abs(ed.amount) : '', kind = ed && ed.amount < 0 ? 'debit' : 'credit';
  $.innerHTML = `<header><button id="back">‹ Back</button><h1>${esc(p.name)}</h1><button id="delp">Delete</button></header><main>
    <div class="total ${o > 0 ? 'owed' : 'clear'}">${o > 0 ? 'You owe ' + fmt(o) : o < 0 ? 'Owes you ' + fmt(o) : 'Settled'}</div>
    <form id="tx"><b>${ed ? 'Edit' : 'Add'} transaction</b>
      <div class="seg"><label><input type="radio" name="kind" value="credit" ${kind === 'credit' ? 'checked' : ''}><span>Credit (I paid)</span></label>
      <label><input type="radio" name="kind" value="debit" ${kind === 'debit' ? 'checked' : ''}><span>Debit (I borrowed)</span></label></div>
      <input name="amount" type="number" inputmode="decimal" min="0" step="any" placeholder="Amount (₹)" value="${amt}" required>
      <input name="date" type="datetime-local" value="${toLocalInput(ed ? ed.date : new Date())}" required>
      <textarea name="description" rows="2" placeholder="Description (optional)">${esc(ed?.description)}</textarea>
      <div class="row"><button class="primary">${ed ? 'Save' : 'Add'}</button>${ed ? '<button type="button" class="ghost" id="cancel">Cancel</button><button type="button" class="danger" id="deltx">Delete</button>' : ''}</div></form>
    ${ts.map(t => `<div class="card" data-t="${t.id}"><div><div>${day(t.date)}</div>${t.description ? `<div class="sub">${esc(t.description)}</div>` : ''}</div><div class="${t.amount > 0 ? 'credit' : 'debit'}">${t.amount > 0 ? '+' : '−'}${fmt(t.amount)}</div></div>`).join('')}</main><button class="fab" id="fab" aria-label="Add transaction">+</button>`;
  $.querySelector('#fab').onclick = () => { scrollTo({ top: 0, behavior: 'smooth' }); $.querySelector('input[name=amount]').focus({ preventScroll: true }); };
  $.querySelector('#back').onclick = () => go('home');
  $.querySelector('#delp').onclick = async () => { if (confirm(`Delete ${p.name} and all its transactions?`)) { await db.delPerson(p.id); go('home'); } };
  $.querySelectorAll('[data-t]').forEach(e => e.onclick = () => { state.editId = +e.dataset.t; render(); scrollTo(0, 0); });
  $.querySelector('#cancel')?.addEventListener('click', () => { state.editId = null; render(); });
  $.querySelector('#deltx')?.addEventListener('click', async () => { if (confirm('Delete this transaction?')) { await db.del('txns', ed.id); state.editId = null; render(); } });
  $.querySelector('#tx').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target), a = Math.abs(+f.get('amount'));
    await db.put('txns', { ...(ed || {}), personId: p.id, date: new Date(f.get('date')).toISOString(), amount: f.get('kind') === 'credit' ? a : -a, description: f.get('description').trim() });
    state.editId = null; render();
  };
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
render();
