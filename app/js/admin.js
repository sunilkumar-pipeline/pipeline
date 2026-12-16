// Pipeline web app: sign-in pages, profile, reports and admin settings.
'use strict';

// ---- sign-in, sign-up, password reset ----
route(/^\/login$/, async (_, q) => {
  if (App.token && App.me) { go('#/home'); return; }
  const m = await get('/auth/methods').catch(() => ({ password: true }));
  const G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.2-13.5-10l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>';
  authPage(`<h1 style="font-size:24px">Sign in</h1><p class="sub">to your company’s Pipeline.</p>
    ${q.error ? `<div class="alert a-red" role="alert" style="margin-top:14px">${esc(q.error)}</div>` : ''}
    ${m.google ? `<button class="btn b-g" id="gBtn" style="width:100%;margin-top:18px;gap:10px">${G}Continue with Google</button>` : ''}
    ${m.phone ? `<nav class="tabs" aria-label="Sign-in method" style="margin:18px 0 0"><a href="#/login" ${q.via !== 'phone' ? 'aria-current="page"' : ''}>Email and password</a><a href="#/login?via=phone" ${q.via === 'phone' ? 'aria-current="page"' : ''}>Mobile number</a></nav>` : ''}
    ${q.via === 'phone' && m.phone ? `
    <form id="pf" style="display:grid;gap:14px;margin-top:18px"><label class="f">Mobile number<input name="phone" inputmode="tel" autocomplete="tel" placeholder="98200 12345" required></label>${errBox}<button class="btn b-o" type="submit">Send me a code</button></form>
    <form id="pv" style="display:grid;gap:14px;margin-top:18px" hidden><p class="sub" id="pvMsg" style="margin:0"></p>
      <label class="f">6-digit code from the SMS<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label>
      <label class="f" id="pvMfa" hidden>6-digit code from your authenticator app<input name="mfa_code" inputmode="numeric" maxlength="6"></label>
      ${errBox}<button class="btn b-o" type="submit">Sign in</button><button type="button" class="link" id="pvAgain" style="justify-self:start">Send a new code</button></form>` : `
    <form id="lf" style="display:grid;gap:14px;margin-top:18px">
      <label class="f">Work email<input name="email" type="email" autocomplete="username" required></label>
      <label class="f">Password<input name="password" type="password" autocomplete="current-password" required></label>
      <label class="f" id="codeRow" hidden>6-digit code from your authenticator app<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"></label>
      ${errBox}<button class="btn b-o" type="submit">Sign in</button></form>`}
    <p class="sub" style="margin-top:18px"><a href="#/forgot">Forgot your password?</a> · New company? <a href="#/signup">Start a free trial</a></p>`);
  $('#gBtn') && ($('#gBtn').onclick = async () => { try { location.href = (await post('/auth/google/login-url')).url; } catch (e) { toast(errText(e), true); } });
  onSubmit($('#lf'), async d => {
    try {
      const out = await post('/auth/login', d);
      saveSession(out); App.me = null; go(out.mfa_setup_required ? '#/mfa-setup' : '#/home');
    } catch (e) {
      if (e.body?.error === 'mfa_required') { $('#codeRow').hidden = false; $('[name=code]').focus(); }
      throw e;
    }
  });
  let phone = '';
  const sendCode = async p => { const out = await post('/auth/otp/send', { phone: p }); phone = p; $('#pf').hidden = true; $('#pv').hidden = false; $('#pvMsg').textContent = out.message; $('#pv [name=code]').focus(); };
  onSubmit($('#pf'), d => sendCode(d.phone));
  $('#pvAgain') && ($('#pvAgain').onclick = () => sendCode(phone).then(() => toast('New code sent.')).catch(e => toast(errText(e), true)));
  onSubmit($('#pv'), async d => {
    try {
      const out = await post('/auth/otp/verify', { phone, code: d.code, mfa_code: d.mfa_code || '' });
      saveSession(out); App.me = null; go(out.mfa_setup_required ? '#/mfa-setup' : '#/home');
    } catch (e) {
      if (e.body?.error === 'mfa_required') { $('#pvMfa').hidden = false; $('#pvMfa input').focus(); }
      throw e;
    }
  });
});

route(/^\/signup$/, async () => {
  authPage(`<h1 style="font-size:24px">Start your free trial</h1><p class="sub">Set up Pipeline for your company. You’ll be its admin, and can invite your team next.</p>
    <form id="sf" style="display:grid;gap:14px;margin-top:20px">
      <label class="f">Company name<input name="company" required autocomplete="organization"></label>
      <label class="f">Your name<input name="name" required autocomplete="name"></label>
      <label class="f">Work email<input name="email" type="email" required autocomplete="email"></label>
      <label class="f">Password <small>at least 12 characters</small><input name="password" type="password" minlength="12" required autocomplete="new-password"></label>
      ${errBox}<button class="btn b-o" type="submit">Create my company</button></form>
    <p class="sub" style="margin-top:18px">Already have an account? <a href="#/login">Sign in</a></p>`);
  onSubmit($('#sf'), async d => { const out = await post('/auth/signup', d); saveSession(out); App.me = null; go('#/home'); });
});

route(/^\/forgot$/, async () => {
  authPage(`<h1 style="font-size:24px">Reset your password</h1><p class="sub">We’ll email you a link that works for 30 minutes.</p>
    <form id="ff" style="display:grid;gap:14px;margin-top:20px"><label class="f">Work email<input name="email" type="email" required autocomplete="email"></label>${errBox}<button class="btn b-o" type="submit">Email me a link</button></form>
    <p class="sub" style="margin-top:18px"><a href="#/login">Back to sign in</a></p>`);
  onSubmit($('#ff'), async d => { const out = await post('/auth/password/forgot', d); $('#ff').outerHTML = `<div class="alert a-green" role="status" style="margin-top:20px">${esc(out.message)}</div>`; });
});

route(/^\/reset$/, async (_, q) => {
  authPage(`<h1 style="font-size:24px">Choose a password</h1><p class="sub">At least 12 characters. A short sentence is easy to remember.</p>
    <form id="rf" style="display:grid;gap:14px;margin-top:20px"><label class="f">New password<input name="password" type="password" minlength="12" required autocomplete="new-password"></label>
    <label class="f">Type it again<input name="again" type="password" required autocomplete="new-password"></label>${errBox}<button class="btn b-o" type="submit">Save password</button></form>`);
  onSubmit($('#rf'), async d => {
    if (d.password !== d.again) throw new ApiError(400, { message: 'The two passwords don’t match.' });
    await post('/auth/password/reset', { token: q.token, password: d.password });
    signOut('Password saved. Sign in with it now.');
  });
});

// ---- two-step sign-in ----
function mfaCard(forced) {
  return `<h2 id="mt">${forced ? 'Your company requires two-step sign-in' : 'Turn on two-step sign-in'}</h2>
    <p class="sub">Use an authenticator app such as Google Authenticator, Microsoft Authenticator or Authy. You’ll enter a 6-digit code from it each time you sign in.</p>
    <div id="mfaBody" style="margin-top:16px"><button class="btn b-p" id="mfaStart">Start set-up</button></div>`;
}
function wireMfa(done) {
  $('#mfaStart').onclick = async () => {
    try {
      const out = await post('/auth/mfa/setup');
      let qr = '';
      if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(out.otpauth_url); q.make(); qr = `<img src="${q.createDataURL(5, 8)}" alt="QR code for your authenticator app" width="${q.getModuleCount() * 5 + 16}" style="display:block;margin:8px 0">`; }
      $('#mfaBody').innerHTML = `<ol class="sub" style="line-height:1.8"><li>Scan this code with the app${qr ? '' : ' (or enter the key)'}:</li></ol>${qr}
        <p class="sub">Can’t scan? Enter this key in the app: <span class="code" style="display:inline-block;padding:4px 8px">${esc(out.secret)}</span>${/Android|iPhone/.test(navigator.userAgent) ? ` or <a href="${esc(out.otpauth_url)}">open in your app</a>` : ''}</p>
        <form id="mfaF" style="display:grid;gap:12px;margin-top:12px;max-width:320px"><label class="f">2. Enter the 6-digit code it shows<input name="code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required autocomplete="one-time-code"></label>${errBox}<button class="btn b-o" type="submit">Turn on</button></form>`;
      onSubmit($('#mfaF'), async d => { const r = await post('/auth/mfa/enable', d); saveSession(r); App.me = null; App.mfaSetup = false; toast('Two-step sign-in is on.'); done(); });
    } catch (e) { toast(errText(e), true); }
  };
}
route(/^\/mfa-setup$/, async () => {
  authPage(mfaCard(true) + '<p class="sub" style="margin-top:18px"><button class="link" id="so">Sign out</button></p>');
  $('#so').onclick = () => signOut();
  wireMfa(() => go('#/home'));
});

// ---- profile ----
route(/^\/profile$/, async () => {
  const me = App.me;
  page(`<div class="head"><div><h1>My profile</h1><p class="sub">${esc(me.name)} · ${esc(me.email)} · ${esc(ROLE[me.role])}${me.team_id ? ' · team ' + esc(me.team_id) : ''}</p></div></div>
    <div class="cols"><form class="card" id="pw"><h2>Change password</h2><div class="form" style="margin-top:12px">
      <label class="f full">Current password<input name="current" type="password" required autocomplete="current-password"></label>
      <label class="f full">New password <small>at least 12 characters</small><input name="new" type="password" minlength="12" required autocomplete="new-password"></label>
      ${errBox}<div class="full"><button class="btn b-p" type="submit">Change password</button></div></div><p class="sub">This signs you out on your other devices.</p></form>
    <div class="stack"><div class="card">${me.mfa_enabled ? `<h2>Two-step sign-in is on</h2><p class="sub">You enter a code from your authenticator app when you sign in.</p>
      ${App.org?.require_mfa ? '<p class="sub">Your company requires it.</p>' : `<form id="mfaOff" class="row" style="margin-top:12px"><label class="f" style="flex:1 1 160px">Code from your app<input name="code" inputmode="numeric" maxlength="6" required></label><button class="btn b-r" type="submit" style="align-self:flex-end">Turn off</button>${errBox}</form>`}` : mfaCard(false)}</div>
    <div class="card"><h2>Sign out everywhere</h2><p class="sub">Lost a phone or used a shared computer? This signs you out on every device, including this one.</p><button class="btn b-g" id="outAll" style="margin-top:10px">Sign out everywhere</button></div></div></div>`);
  onSubmit($('#pw'), async d => { const r = await post('/auth/password', d); saveSession(r); toast('Password changed.'); $('#pw').reset(); });
  onSubmit($('#mfaOff'), async d => { await post('/auth/mfa/disable', d); App.me = null; toast('Two-step sign-in is off.'); render(); });
  $('#mfaStart') && wireMfa(() => render());
  $('#outAll').onclick = async () => { try { await post('/auth/logout-all'); } catch (e) { /* already signed out */ } signOut('Signed out on every device.'); };
  await profileExtras();
});

// ---- reports ----
route(/^\/reports$/, async (_, q) => {
  const days = Number(q.days) || 90;
  const showLeads = !['ae'].includes(App.me.role) || true;
  const showDeals = !isInside();
  const [lr, dr] = await Promise.all([showLeads ? get('/leads/reports/summary?days=' + days).catch(() => null) : null, showDeals ? get('/crm/reports/deals').catch(() => null) : null]);
  const f = lr?.funnel || {};
  const reps = Object.entries(lr?.by_rep || {});
  const exportsAllowed = {
    leads: ['is_mgr', 'head'].includes(App.me.role) || App.perms.includes('leads.export'),
    deals: ['sales_mgr', 'head'].includes(App.me.role) || App.perms.includes('deals.export'),
    accounts: ['sales_mgr', 'head'].includes(App.me.role),
  };
  page(`<div class="head"><div><h1>Reports</h1><p class="sub">${App.me.role === 'is_rep' || App.me.role === 'ae' ? (App.perms.includes('reports.team') ? 'Your team’s numbers.' : 'Your own numbers.') : 'Numbers for everything your role can see.'}</p></div>
    <div class="row">${exportsAllowed.leads ? '<button class="btn b-g" data-dl="/leads/export.csv">Leads CSV</button>' : ''}${exportsAllowed.deals ? '<button class="btn b-g" data-dl="/crm/export/deals.csv">Deals CSV</button>' : ''}${exportsAllowed.accounts ? '<button class="btn b-g" data-dl="/crm/export/accounts.csv">Accounts CSV</button><button class="btn b-g" data-dl="/crm/export/contacts.csv">Contacts CSV</button>' : ''}<button class="btn b-g" id="prt">Print</button></div></div>
    <nav class="tabs" aria-label="Period">${[30, 90, 365].map(n => `<a href="#/reports?days=${n}"${n === days ? ' aria-current="page"' : ''}>Last ${n} days</a>`).join('')}</nav>
    ${lr ? `<div class="kpis"><div class="kpi"><span>New leads</span><b>${f.leads || 0}</b></div><div class="kpi"><span>Contacted</span><b>${f.contacted || 0}</b></div><div class="kpi"><span>Handed to Sales</span><b>${f.handed_off || 0}</b></div><div class="kpi"><span>Accepted by Sales</span><b>${f.accepted || 0}</b></div></div>` : ''}
    ${dr ? `<div class="kpis" style="margin-top:14px"><div class="kpi"><span>Open pipeline</span><b>${rupees(dr.open)}</b></div><div class="kpi"><span>Weighted forecast</span><b>${rupees(dr.weighted)}</b></div><div class="kpi"><span>Won</span><b>${rupees(dr.won)}</b></div></div>` : ''}
    <div class="cols" style="margin-top:18px">
    ${lr ? `<div class="card"><h2>Funnel, lead to accepted</h2><div style="margin-top:14px">${bars([['Leads', f.leads || 0], ['Contacted', f.contacted || 0], ['Qualified', f.qualified || 0], ['Handed off', f.handed_off || 0], ['Accepted', f.accepted || 0]], '#4f46e5')}</div></div>
    <div class="card"><h2>Why Sales sent leads back</h2><div style="margin-top:14px">${bars(Object.entries(lr.send_back_reasons || {}).map(([k, v]) => [nice(k), v]).sort((a, b) => b[1] - a[1]), '#b91c1c')}</div></div>
    <div class="card"><h2>Leads by source</h2><div style="margin-top:14px">${bars(Object.entries(lr.by_source || {}).map(([k, v]) => [nice(k), v]).sort((a, b) => b[1] - a[1]), '#7c3aed')}</div></div>
    ${reps.length ? `<div class="card" style="grid-column:1/-1"><h2>By Inside Sales rep</h2><div class="tbl" style="margin-top:8px"><table><thead><tr><th scope="col">Rep</th><th scope="col" class="n">Leads</th><th scope="col" class="n">Calls</th><th scope="col" class="n">Accepted</th><th scope="col" class="n">Sent back</th></tr></thead><tbody>
      ${reps.map(([id, r]) => `<tr><td>${esc(name(id))}</td><td class="n">${r.leads}</td><td class="n">${r.calls}</td><td class="n">${r.accepted}</td><td class="n">${r.sent_back}</td></tr>`).join('')}</tbody></table></div></div>` : ''}` : ''}
    ${dr ? `<div class="card"><h2>Pipeline by stage</h2><div style="margin-top:14px">${bars(['opportunity', 'proposal', 'negotiation', 'won', 'lost'].map(s => [nice(s), dr.by_stage?.[s]?.amount || 0]), '#ea580c', rupees)}</div></div>
    <div class="card"><h2>Won by month</h2><div style="margin-top:14px">${bars(Object.entries(dr.won_by_month || {}).sort().map(([m, v]) => [new Date(m + '-01').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }), v.amount]), '#16a34a', rupees)}</div></div>
    <div class="card"><h2>Why deals were lost</h2><div style="margin-top:14px">${bars(Object.entries(dr.loss_reasons || {}).sort((a, b) => b[1] - a[1]), '#64748b')}</div></div>` : ''}
    </div>`);
  $$('[data-dl]').forEach(b => b.onclick = () => download(b.dataset.dl, 'export.csv'));
  $('#prt').onclick = () => print();
});

// ---- admin ----
const ADMIN_TABS = [['users', 'People'], ['company', 'Company'], ['fields', 'Custom fields'], ['dropdowns', 'Dropdowns'], ['sessions', 'Sessions'], ['activity', 'Activity log'], ['keys', 'API keys'], ['hooks', 'Webhooks'], ['audit', 'Audit log']];
function adminPage(tab, html) {
  page(`<div class="head"><div><h1>Admin</h1><p class="sub">${esc(App.org.name)}</p></div></div>
    <nav class="tabs" aria-label="Admin sections">${ADMIN_TABS.map(([k, t]) => `<a href="#/admin/${k}"${k === tab ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>${html}`);
}
route(/^\/admin$/, async () => go('#/admin/users'));

const GRANTS = [['reports.team', 'See team reports'], ['leads.export', 'Download leads'], ['deals.export', 'Download deals'], ['leads.reassign', 'Reassign leads'], ['accounts.reassign', 'Reassign accounts and deals'], ['sequences.manage', 'Create sequences']];
route(/^\/admin\/users$/, async () => {
  if (!isAdmin()) { go('#/home'); return; }
  const [{ users }, o] = await Promise.all([get('/auth/users'), get('/auth/org')]);
  adminPage('users', `<div class="head"><p class="sub" style="margin:0">${o.seats_used} of ${o.org.seats} seats in use.</p><button class="btn b-o" id="inv">+ Invite someone</button></div>
    <div class="card"><div class="tbl"><table><thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Team</th><th scope="col">Sign-in</th><th scope="col"><span class="muted">Actions</span></th></tr></thead><tbody>
    ${users.map(u => `<tr><td><b>${esc(u.name)}</b><br><span class="muted">${esc(u.email)}</span></td><td>${esc(ROLE[u.role])}${(u.grants || []).length ? `<br><span class="muted">+ ${u.grants.map(g => esc(GRANTS.find(x => x[0] === g.perm)?.[1] || g.perm)).join(', ')}</span>` : ''}</td>
      <td>${esc(u.team_id || '—')}</td><td>${!u.active ? chip('do_not_call').replace(/>[^<]+</, '>Deactivated<') : u.failed_sign_ins >= 5 ? chip('rehunt').replace(/>[^<]+</, '>Locked<') : u.mfa_enabled ? '<span class="chip c-green">Two-step on</span>' : '<span class="chip">Password only</span>'}</td>
      <td><button class="btn b-g sm" data-edit="${u.id}">Manage</button></td></tr>`).join('')}</tbody></table></div></div>`);
  $('#inv').onclick = () => {
    modal(`<h2 id="mt" style="font-size:22px">Invite someone</h2><p class="sub">They get an email with a link to choose their password.</p><form id="if" class="form" style="margin-top:16px">
      <label class="f">Name<input name="name" required></label><label class="f">Work email<input name="email" type="email" required></label>
      <label class="f">Role<select name="role">${options(Object.entries(ROLE))}</select></label><label class="f">Team <small>e.g. inside-west, sales-west</small><input name="team_id"></label>
      ${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Send invite</button></div></form>`);
    onSubmit($('#if'), async d => { await post('/auth/users', d); closeModal(); toast('Invite sent to ' + d.email + '.'); render(); });
  };
  $$('[data-edit]').forEach(b => b.onclick = () => {
    const u = users.find(x => x.id === b.dataset.edit);
    const has = p => (u.grants || []).find(g => g.perm === p);
    modal(`<h2 id="mt" style="font-size:22px">${esc(u.name)}</h2><p class="sub">${esc(u.email)}</p>
      <form id="uf" class="form" style="margin-top:16px"><label class="f">Role<select name="role">${options(Object.entries(ROLE), u.role)}</select></label><label class="f">Team<input name="team_id" value="${esc(u.team_id)}"></label>
      <label class="f">Mobile <small>for sign-in by SMS code</small><input name="phone" inputmode="tel" value="${esc(u.phone || '')}" placeholder="98200 12345"></label>
      <fieldset class="full" style="border:0;padding:0;margin:0"><legend style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:8px">Extra access on top of the role</legend><div class="row">
      ${GRANTS.map(([p, t]) => `<label class="chk"><input type="checkbox" name="g_${p}"${has(p) ? ' checked' : ''}>${t}</label>`).join('')}</div></fieldset>
      <label class="f">Extra access ends on <small>optional</small><input type="date" name="until" value="${(u.grants || [])[0]?.expires_at?.slice(0, 10) || ''}"></label>
      ${errBox}<div class="row full" style="justify-content:flex-end"><button type="submit" class="btn b-p">Save</button></div></form>
      <div class="row" style="margin-top:16px;border-top:1px solid #e7e9ee;padding-top:16px">
      ${u.failed_sign_ins >= 5 ? '<button class="btn b-g sm" data-act="unlock">Unlock</button>' : ''}<button class="btn b-g sm" data-act="sign-out">Sign out everywhere</button>
      ${u.mfa_enabled ? '<button class="btn b-g sm" data-act="mfa/reset">Reset two-step sign-in</button>' : ''}
      ${u.id !== App.me.id ? `<button class="btn ${u.active ? 'b-r' : 'b-p'} sm" data-active="${!u.active}">${u.active ? 'Deactivate' : 'Reactivate'}</button>` : ''}</div>`);
    onSubmit($('#uf'), async d => {
      await patch('/auth/users/' + u.id, { role: d.role, team_id: d.team_id, phone: d.phone });
      const exp = d.until ? new Date(d.until + 'T23:59:59+05:30').toISOString() : null;
      await put(`/auth/users/${u.id}/grants`, { grants: GRANTS.filter(([p]) => d['g_' + p]).map(([p]) => ({ perm: p, expires_at: exp })) });
      closeModal(); toast('Saved. It applies within a minute.'); render();
    });
    $$('[data-act]').forEach(x => x.onclick = async () => { try { await post(`/auth/users/${u.id}/${x.dataset.act}`); closeModal(); toast('Done.'); render(); } catch (e) { toast(errText(e), true); } });
    $('[data-active]') && ($('[data-active]').onclick = async () => {
      try { await patch('/auth/users/' + u.id, { active: $('[data-active]').dataset.active === 'true' }); closeModal(); toast('Saved. Their access changes at once.'); render(); } catch (e) { toast(errText(e), true); }
    });
  });
});

route(/^\/admin\/company$/, async () => {
  if (!isAdmin()) { go('#/home'); return; }
  const [o, s] = await Promise.all([get('/auth/org'), get('/crm/settings/seller')]);
  const states = Object.entries(s.states).sort((a, b) => a[1].localeCompare(b[1]));
  adminPage('company', `<div class="cols"><form class="card" id="of"><h2>Company</h2><div class="form" style="margin-top:12px">
    <label class="f full">Company name<input name="name" value="${esc(o.org.name)}" required></label>
    <label class="chk full"><input type="checkbox" name="require_mfa"${o.org.require_mfa ? ' checked' : ''}>Everyone must use two-step sign-in</label>
    <fieldset class="full" style="border:0;padding:0;margin:0"><legend style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:8px">People can sign in with</legend><div class="row">
      ${[['password', 'Email and password'], ['google', 'Google'], ['phone', 'Mobile number and SMS code']].map(([k, t]) => `<label class="chk"><input type="checkbox" name="m_${k}"${(o.org.sign_in_methods || ['password', 'google', 'phone']).includes(k) ? ' checked' : ''}>${t}</label>`).join('')}</div>
      <p class="sub" style="margin:6px 0 0">Admins can always use their password, so nobody gets locked out.</p></fieldset>
    <p class="sub full" style="margin:0">Plan: ${esc(nice(o.org.plan))} · ${o.seats_used} of ${o.org.seats} seats used. To add seats, contact us.</p>
    ${errBox}<div class="full"><button class="btn b-p" type="submit">Save</button></div></div></form>
    <form class="card" id="sf"><h2>Details printed on quotes</h2><p class="sub">Your legal name, GST state and GSTIN. GST is CGST + SGST when the buyer is in the same state, IGST otherwise.</p><div class="form" style="margin-top:12px">
    <label class="f full">Legal name<input name="name" value="${esc(s.seller?.name || '')}" required></label>
    <label class="f">GST state<select name="state" required><option value="">Choose</option>${states.map(([c, n]) => `<option value="${c}"${c === s.seller?.state ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label class="f">GSTIN<input name="gstin" value="${esc(s.seller?.gstin || '')}" placeholder="27AAAAA0000A1Z5"></label>
    <label class="f full">Address<textarea name="address" rows="2">${esc(s.seller?.address || '')}</textarea></label>
    ${errBox}<div class="full"><button class="btn b-p" type="submit">Save</button></div></div></form></div>`);
  onSubmit($('#of'), async d => { await patch('/auth/org', { name: d.name, require_mfa: d.require_mfa, sign_in_methods: ['password', 'google', 'phone'].filter(k => d['m_' + k]) }); App.me = null; toast(d.require_mfa ? 'Saved. People without two-step sign-in set it up next time they sign in.' : 'Saved.'); render(); });
  onSubmit($('#sf'), async d => { await put('/crm/settings/seller', d); toast('Quote details saved.'); });
});

route(/^\/admin\/keys$/, async () => {
  if (!isAdmin()) { go('#/home'); return; }
  const { api_keys } = await get('/auth/api-keys');
  adminPage('keys', `<div class="head"><p class="sub" style="margin:0;max-width:640px">API keys let your website forms and other tools use Pipeline. Each key acts with the role you choose. Send it as <span class="code" style="display:inline;padding:2px 6px">Authorization: Bearer pk_live_…</span></p><button class="btn b-o" id="nk">+ New key</button></div>
    <div class="card">${api_keys.length ? `<div class="tbl"><table><thead><tr><th scope="col">Name</th><th scope="col">Key</th><th scope="col">Acts as</th><th scope="col">Last used</th><th scope="col"><span class="muted">Actions</span></th></tr></thead><tbody>
    ${api_keys.map(k => `<tr><td><b>${esc(k.name)}</b><br><span class="muted">by ${esc(name(k.created_by))}, ${day(k.created_at)}</span></td><td><span class="code" style="padding:3px 8px">${esc(k.prefix)}…</span></td><td>${esc(ROLE[k.role])}${k.team_id ? ' · ' + esc(k.team_id) : ''}</td><td>${k.last_used ? when(k.last_used) : 'Never'}</td>
      <td>${k.revoked ? '<span class="chip c-red">Revoked</span>' : `<button class="btn b-r sm" data-rv="${k.id}">Revoke</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No API keys yet.</p>'}</div>`);
  $('#nk').onclick = () => {
    modal(`<h2 id="mt" style="font-size:22px">New API key</h2><form id="kf" class="form" style="margin-top:16px"><label class="f full">What is it for?<input name="name" required placeholder="Website contact form"></label>
      <label class="f">Acts as<select name="role">${options(Object.entries(ROLE).filter(([r]) => r !== 'admin'), 'is_rep')}</select></label><label class="f">Team<input name="team_id" placeholder="inside-west"></label>
      <p class="sub full" style="margin:0">Leads created with this key are owned by the key. A manager can reassign them.</p>
      ${errBox}<div class="row full" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Create key</button></div></form>`);
    onSubmit($('#kf'), async d => {
      const out = await post('/auth/api-keys', d);
      $('#modal .modal').innerHTML = `<h2 id="mt">Copy your key now</h2><p class="sub">For security it won’t be shown again. Store it in your website’s server settings, never in web page code.</p>
        <p class="code" style="margin-top:12px">${esc(out.key)}</p><div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn b-g" id="cp">Copy</button><button class="btn b-p" data-close>Done</button></div>`;
      $('#cp').onclick = () => navigator.clipboard?.writeText(out.key).then(() => toast('Copied.'));
      $('#modal [data-close]').addEventListener('click', () => render());
    });
  };
  $$('[data-rv]').forEach(b => b.onclick = async () => { if (!confirm('Revoke this key? Tools using it stop working within a minute.')) return; try { await del('/auth/api-keys/' + b.dataset.rv); toast('Key revoked.'); render(); } catch (e) { toast(errText(e), true); } });
});

route(/^\/admin\/hooks$/, async () => {
  if (!isAdmin()) { go('#/home'); return; }
  const { webhooks, event_types } = await get('/auth/webhooks');
  adminPage('hooks', `<div class="head"><p class="sub" style="margin:0;max-width:640px">Webhooks send events to another tool’s URL as they happen, for example “deal won” to your billing system. Each request is signed so the receiver can check it came from Pipeline.</p><button class="btn b-o" id="nh">+ New webhook</button></div>
    <div class="stack">${webhooks.length ? webhooks.map(h => `<div class="card"><div class="head" style="margin:0"><div><h3 style="word-break:break-all">${esc(h.url)}</h3><p class="sub">${h.events.includes('*') ? 'All events' : h.events.map(esc).join(', ')}</p></div>
      <div class="row"><button class="btn b-g sm" data-test="${h.id}">Send test</button><button class="btn b-g sm" data-log="${h.id}">Recent deliveries</button><button class="btn b-r sm" data-del="${h.id}">Delete</button></div></div><div id="log-${h.id}"></div></div>`).join('') : '<div class="card empty">No webhooks yet.</div>'}</div>`);
  $('#nh').onclick = () => {
    modal(`<h2 id="mt" style="font-size:22px">New webhook</h2><form id="hf" style="display:grid;gap:14px;margin-top:16px"><label class="f">URL <small>must start with https://</small><input name="url" type="url" required placeholder="https://example.com/hooks/pipeline"></label>
      <fieldset style="border:0;padding:0;margin:0"><legend style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:8px">Events</legend><div class="row">${event_types.map(t => `<label class="chk"><input type="checkbox" name="e_${t}" checked>${esc(t)}</label>`).join('')}</div></fieldset>
      ${errBox}<div class="row" style="justify-content:flex-end"><button type="button" class="btn b-g" data-close>Cancel</button><button type="submit" class="btn b-o">Create</button></div></form>`);
    onSubmit($('#hf'), async d => {
      const ev = event_types.filter(t => d['e_' + t]);
      const out = await post('/auth/webhooks', { url: d.url, events: ev.length === event_types.length ? ['*'] : ev });
      $('#modal .modal').innerHTML = `<h2 id="mt">Signing secret</h2><p class="sub">Give this to the receiving tool. It’s shown only once. Each request has a header <b>X-Pipeline-Signature: t=&lt;time&gt;,v1=&lt;HMAC-SHA256 of "time.body"&gt;</b>.</p>
        <p class="code" style="margin-top:12px">${esc(out.secret)}</p><div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn b-p" data-close>Done</button></div>`;
      $('#modal [data-close]').addEventListener('click', () => render());
    });
  };
  $$('[data-test]').forEach(b => b.onclick = async () => { try { await post(`/auth/webhooks/${b.dataset.test}/test`); toast('Test event queued. Check deliveries in a few seconds.'); } catch (e) { toast(errText(e), true); } });
  $$('[data-del]').forEach(b => b.onclick = async () => { if (!confirm('Delete this webhook?')) return; try { await del('/auth/webhooks/' + b.dataset.del); toast('Deleted.'); render(); } catch (e) { toast(errText(e), true); } });
  $$('[data-log]').forEach(b => b.onclick = async () => {
    const { deliveries } = await get(`/auth/webhooks/${b.dataset.log}/deliveries`);
    $('#log-' + b.dataset.log).innerHTML = deliveries.length ? `<div class="tbl" style="margin-top:12px"><table><thead><tr><th scope="col">Event</th><th scope="col">When</th><th scope="col">Result</th></tr></thead><tbody>${deliveries.slice(0, 20).map(x => `<tr><td>${esc(x.type)}</td><td>${when(x.created_at)}</td>
      <td>${x.delivered_at ? '<span class="chip c-green">Delivered</span>' : x.failed ? `<span class="chip c-red">Failed</span> ${esc(x.last_error)}` : `<span class="chip c-amber">Retrying</span> ${esc(x.last_error || '')} · attempt ${x.attempts}`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No deliveries yet.</p>';
  });
});

route(/^\/admin\/audit$/, async () => {
  if (!isAdmin()) { go('#/home'); return; }
  const { entries } = await get('/auth/audit?limit=300');
  adminPage('audit', `<div class="card"><p class="sub" style="margin:0 0 8px">The last 300 sign-ins, permission changes, imports, exports and deletions.</p>${entries.length ? `<div class="tbl"><table><thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">Details</th></tr></thead><tbody>
    ${entries.map(a => `<tr><td>${when(a.at)}</td><td>${esc(name(a.actor_id))}</td><td>${esc(nice(a.action.replace('.', ': ')))}</td><td>${esc(a.target === a.actor_id ? '' : name(a.target) !== 'Someone' ? name(a.target) : '')} ${esc(a.detail)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nothing yet.</p>'}</div>`);
});
