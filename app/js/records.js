// Pipeline web app: custom fields, files, record history, ownership moves,
// sequences, bulk upload, and the admin screens for fields and dropdowns.
'use strict';

// ---- company settings ----
async function cfg(force) {
  if (force || !App.cache.cfg) App.cache.cfg = await get('/auth/config');
  return App.cache.cfg;
}
const fieldsOf = async obj => ((await cfg()).fields?.[obj] || []);
const activeFields = async obj => (await fieldsOf(obj)).filter(f => f.active);

function fieldText(f, v) {
  if (v === undefined || v === null || v === '') return '—';
  if (f.type === 'checkbox') return v ? 'Yes' : 'No';
  if (f.type === 'currency') return inr(v);
  if (f.type === 'number') return Number(v).toLocaleString('en-IN');
  if (f.type === 'date') return day(v + 'T00:00:00');
  if (f.type === 'multiselect') return (v || []).join(', ');
  if (f.type === 'url') return v;
  return String(v);
}

// customInputs draws form inputs for custom fields; names are "custom.<key>".
function customInputs(fs, values = {}) {
  return fs.map(f => {
    const v = values?.[f.key], n = 'custom.' + f.key, req = f.required ? ' required' : '';
    const lab = `${esc(f.label)}${f.required ? '' : ' <small>optional</small>'}${f.help ? ` <small>${esc(f.help)}</small>` : ''}`;
    switch (f.type) {
      case 'textarea': return `<label class="f full">${lab}<textarea name="${n}" rows="2"${req}>${esc(v ?? '')}</textarea></label>`;
      case 'select': return `<label class="f">${lab}<select name="${n}"${req}><option value="">—</option>${f.options.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
      case 'multiselect': return `<fieldset class="f full" style="border:0;padding:0;margin:0"><legend style="font-size:13px;font-weight:600;color:#334155;margin-bottom:6px">${lab}</legend><div class="row">${f.options.map(o =>
        `<label class="chk"><input type="checkbox" data-multi="${esc(f.key)}" value="${esc(o)}"${(v || []).includes(o) ? ' checked' : ''}>${esc(o)}</label>`).join('')}</div></fieldset>`;
      case 'checkbox': return `<label class="chk" style="align-self:end"><input type="checkbox" name="${n}"${v ? ' checked' : ''}>${esc(f.label)}</label>`;
      case 'number': case 'currency': return `<label class="f">${lab}<input name="${n}" inputmode="decimal" value="${esc(v ?? '')}"${req} placeholder="${f.type === 'currency' ? '₹' : ''}"></label>`;
      case 'date': return `<label class="f">${lab}<input type="date" name="${n}" value="${esc(v ?? '')}"${req}></label>`;
      case 'email': return `<label class="f">${lab}<input type="email" name="${n}" value="${esc(v ?? '')}"${req}></label>`;
      case 'url': return `<label class="f">${lab}<input name="${n}" value="${esc(v ?? '')}"${req} placeholder="example.in"></label>`;
      default: return `<label class="f">${lab}<input name="${n}" value="${esc(v ?? '')}"${req}></label>`;
    }
  }).join('');
}

// splitCustom takes formData output and the form, and returns {rest, custom}.
function splitCustom(d, form, fs) {
  const rest = {}, custom = {};
  for (const [k, v] of Object.entries(d)) {
    if (k.startsWith('custom.')) custom[k.slice(7)] = v === '' ? null : v;
    else rest[k] = v;
  }
  for (const f of fs.filter(f => f.type === 'multiselect')) custom[f.key] = $$(`[data-multi="${f.key}"]:checked`, form).map(x => x.value);
  return { rest, custom };
}

// customCard shows a record's extra fields with an Edit button.
async function customCard(el, obj, values, canEdit, path) {
  const fs = await activeFields(obj);
  if (!el || !fs.length) return;
  el.innerHTML = `<div class="card"><div class="head" style="margin-bottom:8px"><h2>More details</h2>${canEdit ? '<button class="btn b-g sm" id="cfEdit">Edit</button>' : ''}</div>
    <dl class="dl">${fs.map(f => `<dt>${esc(f.label)}</dt><dd>${f.type === 'url' && values?.[f.key] ? `<a href="${esc(values[f.key])}" target="_blank" rel="noopener noreferrer">${esc(values[f.key])}</a>` : esc(fieldText(f, values?.[f.key]))}</dd>`).join('')}</dl></div>`;
  $('#cfEdit', el) && ($('#cfEdit', el).onclick = () => {
    modal(`<h2 id="mt" style="font-size:22px">More details</h2><form id="cff" class="form" style="margin-top:16px">${customInputs(fs, values)}${errBox}
      <div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-p">Save</button></div></form>`);
    onSubmit($('#cff'), async (d, form) => { await patch(path, { custom: splitCustom(d, form, fs).custom }); closeModal(); toast('Saved.'); render(); });
  });
}

// ---- files ----
const CAT = { proposal: 'Proposal', quote: 'Quote', contract: 'Contract', purchase_order: 'Purchase order', invoice: 'Invoice', id_document: 'ID document', photo: 'Photo', other: 'Other' };
const kb = n => n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB';

async function filesCard(el, base, canAdd) {
  if (!el) return;
  const out = await get(base + '/files').catch(e => ({ error: errText(e) }));
  if (out.error) { el.innerHTML = `<div class="card"><h2>Files</h2><p class="sub">${esc(out.error)}</p></div>`; return; }
  const add = out.can_add ?? canAdd;
  el.innerHTML = `<div class="card"><div class="head" style="margin-bottom:8px"><div><h2>Files</h2><p class="sub">Proposals, contracts, purchase orders, photos of documents. Up to ${out.max_mb} MB each.</p></div></div>
    ${out.files.length ? `<ul class="files">${out.files.map(f => `<li><span class="ficon" aria-hidden="true">${f.content_type.startsWith('image/') ? '🖼' : f.content_type === 'application/pdf' ? 'PDF' : 'DOC'}</span>
      <span class="fmeta"><b>${esc(f.name)}</b><small>${esc(CAT[f.category] || f.category)} · ${kb(f.size)} · ${esc(name(f.uploaded_by))} · ${when(f.at)}${f.note ? ' · ' + esc(f.note) : ''}</small></span>
      <span class="row" style="gap:6px"><button class="btn b-g sm" data-open="${f.id}" data-ct="${esc(f.content_type)}" data-name="${esc(f.name)}">${f.content_type.startsWith('image/') || f.content_type === 'application/pdf' ? 'Open' : 'Download'}</button>
      ${f.uploaded_by === App.me.id || isManager() || isAdmin() ? `<button class="btn b-r sm" data-rmf="${f.id}" aria-label="Remove ${esc(f.name)}">Remove</button>` : ''}</span></li>`).join('')}</ul>` : '<p class="empty" style="padding:12px">No files yet.</p>'}
    ${add ? `<form class="upl" id="uplf"><label class="drop"><input type="file" name="file" required accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.heic,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt" capture="environment"><span><b>Choose a file</b> or take a photo</span></label>
      <div class="row"><select name="category" class="inp" style="width:auto" aria-label="What is it?">${options(Object.entries(CAT))}</select><input name="note" class="inp" style="flex:1 1 180px;width:auto" placeholder="Note (optional)" aria-label="Note" maxlength="300">
      <button class="btn b-p" type="submit">Upload</button></div><p class="sub" style="margin:0">${esc(out.allowed)}</p>${errBox}</form>` : ''}</div>`;
  $$('[data-open]', el).forEach(b => b.onclick = () => openFile(`${base}/files/${b.dataset.open}`, b.dataset.ct, b.dataset.name));
  $$('[data-rmf]', el).forEach(b => b.onclick = async () => {
    if (!confirm('Remove this file? It can’t be brought back.')) return;
    try { await del(`${base}/files/${b.dataset.rmf}`); toast('File removed.'); render(); } catch (e) { toast(errText(e), true); }
  });
  const f = $('#uplf', el);
  f && f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const file = f.file.files[0]; if (!file) return;
    if (file.size > out.max_mb * 1048576) { $('.err-box', f).innerHTML = `<div class="alert a-red">That file is over ${out.max_mb} MB.</div>`; return; }
    const fd = new FormData(); fd.append('file', file); fd.append('category', f.category.value); fd.append('note', f.note.value.trim());
    const btn = $('[type=submit]', f); btn.disabled = true; btn.textContent = 'Uploading…';
    try { await upload(base + '/files', fd); toast('Uploaded ' + file.name + '.'); render(); }
    catch (e) { $('.err-box', f).innerHTML = `<div class="alert a-red" role="alert">${esc(errText(e))}</div>`; btn.disabled = false; btn.textContent = 'Upload'; }
  });
}

async function upload(path, fd) {
  const res = await fetch('/api' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + App.token }, body: fd });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, out);
  return out;
}

async function openFile(path, ct, fname) {
  const inline = ct.startsWith('image/') || ct === 'application/pdf';
  const w = inline ? window.open('', '_blank') : null;
  try {
    const res = await api('GET', path + (inline ? '?inline=1' : ''), undefined, { raw: true });
    const url = URL.createObjectURL(await res.blob());
    if (w) w.location = url;
    else { const a = document.createElement('a'); a.href = url; a.download = fname; document.body.append(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { w && w.close(); toast(errText(e), true); }
}

// ---- history ----
function changesList(meta) {
  const cs = meta?.changes || [];
  if (!cs.length) return '';
  return `<span class="changes">${cs.map(c => `<span><b>${esc(c.label)}</b>: ${c.field === 'owner_id' ? esc(name(c.from) || '—') : esc(c.from || '—')} → ${c.field === 'owner_id' ? esc(name(c.to)) : esc(c.to || '—')}</span>`).join('')}</span>`;
}

function historyCard(el, entries) {
  if (!el) return;
  el.innerHTML = `<div class="card"><h2>History</h2><p class="sub">Every change, file and owner move, with who did it.</p><ul class="tl" style="margin-top:14px">${entries.map(e => `<li class="k-${esc(e.kind)}"><div><b>${esc(e.title)}</b>${e.record_type === 'deal' && el.dataset.account ? ` <a href="#/deals/${e.record_id}" class="muted">deal</a>` : ''}
    ${e.kind === 'transfer' ? `<br>${esc(name(e.meta?.from))} → ${esc(name(e.meta?.to))}` : ''}${e.note ? `<br>${esc(e.note)}` : ''}${changesList(e.meta)}
    <small>${esc(name(e.actor_id))} · ${when(e.at)}</small></div></li>`).join('') || '<li><div>Nothing yet.</div></li>'}</ul></div>`;
}

const TL_KIND = { call: 'Call', email: 'Email', whatsapp: 'WhatsApp', system: 'Update', update: 'Edited', transfer: 'Owner changed', file: 'File', sequence: 'Sequence', note: 'Note' };
function leadTimeline(activities, disp) {
  return activities.map(a => {
    let head;
    if (a.kind === 'call') head = `<b>Call:</b> ${esc(a.meta?.disposition_label || disp.find(d => d.code === a.disposition)?.label || a.disposition)} → ${esc(a.sub_disposition)}`;
    else if (a.disposition === 'sent_back') head = `<b>Sent back:</b> ${esc(nice(a.sub_disposition))}`;
    else head = `<b>${esc(TL_KIND[a.kind] || nice(a.kind))}:</b>`;
    const extra = a.kind === 'transfer' ? `<br>${esc(name(a.meta?.from))} → ${esc(name(a.meta?.to))}` : '';
    const seq = a.meta?.sequence ? `<br><span class="chip c-purple" style="margin-top:4px">${esc(a.meta.sequence)}</span>` : '';
    return `<li class="k-${esc(a.kind)}"><div>${head} ${esc(a.note)}${extra}${changesList(a.meta)}${seq}<small>${esc(name(a.actor_id))} · ${when(a.at)}</small></div></li>`;
  }).join('') || '<li><div>No activity yet.</div></li>';
}

// ---- moving ownership ----
function transferModal({ title, sub, roles, url, extra = '', body = {}, after }) {
  const people = App.users.filter(u => u.active !== false && roles.includes(u.role) && (App.me.role === 'is_mgr' || App.me.role === 'sales_mgr' ? u.team_id === App.me.team_id : true));
  modal(`<h2 id="mt" style="font-size:22px">${esc(title)}</h2><p class="sub">${esc(sub)}</p>
    <form id="trf" class="form" style="margin-top:16px"><label class="f full">New owner<select name="owner_id" required><option value="">Choose a person</option>${people.map(u => `<option value="${esc(u.id)}">${esc(u.name)} · ${esc(ROLE[u.role])}${u.team_id ? ' · ' + esc(u.team_id) : ''}</option>`).join('')}</select></label>
    ${extra}<label class="f full">Reason <small>shown on the record’s history and sent to the new owner</small><textarea name="reason" rows="2" required placeholder="e.g. territory change, Riya on leave"></textarea></label>
    ${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Move</button></div></form>`);
  onSubmit($('#trf'), async d => { const out = await post(url, { ...d, ...body }); closeModal(); after ? after(out) : (toast('Owner changed.'), render()); });
}

// ---- sequences ----
const CH = { call: ['Call', '☎'], email: ['Email', '✉'], whatsapp: ['WhatsApp', '💬'], linkedin: ['LinkedIn', 'in'], task: ['Task', '✓'] };
const chBadge = c => `<span class="ch ch-${esc(c)}" title="${esc(CH[c]?.[0] || c)}" aria-hidden="true">${CH[c]?.[1] || '•'}</span>`;

route(/^\/sequences$/, async () => {
  const out = await get('/leads/sequences');
  page(`<div class="head"><div><h1>Sequences</h1><p class="sub">Planned touches for each lead: calls, emails, WhatsApp and LinkedIn. A sequence stops by itself when a meeting is booked, the lead says no, or it goes to Sales.</p></div>
    ${out.can_manage ? '<button class="btn b-o" id="newSeq">+ New sequence</button>' : ''}</div>
    <div class="cols">${out.sequences.map(q => `<a class="card seq" href="#/sequences/${q.id}"><div class="head" style="margin:0"><h2>${esc(q.name)}</h2>${q.active ? '<span class="chip c-green">On</span>' : '<span class="chip">Off</span>'}</div>
      <p class="sub">${esc(q.description || '')}</p><div class="steps">${q.steps.map(s => chBadge(s.channel)).join('')}<span class="muted">${q.steps.length} steps · ${q.steps.at(-1).day} days</span></div>
      <div class="row" style="margin-top:12px;gap:16px;font-size:14px"><span><b>${q.live}</b> running</span><span><b>${q.meetings}</b> meetings</span><span><b>${q.finished}</b> finished</span>${q.team_id ? `<span class="muted">team ${esc(q.team_id)}</span>` : '<span class="muted">whole company</span>'}</div></a>`).join('')
      || `<div class="card empty">No sequences yet.${out.can_manage ? ' Create one to plan each lead’s calls and emails.' : ' Ask your manager to create one.'}</div>`}</div>`);
  $('#newSeq') && ($('#newSeq').onclick = () => sequenceModal());
});

route(/^\/sequences\/([\w-]+)$/, async ([id]) => {
  const [{ sequence: q, enrollments }, all] = await Promise.all([get('/leads/sequences/' + id), get('/leads/sequences')]);
  const canManage = all.can_manage;
  const st = { active: 'c-blue', paused: 'c-amber', finished: 'c-green', stopped: '' };
  page(`<a class="btn b-g sm" href="#/sequences">‹ Sequences</a>
    <div class="head" style="margin-top:14px"><div><h1>${esc(q.name)}</h1><p class="sub">${esc(q.description || '')}</p></div>
    <div class="row">${canManage ? `<button class="btn b-g" id="tog">${q.active ? 'Switch off' : 'Switch on'}</button><button class="btn b-p" id="ed">Edit steps</button>` : ''}</div></div>
    <div class="cols"><div class="card"><h2>Steps</h2><ol class="seqsteps">${q.steps.map(s => `<li>${chBadge(s.channel)}<div><b>Day ${s.day} · ${esc(s.title)}</b>${s.template ? `<pre>${esc(s.template)}</pre>` : ''}</div></li>`).join('')}</ol></div>
    <div class="card"><h2>Leads in this sequence</h2>${enrollments.length ? `<div class="tbl"><table><thead><tr><th scope="col">Lead</th><th scope="col">Status</th><th scope="col">Step</th><th scope="col">Due</th>${isInside() && App.me.role === 'is_rep' ? '' : '<th scope="col">Owner</th>'}</tr></thead><tbody>
      ${enrollments.map(e => `<tr><td><a href="#/leads/${e.lead_id}"><b>${esc(e.company || e.lead_name)}</b></a><br><span class="muted">${esc(e.lead_name)}</span></td><td><span class="chip ${st[e.status] || ''}">${esc(nice(e.status))}</span>${e.ended_reason ? `<br><span class="muted">${esc(e.ended_reason)}</span>` : ''}</td>
      <td>${Math.min(e.step + 1, q.steps.length)} of ${q.steps.length}</td><td>${e.due_at ? when(e.due_at) : '—'}</td>${isInside() && App.me.role === 'is_rep' ? '' : `<td>${esc(name(e.owner_id))}</td>`}</tr>`).join('')}</tbody></table></div>`
      : '<p class="empty">No leads yet. Add leads from the lead list or a lead’s page.</p>'}</div></div>`);
  $('#ed') && ($('#ed').onclick = () => sequenceModal(q));
  $('#tog') && ($('#tog').onclick = async () => { try { await patch('/leads/sequences/' + id, { active: !q.active }); render(); } catch (e) { toast(errText(e), true); } });
});

function sequenceModal(q) {
  const steps = q ? q.steps.map(s => ({ ...s })) : [{ day: 1, channel: 'call', title: 'First call' }, { day: 1, channel: 'email', title: 'Intro email', template: 'Hi {{first_name}},\n\n\n\n{{my_name}}' }, { day: 3, channel: 'call', title: 'Second call' }];
  const row = (s, i) => `<div class="step-row" data-i="${i}"><label class="f">Day<input name="day" type="number" min="1" max="365" value="${s.day}" required></label>
    <label class="f">Channel<select name="channel">${options(Object.entries(CH).map(([k, v]) => [k, v[0]]), s.channel)}</select></label>
    <label class="f" style="flex:2 1 200px">What to do<input name="title" value="${esc(s.title)}" required maxlength="120"></label>
    <button type="button" class="btn b-g sm" data-rm aria-label="Remove step">✕</button>
    <label class="f full tpl"${['email', 'whatsapp'].includes(s.channel) ? '' : ' hidden'}>Message <small>{{first_name}}, {{company}}, {{my_name}} are filled in</small><textarea name="template" rows="3">${esc(s.template || '')}</textarea></label></div>`;
  modal(`<h2 id="mt" style="font-size:22px">${q ? 'Edit ' + esc(q.name) : 'New sequence'}</h2><p class="sub">Day 1 is the day a lead is added. If a step is done late, the next one keeps the same gap.</p>
    <form id="sqf" style="display:grid;gap:14px;margin-top:16px"><div class="form"><label class="f">Name<input name="name" required maxlength="80" value="${esc(q?.name || '')}"></label>
    <label class="f">Description <small>optional</small><input name="description" value="${esc(q?.description || '')}"></label></div>
    <div id="steps">${steps.map(row).join('')}</div><button type="button" class="btn b-g sm" id="addS" style="justify-self:start">+ Add step</button>
    ${errBox}<div class="row" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Save</button></div></form>`);
  const f = $('#sqf');
  f.addEventListener('change', e => { if (e.target.name === 'channel') $('.tpl', e.target.closest('.step-row')).hidden = !['email', 'whatsapp'].includes(e.target.value); });
  $('#addS').onclick = () => { const rows = $$('.step-row', f); const last = rows.at(-1); const d = last ? Number($('[name=day]', last).value) + 2 : 1; $('#steps').insertAdjacentHTML('beforeend', row({ day: d, channel: 'call', title: '' }, rows.length)); };
  f.addEventListener('click', e => { if (e.target.matches('[data-rm]') && $$('.step-row', f).length > 1) e.target.closest('.step-row').remove(); });
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const body = { name: f.name.value.trim(), description: f.description.value.trim(), steps: $$('.step-row', f).map(r => ({ day: Number($('[name=day]', r).value), channel: $('[name=channel]', r).value, title: $('[name=title]', r).value.trim(), template: ['email', 'whatsapp'].includes($('[name=channel]', r).value) ? $('[name=template]', r).value : '' })) };
    const btn = $('[type=submit]', f); btn.disabled = true;
    try { const out = q ? await patch('/leads/sequences/' + q.id, body) : await post('/leads/sequences', body); closeModal(); toast('Sequence saved.'); go('#/sequences/' + out.id); if (q) render(); }
    catch (e) { $('.err-box', f).innerHTML = `<div class="alert a-red" role="alert">${esc(errText(e))}</div>`; btn.disabled = false; }
  });
}

function enrolModal(leadIds, after) {
  get('/leads/sequences').then(out => {
    const qs = out.sequences.filter(q => q.active);
    if (!qs.length) { toast('No sequences are switched on. Ask your manager to create one.', true); return; }
    modal(`<h2 id="mt" style="font-size:22px">Add ${leadIds.length === 1 ? 'this lead' : leadIds.length + ' leads'} to a sequence</h2>
      <form id="enf" style="display:grid;gap:14px;margin-top:16px"><label class="f">Sequence<select name="seq">${qs.map(q => `<option value="${q.id}">${esc(q.name)} · ${q.steps.length} steps</option>`).join('')}</select></label>
      <p class="sub" style="margin:0">Leads already in a sequence, with Sales, or without consent for the first step are skipped.</p>${errBox}
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Add</button></div></form>`);
    onSubmit($('#enf'), async d => {
      const r = await post(`/leads/sequences/${d.seq}/enroll`, { lead_ids: leadIds });
      const skipped = r.results.filter(x => !x.ok);
      closeModal();
      toast(`${r.enrolled} added.` + (skipped.length ? ` ${skipped.length} skipped: ${[...new Set(skipped.map(x => x.reason))].slice(0, 2).join('; ')}.` : ''), r.enrolled === 0);
      after ? after() : render();
    });
  }).catch(e => toast(errText(e), true));
}

// sequenceCard shows a lead's current step and what to do with it.
async function sequenceCard(el, l, canWork) {
  if (!el || !isInside() && !isHead()) return;
  const out = await get(`/leads/leads/${l.id}/sequence`).catch(() => null);
  if (!out) return;
  const c = out.current;
  const last = out.history[0];
  if (!c) {
    el.innerHTML = `<div class="card"><h2>Sequence</h2><p class="sub">${last ? `Last: ${esc(last.sequence_name)} · ${esc(nice(last.status))}${last.ended_reason ? ' (' + esc(last.ended_reason) + ')' : ''}.` : 'Not in a sequence.'}</p>
      ${canWork && !['sql', 'converted', 'do_not_call', 'not_a_fit', 'nurture', 'qualified'].includes(l.stage) ? '<button class="btn b-p sm" id="enr" style="margin-top:10px">Add to a sequence</button>' : ''}</div>`;
    $('#enr', el) && ($('#enr', el).onclick = () => enrolModal([l.id]));
    return;
  }
  const s = c.step_info || {};
  const overdue = c.overdue, paused = c.status === 'paused';
  el.innerHTML = `<div class="card seqcard"><div class="head" style="margin-bottom:6px"><div><h2>${esc(c.sequence_name)}</h2><p class="sub">Step ${c.step_number} of ${c.step_count}${paused ? ' · paused' + (c.ended_reason ? ': ' + esc(c.ended_reason) : '') : c.due_at ? ' · due ' + when(c.due_at) : ''}</p></div>
    ${paused ? '<span class="chip c-amber">Paused</span>' : overdue ? '<span class="chip c-red">Overdue</span>' : '<span class="chip c-blue">Running</span>'}</div>
    <div class="progress" aria-hidden="true"><i style="width:${Math.round((c.step_number - 1) / c.step_count * 100)}%"></i></div>
    <div class="nextstep">${chBadge(s.channel)}<div><b>${esc(s.title || '')}</b><span class="muted"> · ${esc(CH[s.channel]?.[0] || '')}</span>
      ${s.template ? `<pre id="tpl">${esc(s.template)}</pre><button class="link" id="cpy">Copy message</button>` : ''}
      ${s.channel === 'call' && !paused ? '<p class="sub" style="margin:6px 0 0">Log the call below and this step is done for you.</p>' : ''}</div></div>
    ${canWork ? `<div class="row" style="margin-top:12px">${paused ? '<button class="btn b-p sm" data-act="resume">Resume</button>' :
      `${s.channel === 'email' && l.consent_email && l.email ? '<button class="btn b-p sm" id="semail">Send this email</button>' : ''}${s.channel !== 'call' ? '<button class="btn b-p sm" data-act="complete">Mark done</button>' : ''}
      <button class="btn b-g sm" data-act="skip">Skip step</button><button class="btn b-g sm" data-act="pause">Pause</button>`}<button class="btn b-r sm" data-act="stop">Stop</button></div>` : ''}</div>`;
  $('#cpy', el) && ($('#cpy', el).onclick = () => navigator.clipboard.writeText(s.template).then(() => toast('Copied.')));
  $('#semail', el) && ($('#semail', el).onclick = () => emailModal(l, { subject: s.title, body: s.template }));
  $$('[data-act]', el).forEach(b => b.onclick = async () => {
    const act = b.dataset.act;
    let note = '';
    if (act === 'skip' || act === 'stop' || act === 'pause') {
      note = prompt(act === 'skip' ? 'Why skip this step?' : act === 'pause' ? 'Why pause? (optional)' : 'Why stop the sequence? (optional)') ?? null;
      if (note === null) return;
      if (act === 'skip' && !note.trim()) { toast('Say why you’re skipping.', true); return; }
    }
    b.disabled = true;
    try { await post(`/leads/enrollments/${c.id}/${act}`, { note }); toast({ complete: 'Step done.', skip: 'Step skipped.', pause: 'Paused.', resume: 'Resumed.', stop: 'Sequence stopped.' }[act]); render(); }
    catch (e) { toast(errText(e), true); b.disabled = false; }
  });
}

// stepsDue shows the rep's sequence steps for today (My day).
async function stepsDue(el, scope) {
  if (!el) return;
  const out = await get('/leads/sequence-tasks' + (scope ? '?scope=team' : '')).catch(() => ({ tasks: [] }));
  const ts = out.tasks;
  el.innerHTML = `<div class="card"><div class="head" style="margin-bottom:8px"><div><h2>Sequence steps due today</h2><p class="sub">${ts.length ? ts.filter(t => t.overdue).length + ' overdue' : 'Nothing due. Add leads to a sequence to plan their touches.'}</p></div><a class="btn b-g sm" href="#/sequences">Sequences</a></div>
    ${ts.length ? `<ul class="todo">${ts.slice(0, 30).map(t => `<li>${chBadge(t.step_info?.channel)}<a href="#/leads/${t.lead_id}"><b>${esc(t.company || t.lead_name)}</b> · ${esc(t.step_info?.title || '')}</a>
      <span class="muted">${esc(t.sequence_name)} · step ${t.step_number}/${t.step_count}${scope ? ' · ' + esc(name(t.owner_id)) : ''}</span>${t.overdue ? '<span class="chip c-red">Overdue</span>' : ''}</li>`).join('')}</ul>` : ''}</div>`;
}

// ---- bulk upload ----
const IMPORT = {
  leads: { title: 'leads', pre: '/leads/import/preview', run: '/leads/import/run', owners: ['is_rep', 'is_mgr'] },
  accounts: { title: 'accounts', pre: '/crm/import/preview?object=accounts', run: '/crm/import/run?object=accounts', owners: ['ae', 'sales_mgr', 'head'] },
  contacts: { title: 'contacts', pre: '/crm/import/preview?object=contacts', run: '/crm/import/run?object=contacts' },
  deals: { title: 'deals', pre: '/crm/import/preview?object=deals', run: '/crm/import/run?object=deals', owners: ['ae', 'sales_mgr', 'head'] },
};

function importWizard(obj) {
  const cfgI = IMPORT[obj];
  let file = null, prev = null;
  modal(`<h2 id="mt" style="font-size:22px">Upload ${cfgI.title} from Excel or CSV</h2>
    <ol class="wiz" aria-label="Steps"><li class="on">Choose file</li><li>Match columns</li><li>Check</li><li>Import</li></ol><div id="wz"></div>`);
  const wz = () => $('#wz');
  const step = n => $$('.wiz li').forEach((li, i) => li.classList.toggle('on', i <= n));
  const chooseFile = () => {
    step(0);
    wz().innerHTML = `<form id="w1" style="display:grid;gap:14px;margin-top:8px"><label class="drop big"><input type="file" name="file" accept=".xlsx,.xlsm,.csv,.txt" required><span><b>Choose an Excel (.xlsx) or CSV file</b><br><small>The first row must have column names. Up to 10,000 rows and 10 MB.</small></span></label>
      ${obj === 'contacts' || obj === 'deals' ? '<p class="sub" style="margin:0">Each row needs an account name or website that already exists. Upload accounts first.</p>' : ''}${errBox}
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-p">Next</button></div></form>`;
    $('#w1').addEventListener('submit', async ev => { ev.preventDefault(); file = ev.target.file.files[0]; if (file) await doPreview(''); });
  };
  const fd = extra => { const f = new FormData(); f.append('file', file); for (const [k, v] of Object.entries(extra || {})) f.append(k, v); return f; };
  const doPreview = async sheet => {
    const box = $('.err-box', wz());
    try { prev = await upload(cfgI.pre, fd(sheet ? { sheet } : {})); mapStep(); }
    catch (e) { if (box) box.innerHTML = `<div class="alert a-red" role="alert">${esc(errText(e))}</div>`; else toast(errText(e), true); }
  };
  const mapStep = () => {
    step(1);
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('pipeline.map.' + obj) || '{}'); } catch (e) { /* ignore */ }
    const mapping = { ...prev.mapping };
    for (const c of prev.columns) if (saved[c] !== undefined && prev.targets.some(t => t.key === saved[c]) ) mapping[c] = saved[c];
    const manager = isManager() || isAdmin();
    const owners = cfgI.owners ? App.users.filter(u => u.active !== false && cfgI.owners.includes(u.role)) : [];
    wz().innerHTML = `<p class="sub">${esc(file.name)} · ${prev.rows} rows${prev.sheets?.length > 1 ? ` · sheet <select id="sheet" class="inp" style="width:auto;min-height:36px">${prev.sheets.map(s => `<option${s === prev.sheet ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>` : ''}</p>
      <form id="w2" style="display:grid;gap:14px"><div class="tbl" style="max-height:46vh"><table><thead><tr><th scope="col">Column in your file</th><th scope="col">Example</th><th scope="col">Goes into</th></tr></thead><tbody>
      ${prev.columns.map((c, i) => `<tr><td><b>${esc(c)}</b></td><td class="muted">${esc(prev.sample.map(r => r[i]).filter(Boolean).slice(0, 2).join(' · ').slice(0, 60))}</td>
      <td><select class="inp" data-col="${esc(c)}" aria-label="Field for ${esc(c)}"><option value="">Don’t import</option>${prev.targets.map(t => `<option value="${esc(t.key)}"${mapping[c] === t.key ? ' selected' : ''}>${esc(t.label)}${t.required ? ' *' : ''}${t.key.startsWith('custom.') ? ' (custom)' : ''}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
      <p class="sub" id="req" style="margin:0"></p>
      <div class="form">${obj === 'leads' || obj === 'accounts' ? `<label class="f">If the ${obj === 'leads' ? 'email or phone' : 'account'} already exists<select name="on_duplicate">${options([['skip', 'Skip that row'], ['update', 'Update it with this file']])}</select></label>` : ''}
      ${manager && owners.length ? `<label class="f">Owner when the file has none<select name="default_owner_id"><option value="">Me</option>${owners.map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select></label>` : ''}</div>
      ${errBox}<div class="row" style="justify-content:space-between"><button type="button" class="btn b-g" id="back">‹ Another file</button><button type="submit" class="btn b-p">Check the file</button></div></form>`;
    const req = () => {
      const chosen = $$('[data-col]').map(s => s.value);
      const missing = prev.targets.filter(t => t.required && !t.key.startsWith('custom.') && !chosen.includes(t.key)).map(t => t.label);
      const dup = chosen.filter((v, i) => v && chosen.indexOf(v) !== i);
      $('#req').innerHTML = missing.length ? `<span style="color:#b91c1c">Still needed: ${esc(missing.join(', '))}</span>` : dup.length ? '<span style="color:#b91c1c">Two columns go into the same field.</span>' : '✓ Every required field has a column.';
      return !missing.length && !dup.length;
    };
    $$('[data-col]').forEach(s => s.onchange = req); req();
    $('#sheet') && ($('#sheet').onchange = e => doPreview(e.target.value));
    $('#back').onclick = chooseFile;
    $('#w2').addEventListener('submit', async ev => {
      ev.preventDefault();
      if (!req()) return;
      const map = Object.fromEntries($$('[data-col]').map(s => [s.dataset.col, s.value]));
      try { localStorage.setItem('pipeline.map.' + obj, JSON.stringify(map)); } catch (e) { /* ignore */ }
      const opts = { mapping: JSON.stringify(map), sheet: prev.sheet || '', on_duplicate: ev.target.on_duplicate?.value || 'skip', default_owner_id: ev.target.default_owner_id?.value || '' };
      await runStep(opts, true);
    });
  };
  const runStep = async (opts, dry) => {
    const btn = $('#wz [type=submit]'); if (btn) { btn.disabled = true; btn.textContent = dry ? 'Checking…' : 'Importing…'; }
    let out;
    try { out = await upload(cfgI.run, fd({ ...opts, dry_run: dry ? 'true' : 'false' })); }
    catch (e) { $('#wz .err-box').innerHTML = `<div class="alert a-red" role="alert">${esc(errText(e))}</div>`; if (btn) { btn.disabled = false; btn.textContent = dry ? 'Check the file' : 'Import'; } return; }
    step(dry ? 2 : 3);
    const c = out.counts, good = (c.ok || 0) + (c['will update'] || 0), done = (c.created || 0) + (c.updated || 0);
    const issues = out.results.filter(r => ['failed', 'skipped'].includes(r.status));
    wz().innerHTML = `<div class="kpis" style="margin-top:8px">${dry ? `<div class="kpi"><span>Ready to add</span><b>${c.ok || 0}</b></div>${c['will update'] ? `<div class="kpi"><span>Will update</span><b>${c['will update']}</b></div>` : ''}`
      : `<div class="kpi"><span>Added</span><b>${c.created || 0}</b></div><div class="kpi"><span>Updated</span><b>${c.updated || 0}</b></div>`}
      <div class="kpi"><span>Skipped</span><b>${c.skipped || 0}</b></div><div class="kpi"><span>Problems</span><b style="color:${c.failed ? '#b91c1c' : 'inherit'}">${c.failed || 0}</b></div></div>
      ${issues.length ? `<div class="tbl" style="max-height:34vh;margin-top:12px"><table><thead><tr><th scope="col">Row</th><th scope="col">Name</th><th scope="col">What happened</th></tr></thead><tbody>${issues.slice(0, 300).map(r => `<tr><td>${r.row}</td><td>${esc(r.name || '')}</td><td><span class="chip ${r.status === 'failed' ? 'c-red' : 'c-amber'}">${esc(nice(r.status))}</span> ${esc(r.problem || '')}</td></tr>`).join('')}</tbody></table></div>
        <button class="link" id="dlp" style="margin-top:8px">Download these rows as CSV to fix them</button>` : ''}
      ${dry ? `<p class="sub">${good ? 'Nothing has been saved yet.' : 'No rows can be imported. Fix the file and try again.'}</p>` : `<div class="alert a-green" style="margin-top:12px">${done} ${cfgI.title} saved. Each one shows “by import” in its history.</div>`}
      ${errBox}<div class="row" style="justify-content:space-between;margin-top:12px"><button type="button" class="btn b-g" id="back2">${dry ? '‹ Change matching' : 'Upload another file'}</button>
      ${dry ? `<button type="button" class="btn b-o" id="go"${good ? '' : ' disabled'}>Import ${good} row${good === 1 ? '' : 's'}</button>` : '<button type="button" class="btn b-p" data-close id="fin">Done</button>'}</div>`;
    $('#dlp') && ($('#dlp').onclick = () => {
      const csv = 'row,name,status,problem\n' + issues.map(r => [r.row, r.name || '', r.status, r.problem || ''].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = `${obj}-problems.csv`; document.body.append(a); a.click(); a.remove();
    });
    $('#back2').onclick = () => dry ? mapStep() : chooseFile();
    $('#go') && ($('#go').onclick = () => runStep(opts, false));
    $('#fin') && ($('#fin').onclick = () => setTimeout(render, 0));
  };
  chooseFile();
}

// ---- reassign in bulk ----
route(/^\/reassign$/, async () => {
  const canLeads = ['is_mgr', 'head', 'admin'].includes(App.me.role) || App.perms.includes('leads.reassign');
  const canCRM = ['sales_mgr', 'head', 'admin'].includes(App.me.role) || App.perms.includes('accounts.reassign');
  if (!canLeads && !canCRM) { go('#/home'); return; }
  const team = u => !['is_mgr', 'sales_mgr'].includes(App.me.role) || u.team_id === App.me.team_id;
  const pick = roles => App.users.filter(u => roles.includes(u.role) && team(u));
  const sel = (n, ps, first) => `<select name="${n}" required><option value="">${first}</option>${ps.map(u => `<option value="${esc(u.id)}">${esc(u.name)}${u.active === false ? ' (deactivated)' : ''} · ${esc(ROLE[u.role])}</option>`).join('')}</select>`;
  page(`<div class="head"><div><h1>Reassign</h1><p class="sub">Move everything one person owns to someone else, for example when they leave or change territory. Each record’s history shows the move and the reason, and the new owner gets an email.</p></div></div>
    <div class="cols">${canLeads ? `<form class="card" id="rl"><h2>Leads</h2><p class="sub">Their live sequences move too.</p><div class="form" style="margin-top:12px">
      <label class="f">From${sel('from_owner_id', pick(['is_rep', 'is_mgr']), 'Choose a person')}</label><label class="f">To${sel('owner_id', pick(['is_rep', 'is_mgr']).filter(u => u.active !== false), 'Choose a person')}</label>
      <label class="chk full"><input type="checkbox" name="open_only" checked>Only open leads (leave converted and not-a-fit with them)</label>
      <label class="f full">Reason<textarea name="reason" rows="2" required></textarea></label>${errBox}<div class="full"><button class="btn b-o" type="submit">Move leads</button></div></div></form>` : ''}
    ${canCRM ? `<form class="card" id="rc"><h2>Accounts and deals</h2><p class="sub">Moves their accounts and their deals.</p><div class="form" style="margin-top:12px">
      <label class="f">From${sel('from_owner_id', pick(['ae', 'sales_mgr', 'head']), 'Choose a person')}</label><label class="f">To${sel('owner_id', pick(['ae', 'sales_mgr', 'head']).filter(u => u.active !== false), 'Choose a person')}</label>
      <label class="chk full"><input type="checkbox" name="open_only" checked>Only open deals (leave won and lost deals with them)</label>
      <label class="f full">Reason<textarea name="reason" rows="2" required></textarea></label>${errBox}<div class="full"><button class="btn b-o" type="submit">Move accounts and deals</button></div></div></form>` : ''}</div>`);
  onSubmit($('#rl'), async d => {
    if (d.from_owner_id === d.owner_id) throw new ApiError(400, { message: 'Choose two different people.' });
    const r = await post('/leads/leads/transfer', d); toast(`${r.moved} leads moved${r.skipped ? `, ${r.skipped} left as they were` : ''}.`);
  });
  onSubmit($('#rc'), async d => {
    if (d.from_owner_id === d.owner_id) throw new ApiError(400, { message: 'Choose two different people.' });
    const r = await post('/crm/transfer', d); toast(`${r.accounts_moved} accounts and ${r.deals_moved} deals moved.`);
  });
});

// ---- admin: fields ----
const OBJ = [['lead', 'Leads'], ['account', 'Accounts'], ['contact', 'Contacts'], ['deal', 'Deals']];
const TYPE_NAME = { text: 'Short text', textarea: 'Long text', number: 'Number', currency: 'Amount (₹)', date: 'Date', select: 'Dropdown', multiselect: 'Multiple choice', checkbox: 'Yes / no', email: 'Email', phone: 'Phone', url: 'Web address' };
route(/^\/admin\/fields$/, async (_, q) => {
  if (!isAdmin()) { go('#/home'); return; }
  const c = await cfg(true), obj = q.o || 'lead', fs = c.fields[obj] || [];
  adminPage('fields', `<p class="sub">Add your own fields to leads, accounts, contacts and deals. They show on the record, in forms, in bulk uploads and in CSV downloads.</p>
    <nav class="tabs" aria-label="Record type">${OBJ.map(([k, t]) => `<a href="#/admin/fields?o=${k}"${k === obj ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <div class="card"><div class="head" style="margin-bottom:8px"><h2>${esc(OBJ.find(x => x[0] === obj)[1])}: custom fields</h2><button class="btn b-o" id="addF">+ Add field</button></div>
    ${fs.length ? `<div class="tbl"><table><thead><tr><th scope="col">Field</th><th scope="col">Type</th><th scope="col">Required</th><th scope="col">Status</th><th scope="col"><span class="muted">Actions</span></th></tr></thead><tbody>
      ${fs.map((f, i) => `<tr><td><b>${esc(f.label)}</b><br><span class="muted">${esc(f.key)}${f.options?.length ? ' · ' + esc(f.options.join(', ')).slice(0, 80) : ''}</span></td><td>${esc(TYPE_NAME[f.type] || f.type)}</td><td>${f.required ? 'Yes' : 'No'}</td>
      <td>${f.active ? '<span class="chip c-green">On</span>' : '<span class="chip">Off</span>'}</td><td><div class="row"><button class="btn b-g sm" data-ef="${i}">Edit</button>${i > 0 ? `<button class="btn b-g sm" data-up="${i}" aria-label="Move up">↑</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="empty">No custom fields yet.</p>'}</div>
    <div class="alert a-blue" style="margin-top:14px">A field’s type can’t change after it’s saved, so values stay correct. To change it, switch the field off and add a new one. Switched-off fields keep their values but are hidden.</div>`);
  const save = async list => { await put('/auth/config/fields/' + obj, { fields: list }); App.cache.cfg = null; toast('Fields saved. Everyone sees them within a few seconds.'); render(); };
  const edit = i => {
    const f = i === undefined ? { key: '', label: '', type: 'text', options: [], required: false, active: true, help: '' } : fs[i];
    modal(`<h2 id="mt" style="font-size:22px">${i === undefined ? 'New field' : 'Edit ' + esc(f.label)}</h2><form id="ff" class="form" style="margin-top:16px">
      <label class="f">Label<input name="label" required maxlength="60" value="${esc(f.label)}"></label>
      <label class="f">Type<select name="type"${i === undefined ? '' : ' disabled'}>${options(Object.entries(TYPE_NAME), f.type)}</select></label>
      <label class="f full" id="optw"${['select', 'multiselect'].includes(f.type) ? '' : ' hidden'}>Choices <small>one per line</small><textarea name="options" rows="4">${esc((f.options || []).join('\n'))}</textarea></label>
      <label class="f full">Help text <small>optional, shown under the label</small><input name="help" value="${esc(f.help || '')}"></label>
      <label class="chk"><input type="checkbox" name="required"${f.required ? ' checked' : ''}>Required</label><label class="chk"><input type="checkbox" name="active"${f.active ? ' checked' : ''}>On</label>
      ${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Save</button></div></form>`);
    $('#ff [name=type]').onchange = e => { $('#optw').hidden = !['select', 'multiselect'].includes(e.target.value); };
    onSubmit($('#ff'), async d => {
      const type = i === undefined ? d.type : f.type;
      const key = f.key || d.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'f_$1').slice(0, 40) || 'field';
      const nf = { key, label: d.label, type, required: d.required, active: d.active, help: d.help, options: ['select', 'multiselect'].includes(type) ? d.options.split('\n').map(s => s.trim()).filter(Boolean) : [] };
      const list = fs.slice(); if (i === undefined) { if (list.some(x => x.key === key)) nf.key = key + '_' + (list.length + 1); list.push(nf); } else list[i] = nf;
      await save(list); closeModal();
    });
  };
  $('#addF').onclick = () => edit();
  $$('[data-ef]').forEach(b => b.onclick = () => edit(Number(b.dataset.ef)));
  $$('[data-up]').forEach(b => b.onclick = () => { const i = Number(b.dataset.up), l = fs.slice();[l[i - 1], l[i]] = [l[i], l[i - 1]]; save(l).catch(e => toast(errText(e), true)); });
});

// ---- admin: dropdowns ----
route(/^\/admin\/dropdowns$/, async (_, q) => {
  if (!isAdmin()) { go('#/home'); return; }
  const c = await cfg(true), obj = q.o || 'lead', ds = c.dispositions[obj] || [], builtin = c.builtin_dispositions[obj] || [];
  const isBuiltin = code => builtin.some(b => b.code === code);
  adminPage('dropdowns', `<p class="sub">The disposition dropdowns on calls, accounts and deals. Built-in entries can be renamed, given different reasons, or hidden; your own entries follow the rule of the built-in entry they act like.</p>
    <nav class="tabs" aria-label="Record type">${[['lead', 'Lead calls'], ['account', 'Accounts'], ['deal', 'Deals']].map(([k, t]) => `<a href="#/admin/dropdowns?o=${k}"${k === obj ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <div class="card"><div class="head" style="margin-bottom:8px"><h2>Dispositions</h2><div class="row"><button class="btn b-g" id="reset">Reset to built-in</button><button class="btn b-o" id="addD">+ Add</button></div></div>
    <div class="tbl"><table><thead><tr><th scope="col">Disposition</th><th scope="col">Reasons</th><th scope="col">What happens</th><th scope="col"><span class="muted">Actions</span></th></tr></thead><tbody>
    ${ds.map((d, i) => `<tr${d.hidden ? ' class="muted"' : ''}><td><b>${esc(d.label)}</b>${d.hidden ? ' <span class="chip">Hidden</span>' : ''}<br><span class="muted">${esc(d.group)}${d.acts_like ? ' · acts like ' + esc(builtin.find(b => b.code === d.acts_like)?.label || d.acts_like) : ''}</span></td>
      <td>${esc(d.sub_dispositions.join(', '))}</td><td>${esc(d.what_happens || '')}</td><td><button class="btn b-g sm" data-ed="${i}">Edit</button></td></tr>`).join('')}</tbody></table></div></div>`);
  const save = async list => { await put('/auth/config/dispositions/' + obj, { dispositions: list }); App.cache.cfg = null; App.cache.disp = null; App.cache.dealDisp = null; toast('Saved. Everyone sees it within a few seconds.'); render(); };
  const edit = i => {
    const d = i === undefined ? { code: '', label: '', group: ds[0]?.group || '', sub_dispositions: [], what_happens: '', acts_like: builtin[0]?.code } : ds[i];
    const bi = isBuiltin(d.code);
    const groups = [...new Set(ds.map(x => x.group))];
    modal(`<h2 id="mt" style="font-size:22px">${i === undefined ? 'New disposition' : 'Edit ' + esc(d.label)}</h2><form id="df2" class="form" style="margin-top:16px">
      <label class="f">Label<input name="label" required value="${esc(d.label)}"></label><label class="f">Group<input name="group" list="grps" value="${esc(d.group)}" required><datalist id="grps">${groups.map(g => `<option>${esc(g)}</option>`).join('')}</datalist></label>
      ${bi || obj === 'account' ? '' : `<label class="f full">Acts like <small>its rules: stage changes, reminders, nurture</small><select name="acts_like">${builtin.map(b => `<option value="${b.code}"${b.code === d.acts_like ? ' selected' : ''}>${esc(b.label)} — ${esc(b.what_happens)}</option>`).join('')}</select></label>`}
      <label class="f full">Reasons (sub-dispositions) <small>one per line</small><textarea name="subs" rows="4" required${obj === 'deal' && d.code === 'sent_back' ? ' disabled' : ''}>${esc(d.sub_dispositions.join('\n'))}</textarea></label>
      <label class="f full">What happens <small>shown to reps</small><input name="what_happens" value="${esc(d.what_happens || '')}"></label>
      <label class="chk"><input type="checkbox" name="hidden"${d.hidden ? ' checked' : ''}>Hidden (kept on old records)</label>
      ${errBox}<div class="row full" style="justify-content:flex-end">${!bi && i !== undefined ? '<button type="button" class="btn b-r" id="rmD">Remove</button>' : ''}<button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Save</button></div></form>`);
    $('#rmD') && ($('#rmD').onclick = async () => { const l = ds.slice(); l.splice(i, 1); try { await save(l); closeModal(); } catch (e) { toast(errText(e), true); } });
    onSubmit($('#df2'), async x => {
      const code = d.code || x.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'd_$1').slice(0, 40);
      const nd = { code, label: x.label, group: x.group, sub_dispositions: (x.subs ?? d.sub_dispositions.join('\n')).split('\n').map(s => s.trim()).filter(Boolean), what_happens: x.what_happens, hidden: x.hidden };
      if (!bi) nd.acts_like = obj === 'account' ? undefined : x.acts_like;
      const l = ds.slice(); if (i === undefined) l.push(nd); else l[i] = nd;
      await save(l); closeModal();
    });
  };
  $('#addD').onclick = () => edit();
  $$('[data-ed]').forEach(b => b.onclick = () => edit(Number(b.dataset.ed)));
  $('#reset').onclick = async () => { if (!confirm('Go back to the built-in list? Your own entries are removed; old records keep their values.')) return; try { await del('/auth/config/dispositions/' + obj); App.cache.cfg = null; App.cache.disp = null; App.cache.dealDisp = null; render(); } catch (e) { toast(errText(e), true); } };
});
