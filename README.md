# Pipeline CRM – website

The public website for Pipeline CRM, served by GitHub Pages.

| Page | File |
|---|---|
| Home | `index.html` |
| About | `about.html` |
| Developers | `developers.html` |
| API reference and hosting guide | `api.html` |
| Book a demo | `demo.html` |
| Try the full process (practice version) | `try.html` |

Plain HTML, no build step. Edit a page and push; GitHub Pages republishes in about a minute.

The demo form opens the visitor's email app addressed to the address in `data-to` on the form in `demo.html`.

## Live app (`app/`)

`app/` is the real Pipeline web app with the Admin, Inside Sales and Sales panels.
The real backend (identity, leads, crm and the gateway, written in Go) is compiled
to WebAssembly (`pipeline.wasm`) and runs inside the visitor's browser with sample
data, so nothing is sent to a server and reloading the page starts over.

Open https://sunilkumar-zoping.github.io/Zopping-Sales/app/ and pick a person on
the sign-in page (password `demo-password-123`).

It is built from the application code with `deploy/demo/build.sh out/app`.
