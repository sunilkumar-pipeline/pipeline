// Pipeline web app: accounts, deals and GST quotes.
'use strict';

const STAGES = ['opportunity', 'proposal', 'negotiation'];
const SIZE = { smb: 'Small (under 200)', mid_market: 'Mid-market (200–1,000)', enterprise: 'Enterprise (1,000+)', unknown: 'Size not set' };
const ROLES = ['champion', 'decision_maker', 'technical_evaluator', 'finance', 'end_user'];

async function dealLookups() {
  if (!App.cache.dealDisp) App.cache.dealDisp = (await get('/crm/deal-dispositions')).dispositions;
}

// ---- accounts ----
route(/^\/accounts$/, async (_, q) => {
  const { accounts } = await get('/crm/accounts' + (q.q ? '?q=' + encodeURIComponent(q.q) : ''));
  const canCreate = !isInside() && !isAdmin();
  page(`<div class="head"><div><h1>Accounts</h1><p class="sub">${isInside() ? 'Company names and owners, so you know who already works with them.' : 'One account per company. Accepting an SQL creates one.'}</p></div>
    <div class="row">${['sales_mgr', 'head'].includes(App.me.role) ? '<button class="btn b-g" id="expA">Download CSV</button>' : ''}${!isInside() ? '<button class="btn b-g" id="impA">Upload accounts</button><button class="btn b-g" id="impC">Upload contacts</button>' : ''}${canCreate ? '<button class="btn b-o" id="newAcc">+ New account</button>' : ''}</div></div>
    <form class="card row" id="filt" role="search" style="margin-bottom:16px"><label class="f" style="flex:1 1 260px">Search<input name="q" value="${esc(q.q || '')}" placeholder="Company name or domain"></label><button class="btn b-p" style="align-self:flex-end">Search</button></form>
    <div class="card">${accounts.length ? `<div class="tbl"><table><thead><tr><th scope="col">Company</th><th scope="col">Owner</th><th scope="col">Stage</th>${isInside() ? '' : '<th scope="col">Domain</th>'}</tr></thead><tbody>
      ${accounts.map(a => `<tr><td>${isInside() ? `<b>${esc(a.name)}</b>` : `<a href="#/accounts/${a.id}"><b>${esc(a.name)}</b></a>`}</td><td>${esc(name(a.owner_id))}</td><td>${chip(a.lifecycle)}</td>${isInside() ? '' : `<td>${esc(a.domain || '')}</td>`}</tr>`).join('')}</tbody></table></div>` : '<p class="empty">No accounts yet.</p>'}</div>`);
  onSubmit($('#filt'), d => go('#/accounts' + (d.q ? '?q=' + encodeURIComponent(d.q) : '')));
  $('#expA') && ($('#expA').onclick = () => download('/crm/export/accounts.csv', 'accounts.csv'));
  $('#impA') && ($('#impA').onclick = () => importWizard('accounts'));
  $('#impC') && ($('#impC').onclick = () => importWizard('contacts'));
  $('#newAcc') && ($('#newAcc').onclick = async () => {
    const fs = await activeFields('account').catch(() => []);
    modal(`<h2 id="mt" style="font-size:22px">New account</h2><form id="naf" class="form" style="margin-top:16px">
      <label class="f">Company name<input name="name" required></label><label class="f">Website domain<input name="domain" placeholder="example.in"></label>
      <label class="f">Size<select name="size_band">${options([['smb', 'Small'], ['mid_market', 'Mid-market'], ['enterprise', 'Enterprise'], ['unknown', 'Not sure']])}</select></label>
      <label class="f">Industry<input name="industry"></label><label class="f">Region<input name="region" placeholder="West"></label>
      ${customInputs(fs)}${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Save</button></div></form>`);
    onSubmit($('#naf'), async (d, form) => { const { rest, custom } = splitCustom(d, form, fs); const a = await post('/crm/accounts', { ...rest, custom }); closeModal(); go('#/accounts/' + a.id); });
  });
});

route(/^\/accounts\/([\w-]+)$/, async ([id]) => {
  const out = await get('/crm/accounts/' + id);
  const a = out.account || out;
  if (!out.account) { page(`<a class="btn b-g sm" href="#/accounts">‹ Accounts</a><div class="card" style="margin-top:14px"><h1>${esc(a.name)}</h1><p class="sub">Owner ${esc(name(a.owner_id))}. Your role sees the account name and owner only.</p></div>`); return; }
  const contacts = out.contacts || [], deals = out.deals || [];
  const canEdit = !isInside() && (a.owner_id === App.me.id || isManager());
  const canMove = ['sales_mgr', 'head', 'admin'].includes(App.me.role) || App.perms.includes('accounts.reassign');
  const adisp = (await get('/crm/account-dispositions')).dispositions;
  const curD = adisp.find(x => x.code === a.disposition);
  page(`<a class="btn b-g sm" href="#/accounts">‹ Accounts</a>
    <div class="head" style="margin-top:14px"><div><h1>${esc(a.name)}</h1><p class="sub">${esc(a.domain || 'no domain')} · ${esc(SIZE[a.size_band] || nice(a.size_band))} · ${esc(a.industry || 'industry not set')} · owner ${esc(name(a.owner_id))}${curD ? ' · ' + esc(curD.label) + (a.sub_disposition ? ' (' + esc(a.sub_disposition) + ')' : '') : ''}</p></div>
    <div class="row">${chip(a.lifecycle)}${canMove ? '<button class="btn b-g sm" id="move">Reassign</button>' : ''}</div></div>
    <div class="cols"><div class="card"><div class="head" style="margin-bottom:8px"><h2>Contacts</h2>${canEdit ? '<button class="btn b-g sm" id="addC">+ Add contact</button>' : ''}</div>
      ${contacts.length ? `<ul class="tl">${contacts.map(c => `<li><div><b>${esc(c.name)}</b>${c.title ? ' · ' + esc(c.title) : ''}<small>${esc(c.email || '')} ${esc(c.phone || '')}${c.source_lead_id ? ` · <a href="#/leads/${c.source_lead_id}">from a lead</a>` : ''}${isAdmin() || isHead() ? ` · <button class="link" data-erase="${c.id}">erase data</button>` : ''}</small></div></li>`).join('')}</ul>` : '<p class="empty">No contacts yet.</p>'}</div>
    <div class="card"><div class="head" style="margin-bottom:8px"><h2>Deals</h2>${canEdit ? '<button class="btn b-g sm" id="addD">+ New deal</button>' : ''}</div>
      ${deals.length ? deals.map(d => `<p style="margin:0 0 10px"><a href="#/deals/${d.id}"><b>${esc(d.name)}</b></a> ${chip(d.stage)} <span class="muted">${d.amount !== undefined ? rupees(d.amount) : ''}</span></p>`).join('') : '<p class="empty">No deals yet.</p>'}</div></div>
    <div class="cols" style="margin-top:16px"><div class="stack">
    ${canEdit ? `<form class="card" id="adf2"><h2>Account status</h2><div class="form" style="margin-top:12px">
      <label class="f">Disposition<select name="disposition" id="ad">${[...new Set(adisp.map(x => x.group))].map(g => `<optgroup label="${esc(g)}">${adisp.filter(x => x.group === g).map(x => `<option value="${x.code}"${x.code === a.disposition ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <label class="f">Reason<select name="sub_disposition" id="adsub"></select></label><label class="f full">Note<textarea name="note" rows="2"></textarea></label>
      <p class="sub full" id="adnext" style="margin:0"></p>${errBox}<div class="full"><button class="btn b-p" type="submit">Save status</button></div></div></form>` : ''}
    <div id="cust"></div><div id="files"></div></div><div id="hist" data-account="1"></div></div>`);
  if ($('#ad')) {
    const sub = () => { const x = adisp.find(y => y.code === $('#ad').value); $('#adsub').innerHTML = options(x.sub_dispositions.map(s => [s, s]), a.sub_disposition); $('#adnext').textContent = 'What happens: ' + x.what_happens; };
    $('#ad').onchange = sub; sub();
    onSubmit($('#adf2'), async x => { const r = await post(`/crm/accounts/${id}/disposition`, x); toast(r.what_happens || 'Saved.'); render(); });
  }
  customCard($('#cust'), 'account', a.custom, canEdit, '/crm/accounts/' + id);
  filesCard($('#files'), '/crm/accounts/' + id, canEdit);
  get(`/crm/accounts/${id}/timeline`).then(t => historyCard($('#hist'), t.entries)).catch(() => {});
  $('#move') && ($('#move').onclick = () => transferModal({ title: 'Reassign ' + a.name, sub: 'The new owner gets an email. Their open deals here can move too.', roles: ['ae', 'sales_mgr', 'head'], url: `/crm/accounts/${id}/transfer`,
    extra: '<label class="chk full"><input type="checkbox" name="with_deals" checked>Also move the current owner’s open deals on this account</label>', after: r => { toast(`Moved, with ${r.deals_moved} open deal${r.deals_moved === 1 ? '' : 's'}.`); render(); } }));
  $('#addC') && ($('#addC').onclick = async () => {
    const cfs = await activeFields('contact').catch(() => []);
    modal(`<h2 id="mt" style="font-size:22px">Add contact</h2><form id="acf" class="form" style="margin-top:16px"><label class="f">Name<input name="name" required></label><label class="f">Job title<input name="title"></label>
      <label class="f">Email<input name="email" type="email"></label><label class="f">Mobile<input name="phone"></label>${customInputs(cfs)}${errBox}
      <div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Save</button></div></form>`);
    onSubmit($('#acf'), async (d, form) => { const { rest, custom } = splitCustom(d, form, cfs); await post(`/crm/accounts/${id}/contacts`, { ...rest, custom }); closeModal(); toast('Contact added.'); render(); });
  });
  $('#addD') && ($('#addD').onclick = async () => {
    const dfs = await activeFields('deal').catch(() => []);
    const close = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
    modal(`<h2 id="mt" style="font-size:22px">New deal on ${esc(a.name)}</h2><form id="adf" class="form" style="margin-top:16px"><label class="f full">Deal name<input name="name" required></label>
      <label class="f">Type<select name="type">${options([['new_business', 'New business'], ['upsell', 'Upsell'], ['renewal', 'Renewal']])}</select></label>
      <label class="f">Amount (₹)<input name="amount" type="number" min="0" value="0"></label><label class="f">Expected close<input name="close_date" type="date" value="${close}" required></label>
      ${customInputs(dfs)}${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Save</button></div></form>`);
    onSubmit($('#adf'), async (d, form) => { const { rest, custom } = splitCustom(d, form, dfs); const x = await post('/crm/deals', { ...rest, amount: Number(rest.amount) || 0, account_id: id, custom }); closeModal(); go('#/deals/' + x.id); });
  });
  $$('[data-erase]').forEach(b => b.onclick = async () => {
    if (!confirm('Erase this contact’s personal data? This can’t be undone.')) return;
    try { await post(`/crm/contacts/${b.dataset.erase}/erase`, { account_id: id }); toast('Personal data erased.'); render(); } catch (e) { toast(errText(e), true); }
  });
});

// ---- deals ----
route(/^\/deals$/, async (_, q) => {
  const { deals } = await get('/crm/deals' + (q.stage ? '?stage=' + q.stage : ''));
  const full = !isInside();
  page(`<div class="head"><div><h1>Deals</h1><p class="sub">${full ? 'Open a deal to move its stage, add a quote or close it.' : 'Deals that came from your SQLs: you see their stage.'}</p></div>
    <div class="row">${['sales_mgr', 'head'].includes(App.me.role) || App.perms.includes('deals.export') ? '<button class="btn b-g" id="expD">Download CSV</button>' : ''}${full ? '<button class="btn b-g" id="impD">Upload deals</button>' : ''}</div></div>
    <nav class="tabs" aria-label="Stage">${[['', 'All'], ...STAGES.map(s => [s, nice(s)]), ['won', 'Won'], ['lost', 'Lost']].map(([s, t]) => `<a href="#/deals${s ? '?stage=' + s : ''}"${(q.stage || '') === s ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <div class="card">${deals.length ? `<div class="tbl"><table><thead><tr><th scope="col">Deal</th><th scope="col">Stage</th>${full ? '<th scope="col" class="n">Amount</th><th scope="col">Close</th><th scope="col">Owner</th>' : ''}</tr></thead><tbody>
      ${deals.map(d => `<tr><td>${full ? `<a href="#/deals/${d.id}"><b>${esc(d.name)}</b></a>` : `<b>${esc(d.name)}</b>`}</td><td>${chip(d.stage)}</td>${full ? `<td class="n">${rupees(d.amount)}</td><td>${day(d.close_date)}</td><td>${esc(name(d.owner_id))}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="empty">No deals here yet. Accepted SQLs become deals.</p>'}</div>`);
  $('#expD') && ($('#expD').onclick = () => download('/crm/export/deals.csv', 'deals.csv'));
  $('#impD') && ($('#impD').onclick = () => importWizard('deals'));
});

route(/^\/deals\/([\w-]+)$/, async ([id]) => {
  await dealLookups();
  const out = await get('/crm/deals/' + id);
  const d = out.deal, dcs = out.contacts || [];
  const [acc, qs] = await Promise.all([get('/crm/accounts/' + d.account_id), get(`/crm/deals/${id}/quotes`).catch(() => ({ quotes: [] }))]);
  const contacts = acc.contacts || [];
  const edit = (d.owner_id === App.me.id || isManager()) && !isInside() && !['won', 'lost'].includes(d.stage);
  const i = STAGES.indexOf(d.stage);
  const pending = qs.quotes.filter(x => x.status === 'pending_approval');
  page(`<a class="btn b-g sm" href="#/deals">‹ Deals</a>
    <div class="head" style="margin-top:14px"><div><h1>${esc(d.name)}</h1><p class="sub"><a href="#/accounts/${d.account_id}">${esc(acc.account?.name || 'Account')}</a> · owner ${esc(name(d.owner_id))}${d.source_rep_id ? ' · from ' + esc(name(d.source_rep_id)) + '’s SQL' : ''}${d.quote_ref ? ' · quote ' + esc(d.quote_ref) : ''}</p></div>
    <div class="row">${chip(d.stage)}${['sales_mgr', 'head', 'admin'].includes(App.me.role) || App.perms.includes('accounts.reassign') ? '<button class="btn b-g sm" id="move">Reassign</button>' : ''}</div></div>
    ${out.close_date_passed ? '<div class="alert a-red">The close date has passed. Set a new date or close the deal.</div>' : ''}
    <div class="card"><h2>Stage</h2><p class="sub">${edit ? 'Click the next stage. Proposal needs an approved quote; Negotiation needs the decision maker on the deal.' : 'Closed or read-only.'}</p>
      <div class="stages" style="margin-top:12px">${STAGES.map((s, j) => `<button type="button" data-stage="${s}" class="${j < i || ['won'].includes(d.stage) ? 'done' : j === i ? 'cur' : ''}"${edit && j !== i ? '' : ' disabled'}${j === i ? ' aria-current="step"' : ''}>${nice(s)}</button>`).join('')}
      <button type="button" class="${d.stage === 'won' ? 'cur' : ''}" disabled>Won</button></div></div>
    <div class="cols" style="margin-top:16px"><div class="stack">
    <form class="card" id="df"><h2>Details</h2><div class="form" style="margin-top:12px">
      <label class="f">Amount (₹)<input name="amount" type="number" min="0" value="${d.amount}"${edit ? '' : ' disabled'}></label>
      <label class="f">Expected close<input name="close_date" type="date" value="${(d.close_date || '').slice(0, 10)}"${edit ? '' : ' disabled'}></label>
      <label class="f full">Primary contact<select name="primary_contact_id"${edit ? '' : ' disabled'}><option value="">Choose</option>${contacts.map(c => `<option value="${c.id}"${c.id === d.primary_contact_id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      ${errBox}${edit ? '<div class="full"><button class="btn b-p" type="submit">Save</button></div>' : ''}</div></form>
    <div class="card"><h2>Buying team</h2>${contacts.length ? `<div class="stack" style="margin-top:10px;gap:8px">${contacts.map(c => { const dc = dcs.find(x => x.contact_id === c.id);
      return `<div class="row"><span style="flex:1 1 140px"><b>${esc(c.name)}</b></span><select class="inp" style="flex:1 1 180px;width:auto" data-role="${c.id}" aria-label="Buying role of ${esc(c.name)}"${edit ? '' : ' disabled'}><option value="">Not on the deal</option>${options(ROLES, dc?.role)}</select></div>`; }).join('')}</div>`
      : `<p class="empty">Add contacts on the <a href="#/accounts/${d.account_id}">account</a> first.</p>`}</div>
    ${edit ? `<form class="card" id="dispf"><h2>Close or update status</h2><div class="form" style="margin-top:12px">
      <label class="f">Status<select name="disposition" id="dd">${App.cache.dealDisp.map(x => `<option value="${x.code}"${x.code === d.disposition ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
      <label class="f">Reason<select name="sub_disposition" id="dsub"></select></label><label class="f full">Note<textarea name="note" rows="2"></textarea></label>
      <p class="sub full" id="dnext" style="margin:0"></p>${errBox}<div class="full"><button class="btn b-p" type="submit">Save status</button></div></div></form>` : ''}
    </div>
    <div class="card"><div class="head" style="margin-bottom:8px"><div><h2>Quotes</h2><p class="sub">GST is worked out for you. Your discount limit is ${qs.your_discount_limit ?? '—'}%; above that, your manager approves.</p></div>${edit ? '<button class="btn b-o sm" id="newQ">+ New quote</button>' : ''}</div>
      ${pending.length && isManager() ? `<div class="alert a-amber">${pending.length} quote${pending.length > 1 ? 's' : ''} waiting for your approval.</div>` : ''}
      ${qs.quotes.length ? `<div class="tbl"><table><thead><tr><th scope="col">Quote</th><th scope="col">Status</th><th scope="col" class="n">Discount</th><th scope="col" class="n">Total</th><th scope="col"><span class="muted">Actions</span></th></tr></thead><tbody>
        ${qs.quotes.map(x => `<tr><td style="white-space:nowrap"><b>${esc(x.number)}</b><br><span class="muted">${day(x.created_at)}</span></td><td>${chip(x.status === 'approved' ? 'won' : x.status === 'rejected' ? 'lost' : 'nurture').replace(/>[^<]+</, '>' + esc(nice(x.status)) + '<')}</td>
        <td class="n">${x.discount_pct}%</td><td class="n">${inr(x.total)}</td><td><div class="row"><button class="btn b-g sm" data-print="${x.id}">Print / PDF</button>
        ${x.status === 'pending_approval' && isManager() && x.owner_id !== App.me.id ? `<button class="btn b-p sm" data-ok="${x.id}">Approve</button><button class="btn b-r sm" data-no="${x.id}">Reject</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No quotes yet.</p>'}</div></div>
    <div class="cols" style="margin-top:16px"><div class="stack"><div id="cust"></div><div id="files"></div></div><div id="hist"></div></div>`);
  customCard($('#cust'), 'deal', d.custom, edit, '/crm/deals/' + id);
  filesCard($('#files'), '/crm/deals/' + id, edit);
  get(`/crm/deals/${id}/timeline`).then(t => historyCard($('#hist'), t.entries)).catch(() => {});
  $('#move') && ($('#move').onclick = () => transferModal({ title: 'Reassign ' + d.name, sub: 'The new owner gets an email.', roles: ['ae', 'sales_mgr', 'head'], url: `/crm/deals/${id}/transfer` }));

  $$('[data-stage]').forEach(b => b.onclick = async () => {
    try { await post(`/crm/deals/${id}/stage`, { stage: b.dataset.stage }); toast('Moved to ' + nice(b.dataset.stage) + '.'); render(); } catch (e) { toast(errText(e), true); }
  });
  onSubmit($('#df'), async x => {
    await patch('/crm/deals/' + id, { amount: Number(x.amount) || 0, close_date: x.close_date, ...(x.primary_contact_id ? { primary_contact_id: x.primary_contact_id } : {}) });
    toast('Saved.'); render();
  });
  $$('[data-role]').forEach(s => s.onchange = async () => {
    if (!s.value) return;
    try { await put(`/crm/deals/${id}/contacts/${s.dataset.role}`, { role: s.value }); toast('Buying role saved.'); } catch (e) { toast(errText(e), true); }
  });
  if ($('#dd')) {
    const sub = () => { const x = App.cache.dealDisp.find(y => y.code === $('#dd').value); $('#dsub').innerHTML = options(x.sub_dispositions.map(s => [s, s])); $('#dnext').textContent = 'What happens: ' + x.what_happens; };
    $('#dd').onchange = sub; sub();
    onSubmit($('#dispf'), async x => {
      const r = await post(`/crm/deals/${id}/disposition`, x);
      toast(r.what_happens || 'Saved.'); render();
    });
  }
  $('#newQ') && ($('#newQ').onclick = () => quoteModal(d, acc.account));
  $$('[data-print]').forEach(b => b.onclick = () => printQuote(b.dataset.print));
  $$('[data-ok],[data-no]').forEach(b => b.onclick = async () => {
    const ok = !!b.dataset.ok, qid = b.dataset.ok || b.dataset.no;
    const note = ok ? '' : prompt('Why are you rejecting this discount?') || '';
    try { await post(`/crm/quotes/${qid}/${ok ? 'approve' : 'reject'}`, { note }); toast(ok ? 'Approved and attached to the deal.' : 'Rejected.'); render(); } catch (e) { toast(errText(e), true); }
  });
});

async function printQuote(qid) {
  const w = window.open('', '_blank');
  try {
    const res = await api('GET', `/crm/quotes/${qid}/print`, undefined, { raw: true });
    const html = await res.text();
    if (!w) { toast('Allow pop-ups to print quotes.', true); return; }
    w.document.open(); w.document.write(html); w.document.close();
    setTimeout(() => w.print(), 400);
  } catch (e) { w && w.close(); toast(errText(e), true); }
}

async function quoteModal(d, acc) {
  const seller = await get('/crm/settings/seller');
  if (!seller.seller?.name) { toast('Ask your admin to add the company’s GST details in Admin → Company first.', true); return; }
  const states = Object.entries(seller.states).sort((a, b) => a[1].localeCompare(b[1]));
  const line = () => `<div class="form q-line" style="grid-template-columns:2fr 1fr .7fr 1fr .8fr auto;align-items:end">
    <label class="f">Item<input name="item" required></label><label class="f">HSN/SAC<input name="hsn"></label><label class="f">Qty<input name="qty" type="number" min="0.01" step="0.01" value="1" required></label>
    <label class="f">Price (₹)<input name="unit_price" type="number" min="0" step="0.01" required></label><label class="f">GST %<select name="gst_rate">${options([0, 5, 12, 18, 28].map(r => [String(r), r + '%']), '18')}</select></label>
    <button type="button" class="btn b-g sm" data-rm aria-label="Remove line">✕</button></div>`;
  modal(`<h2 id="mt" style="font-size:22px">New quote for ${esc(acc?.name || d.name)}</h2><p class="sub">From ${esc(seller.seller.name)} (${esc(seller.states[seller.seller.state])}). Same state: CGST + SGST. Another state: IGST.</p>
    <form id="qf" style="margin-top:16px;display:grid;gap:14px"><div id="lines">${line()}</div><button type="button" class="btn b-g sm" id="addL" style="justify-self:start">+ Add line</button>
    <div class="form"><label class="f">Buyer name<input name="buyer_name" value="${esc(acc?.name || '')}"></label><label class="f">Buyer GSTIN <small>optional</small><input name="buyer_gstin" placeholder="27AAAAA0000A1Z5"></label>
    <label class="f">Buyer state<select name="buyer_state" required>${states.map(([c, n]) => `<option value="${c}"${c === seller.seller.state ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label class="f">Discount %<input name="discount_pct" type="number" min="0" max="90" step="0.5" value="0"></label><label class="f">Valid for (days)<input name="valid_days" type="number" min="1" max="180" value="30"></label>
    <label class="f full">Notes<textarea name="notes" rows="2" placeholder="Payment terms, delivery"></textarea></label></div>
    <div class="alert a-blue" id="qprev">Fill in the lines to see the total.</div>${errBox}
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Create quote</button></div></form>`);
  const f = $('#qf');
  const read = () => {
    const lines = $$('.q-line', f).map(l => ({ item: $('[name=item]', l).value.trim(), hsn: $('[name=hsn]', l).value.trim(), qty: Number($('[name=qty]', l).value), unit_price: Number($('[name=unit_price]', l).value), gst_rate: Number($('[name=gst_rate]', l).value) }));
    return { lines, buyer_name: f.buyer_name.value.trim(), buyer_gstin: f.buyer_gstin.value.trim(), buyer_state: f.buyer_state.value, discount_pct: Number(f.discount_pct.value) || 0, valid_days: Number(f.valid_days.value) || 30, notes: f.notes.value.trim() };
  };
  const preview = () => {
    const q = read(); let sub = 0, tax = 0;
    q.lines.forEach(l => { sub += (l.qty || 0) * (l.unit_price || 0); });
    const disc = sub * q.discount_pct / 100, taxable = sub - disc;
    q.lines.forEach(l => { const a = (l.qty || 0) * (l.unit_price || 0); tax += sub ? taxable * (a / sub) * l.gst_rate / 100 : 0; });
    const inter = q.buyer_state !== seller.seller.state;
    $('#qprev').innerHTML = `Subtotal ${inr(sub)}${disc ? ` · discount −${inr(disc)}` : ''} · ${inter ? 'IGST ' + inr(tax) : 'CGST ' + inr(tax / 2) + ' + SGST ' + inr(tax / 2)} · <b>Total ${inr(taxable + tax)}</b>`;
  };
  f.addEventListener('input', preview); f.addEventListener('change', preview);
  $('#addL').onclick = () => { $('#lines').insertAdjacentHTML('beforeend', line()); };
  f.addEventListener('click', e => { if (e.target.matches('[data-rm]') && $$('.q-line', f).length > 1) { e.target.closest('.q-line').remove(); preview(); } });
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const q = await post(`/crm/deals/${d.id}/quotes`, read());
      closeModal(); toast(q.status === 'approved' ? `Quote ${q.number} created and attached.` : `Quote ${q.number} sent to your manager for discount approval.`); render();
    } catch (e) { $('.err-box', f).innerHTML = `<div class="alert a-red" role="alert">${esc(errText(e))}</div>`; btn.disabled = false; }
  });
}
