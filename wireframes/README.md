# Wireframes

A gallery of wireframes, flows and prototypes: https://sunilkumar-zoping.github.io/Zopping-Sales/wireframes/

## Add a wireframe (on github.com, no tools needed)

1. Open the `wireframes` folder in this repository and choose **Add file → Upload files**. Drop in your `.html` file, for example `my-new-screen.html`, then press **Commit changes**.
2. Open `projects.json` and press the pencil (**Edit**). Copy one `{ … }` block, paste it at the top of the list, and change:
   - `title`, `summary` and `date`
   - `url`: your file name, e.g. `"my-new-screen.html"`
   - `kind`: the small label on the card, e.g. `"App · 5 Screens"`
   - `icon`: one emoji
   - `color`: one of `indigo`, `green`, `orange`, `pink`, `blue`, `teal`
   - `tags`: these become the filter buttons
   Put a comma between blocks. Then press **Commit changes**.
3. Wait about a minute and refresh the gallery. The newest card shows first.

## Lock a wireframe with a password

On your computer, with Python installed:

```
pip install cryptography
python3 tools/lock.py my-new-screen.html
```

It asks for a password and encrypts the page, so nobody can read it on GitHub or in the page source without that password. Upload the locked file, add `"locked": true` to its block in `projects.json`, and keep the `.unlocked` copy safely on your computer: it's the one you edit.

Only that page is locked. Pages it opens, such as the screens inside `pipeline-crm-ui/`, stay readable, so keep anything confidential in a private repository instead.
