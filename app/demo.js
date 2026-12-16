// Pipeline in-browser demo: runs the real backend (compiled to WebAssembly)
// inside this page and answers the app's /api requests with it.
'use strict';
(function () {
  try { localStorage.removeItem('pipeline.token'); } catch (e) { /* ignore */ }
  let ready, readyP = new Promise(r => { ready = r; });
  window.pipelineReady = () => ready();

  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : input.url;
    const u = new URL(url, location.href);
    const path = u.pathname.replace(/^.*?(\/api\/)/, '/api/');
    if (!/\/api\//.test(u.pathname) || u.origin !== location.origin) return realFetch(input, init);
    await readyP;
    const req = new Request(u.href, init);
    const buf = ['GET', 'HEAD'].includes(req.method) ? null : new Uint8Array(await req.arrayBuffer());
    const headers = {};
    req.headers.forEach((v, k) => { headers[k] = v; });
    const out = await window.pipelineFetch(req.method, path + u.search, headers, buf);
    return new Response([204, 304].includes(out.status) ? null : out.body, { status: out.status, headers: out.headers });
  };

  // Start the backend.
  const overlay = document.createElement('div');
  overlay.className = 'demo-boot';
  overlay.innerHTML = '<div><div class="demo-spin" aria-hidden="true"></div><b>Starting the Pipeline demo…</b><span>The whole app runs in your browser. This takes a few seconds the first time.</span></div>';
  document.addEventListener('DOMContentLoaded', () => document.body.append(overlay));
  readyP.then(() => overlay.remove());
  const go = new Go();
  const wasm = 'pipeline.wasm?v=' + (document.currentScript?.dataset.v || '1');
  (WebAssembly.instantiateStreaming ? WebAssembly.instantiateStreaming(fetch(wasm), go.importObject)
    : fetch(wasm).then(r => r.arrayBuffer()).then(b => WebAssembly.instantiate(b, go.importObject)))
    .then(r => go.run(r.instance))
    .catch(e => { overlay.innerHTML = '<div><b>The demo couldn’t start.</b><span>' + String(e).replace(/</g, '&lt;') + '</span></div>'; });

  // Demo banner and one-click sign-in as each role.
  const PEOPLE = [
    ['riya', 'Riya Menon', 'Inside Sales rep'], ['aman', 'Aman Verma', 'Inside Sales rep'], ['divya', 'Divya Rao', 'Inside Sales manager'],
    ['karan', 'Karan Mehta', 'Sales · Account executive'], ['sneha', 'Sneha Kulkarni', 'Sales manager'],
    ['neeraj', 'Neeraj Bhat', 'Head of Sales'], ['admin', 'Admin', 'Admin panel'],
  ];
  document.addEventListener('DOMContentLoaded', () => {
    const bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.innerHTML = '<b>Demo</b> · sample data, runs in your browser · nothing is sent anywhere · reloading starts over · <a href="../index.html">Back to the website</a>';
    document.body.prepend(bar);
    new MutationObserver(() => {
      const f = document.getElementById('lf');
      if (!f || document.getElementById('demoPick')) return;
      const box = document.createElement('div');
      box.id = 'demoPick';
      box.innerHTML = '<p class="sub" style="margin:18px 0 8px"><b>Try it as:</b> pick a person (password <code>demo-password-123</code>)</p><div class="demo-people">' +
        PEOPLE.map(([u, n, r]) => `<button type="button" class="btn b-g sm" data-u="${u}"><span>${n}</span><small>${r}</small></button>`).join('') + '</div>';
      f.after(box);
      box.querySelectorAll('[data-u]').forEach(b => b.onclick = () => {
        f.email.value = b.dataset.u + '@example.com'; f.password.value = 'demo-password-123';
        f.querySelector('button[type=submit]').click();
      });
    }).observe(document.body, { childList: true, subtree: true });
  });
})();
