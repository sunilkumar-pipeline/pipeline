#!/usr/bin/env python3
"""Lock a wireframe page with a password.

    python3 tools/lock.py my-page.html            (asks for the password)

The page is encrypted (AES-256-GCM, key from the password with PBKDF2-SHA256,
310,000 rounds), so its content can't be read from GitHub or the page source
without the password. The file is replaced by a small unlock screen; the
original is kept as my-page.html.unlocked, which is ignored by git: keep it
safe, it is the only copy you can edit.

Only the page itself is locked. Files it loads (images, other pages, the
screens inside pipeline-crm-ui/) are not, so lock those separately or keep
them in a private repository.

Needs: pip install cryptography
"""
import base64, getpass, html, json, os, re, sys

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes

ROUNDS = 310_000

TEMPLATE = r'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>__TITLE__ · locked</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f3f5fb;font-family:Inter,system-ui,sans-serif;color:#0f172a}
form{background:#fff;border:1px solid #e6e9f2;border-radius:18px;padding:32px;width:min(380px,92vw);box-shadow:0 14px 40px rgba(30,41,99,.08);text-align:center}
.ic{font-size:34px}h1{font-size:20px;margin:10px 0 4px}p{color:#64748b;font-size:14px;margin:0 0 18px}
input{width:100%;height:46px;border:1px solid #dfe3ec;border-radius:12px;padding:0 14px;font:inherit;box-sizing:border-box}
.row{display:flex;gap:10px;margin-top:14px}a,button{flex:1;height:44px;border-radius:12px;font:inherit;font-weight:600;display:grid;place-items:center;text-decoration:none}
a{border:1px solid #dfe3ec;color:#334155}button{border:0;background:#4f46e5;color:#fff;cursor:pointer}
.err{color:#b91c1c;font-size:14px;min-height:20px;margin-top:10px}
</style>
</head>
<body>
<form id="f">
  <div class="ic" aria-hidden="true">🔒</div>
  <h1>__TITLE__</h1>
  <p>This wireframe is locked. Enter the password to open it.</p>
  <label for="pw" style="position:absolute;left:-9999px">Password</label>
  <input id="pw" type="password" autocomplete="current-password" placeholder="Password" required autofocus>
  <div class="row"><a href="index.html">Back</a><button type="submit">Unlock</button></div>
  <div class="err" id="err" role="alert"></div>
</form>
<script>
const D=__DATA__;
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function open_(pw){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64(D.salt),iterations:D.rounds,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
  const out=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(D.iv)},key,b64(D.data));
  return new TextDecoder().decode(out);
}
async function show(pw,remember){
  const page=await open_(pw);
  try{ if(remember) sessionStorage.setItem('wf.pw.'+location.pathname,pw); }catch(e){}
  document.open();document.write(page);document.close();
}
document.getElementById('f').onsubmit=async e=>{
  e.preventDefault();const err=document.getElementById('err');err.textContent='Checking…';
  try{ await show(document.getElementById('pw').value,true); }catch(x){ err.textContent='That password is not right.'; }
};
try{ const s=sessionStorage.getItem('wf.pw.'+location.pathname); if(s) show(s,false).catch(()=>{}); }catch(e){}
</script>
</body>
</html>
'''


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    path = sys.argv[1]
    src = open(path, encoding='utf-8').read()
    if 'const D={"salt"' in src:
        sys.exit(f'{path} is already locked. Lock the .unlocked copy instead: rename it back first.')
    pw = os.environ.get('WIREFRAME_PASSWORD') or getpass.getpass('Password: ')
    if len(pw) < 8:
        sys.exit('Use a password of at least 8 characters.')
    if 'WIREFRAME_PASSWORD' not in os.environ and getpass.getpass('Same password again: ') != pw:
        sys.exit('The passwords did not match.')
    salt, iv = os.urandom(16), os.urandom(12)
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=ROUNDS).derive(pw.encode())
    data = AESGCM(key).encrypt(iv, src.encode('utf-8'), None)
    enc = lambda b: base64.b64encode(b).decode()
    title = re.search(r'<title>(.*?)</title>', src, re.S)
    title = html.escape(html.unescape(title.group(1).split('·')[0].strip()) if title else 'Wireframe')
    blob = json.dumps({'salt': enc(salt), 'iv': enc(iv), 'rounds': ROUNDS, 'data': enc(data)})
    os.replace(path, path + '.unlocked')
    open(path, 'w', encoding='utf-8').write(TEMPLATE.replace('__TITLE__', title).replace('__DATA__', blob))
    print(f'Locked {path}. Your editable copy is {path}.unlocked (not uploaded).')
    print('Set "locked": true for it in projects.json so the card shows the lock.')


if __name__ == '__main__':
    main()
