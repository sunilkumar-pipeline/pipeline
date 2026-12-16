// Pipeline web app: activity log, sign-in sessions, Google and mobile sign-in.
'use strict';

function device(ua) {
  if (!ua) return '—';
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : /curl|python|Go-http|axios|node/i.test(ua) ? 'Script' : 'Browser';
  const o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return b + (o ? ' on ' + o : '');
}
const KIND = { request: '', login: 'c-green', logout: '', login_failed: 'c-red', otp_sent: 'c-blue' };
const RES_LINK = { lead: '#/leads/', deal: '#/deals/', account: '#/accounts/' };
const canSeeOthers = () => isAdmin() || isHead() || ['is_mgr', 'sales_mgr'].includes(App.me.role);

function activityRows(es) {
  return es.map(e => {
    const ok = !e.status || e.status < 400;
    const link = RES_LINK[e.resource_type] && e.resource_id ? ` <a href="${RES_LINK[e.resource_type]}${esc(e.resource_id)}">open</a>` : '';
    return `<tr><td style="white-space:nowrap">${when(e.at)}</td><td>${esc(e.actor_name || name(e.actor_id))}${e.actor_kind === 'apikey' ? ' <span class="chip">API key</span>' : ''}</td>
      <td>${KIND[e.kind] ? `<span class="chip ${KIND[e.kind]}">${esc(e.action)}</span>` : esc(e.action)}${link}</td>
      <td>${e.status ? `<span class="chip ${ok ? '' : 'c-red'}">${ok ? 'OK' : e.status === 403 ? 'Not allowed' : e.status === 404 ? 'Not found' : 'Failed'}</span>` : ''}</td>
      <td>${esc(device(e.user_agent))}<br><span class="muted">${esc(e.ip || '')}</span></td></tr>`;
  }).join('');
}

// The activity log: every action, sign-in and sign-out, filterable.
route(/^\/activity$/, async (_, q) => {
  const qs = new URLSearchParams(Object.entries({ user: q.user || (canSeeOthers() ? '' : 'me'), kind: q.kind || '', from: q.from || '', to: q.to || '', limit: '100' }).filter(([, v]) => v));
  const out = await get('/auth/activity?' + qs);
  const people = canSeeOthers() ? App.users.filter(u => isAdmin() || isHead() || u.team_id === App.me.team_id) : [];
  page(`<div class="head"><div><h1>Activity log</h1><p class="sub">${canSeeOthers() ? 'Every action, sign-in and sign-out by ' + (isAdmin() || isHead() ? 'everyone in your company' : 'your team') + '.' : 'Everything you have done in Pipeline.'} Kept for 12 months.</p></div>
    ${isAdmin() || isHead() ? '<button class="btn b-g" id="actCsv">Download CSV</button>' : ''}</div>
    <form class="card row" id="af" style="margin-bottom:16px" role="search">
      ${people.length ? `<label class="f" style="flex:1 1 200px">Person<select name="user"><option value="">Everyone</option>${people.map(u => `<option value="${esc(u.id)}"${u.id === q.user ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>` : ''}
      <label class="f" style="flex:1 1 170px">Type<select name="kind">${options([['', 'All activity'], ['login', 'Sign-ins'], ['logout', 'Sign-outs'], ['login_failed', 'Failed sign-ins'], ['request', 'Actions in the app']], q.kind || '')}</select></label>
      <label class="f" style="flex:1 1 150px">From<input type="date" name="from" value="${esc(q.from || '')}"></label>
      <label class="f" style="flex:1 1 150px">To<input type="date" name="to" value="${esc(q.to || '')}"></label>
      <button class="btn b-p" style="align-self:flex-end">Show</button></form>
    <div class="card"><div class="tbl"><table><thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">Result</th><th scope="col">Device and address</th></tr></thead>
      <tbody id="actBody">${activityRows(out.entries) || '<tr><td colspan="5" class="empty">Nothing here for these filters.</td></tr>'}</tbody></table></div>
      ${out.next_before ? '<button class="btn b-g" id="more" style="margin-top:12px">Load older</button>' : ''}</div>`);
  onSubmit($('#af'), d => go('#/activity?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v))));
  let before = out.next_before;
  $('#more') && ($('#more').onclick = async () => {
    const more = await get('/auth/activity?' + qs + '&before=' + before);
    $('#actBody').insertAdjacentHTML('beforeend', activityRows(more.entries));
    before = more.next_before; if (!before) $('#more').remove();
  });
  $('#actCsv') && ($('#actCsv').onclick = () => download('/auth/activity.csv?' + qs, 'activity.csv'));
});

// Sessions: where each person is signed in.
function sessionRows(ss, current, showWho) {
  return ss.map(s => `<tr><td>${showWho ? esc(name(s.user_id)) + '<br>' : ''}<b>${esc(device(s.user_agent))}</b>${s.id === current ? ' <span class="chip c-green">This device</span>' : ''}<br><span class="muted">${esc(s.ip)}</span></td>
    <td>${esc({ password: 'Password', google: 'Google', phone: 'Mobile code' }[s.method] || s.method)}</td><td>${when(s.created_at)}</td><td>${when(s.last_seen)}</td>
    <td>${s.ended_at ? `<span class="chip">Ended</span><br><span class="muted">${esc(s.end_reason)}</span>` : s.id === current ? '' : `<button class="btn b-r sm" data-end="${s.id}">Sign out</button>`}</td></tr>`).join('');
}
function wireEnd() {
  $$('[data-end]').forEach(b => b.onclick = async () => { try { await del('/auth/sessions/' + b.dataset.end); toast('Signed out on that device.'); render(); } catch (e) { toast(errText(e), true); } });
}
const SESS_HEAD = who => `<thead><tr><th scope="col">${who ? 'Person and device' : 'Device'}</th><th scope="col">Signed in with</th><th scope="col">Since</th><th scope="col">Last active</th><th scope="col"><span class="muted">Actions</span></th></tr></thead>`;

route(/^\/admin\/sessions$/, async () => {
  if (!isAdmin()) { go('#/home'); return; }
  const out = await get('/auth/sessions?all=1');
  adminPage('sessions', `<p class="sub" style="margin:0 0 14px">Everyone signed in right now, on which device and how. Signing someone out takes effect within 30 seconds.</p>
    <div class="card"><div class="tbl"><table>${SESS_HEAD(true)}<tbody>${sessionRows(out.sessions, out.current, true) || '<tr><td colspan="5" class="empty">No one is signed in.</td></tr>'}</tbody></table></div></div>`);
  wireEnd();
});
route(/^\/admin\/activity$/, async () => go('#/activity'));

// ---- profile additions: sessions, mobile number, Gmail ----
async function profileExtras() {
  const [ss, g, methods] = await Promise.all([get('/auth/sessions'), get('/auth/google').catch(() => ({ available: false })), get('/auth/methods')]);
  const me = App.me;
  const box = document.createElement('div');
  box.className = 'stack'; box.style.marginTop = '16px';
  box.innerHTML = `
    <div class="card"><h2>Gmail</h2>${!g.available ? '<p class="sub">Gmail isn’t set up on this server yet.</p>' : g.connected
      ? `<p class="sub">Connected as <b>${esc(g.email)}</b>. You can email leads from Pipeline${g.can_read ? ' and see your recent emails with them' : ''}; each email is logged on the lead.</p><button class="btn b-g sm" id="gOff" style="margin-top:10px">Disconnect Gmail</button>`
      : `<p class="sub">Connect your Gmail to email leads from Pipeline. Emails go from your own address and are logged on the lead’s timeline. You can disconnect any time.</p><button class="btn b-p" id="gOn" style="margin-top:10px">Connect Gmail</button>`}</div>
    <div class="card"><h2>Mobile number</h2><p class="sub">${me.phone ? `Yours: <b>+91 ${esc(me.phone.slice(0, 5))} ${esc(me.phone.slice(5))}</b>.` : 'No number yet.'} ${methods.phone ? 'You can sign in with a code sent to it by SMS.' : ''}</p>
      ${methods.phone ? `<form id="phF" class="row" style="margin-top:10px"><label class="f" style="flex:1 1 200px">${me.phone ? 'Change to' : 'Add a number'}<input name="phone" inputmode="tel" placeholder="98200 12345" required></label><button class="btn b-g" type="submit" style="align-self:flex-end">Send code</button>${errBox}</form>
      <form id="phV" class="row" style="margin-top:10px" hidden><label class="f" style="flex:1 1 160px">6-digit code<input name="code" inputmode="numeric" maxlength="6" required autocomplete="one-time-code"></label><button class="btn b-p" type="submit" style="align-self:flex-end">Verify</button>${errBox}</form>` : ''}</div>
    <div class="card"><div class="head" style="margin-bottom:6px"><h2>Where you’re signed in</h2><a class="btn b-g sm" href="#/activity?user=me">My activity</a></div>
      <div class="tbl"><table>${SESS_HEAD(false)}<tbody>${sessionRows(ss.sessions, ss.current, false)}</tbody></table></div></div>`;
  $('#main').append(box);
  wireEnd();
  $('#gOn') && ($('#gOn').onclick = async () => { try { location.href = (await post('/auth/google/connect-url')).url; } catch (e) { toast(errText(e), true); } });
  $('#gOff') && ($('#gOff').onclick = async () => { try { await del('/auth/google'); toast('Gmail disconnected.'); render(); } catch (e) { toast(errText(e), true); } });
  let pending = '';
  onSubmit($('#phF'), async d => { await post('/auth/me/phone', d); pending = d.phone; $('#phV').hidden = false; $('#phV [name=code]').focus(); toast('Code sent by SMS.'); });
  onSubmit($('#phV'), async d => { await post('/auth/me/phone/verify', { phone: pending, code: d.code }); App.me = null; toast('Mobile number saved.'); render(); });
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  if (p.get('google') === 'connected') toast('Gmail connected.');
  if (p.get('google') === 'failed') toast('Gmail wasn’t connected. Allow “send email on your behalf” and try again.', true);
}

// ---- Google sign-in finishes here ----
route(/^\/sso$/, async (_, q) => {
  authPage(`<h1 style="font-size:24px">Signing you in…</h1><div id="ssoBody" style="margin-top:16px"></div>`);
  const finish = async mfa => {
    const out = await post('/auth/sso/exchange', { code: q.code, mfa_code: mfa || '' });
    saveSession(out); App.me = null; history.replaceState(null, '', location.pathname); go(out.mfa_setup_required ? '#/mfa-setup' : '#/home');
  };
  try { await finish(); } catch (e) {
    if (e.body?.error === 'mfa_required') {
      $('#ssoBody').innerHTML = `<form id="sm" style="display:grid;gap:14px"><label class="f">6-digit code from your authenticator app<input name="code" inputmode="numeric" maxlength="6" required autocomplete="one-time-code"></label>${errBox}<button class="btn b-o" type="submit">Sign in</button></form>`;
      onSubmit($('#sm'), d => finish(d.code));
    } else $('#ssoBody').innerHTML = `<div class="alert a-red">${esc(errText(e))}</div><p class="sub"><a href="#/login">Back to sign in</a></p>`;
  }
});
