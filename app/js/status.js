// Pipeline web app: status and speed. Shows whether each part of Pipeline is
// up, how fast it answers for your company, and whether slowness is coming
// from our servers or your internet connection.
'use strict';

const SPEED = { good: 300, ok: 1000 }; // p95 thresholds in ms
const speedClass = ms => ms === 0 ? '' : ms <= SPEED.good ? 'c-green' : ms <= SPEED.ok ? 'c-amber' : 'c-red';
const speedWord = ms => ms === 0 ? 'No data yet' : ms <= SPEED.good ? 'Fast' : ms <= SPEED.ok ? 'OK' : 'Slow';
const ms = v => (v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms');

// lineChart draws p50 and p95 per minute; gaps where there were no requests.
function lineChart(points, label) {
  const W = Math.round(Math.min(1000, Math.max(330, window.innerWidth - (window.innerWidth > 860 ? 320 : 70)))), H = 230, L = 56, R = 10, T = 12, B = 26;
  const max = Math.max(100, ...points.map(p => p.p95_ms)) * 1.15;
  const x = i => L + (W - L - R) * i / Math.max(1, points.length - 1);
  const y = v => T + (H - T - B) * (1 - v / max);
  const path = key => {
    let d = '', on = false;
    points.forEach((p, i) => {
      if (!p.requests) { on = false; return; }
      d += (on ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[key]).toFixed(1) + ' '; on = true;
    });
    return d;
  };
  const ticks = [0, max / 3, 2 * max / 3].map(v => Math.round(v / 10) * 10);
  const dots = key => points.map((p, i) => p.requests ? `<circle cx="${x(i).toFixed(1)}" cy="${y(p[key]).toFixed(1)}" r="2.2"/>` : '').join('');
  const t0 = new Date(points[0].start), t1 = new Date(points[points.length - 1].start);
  const hm = d => d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" style="width:100%;height:auto;display:block">
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e7e9ee"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#526070">${ms(v)}</text>`).join('')}
    <line x1="${L}" x2="${W - R}" y1="${y(SPEED.good)}" y2="${y(SPEED.good)}" stroke="#16a34a" stroke-dasharray="4 4" opacity="${SPEED.good < max ? 1 : 0}"/>
    <path d="${path('p95_ms')}" fill="none" stroke="#ea580c" stroke-width="2.2"/><g fill="#ea580c">${dots('p95_ms')}</g>
    <path d="${path('p50_ms')}" fill="none" stroke="#4f46e5" stroke-width="2.2"/><g fill="#4f46e5">${dots('p50_ms')}</g>
    <text x="${L}" y="${H - 6}" font-size="12" fill="#526070">${hm(t0)}</text><text x="${W - R}" y="${H - 6}" font-size="12" fill="#526070" text-anchor="end">${hm(t1)}</text>
  </svg>`;
}

// connectionTest times 6 tiny requests from this browser. Server-Timing tells
// us how long our servers took, so the rest is the network.
async function connectionTest() {
  const runs = [];
  for (let i = 0; i < 6; i++) {
    const t0 = performance.now();
    const res = await fetch('/api/status/ping?n=' + i, { cache: 'no-store' });
    const total = performance.now() - t0;
    const m = /total;dur=([\d.]+)/.exec(res.headers.get('Server-Timing') || '');
    if (i > 0) runs.push({ total, server: m ? Number(m[1]) : 0 }); // the first opens the connection
  }
  const med = a => a.sort((p, q) => p - q)[Math.floor(a.length / 2)];
  const total = med(runs.map(r => r.total)), server = med(runs.map(r => r.server));
  return { total, server, network: Math.max(0, total - server) };
}

function connVerdict(c) {
  if (c.network <= 150) return ['c-green', 'Your connection is fast', 'Round trips to Pipeline are quick. If a screen still feels slow, your company’s numbers on this page show our side.'];
  if (c.network <= 400) return ['c-amber', 'Your connection is OK', 'Pages load fine, with a short wait. On mobile data, Wi-Fi is usually faster.'];
  return ['c-red', 'Your connection is slow', 'Most of the wait is your internet, not Pipeline. Try another network, or check whether a VPN or office firewall is slowing traffic.'];
}

let statusTimer = null;
window.addEventListener('hashchange', () => { clearInterval(statusTimer); statusTimer = null; });

route(/^\/status$/, async () => {
  const [pub, mine] = await Promise.all([get('/status').catch(() => null), get('/status/me')]);
  const r = mine.report, all = r.areas.all || {};
  const names = { auth: 'Sign-in and settings', leads: 'Leads and Inside Sales', crm: 'Accounts, deals and quotes' };
  const overall = pub ? { operational: ['a-green', 'All systems are working'], degraded: ['a-amber', 'Some parts are slow or failing'], down: ['a-red', 'Pipeline is down'] }[pub.status] : ['a-amber', 'Couldn’t reach the status check'];
  const hourBars = r.hours.map(h => [new Date(h.start).toLocaleTimeString('en-IN', { hour: '2-digit' }), h.p95_ms]);
  page(`<div class="head"><div><h1>Status and speed</h1><p class="sub">Is Pipeline working, and how fast is it for ${esc(App.org?.name || 'your company')}? Updates every 30 seconds.</p></div>
    <button class="btn b-g" id="refresh">Refresh now</button></div>
    <div class="alert ${overall[0]}" role="status" style="display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center"><b style="font-size:16px">${overall[1]}</b>
      ${pub ? pub.services.map(s => `<span>${s.ok ? '●' : '○'} ${esc(s.name)}: ${s.ok ? 'up' : '<b>not answering</b>'}${s.ok ? ` <span class="muted">(${ms(s.check_ms)})</span>` : ''}</span>`).join('') : ''}</div>

    <div class="cols" style="margin-top:16px">
      <div class="card"><h2>Test your connection</h2><p class="sub">Times six small requests from this device to Pipeline and splits the time into your internet and our servers.</p>
        <div id="conn" style="margin-top:14px"><p class="muted">Testing…</p></div><button class="btn b-g sm" id="retest" style="margin-top:12px">Test again</button></div>
      <div class="card"><h2>Your company, last 60 minutes</h2><p class="sub">Time our servers took to answer your team’s requests.</p>
        <div class="kpis" style="margin-top:14px;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))">
          <div class="kpi"><span>Typical (p50)</span><b>${all.requests ? ms(all.p50_ms) : '—'}</b></div>
          <div class="kpi"><span>Slowest 5% (p95)</span><b>${all.requests ? ms(all.p95_ms) : '—'}</b> <span class="chip ${speedClass(all.requests ? all.p95_ms : 0)}">${speedWord(all.requests ? all.p95_ms : 0)}</span></div>
          <div class="kpi"><span>Requests</span><b>${(all.requests || 0).toLocaleString('en-IN')}</b></div>
          <div class="kpi"><span>Errors</span><b>${all.requests ? all.error_rate + '%' : '—'}</b></div></div></div>
    </div>

    <div class="card" style="margin-top:16px"><div class="head" style="margin-bottom:6px"><div><h2>Response time per minute</h2><p class="sub"><span style="color:#4f46e5;font-weight:700">● Typical (p50)</span> · <span style="color:#ea580c;font-weight:700">● Slowest 5% (p95)</span> · <span style="color:#16a34a;font-weight:700">- - ${SPEED.good} ms target</span></p></div></div>
      ${r.minutes.some(p => p.requests) ? lineChart(r.minutes, `Response time for the last 60 minutes. Typical ${ms(all.p50_ms || 0)}, slowest 5% ${ms(all.p95_ms || 0)}.`) : '<p class="empty">No requests from your company in the last hour.</p>'}</div>

    <div class="cols" style="margin-top:16px">
      <div class="card"><h2>By part of Pipeline</h2><div class="tbl" style="margin-top:8px"><table><thead><tr><th scope="col">Part</th><th scope="col" class="n">Requests</th><th scope="col" class="n">p50</th><th scope="col" class="n">p95</th><th scope="col" class="n">p99</th><th scope="col" class="n">Errors</th></tr></thead><tbody>
        ${['auth', 'leads', 'crm'].map(a => { const s = r.areas[a]; return s && s.requests ? `<tr><td>${names[a]}</td><td class="n">${s.requests.toLocaleString('en-IN')}</td><td class="n">${ms(s.p50_ms)}</td><td class="n"><span class="chip ${speedClass(s.p95_ms)}">${ms(s.p95_ms)}</span></td><td class="n">${ms(s.p99_ms)}</td><td class="n">${s.error_rate}%</td></tr>`
          : `<tr><td>${names[a]}</td><td class="n" colspan="5"><span class="muted">no requests this hour</span></td></tr>`; }).join('')}</tbody></table></div></div>
      <div class="card"><h2>Slowest 5% (p95), last 24 hours</h2><p class="sub">${r.last_24_hours.requests.toLocaleString('en-IN')} requests · p95 ${r.last_24_hours.requests ? ms(r.last_24_hours.p95_ms) : '—'} · errors ${r.last_24_hours.error_rate}%</p>
        <div style="margin-top:12px">${hourBars.some(([, v]) => v) ? bars(hourBars.filter(([, v]) => v).slice(-12), '#ea580c', ms) : '<p class="empty">No requests in the last 24 hours.</p>'}</div></div>
    </div>

    <details class="card" style="margin-top:16px"><summary style="cursor:pointer;font-weight:700;color:#0f172a">What these numbers mean</summary>
      <ul class="sub" style="line-height:1.8;margin-top:10px">
        <li><b>Typical (p50)</b>: half of your requests were faster than this.</li>
        <li><b>Slowest 5% (p95)</b>: 95 of every 100 requests were faster than this. Under ${SPEED.good} ms feels instant; under ${ms(SPEED.ok)} is fine; above that, screens feel slow.</li>
        <li><b>Errors</b>: answers where our servers failed (5xx). Anything above 1% for more than a few minutes, tell your admin or us.</li>
        <li>We measure from when your request reaches our servers to when the answer leaves them. Your internet adds to it: the connection test shows how much.</li>
        <li>Developers can see the same timing on every API answer in the <code>Server-Timing</code> header (browser developer tools → Network → Timing).</li>
      </ul></details>`);

  const runConn = async () => {
    $('#conn').innerHTML = '<p class="muted">Testing…</p>';
    try {
      const c = await connectionTest(), v = connVerdict(c);
      $('#conn').innerHTML = `<div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="kpi"><span>Total</span><b>${ms(c.total)}</b></div><div class="kpi"><span>Your internet</span><b>${ms(c.network)}</b></div><div class="kpi"><span>Our servers</span><b>${ms(c.server)}</b></div></div>
        <p style="margin:12px 0 0"><span class="chip ${v[0]}">${v[1]}</span></p><p class="sub">${v[2]}</p>`;
    } catch (e) { $('#conn').innerHTML = '<div class="alert a-red">Couldn’t reach Pipeline from this device. Check your internet connection.</div>'; }
  };
  runConn();
  $('#retest').onclick = runConn;
  $('#refresh').onclick = () => render();
  clearInterval(statusTimer);
  statusTimer = setInterval(async () => {
    if (location.hash !== '#/status' || $('#modal').innerHTML || document.hidden) return;
    const y = window.scrollY; await render(); window.scrollTo(0, y);
  }, 30000);
});
