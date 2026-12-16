// Pipeline web app: shared helpers, sign-in state, navigation and layout.
'use strict';

const App = {
  token: null, me: null, org: null, perms: [], users: [], userMap: {},
  routes: [], // [regex, render(params)]
  cache: {},
};

// ---- small helpers ----
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROLE = { is_rep: 'Inside Sales rep', is_mgr: 'Inside Sales manager', ae: 'Account executive', sales_mgr: 'Sales manager', head: 'Head of Sales', admin: 'Admin' };
const isInside = () => ['is_rep', 'is_mgr'].includes(App.me?.role);
const isSales = () => ['ae', 'sales_mgr'].includes(App.me?.role);
const isHead = () => App.me?.role === 'head';
const isAdmin = () => App.me?.role === 'admin';
const isManager = () => ['is_mgr', 'sales_mgr', 'head'].includes(App.me?.role);
const name = id => App.userMap[id]?.name || (id === 'system' ? 'Pipeline' : id ? 'Someone' : '—');
const nice = s => String(s || '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

function rupees(v) {
  v = Number(v) || 0;
  if (Math.abs(v) >= 1e7) return '₹' + (v / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr';
  if (Math.abs(v) >= 1e5) return '₹' + (v / 1e5).toFixed(2).replace(/\.?0+$/, '') + ' L';
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
const inr = v => '₹' + (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
function when(t) {
  if (!t) return '—';
  const d = new Date(t), diff = d - Date.now(), h = Math.round(Math.abs(diff) / 36e5);
  if (Math.abs(diff) < 36e5) return diff < 0 ? 'just now' : 'within the hour';
  if (h < 24) return diff < 0 ? h + ' h ago' : 'in ' + h + ' h';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) +
    ', ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}
const day = t => t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const STAGE_CHIP = { new: '', researched: '', contacted: 'c-blue', qualified: 'c-green', sql: 'c-purple', converted: 'c-orange', nurture: 'c-amber',
  not_a_fit: '', rehunt: 'c-red', do_not_call: 'c-red', opportunity: 'c-blue', proposal: 'c-purple', negotiation: 'c-orange', won: 'c-green', lost: '' };
const STAGE_NAME = { sql: 'With Sales', converted: 'Accepted by Sales', do_not_call: 'Do not call', not_a_fit: 'Not a fit', rehunt: 'Re-hunt' };
const chip = s => `<span class="chip ${STAGE_CHIP[s] || ''}">${esc(STAGE_NAME[s] || nice(s))}</span>`;

// ---- API ----
class ApiError extends Error { constructor(status, body) { super(body.message || 'Something went wrong'); this.status = status; this.body = body; } }

async function api(method, path, body, opts = {}) {
  const headers = {};
  if (App.token) headers.Authorization = 'Bearer ' + App.token;
  let payload;
  if (body instanceof Blob || typeof body === 'string') { payload = body; headers['Content-Type'] = opts.type || 'text/csv'; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const res = await fetch('/api' + path, { method, headers, body: payload });
  if (opts.raw) {
    if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({})));
    return res;
  }
  const out = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (res.status === 401 && App.token && !path.startsWith('/auth/login')) { signOut('You were signed out. Sign in again.'); throw new ApiError(401, out); }
  if (res.status === 403 && out.error === 'mfa_setup_required') { location.hash = '#/mfa-setup'; throw new ApiError(403, out); }
  if (!res.ok) throw new ApiError(res.status, out);
  return out;
}
const get = p => api('GET', p);
const post = (p, b) => api('POST', p, b ?? {});
const patch = (p, b) => api('PATCH', p, b);
const put = (p, b) => api('PUT', p, b);
const del = p => api('DELETE', p);

function errText(e) {
  if (!(e instanceof ApiError)) return 'Something went wrong. Check your connection and try again.';
  let m = e.message;
  const d = e.body.details;
  if (d?.problems) m += ': ' + d.problems.join('; ');
  if (d?.missing) m += ': needs ' + d.missing.join(', ');
  return m;
}

async function download(path, fallbackName) {
  try {
    const res = await api('GET', path, undefined, { raw: true });
    const blob = await res.blob();
    const m = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = m ? m[1] : fallbackName;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Download started.');
  } catch (e) { toast(errText(e), true); }
}

// ---- session ----
function saveSession(out) {
  App.token = out.token;
  try { localStorage.setItem('pipeline.token', out.token); } catch (e) { /* private mode */ }
}
function signOut(msg) {
  App.token = null; App.me = null;
  try { localStorage.removeItem('pipeline.token'); } catch (e) { /* ignore */ }
  location.hash = '#/login';
  if (msg) setTimeout(() => toast(msg), 50);
}
async function loadMe() {
  const out = await get('/auth/me');
  App.me = out.user; App.org = out.org; App.perms = out.perms || [];
  App.mfaSetup = out.mfa_setup_required;
  if (!App.mfaSetup) {
    const us = await get('/auth/users').catch(() => ({ users: [] }));
    App.users = us.users || []; App.userMap = Object.fromEntries(App.users.map(u => [u.id, u]));
    App.userMap[App.me.id] = App.me;
  }
}

// ---- toast and modal ----
function toast(msg, err) {
  $('#toast').innerHTML = `<div class="toast${err ? ' err' : ''}" role="${err ? 'alert' : 'status'}">${esc(msg)}</div>`;
  clearTimeout(toast.t); toast.t = setTimeout(() => $('#toast').innerHTML = '', err ? 6000 : 3500);
}
let lastFocus = null;
function modal(html, onReady) {
  lastFocus = document.activeElement;
  $('#modal').innerHTML = `<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">${html}</div></div>`;
  const f = $('#modal input:not([type=hidden]),#modal select,#modal textarea,#modal button'); f && f.focus();
  onReady && onReady($('#modal .modal'));
}
function closeModal() { $('#modal').innerHTML = ''; lastFocus && lastFocus.focus && lastFocus.focus(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal').innerHTML) closeModal(); });
document.addEventListener('click', e => { if (e.target.matches('[data-close], .modal-bg')) closeModal(); });

// formData turns a form into an object; checkboxes become booleans.
function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'number') o[el.name] = el.value === '' ? undefined : Number(el.value);
    else o[el.name] = el.value.trim();
  }
  return o;
}
// submit wires a form: disables the button while saving and shows errors inline.
function onSubmit(form, fn) {
  if (!form) return;
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const btn = form.querySelector('button[type=submit],button:not([type])');
    const box = form.querySelector('.err-box');
    if (box) box.innerHTML = '';
    if (btn) btn.disabled = true;
    try { await fn(formData(form), form); }
    catch (e) {
      if (box) box.innerHTML = `<div class="alert a-red" role="alert">${esc(errText(e))}</div>`; else toast(errText(e), true);
    } finally { if (btn && btn.isConnected) btn.disabled = false; }
  });
}
const errBox = '<div class="err-box full" aria-live="assertive"></div>';

// ---- routing and layout ----
function route(re, fn) { App.routes.push([re, fn]); }
const PUBLIC = ['login', 'signup', 'forgot', 'reset', 'sso'];

// ---- menu and top bar ----
const TEAM = () => isInside() ? 'i' : isSales() ? 's' : isAdmin() ? 'a' : 'h';
const TEAM_NAME = { i: 'Inside Sales', s: 'Sales', a: 'Admin', h: 'Head of Sales' };
const ICON = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
  building: '<rect x="4" y="3" width="12" height="18" rx="1"/><path d="M16 9h4v12h-4M8 7h4M8 11h4M8 15h4"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
};
const icon = (n, s = 18) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;
const initials = n => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

function navGroups() {
  const r = App.me.role, work = [['#/home', 'My day', 'home']];
  if (isInside() || isHead() || isAdmin()) work.push(['#/leads', r === 'is_rep' ? 'My leads' : 'Leads', 'users']);
  if (isSales() || isHead()) work.push(['#/inbox', 'SQL inbox', 'inbox', App.cache.inboxCount]);
  work.push(['#/accounts', 'Accounts', 'building']);
  if (!isInside()) work.push(['#/deals', 'Deals', 'briefcase']);
  if (isInside() || isHead() || isAdmin()) work.push(['#/sequences', 'Sequences', 'route']);
  const insight = [['#/reports', 'Reports', 'chart']];
  if (isAdmin() || isHead() || ['is_mgr', 'sales_mgr'].includes(r)) insight.push(['#/activity', 'Activity log', 'list']);
  const company = [];
  if (['is_mgr', 'sales_mgr', 'head', 'admin'].includes(r) || App.perms.includes('leads.reassign') || App.perms.includes('accounts.reassign')) company.push(['#/reassign', 'Reassign', 'swap']);
  if (isAdmin()) company.push(['#/admin', 'Admin', 'gear']);
  company.push(['#/status', 'Status and speed', 'pulse']);
  return [['Work', work], ['Insights', insight], ['Company', company]];
}
const curHash = () => '#/' + (location.hash.split('/')[1] || 'home').split('?')[0];

function nav() {
  const cur = curHash();
  return `<nav class="side" aria-label="Main">
    <a class="logo" href="#/home"><span class="mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M4 7h16M7 12h10M10 17h4"/></svg></span>Pipeline</a>
    <div class="team"><span class="dot" aria-hidden="true"></span>${esc(TEAM_NAME[TEAM()])} workspace</div>
    ${navGroups().map(([g, items]) => `<div class="grp">${g}</div>` + items.map(([h, t, ic, n]) =>
      `<a href="${h}"${cur === h ? ' aria-current="page"' : ''}>${icon(ic)}<span>${t}</span>${n ? `<b class="n">${n}</b>` : ''}</a>`).join('')).join('')}
    <div class="me"><a class="who" href="#/profile"${cur === '#/profile' ? ' aria-current="page"' : ''}><span class="av" aria-hidden="true">${esc(initials(App.me.name))}</span><span class="nm"><b>${esc(App.me.name)}</b><small>${esc(ROLE[App.me.role])}</small></span></a>
      <button class="out" id="signout">${icon('out', 16)}Sign out</button></div>
  </nav>`;
}

function topbar() {
  const cur = curHash();
  let label = 'My profile';
  for (const [, items] of navGroups()) for (const [h, t] of items) if (h === cur) label = t;
  const detail = /^#\/(leads|accounts|deals)\/[\w-]+/.test(location.hash);
  const canLeads = isInside() || isHead() || isAdmin();
  return `<header class="top">
    <nav class="crumbs" aria-label="Breadcrumb"><span>${esc(App.org?.name || TEAM_NAME[TEAM()])}</span><span aria-hidden="true">/</span>${detail ? `<a href="${cur}">${esc(label)}</a><span aria-hidden="true">/</span><b>Details</b>` : `<b>${esc(label)}</b>`}</nav>
    <form class="gsearch" id="gsearch" role="search">${icon('search', 16)}<input name="q" aria-label="${canLeads ? 'Search leads' : 'Search accounts'}" placeholder="${canLeads ? 'Search leads by name, company or email' : 'Search accounts by name or domain'}"><kbd>/</kbd></form>
    <a class="av" href="#/profile" aria-label="My profile">${esc(initials(App.me.name))}</a>
  </header>`;
}

function page(html) {
  $('#app').innerHTML = `<div class="shell" data-team="${TEAM()}">${nav()}<div class="col">${topbar()}<main class="main" id="main" tabindex="-1">${html}</main></div></div>`;
  $('#signout').onclick = async () => { try { await post('/auth/logout'); } catch (e) { /* already signed out */ } signOut('Signed out.'); };
  $('#gsearch').onsubmit = e => {
    e.preventDefault();
    const q = e.target.q.value.trim(), base = (isInside() || isHead() || isAdmin()) ? '#/leads' : '#/accounts';
    go(base + (q ? '?q=' + encodeURIComponent(q) : ''));
  };
}
function authPage(html) {
  $('#app').innerHTML = `<main class="auth" id="main"><div class="card"><div class="logo"><span class="mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M4 7h16M7 12h10M10 17h4"/></svg></span>Pipeline</div>${html}</div></main>`;
}

async function render() {
  const hash = location.hash || '#/home';
  const [path, query] = hash.slice(1).split('?');
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  const first = path.split('/')[1] || 'home';
  if (!App.token && !PUBLIC.includes(first)) { location.hash = '#/login'; return; }
  if (App.token && !App.me && !PUBLIC.includes(first)) {
    try { await loadMe(); } catch (e) { if (!(e instanceof ApiError && e.status === 401)) $('#app').innerHTML = `<p class="loading">${esc(errText(e))}</p>`; return; }
  }
  if (App.mfaSetup && first !== 'mfa-setup' && !PUBLIC.includes(first)) { location.hash = '#/mfa-setup'; return; }
  for (const [re, fn] of App.routes) {
    const m = path.match(re);
    if (m) {
      try { await fn(m.slice(1), params); }
      catch (e) { if (App.me) page(`<div class="alert a-red" role="alert">${esc(errText(e))}</div>`); else toast(errText(e), true); }
      const main = $('#main'); main && main.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/home';
}
const go = h => { if (location.hash === h) render(); else location.hash = h; };

window.addEventListener('hashchange', render);
window.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable && $('#gsearch')) { e.preventDefault(); $('#gsearch').q.focus(); }
});
window.addEventListener('DOMContentLoaded', () => {
  try { App.token = localStorage.getItem('pipeline.token'); } catch (e) { App.token = null; }
  render();
});

// bars draws a simple labelled bar list.
function bars(rows, color, fmt = v => v) {
  if (!rows.length) return '<p class="empty">Nothing here yet.</p>';
  const max = Math.max(1, ...rows.map(r => r[1]));
  return `<div class="bars">${rows.map(([l, v]) => `<div><span>${esc(l)}</span><span class="t" aria-hidden="true"><i style="width:${(v / max * 100).toFixed(1)}%;background:${color}"></i></span><b class="n">${esc(fmt(v))}</b></div>`).join('')}</div>`;
}
function options(list, sel) {
  return list.map(o => Array.isArray(o) ? o : [o, nice(o)]).map(([v, l]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`).join('');
}
