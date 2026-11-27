# cyph-appendix

The password-gated internal technical appendix to Cyph: an 18-chapter LaTeX document written from the code, shipped only as AES-256-GCM ciphertext (`payload.enc.json`) and drawn in the browser as one sheet of paper, the way the about page (dev.cyph.city/about) shows its whitepaper. Layer: Subsidiary/site.

## Talks to

Standalone: yes. No platform service, no logger, no shared gate: `gate.js` is this repo's own password gate, not the cyph-deck email gate. Shared things: the about page's look (black ground, the paper as one sheet with a drop shadow, Helvetica, the design system's paper tokens copied into `styles.css`) and the one OG card at `https://cyph.city/logo/og-image.png`.

| Service | Direction | Protocol | For what |
|---|---|---|---|
| cyph.city (`/logo/og-image.png`) | out | hardcoded `og:image` | link preview |
| GitHub Pages (`cypher-nyc.github.io/cyph-appendix`) | in | static hosting | serves the repo root from `main` |

Events published/subscribed: none.

## Stack

- The document: LaTeX (LuaLaTeX, TikZ, pgfplots) in `content/latex/`, built with `make` to `content/latex/appendix.pdf`.
- The page: static HTML, CSS, vanilla JS; pdf.js 4.10.38 vendored in `vendor/pdfjs/` (Apache-2.0) draws the PDF with its text layer and links. Node ESM for the build (`build/encrypt.mjs`, Web Crypto); Python `http.server` for local viewing.
- Port 4178 for `npm run serve`. No database, no store.
- Crypto: PBKDF2-SHA256, 250000 iterations, random salt, AES-256-GCM over the PDF's bytes; password from `APPENDIX_PASSWORD` or `--password`. Payload `v: 2`, `kind: "pdf"`.
- Deploy target: GitHub Pages, repo root, branch `main`.

## Layout

```
index.html           shell: the reader (contents rail + sheet) and the gate
gate.js              password gate, Web Crypto decrypt, localhost bypass (reads content/latex/appendix.pdf); KDF params mirror build/encrypt.mjs
reader.js            draws the PDF as one sheet: pages laid out at once, drawn as they near the screen, text layer, in-document links, contents rail from the PDF outline
styles.css           the about page's ground, sheet and type; pdf.js text-layer rules
vendor/pdfjs/        pdf.min.mjs + pdf.worker.min.mjs, unmodified (VERSION, LICENSE)
build/encrypt.mjs    content/latex/appendix.pdf -> payload.enc.json
content/             gitignored: latex/ (the document's source, figures, Makefile, BRIEF.md) and the old slides.html
payload.enc.json     the only content that ships
favicon.png
```

## Run / test / lint

```
make -C content/latex                              # build the PDF (figures first); make chapter C=09-matching for one chapter
npm run serve                                      # http://localhost:4178, gate bypassed, reads content/latex/appendix.pdf
APPENDIX_PASSWORD='...' npm run build              # regenerates payload.enc.json from the PDF
```

To see the gate locally, open `http://localhost.:4178/` (the trailing dot is not a local hostname to `gate.js`), after a build.

No tests, no lint.

## Rules for changing this repo

- `content/` is gitignored and holds the plaintext. NEVER commit it. Only `payload.enc.json` ships. This repo is public.
- The password is never stored in the repo; pass it via `APPENDIX_PASSWORD` or `--password`.
- Crypto params live in two places that MUST stay in sync: `build/encrypt.mjs` and `gate.js` (iterations, hash). Bump `V` in the payload if you change them.
- Re-run `make` and the build whenever the document changes; commit `payload.enc.json` with the static files.
- All files on the host are world-downloadable. Nothing from the document is served outside the payload: figures live inside the PDF. `noindex` is not the protection; the encryption is.
- The document is written from the code, never from READMEs; rules for writing a chapter are in `content/latex/BRIEF.md`.
- NO em dashes in copy. Lowercase headings.

## Deploy

- GitHub Pages serves the repo root from `main`; a push redeploys. No workflow file, no bucket.
- Ship = `make -C content/latex`, `APPENDIX_PASSWORD='...' npm run build`, commit `payload.enc.json` + `index.html` + `styles.css` + `reader.js` + `gate.js` + `vendor/`, push.
