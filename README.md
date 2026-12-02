# formfit

[![CI](https://github.com/SAMARTHJAISWAL/formfit/actions/workflows/ci.yml/badge.svg)](https://github.com/SAMARTHJAISWAL/formfit/actions/workflows/ci.yml)
[![Open formfit](https://img.shields.io/badge/open-formfit--india.vercel.app-1b4dd8)](https://formfit-india.vercel.app/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Exam form uploads that pass, first try.** Pick your exam, add your photo, signature, thumb impression, handwritten declaration or certificates, and download files at exactly the KB, pixel size and format the form asks for.

**[Open formfit →](https://formfit-india.vercel.app/)** Everything runs in your browser. Your photo, Aadhaar and marksheets are never uploaded.

[![formfit: a photo resized to 200 × 230 px and 34 KB, marked ready to upload](web/og.png)](https://formfit-india.vercel.app/)

## What it does

- **Exam presets with sources.** Each exam lists every upload with its rules, the notice those rules come from, a verbatim quote, and the date they were checked.
- **Hits the KB window.** It searches JPEG quality and, where the rule allows, pixel size to land inside the range. It aims inside both the 1000-byte and the 1024-byte meaning of "KB", so the file passes either way. When a fixed size can't reach the minimum (a plain 140 × 60 signature at 10 KB), it adds blank padding inside the file and says so.
- **Exact pixels and print size.** Fixed sizes like 200 × 230 px come out exact. Rules given in cm get the right DPI written into the file.
- **Paper cleanup.** For signatures, thumb impressions and declarations it finds the ink, crops to it and turns grey, shadowed paper white while keeping blue ink blue.
- **Name and date on the photo** for forms that require it.
- **Certificates to one PDF** from phone photos or existing PDFs, under the size limit, with optional black and white.
- **Any other form**: type in the numbers from your notice.
- **Light and dark mode**: follows your system, with a toggle in the header that remembers your choice.
- **Private by construction**: static files, no server code, no analytics, and a Content-Security-Policy that only lets the page talk to its own origin. It works offline after the first visit.

## Exams covered

| Group | Exams |
|---|---|
| Government jobs | UPSC (all exams on the common portal), SSC (CGL, CHSL, MTS, Selection Post, JE), SSC GD, RRB (NTPC, Group D, ALP, JE), India Post GDS |
| Entrance | JEE Main, NEET UG, CUET UG, CUET PG, UGC NET, GATE, CAT, CLAT |
| Banks and insurance | IBPS PO / Clerk / SO, IBPS RRB, SBI PO, SBI Clerk, RBI Assistant, RBI Grade B, LIC AAO |
| Documents | PAN card (Protean, UTIITSL) |

SSC and RRB now take your photo live on the form, so formfit only prepares their signatures (and says so). UPSC wants files named exactly `photo.jpg`, `signature.jpg` and so on; formfit names them for you.

Rules change every cycle. If your notice differs, use **Any other form**, and please open an issue with a link to the notice.

## How it's built

Plain ES modules, no framework, no runtime dependencies except a self-hosted [pdf.js](https://github.com/mozilla/pdf.js) loaded only when you open a PDF. The look follows the Ticker Taal cover style: [Anton](https://github.com/googlefonts/AntonFont) for condensed headlines, [Charis SIL](https://software.sil.org/charis/) bold italic for the accent lines and [Courier Prime](https://github.com/quoteunquoteapps/CourierPrime) for the tags, all under the SIL Open Font License and self-hosted, so the page never calls a font CDN.

```
src/fit.js        size search: quality, then smaller or larger pixel sizes, then padding
src/jpeg.js       JFIF DPI stamping, comment-segment padding, SOF size reading
src/plan.js       rule → targets (byte window, pixels, aspect, DPI), and the pass/fail checks
src/pdfwrite.js   minimal PDF writer that embeds JPEG pages as they are
src/presets.js    generated from data/sources/*.json by scripts/presets.mjs
web/              page, crop tool, canvas pipeline, pdf.js loader, samples
```

`data/sources/*.json` holds the researched rules for each exam: every number with its source URL, page and a quote. `scripts/presets.mjs` picks what to show and writes `src/presets.js`.

## Develop

```bash
npm install          # pdf.js, copied into the site at build time
npm test             # unit tests (node:test)
npm run build        # assembles _site/
python3 -m http.server 5195 --directory _site
```

Browser tests drive the built site in headless Chrome (needs [uv](https://docs.astral.sh/uv/) and Google Chrome). They make realistic test files, then run every exam's uploads and check each download:

```bash
cd scripts/e2e
uv run --with pillow python fixtures.py .
uv run --with playwright --with pillow --with pypdf python e2e.py ../../_site
uv run --with playwright python offline.py ../../_site   # service worker + offline
uv run --with playwright python theme.py ../../_site     # light/dark toggle
```

To update an exam: edit its entry in `data/sources/`, adjust the curation in `scripts/presets.mjs` if needed, then run `node scripts/presets.mjs && npm test`.

## Not affiliated

formfit is not connected to NTA, UPSC, SSC, IBPS, SBI, RBI, LIC, the Income Tax Department or any exam body. Always confirm with your official notification before you submit.

## License

MIT
