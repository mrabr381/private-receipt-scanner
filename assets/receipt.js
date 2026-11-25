// private-receipt-scanner — core logic (no DOM, no network).
// Shared by index.html (browser) and the Node test suite.
// OCR text in -> { merchant, date, total } out. Nothing leaves the device.

'use strict';

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10,
  october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function pad(n) {
  return String(n).padStart(2, '0');
}

function validDate(y, m, d) {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

// Amounts like £12.45, $1,234.56, 24.50, EUR 9.99. Returns a Number or null.
function parseAmount(str) {
  if (!str) return null;
  const cleaned = String(str).replace(/[£$€]/g, '').replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

// Last amount-looking token on a line (totals sit at the end of the line).
function lastAmountOnLine(line) {
  const matches = line.match(/[£$€]?\s?\d{1,3}(?:,\d{3})*\.\d{2}\b/g);
  if (!matches) return null;
  return parseAmount(matches[matches.length - 1]);
}

function extractDate(lines) {
  for (const line of lines) {
    // 2026-11-24 / 2026/11/24
    let m = line.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
    if (m) {
      const d = validDate(+m[1], +m[2], +m[3]);
      if (d) return d;
    }
    // 24/11/2026 or 24-11-2026 (day first, UK style)
    m = line.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/);
    if (m) {
      const d = validDate(+m[3], +m[2], +m[1]);
      if (d) return d;
    }
    // 24 Nov 2026 / 24 November 2026 / Nov 24, 2026
    m = line.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})\b/);
    if (m && MONTHS[m[2].toLowerCase()]) {
      const d = validDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
      if (d) return d;
    }
    m = line.match(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(20\d{2})\b/);
    if (m && MONTHS[m[1].toLowerCase()]) {
      const d = validDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
      if (d) return d;
    }
    // 24/11/26 (two-digit year)
    m = line.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})\b/);
    if (m) {
      const d = validDate(2000 + +m[3], +m[2], +m[1]);
      if (d) return d;
    }
  }
  return '';
}

function extractTotal(lines) {
  // Prefer a line that says TOTAL (grand total beats subtotal / VAT).
  const totalLines = lines.filter((l) => /total/i.test(l) && !/sub\s*total/i.test(l));
  for (const line of totalLines) {
    const amt = lastAmountOnLine(line);
    if (amt !== null) return amt;
  }
  // Any line mentioning amount due / balance / to pay.
  const dueLines = lines.filter((l) => /amount due|balance due|to pay|please pay/i.test(l));
  for (const line of dueLines) {
    const amt = lastAmountOnLine(line);
    if (amt !== null) return amt;
  }
  // Fallback: the largest amount on the receipt that is not change or cash
  // tendered. Honest fallback — the UI flags it as a guess.
  let best = null;
  for (const line of lines) {
    if (/change|cash tendered|tendered/i.test(line)) continue;
    const amt = lastAmountOnLine(line);
    if (amt !== null && (best === null || amt > best)) best = amt;
  }
  return best;
}

function extractMerchant(lines) {
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    // Skip dates, amounts, addresses, phone numbers, receipt numbers.
    if (/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(line)) continue;
    if (/\b(20\d{2})[-/]\d{1,2}[-/]\d{1,2}\b/.test(line)) continue;
    if (/\d+\.\d{2}\s*$/.test(line)) continue;
    if (/^\d[\d\s-]{6,}$/.test(line)) continue; // phone / receipt no.
    if (/^(tel|phone|vat|receipt|order|till|store|unit|www\.|http)/i.test(line)) continue;
    if (/total|subtotal|change|cash|card|visa|mastercard|thank/i.test(line)) continue;
    // A shop name: mostly letters, at least 2 chars, no digits-heavy junk.
    if (/[A-Za-z]/.test(line) && line.replace(/[^A-Za-z]/g, '').length >= 2 && line.length <= 60) {
      return line.replace(/\s{2,}/g, ' ').trim();
    }
  }
  return '';
}

// Line items: "Coffee  3.50" / "2x Tea £5.00" — name + trailing price.
function extractItems(lines) {
  const items = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || /total|subtotal|change|cash|card|vat|thank|date/i.test(line)) continue;
    const m = line.match(/^(.+?)\s+[£$€]?\s?(\d{1,3}(?:,\d{3})*\.\d{2})\s*$/);
    if (!m) continue;
    const name = m[1].replace(/^\d+\s*x\s*/i, '').trim();
    const price = parseAmount(m[2]);
    if (name.length >= 2 && price !== null) items.push({ name, price });
  }
  return items;
}

function parseReceiptText(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const total = extractTotal(lines);
  return {
    merchant: extractMerchant(lines),
    date: extractDate(lines),
    total: total === null ? null : Math.round(total * 100) / 100,
    items: extractItems(lines),
    lineCount: lines.length,
  };
}

// ---- Table / CSV -----------------------------------------------------------

function normaliseRow(row) {
  return {
    merchant: String(row.merchant || '').trim(),
    date: String(row.date || '').trim(),
    total: row.total === '' || row.total === null || row.total === undefined
      ? ''
      : Math.round(Number(row.total) * 100) / 100,
  };
}

function csvCell(value) {
  const s = String(value === null || value === undefined ? '' : value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function rowsToCsv(rows) {
  const header = 'Merchant,Date,Total';
  const body = rows.map((r) => {
    const row = normaliseRow(r);
    const total = row.total === '' ? '' : row.total.toFixed(2);
    return [csvCell(row.merchant), csvCell(row.date), csvCell(total)].join(',');
  });
  return [header, ...body].join('\r\n') + '\r\n';
}

const api = {
  parseReceiptText, extractDate, extractTotal, extractMerchant,
  extractItems, parseAmount, normaliseRow, rowsToCsv, csvCell,
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.ReceiptParser = api;
