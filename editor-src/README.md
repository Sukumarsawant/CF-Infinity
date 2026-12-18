# Editor bundle

`src/vendor/codemirror.js` is [CodeMirror 6](https://codemirror.net/) (MIT) plus `codemirror.js` from this folder.
It is committed, so using or working on the extension needs no build step. Rebuild it only after changing this folder:

```bash
cd editor-src
npm install
npm run build
```
