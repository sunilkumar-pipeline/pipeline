// Pipeline web app: My day, leads, lead details and the SQL inbox.
'use strict';

async function lookups() {
  if (!App.cache.disp) {
    const [d, r] = await Promise.all([get('/leads/dispositions'), get('/leads/send-back-reasons')]);
    App.cache.disp = d.dispositions; App.cache.reasons = r.reasons;
  }
}

// ---- My day ----
route(/^\/home$/, async () => {
  const first = esc(App.me.name.split(' ')[0]);
  if (isAdmin()) {
    const o = await get('/auth/org');
    page(`<div class="head"><div><h1>Hello, ${first}</h1><p class="sub">You manage ${esc(o.org.name)}'s Pipeline account.</p></div></div>
      <div class="kpis"><div class="kpi"><span>Seats in use</span><b>${o.seats_used} of ${o.org.seats}</b></div><div class="kpi"><span>Plan</span><b>${esc(nice(o.org.plan))}</b></div>
      <div class="kpi"><span>Two-step sign-in</span><b>${o.org.require_mfa ? 'Required' : 'Optional'}</b></div></div>
      <div class="card" style="margin-top:18px"><h2>Set up your company</h2><ol class="sub" style="line-height:2">
      <li><a href="#/admin/users">Invite your team</a> and give each person a role.</li><li><a href="#/admin/company">Add your company's GST details</a> for quotes.</li>
      <li><a href="#/admin/company">Require two-step sign-in</a> for everyone.</li><li><a href="#/admin/keys">Connect your website forms</a> with an API key.</li></ol></div>`);
    return;
  }
  if (isInside()) {
    const [{ leads }, rep] = await Promise.all([get('/leads/leads'), get('/leads/reports/summary?days=30')]);
    const open = leads.filter(l => !['converted', 'do_not_call', 'not_a_fit'].includes(l.stage));
    const due = open.filter(l => l.next_follow_up && new Date(l.next_follow_up) < Date.now() + 864e5 && l.stage !== 'sql')
      .sort((a, b) => new Date(a.next_follow_up) - new Date(b.next_follow_up));
    const back = leads.filter(l => l.handoff_note && !l.handoff_to && !['sql', 'converted'].includes(l.stage));
    const f = rep.funnel || {};
    page(`<div class="head"><div><h1>Good to see you, ${first}</h1><p class="sub">${App.me.role === 'is_rep' ? 'Your leads only. Other reps’ leads are private to them.' : 'Your team’s leads.'}</p></div>
      <button class="btn b-o" id="newLead">+ New lead</button></div>
      <div class="kpis"><div class="kpi"><span>Open leads</span><b>${open.length}</b></div><div class="kpi"><span>Calls due in 24 h</span><b>${due.length}</b></div>
      <div class="kpi"><span>With Sales now</span><b>${leads.filter(l => l.stage === 'sql').length}</b></div><div class="kpi"><span>Accepted (30 days)</span><b>${f.accepted || 0}</b></div></div>
      ${back.length ? `<div class="alert a-red" style="margin-top:16px"><b>${back.length} lead${back.length > 1 ? 's' : ''} came back from Sales.</b> Open them to see why: ${back.slice(0, 5).map(l => `<a href="#/leads/${l.id}">${esc(l.company || l.name)}</a>`).join(', ')}</div>` : ''}
      <div id="steps" style="margin-top:18px"></div>
      <div class="card" style="margin-top:18px"><h2>Call next</h2><p class="sub">Overdue first.</p>${leadTable(due.length ? due : open.slice(0, 15))}</div>`);
    $('#newLead').onclick = newLeadModal;
    stepsDue($('#steps'), App.me.role === 'is_mgr');
    return;
  }
  const [inbox, sum] = await Promise.all([get('/leads/sql-inbox'), get('/crm/pipeline/summary')]);
  App.cache.inboxCount = inbox.sqls.length;
  page(`<div class="head"><div><h1>Good to see you, ${first}</h1><p class="sub">${isHead() ? 'Every team, every deal.' : 'Leads handed to you, your accounts and deals.'}</p></div></div>
    <div class="kpis"><div class="kpi"><span>SQLs waiting</span><b>${inbox.sqls.length}</b></div><div class="kpi"><span>Open pipeline</span><b>${rupees(sum.open_amount)}</b></div>
    <div class="kpi"><span>Weighted forecast</span><b>${rupees(sum.weighted_forecast)}</b></div><div class="kpi"><span>Stalled 7+ days</span><b>${sum.stalled_7_days || 0}</b></div></div>
    ${inbox.sqls.length ? `<div class="alert a-amber" style="margin-top:16px"><b>${inbox.sqls.length} SQL${inbox.sqls.length > 1 ? 's' : ''} waiting.</b> Accept or send back within 24 hours. <a href="#/inbox">Open the inbox</a></div>` : '<div class="alert a-green" style="margin-top:16px">Your SQL inbox is clear.</div>'}`);
});

function leadTable(ls, showOwner, selectable) {
  if (!ls.length) return '<p class="empty">No leads here.</p>';
  return `<div class="tbl"><table><thead><tr>${selectable ? '<th scope="col" style="width:36px"><input type="checkbox" id="selAll" aria-label="Select all"></th>' : ''}<th scope="col">Company</th><th scope="col">Contact</th><th scope="col">Stage</th><th scope="col">Tier</th>
    <th scope="col">${showOwner ? 'Owner' : 'Next follow-up'}</th></tr></thead><tbody>${ls.map(l => `<tr>
    ${selectable ? `<td><input type="checkbox" data-sel="${l.id}" aria-label="Select ${esc(l.company || l.name)}"></td>` : ''}<td><a href="#/leads/${l.id}"><b>${esc(l.company || '—')}</b></a></td><td>${esc(l.name)}</td><td>${chip(l.stage)}</td><td>${esc(l.tier || '')}</td>
    <td>${showOwner ? esc(name(l.owner_id)) : (l.next_follow_up ? `<span style="color:${new Date(l.next_follow_up) < Date.now() ? '#b91c1c' : 'inherit'}">${new Date(l.next_follow_up) < Date.now() ? 'Overdue · ' : ''}${when(l.next_follow_up)}</span>` : '—')}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---- lead list ----
route(/^\/leads$/, async (_, q) => {
  const qs = new URLSearchParams(Object.entries({ q: q.q || '', stage: q.stage || '', source: q.source || '' }).filter(([, v]) => v)).toString();
  const { leads } = await get('/leads/leads' + (qs ? '?' + qs : ''));
  const canCreate = isInside() || isHead();
  const canExport = ['is_mgr', 'head'].includes(App.me.role) || App.perms.includes('leads.export');
  page(`<div class="head"><div><h1>${App.me.role === 'is_rep' ? 'My leads' : 'Leads'}</h1><p class="sub">${App.me.role === 'is_rep' ? 'Only leads you own.' : 'Leads you can see with your role.'}</p></div>
    <div class="row">${canExport ? '<button class="btn b-g" id="exp">Download CSV</button>' : ''}${canCreate ? '<button class="btn b-g" id="imp">Upload Excel or CSV</button><button class="btn b-o" id="newLead">+ New lead</button>' : ''}</div></div>
    <form class="card row" id="filt" role="search" style="margin-bottom:16px">
      <label class="f" style="flex:2 1 220px">Search<input name="q" value="${esc(q.q || '')}" placeholder="Name, company or email"></label>
      <label class="f" style="flex:1 1 160px">Stage<select name="stage"><option value="">Any</option>${options(['new', 'researched', 'contacted', 'qualified', 'sql', 'converted', 'nurture', 'rehunt', 'not_a_fit', 'do_not_call'].map(s => [s, STAGE_NAME[s] || nice(s)]), q.stage)}</select></label>
      <button class="btn b-p" style="align-self:flex-end">Filter</button></form>
    <div class="bulkbar" id="bulk" hidden><b id="selN"></b>${isInside() || isHead() ? '<button class="btn b-p sm" id="bEnrol">Add to sequence</button>' : ''}${['is_mgr', 'head', 'admin'].includes(App.me.role) || App.perms.includes('leads.reassign') ? '<button class="btn b-g sm" id="bMove">Reassign</button>' : ''}<button class="link" id="bClear">Clear</button></div>
    <div class="card"><p class="sub" style="margin:0 0 8px">${leads.length} lead${leads.length === 1 ? '' : 's'}</p>${leadTable(leads, App.me.role !== 'is_rep', isInside() || isHead() || isAdmin())}</div>`);
  const chosen = () => $$('[data-sel]:checked').map(c => c.dataset.sel);
  const sync = () => { const n = chosen().length; $('#bulk').hidden = !n; $('#selN').textContent = n + ' selected'; };
  $$('[data-sel]').forEach(c => c.onchange = sync);
  $('#selAll') && ($('#selAll').onchange = e => { $$('[data-sel]').forEach(c => c.checked = e.target.checked); sync(); });
  $('#bClear') && ($('#bClear').onclick = () => { $$('[data-sel],#selAll').forEach(c => c.checked = false); sync(); });
  $('#bEnrol') && ($('#bEnrol').onclick = () => enrolModal(chosen()));
  $('#bMove') && ($('#bMove').onclick = () => transferModal({ title: `Reassign ${chosen().length} leads`, sub: 'Their live sequences move with them.', roles: ['is_rep', 'is_mgr'], url: '/leads/leads/transfer',
    body: { lead_ids: chosen() }, after: r => { toast(`${r.moved} leads moved${r.skipped ? `, ${r.skipped} skipped` : ''}.`); render(); } }));
  onSubmit($('#filt'), d => go('#/leads?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)).toString()));
  $('#newLead') && ($('#newLead').onclick = newLeadModal);
  $('#imp') && ($('#imp').onclick = () => importWizard('leads'));
  $('#exp') && ($('#exp').onclick = () => download('/leads/export.csv' + (q.stage ? '?stage=' + q.stage : ''), 'leads.csv'));
});

async function newLeadModal() {
  const fs = await activeFields('lead').catch(() => []);
  modal(`<h2 id="mt" style="font-size:22px">New lead</h2><p class="sub">Pipeline checks for duplicates when you save.</p>
    <form id="nl" class="form" style="margin-top:16px">
      <label class="f">Contact name<input name="name" required autocomplete="off"></label>
      <label class="f">Company<input name="company" autocomplete="off"></label>
      <label class="f">Work email<input name="email" type="email" autocomplete="off"></label>
      <label class="f">Mobile<input name="phone" inputmode="tel" placeholder="98200 00000"></label>
      <label class="f">Job title<input name="title"></label>
      <label class="f">Source<select name="source">${options(['website', 'event', 'referral', 'list', 'linkedin', 'cold_outreach', 'partner'])}</select></label>
      <label class="f">Campaign <small>optional</small><input name="campaign"></label>
      <label class="f">Score 0–100<input name="score" type="number" min="0" max="100" value="50"></label>
      <fieldset class="full" style="border:0;padding:0;margin:0"><legend class="f" style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:8px">Consent</legend><div class="row">
        <label class="chk"><input type="checkbox" name="consent_call" checked>Calls</label><label class="chk"><input type="checkbox" name="consent_email" checked>Email</label><label class="chk"><input type="checkbox" name="consent_whatsapp">WhatsApp</label></div></fieldset>
      ${customInputs(fs)}${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Save lead</button></div></form>`);
  onSubmit($('#nl'), async (d, form) => {
    const { rest, custom } = splitCustom(d, form, fs);
    const out = await post('/leads/leads', { ...rest, custom });
    closeModal(); toast(out.note || 'Lead saved.'); go('#/leads/' + out.lead.id);
  });
}

function importModal() {
  modal(`<h2 id="mt" style="font-size:22px">Import leads from a CSV file</h2>
    <p class="sub">The first row must have column names. Use <b>name</b> and <b>email</b> or <b>phone</b>; you can add company, title, source, campaign, score, consent_call, consent_email and consent_whatsapp (yes/no). Up to 5,000 rows. Duplicates are skipped and listed.</p>
    <form id="imf" style="margin-top:16px;display:grid;gap:14px"><label class="f">CSV file<input type="file" name="file" accept=".csv,text/csv" required></label>
    ${errBox}<div id="imres"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Close</button><button type="submit" class="btn b-o">Import</button></div></form>`);
  $('#imf').addEventListener('submit', async ev => {
    ev.preventDefault();
    const file = ev.target.file.files[0]; if (!file) return;
    const btn = ev.target.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const out = await api('POST', '/leads/import', file, { type: 'text/csv' });
      const issues = out.rows.filter(r => r.status !== 'created');
      if (out.created) $$('#modal [data-close]').forEach(b => b.addEventListener('click', () => render()));
      $('#imres').innerHTML = `<div class="alert a-green"><b>${out.created} added</b>, ${out.duplicates} duplicates skipped, ${out.errors} rows with problems.</div>
        ${issues.length ? `<div class="tbl" style="max-height:240px;margin-top:10px"><table><thead><tr><th scope="col">Row</th><th scope="col">Result</th><th scope="col">Why</th></tr></thead><tbody>${issues.slice(0, 200).map(r => `<tr><td>${r.row}</td><td>${chip(r.status === 'duplicate' ? 'nurture' : 'do_not_call').replace(/>[^<]+</, '>' + esc(nice(r.status)) + '<')}</td><td>${esc(r.message)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
    } catch (e) { $('#imf .err-box').innerHTML = `<div class="alert a-red" role="alert">${esc(errText(e))}</div>`; }
    btn.disabled = false;
  });
}

// ---- lead details ----
route(/^\/leads\/([\w-]+)$/, async ([id]) => {
  await lookups();
  const [l, { activities }] = await Promise.all([get('/leads/leads/' + id), get('/leads/leads/' + id + '/activities')]);
  const me = App.me, own = l.owner_id === me.id || ['is_mgr', 'head'].includes(me.role);
  const workable = own && isInside() && !['sql', 'converted', 'do_not_call'].includes(l.stage);
  const aeDecides = l.stage === 'sql' && (l.handoff_to === me.id || (me.role === 'sales_mgr' && l.handoff_team === me.team_id) || isHead());
  const groups = [...new Set(App.cache.disp.map(d => d.group))];
  const b = l.bant || {};
  const aes = App.users.filter(u => u.role === 'ae');
  const back = activities.find(a => a.disposition === 'sent_back');
  page(`<a class="btn b-g sm" href="#/leads">‹ Leads</a>
    <div class="head" style="margin-top:14px"><div><h1>${esc(l.company || l.name)}</h1><p class="sub">${esc(l.name)}${l.title ? ' · ' + esc(l.title) : ''} · ${esc(l.email || 'no email')} · ${esc(l.phone || 'no phone')}<br>Owner ${esc(name(l.owner_id))} · source ${esc(nice(l.source || 'unknown'))}${l.campaign ? ' · ' + esc(l.campaign) : ''} · score ${l.score} (tier ${esc(l.tier)})</p></div>
    <div class="row">${chip(l.stage)}${(['is_mgr', 'head', 'admin'].includes(me.role) || App.perms.includes('leads.reassign')) && !['converted'].includes(l.stage) ? '<button class="btn b-g sm" id="move">Reassign</button>' : ''}</div></div>
    ${l.stage === 'sql' ? `<div class="alert a-amber"><b>With ${esc(name(l.handoff_to))}</b> · meeting ${when(l.meeting_at)}. Note: “${esc(l.handoff_note)}”</div>` : ''}
    ${back && l.stage !== 'sql' && l.stage !== 'converted' ? `<div class="alert a-red"><b>Sent back by ${esc(name(back.actor_id))}:</b> ${esc(nice(back.sub_disposition))}${back.note ? ' — “' + esc(back.note) + '”' : ''}</div>` : ''}
    ${l.stage === 'converted' ? `<div class="alert a-green"><b>Accepted by Sales.</b> It is now an account and a deal.${l.account_id ? ` <a href="#/accounts/${l.account_id}">Open the account</a>` : ''}</div>` : ''}
    <div class="cols" style="margin-top:16px"><div class="stack">
    <div id="seqc"></div>
    ${aeDecides ? `<div class="card"><h2>Your decision</h2><p class="sub">Accept to create the account, contact and deal. Or send it back with a reason.</p><div class="row" style="margin-top:12px"><button class="btn b-o" id="acc">Accept</button><button class="btn b-r" id="sb">Send back with reason</button></div></div>` : ''}
    ${workable ? `<form class="card" id="callf"><h2>Log a call</h2><div class="form" style="margin-top:12px">
      <label class="f">Disposition<select name="disposition" id="disp">${groups.map(g => `<optgroup label="${esc(g)}">${App.cache.disp.filter(d => d.group === g).map(d => `<option value="${esc(d.code)}">${esc(d.label)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <label class="f">Sub-disposition<select name="sub_disposition" id="subd"></select></label>
      <label class="f full">Note<textarea name="note" rows="2" placeholder="What did they say?"></textarea></label>
      <p class="sub full" id="next" style="margin:0"></p>${errBox}<div class="full"><button class="btn b-p" type="submit">Save call</button></div></div></form>
    <div class="card"><h2>Qualification (BANT)</h2><p class="sub">Tick what you have confirmed. Sales needs at least 3 of 4.</p><div class="row" style="margin-top:12px">
      ${[['budget', 'Budget'], ['authority', 'Authority'], ['need', 'Need'], ['timeline', 'Timeline']].map(([k, t]) => `<label class="chk"><input type="checkbox" data-bant="${k}"${b[k] ? ' checked' : ''}>${t}</label>`).join('')}</div></div>
    <form class="card" id="handf"><h2>Hand off to Sales</h2>${l.stage !== 'qualified' ? '<p class="sub">Log an “Interested – meeting booked” call first.</p>' : ''}
      <div class="form" style="margin-top:12px"><label class="f">Account executive<select name="ae_id" required><option value="">Choose</option>${aes.map(u => `<option value="${esc(u.id)}" data-team="${esc(u.team_id)}">${esc(u.name)}${u.team_id ? ' · ' + esc(u.team_id) : ''}</option>`).join('')}</select></label>
      <label class="f">Meeting<input type="datetime-local" name="meeting_at" required></label>
      <label class="f full">Note for Sales <small>at least 20 characters</small><textarea name="note" rows="3" required minlength="20" placeholder="Who they are, what they need, what you promised"></textarea></label>
      ${errBox}<div class="full"><button class="btn b-o" type="submit"${l.stage !== 'qualified' ? ' disabled' : ''}>Hand off</button></div></div></form>` : ''}
    <div class="card"><h2>Consent</h2><div class="row" style="margin-top:10px">${[['consent_call', 'Calls'], ['consent_email', 'Email'], ['consent_whatsapp', 'WhatsApp']].map(([k, t]) =>
      `<label class="chk"><input type="checkbox" data-consent="${k}"${l[k] ? ' checked' : ''}${own ? '' : ' disabled'}>${t}</label>`).join('')}</div>
      <div class="row" style="margin-top:12px">${(own || l.handoff_to === me.id) && l.consent_email && l.email ? '<button class="btn b-p sm" id="em">Email from Gmail</button>' : ''}${own && l.consent_whatsapp && l.phone ? '<button class="btn b-g sm" id="wa">Send a WhatsApp template</button>' : ''}</div></div>
    <div class="card" id="mails" hidden><h2>Recent emails</h2><div id="mailList" style="margin-top:10px"></div></div>
    <div id="cust"></div><div id="files"></div>
    ${isAdmin() || isHead() ? `<div class="card"><h2>Personal data</h2><p class="sub">If this person asks you to delete their data, erase it here. Their name, email, phone and call notes are removed, and they won’t be called again.</p><button class="btn b-r sm" id="erase" style="margin-top:10px">Erase personal data</button></div>` : ''}
    </div>
    <div class="card"><h2>Timeline</h2><p class="sub">Every call, email, change, file and owner move.</p><ul class="tl" style="margin-top:14px">${leadTimeline(activities, App.cache.disp)}</ul></div></div>`);
  sequenceCard($('#seqc'), l, own && isInside());
  customCard($('#cust'), 'lead', l.custom, own && (isInside() || isHead()), '/leads/leads/' + id);
  filesCard($('#files'), '/leads/leads/' + id, own || l.handoff_to === me.id);
  $('#move') && ($('#move').onclick = () => transferModal({ title: 'Reassign ' + (l.company || l.name), sub: 'The new owner gets an email; a live sequence moves with the lead.', roles: ['is_rep', 'is_mgr'], url: `/leads/leads/${id}/transfer` }));

  const subs = () => {
    const d = App.cache.disp.find(x => x.code === $('#disp').value);
    $('#subd').innerHTML = options(d.sub_dispositions.map(s => [s, s])); $('#next').textContent = 'What happens: ' + d.what_happens;
  };
  if ($('#disp')) { $('#disp').onchange = subs; subs(); }
  onSubmit($('#callf'), async d => { const out = await post(`/leads/leads/${id}/calls`, d); toast('Call saved. ' + (out.what_happens || '')); render(); });
  $$('[data-bant]').forEach(cb => cb.onchange = async () => {
    const bant = Object.fromEntries($$('[data-bant]').map(x => [x.dataset.bant, x.checked]));
    try { await patch('/leads/leads/' + id, { bant }); toast('Qualification saved.'); } catch (e) { toast(errText(e), true); cb.checked = !cb.checked; }
  });
  $$('[data-consent]').forEach(cb => cb.onchange = async () => {
    try { await patch('/leads/leads/' + id, { [cb.dataset.consent]: cb.checked }); toast('Consent saved.'); render(); } catch (e) { toast(errText(e), true); cb.checked = !cb.checked; }
  });
  onSubmit($('#handf'), async (d, f) => {
    const team = f.ae_id.selectedOptions[0]?.dataset.team || '';
    await post(`/leads/leads/${id}/handoff`, { ae_id: d.ae_id, ae_team: team, meeting_at: new Date(d.meeting_at).toISOString(), note: d.note });
    toast('Handed off. Sales has 24 hours to answer.'); render();
  });
  $('#acc') && ($('#acc').onclick = async () => {
    try { await post(`/leads/leads/${id}/accept`); toast('Accepted. The account, contact and deal are being created.'); setTimeout(() => go('#/deals'), 1200); }
    catch (e) { toast(errText(e), true); }
  });
  $('#sb') && ($('#sb').onclick = () => sendBackModal(l));
  $('#wa') && ($('#wa').onclick = () => whatsappModal(l));
  $('#em') && ($('#em').onclick = () => emailModal(l));
  if (l.email) get(`/leads/leads/${id}/emails`).then(out => {
    if (!out.reading_enabled || !out.messages.length) return;
    $('#mails').hidden = false;
    $('#mailList').innerHTML = out.messages.map(m => `<p style="margin:0 0 12px"><b>${esc(m.subject || '(no subject)')}</b><br><span class="muted">${esc(m.from)} · ${esc(m.date)}</span><br>${esc(m.snippet)}</p>`).join('');
  }).catch(() => {});
  $('#erase') && ($('#erase').onclick = () => modal(`<h2 id="mt">Erase ${esc(l.name)}’s personal data?</h2><p class="sub">This can’t be undone. The lead stays in your reports as “Erased person”.</p>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn b-g" data-close>Cancel</button><button class="btn b-r" id="eraseOk">Erase</button></div>`, () => {
    $('#eraseOk').onclick = async () => { try { await post(`/leads/leads/${id}/erase`); closeModal(); toast('Personal data erased.'); render(); } catch (e) { toast(errText(e), true); } };
  }));
});

function sendBackModal(l) {
  modal(`<h2 id="mt" style="font-size:22px">Send ${esc(l.company || l.name)} back</h2><p class="sub">It goes back to ${esc(name(l.owner_id))} with your reason, and counts in the reports.</p>
    <form id="sbf" class="form" style="margin-top:16px"><label class="f full">Reason<select name="reason" required id="rs"><option value="">Choose a reason</option>${App.cache.reasons.map(r => `<option value="${esc(r.code)}">${esc(r.label)}</option>`).join('')}</select></label>
    <p class="sub full" id="rsn" style="margin:0"></p>
    <label class="f full" id="rcw" hidden>Contact them again on<input type="date" name="recontact_at"></label>
    <label class="f full">Note for Inside Sales <small>at least 10 characters</small><textarea name="note" rows="3" required minlength="10"></textarea></label>
    ${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-r">Send back</button></div></form>`);
  $('#rs').onchange = () => {
    const r = App.cache.reasons.find(x => x.code === $('#rs').value);
    $('#rsn').textContent = r ? 'What happens: ' + r.what_happens : '';
    $('#rcw').hidden = !['wrong_timing', 'no_budget'].includes($('#rs').value);
  };
  onSubmit($('#sbf'), async d => {
    const body = { reason: d.reason, note: d.note };
    if (d.recontact_at) body.recontact_at = new Date(d.recontact_at + 'T10:00:00+05:30').toISOString();
    await post(`/leads/leads/${l.id}/send-back`, body);
    closeModal(); toast('Sent back with your reason.'); go(isSales() ? '#/inbox' : '#/leads');
  });
}

function whatsappModal(l) {
  modal(`<h2 id="mt" style="font-size:22px">WhatsApp ${esc(l.name)}</h2><p class="sub">Only templates approved by Meta can start a conversation. Enter the template name from your WhatsApp Business account.</p>
    <form id="waf" class="form" style="margin-top:16px"><label class="f">Template name<input name="template" required placeholder="meeting_reminder"></label><label class="f">Language<input name="lang" value="en"></label>
    <label class="f full">Values for the template, one per line<textarea name="params" rows="3">${esc(l.name)}</textarea></label>
    ${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-p">Send</button></div></form>`);
  onSubmit($('#waf'), async d => {
    await post(`/leads/leads/${l.id}/whatsapp`, { template: d.template, lang: d.lang, params: d.params.split('\n').map(s => s.trim()).filter(Boolean) });
    closeModal(); toast('WhatsApp message sent.'); render();
  });
}

// ---- SQL inbox ----
route(/^\/inbox$/, async () => {
  await lookups();
  const { sqls } = await get('/leads/sql-inbox');
  App.cache.inboxCount = sqls.length;
  page(`<div class="head"><div><h1>SQL inbox</h1><p class="sub">Qualified leads handed to ${isSales() && App.me.role === 'ae' ? 'you' : 'your team'}. Accept, or send back with a reason, within 24 hours.</p></div></div>
    <div class="stack">${sqls.length ? sqls.map(l => `<div class="card" style="border:2px solid ${l.overdue ? '#b91c1c' : '#7c3aed'}">
      <div class="head" style="margin:0"><div><h2>${esc(l.company || l.name)}</h2><p class="sub">From ${esc(name(l.owner_id))} · ${esc(l.name)}${l.title ? ', ' + esc(l.title) : ''} · meeting ${when(l.meeting_at)}${App.me.role !== 'ae' ? ' · for ' + esc(name(l.handoff_to)) : ''}</p></div>
      <span class="chip ${l.overdue ? 'c-red' : l.hours_left < 8 ? 'c-orange' : 'c-purple'}">${l.overdue ? 'Overdue' : Math.round(l.hours_left) + ' h left'}</span></div>
      <p style="margin:10px 0 0">“${esc(l.handoff_note)}”</p>
      <div class="row" style="margin-top:14px"><button class="btn b-o" data-acc="${l.id}">Accept</button><button class="btn b-r" data-sb="${l.id}">Send back with reason</button><a class="btn b-g" href="#/leads/${l.id}">Calls and notes</a></div></div>`).join('')
      : '<div class="card empty">Nothing waiting. Inside Sales hasn’t handed you anything new.</div>'}</div>`);
  $$('[data-acc]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { await post(`/leads/leads/${b.dataset.acc}/accept`); toast('Accepted. The account, contact and deal are being created.'); setTimeout(() => go('#/deals'), 1200); }
    catch (e) { toast(errText(e), true); b.disabled = false; }
  });
  $$('[data-sb]').forEach(b => b.onclick = () => sendBackModal(sqls.find(l => l.id === b.dataset.sb)));
});

function emailModal(l, pre = {}) {
  modal(`<h2 id="mt" style="font-size:22px">Email ${esc(l.name)}</h2><p class="sub">Sent from your own Gmail to ${esc(l.email)}, and logged on this lead.</p>
    <form id="emf" style="display:grid;gap:14px;margin-top:16px"><label class="f">Subject<input name="subject" required maxlength="200" value="${esc(pre.subject || '')}"></label>
    <label class="f">Message<textarea name="body" rows="8" required>${pre.body ? esc(pre.body) : `Hi ${esc(l.name.split(' ')[0])},\n\n\n\nRegards,\n${esc(App.me.name)}`}</textarea></label>
    ${errBox}<div class="row" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-p">Send</button></div></form>`);
  onSubmit($('#emf'), async d => {
    try {
      const out = await post(`/leads/leads/${l.id}/email`, d);
      closeModal(); toast('Sent from ' + out.from + '.'); render();
    } catch (e) {
      if (e.body?.error === 'gmail_not_connected') throw new ApiError(409, { message: 'Connect your Gmail first: My profile → Gmail → Connect Gmail.' });
      throw e;
    }
  });
}
