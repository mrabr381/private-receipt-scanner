![Private Receipt Scanner](assets/hero.svg)

[![GitHub stars](https://img.shields.io/github/stars/mrabr381/private-receipt-scanner?style=social)](https://github.com/mrabr381/private-receipt-scanner)
[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/muhammadabubakar)

# Private Receipt Scanner

**Photograph a receipt, get the total, date and shop in a table — private, no account.**

**Live demo:** https://mrabr381.github.io/private-receipt-scanner/

![Private Receipt Scanner in action — the sample receipt scanned into the editable table](assets/screenshot.png)

*The sample receipt (THE CORNER CAFE, 24 Nov 2026) scanned into the editable
table — merchant, date and total (8.45) picked out by OCR, ready to export.*

![Demo: loading the sample receipt and scanning it into the table](assets/demo.gif)

*Demo (sped up): load the sample receipt, scan it, and the row appears in
the table.*

## What it does

Upload a receipt photo (or use the built-in sample) and the total, date and
merchant appear in an editable table. Export the table as CSV for a
spreadsheet or expense tracker. Nothing is uploaded anywhere.

## How to use

1. Open the demo link above (or open `index.html` — no build step, no server).
2. Upload a receipt photo, or press **Use the sample receipt**.
3. Press **Scan**. Check the values in the table — every cell is editable.
4. Press **Export CSV**.

No photo handy? Paste receipt text into the box and press
**Parse pasted text** — same parser, no OCR needed.

## Privacy

Text recognition runs entirely in your browser with
[Tesseract.js](https://tesseract.js.org/), loaded from a CDN the first time
you scan. Your receipt photo never leaves your device. No account, no
tracking, no server.

## Why not just use Expensify?

Expensify is the paid rival: Collect is $5 per member per month, and Control
starts from $9 per active member per month. Honest caveat: Expensify's
Submit plan is **free** and already includes receipt scanning for
individuals. This tool does not beat Expensify on features — it beats it on
privacy: no account, no upload, no subscription, and your receipts stay on
your device. It also exports plain CSV, which works anywhere.

(Prices as listed on Expensify's pricing page, checked November 2026.)

## Honest limits

- **Photo OCR is not 100% accurate.** Creases, glare, faded print and
  crumpled paper cause mistakes — usually on line items first, sometimes on
  totals and dates. Always check the table before exporting.
- Verified here: a clean sample receipt reads perfectly (merchant, date,
  total, all 3 items). A degraded copy (tilted 3°, faded, washed out) still
  got the merchant, date and total right, but misread one item price
  (3.20 as 3.26). That is why every cell is editable.
- If a receipt has no clear TOTAL line, the scanner uses the largest amount
  on the receipt and tells you it is a guess.
- Needs a modern browser, and internet the first time you scan (the OCR
  engine downloads from a CDN). Parsing and CSV export work offline after
  the page loads.
- Best results: flat receipt, good light, no flash glare, whole receipt in
  frame.

## How it works

- `index.html` — the whole tool. Static, no build step, no keys.
- `assets/receipt.js` — the parser: OCR text → merchant, date, total,
  line items, CSV export. Shared by the page and the tests.
- `assets/app.js` — UI: photo upload, sample receipt, OCR, editable table.
- The sample receipt is drawn on a canvas in code — no receipt photo file is
  committed. The only images in the repo are the screenshot and demo GIF in
  `assets/` (see above).

## Tests

```sh
npm test
```

15 tests (`node:test`, no dependencies) cover receipt parsing across UK/US
formats, messy OCR text, date validation, and CSV escaping. CI runs them on
every push (`.github/workflows/ci.yml`).

## License

MIT. Tesseract.js is Apache 2.0.
