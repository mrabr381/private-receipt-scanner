// Tests for private-receipt-scanner core logic.
// Run: npm test   (node --test test/)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseReceiptText, extractDate, extractTotal, extractMerchant,
  extractItems, parseAmount, rowsToCsv, csvCell, normaliseRow,
} = require('../assets/receipt.js');

const TESCO = `
TESCO STORES LTD
123 High Street, London
Tel: 0345 677 9000
24/11/2026  14:32
Milk Semi Skimmed 1.12
Bread White 800g 1.35
Coffee Beans 250g 4.50
Subtotal 6.97
VAT 0.00
TOTAL £6.97
Cash £10.00
Change £3.03
Thank you for shopping
`;

const CAFE = `
The Corner Cafe
12 Market Square
18 Nov 2026
Flat White 3.20
Croissant 2.80
Orange Juice 2.45
Total: 8.45
Card **** 1234
`;

const US_STYLE = `
WHOLE FOODS MARKET
Austin, TX
Nov 20, 2026
Organic Bananas 1.99
Almond Milk 3.49
Sourdough Loaf 5.25
TOTAL $10.73
`;

const NO_TOTAL_LINE = `
Corner Newsagent
2026-11-22
Newspaper 2.50
Chocolate Bar 1.85
Bottle Water 1.10
`;

const MESSY_OCR = `
THE CORNER CAFE
12 Market Sq
24/11/26
Flat White 3,20
Croissant 2.80
TOTAL £6.00
`;

test('Tesco receipt: merchant, UK date, total, items', () => {
  const r = parseReceiptText(TESCO);
  assert.equal(r.merchant, 'TESCO STORES LTD');
  assert.equal(r.date, '2026-11-24');
  assert.equal(r.total, 6.97);
  assert.equal(r.items.length, 3);
  assert.deepEqual(r.items[0], { name: 'Milk Semi Skimmed', price: 1.12 });
});

test('cafe receipt: month-name date, total without currency symbol', () => {
  const r = parseReceiptText(CAFE);
  assert.equal(r.merchant, 'The Corner Cafe');
  assert.equal(r.date, '2026-11-18');
  assert.equal(r.total, 8.45);
  assert.equal(r.items.length, 3);
});

test('US-style receipt: month-first date, dollar total', () => {
  const r = parseReceiptText(US_STYLE);
  assert.equal(r.merchant, 'WHOLE FOODS MARKET');
  assert.equal(r.date, '2026-11-20');
  assert.equal(r.total, 10.73);
});

test('no TOTAL line: falls back to largest amount, not change', () => {
  const r = parseReceiptText(NO_TOTAL_LINE);
  assert.equal(r.merchant, 'Corner Newsagent');
  assert.equal(r.date, '2026-11-22');
  assert.equal(r.total, 2.5); // largest line amount
});

test('messy OCR: two-digit year, comma decimal in item is ignored, total wins', () => {
  const r = parseReceiptText(MESSY_OCR);
  assert.equal(r.date, '2026-11-24');
  assert.equal(r.total, 6.0);
});

test('total beats subtotal and change', () => {
  const r = parseReceiptText('SHOP\nSubtotal 50.00\nTOTAL 42.50\nChange 7.50\n');
  assert.equal(r.total, 42.5);
});

test('empty / junk input does not throw', () => {
  assert.deepEqual(parseReceiptText(''), { merchant: '', date: '', total: null, items: [], lineCount: 0 });
  assert.deepEqual(parseReceiptText('\n\n   \n'), { merchant: '', date: '', total: null, items: [], lineCount: 0 });
  const r = parseReceiptText('garbage line one\ngarbage line two\n');
  assert.equal(r.total, null);
  assert.equal(r.date, '');
});

test('dates: ISO, slashes, invalid dates rejected', () => {
  assert.equal(extractDate(['Date: 2026-02-30']), ''); // 30 Feb is not real
  assert.equal(extractDate(['01/12/2026']), '2026-12-01');
  assert.equal(extractDate(['5 January 2025']), '2025-01-05');
});

test('amounts: currency symbols, commas, bad input', () => {
  assert.equal(parseAmount('£1,234.56'), 1234.56);
  assert.equal(parseAmount('$9.99'), 9.99);
  assert.equal(parseAmount('12'), 12);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('12.345'), null);
  assert.equal(parseAmount(''), null);
});

test('merchant: skips dates, phone numbers and totals', () => {
  assert.equal(extractMerchant(['24/11/2026', '0345 677 9000', 'MY SHOP', 'TOTAL 5.00']), 'MY SHOP');
  assert.equal(extractMerchant(['TOTAL 5.00']), '');
});

test('items: quantity prefix stripped, totals excluded', () => {
  const items = extractItems(['2x Tea 5.00', 'Coffee 3.50', 'TOTAL 8.50', 'Change 1.50']);
  assert.deepEqual(items, [{ name: 'Tea', price: 5 }, { name: 'Coffee', price: 3.5 }]);
});

test('CSV export: header, two-decimal totals, escaping', () => {
  const csv = rowsToCsv([
    { merchant: 'Tesco', date: '2026-11-24', total: 6.97 },
    { merchant: 'Cafe, "The Corner"', date: '2026-11-18', total: 8.45 },
    { merchant: 'No total yet', date: '', total: '' },
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'Merchant,Date,Total');
  assert.equal(lines[1], 'Tesco,2026-11-24,6.97');
  assert.equal(lines[2], '"Cafe, ""The Corner""",2026-11-18,8.45');
  assert.equal(lines[3], 'No total yet,,');
});

test('csvCell: quotes, commas and newlines escaped', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('has, comma'), '"has, comma"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(csvCell(null), '');
});

test('normaliseRow: trims, rounds total to 2dp', () => {
  assert.deepEqual(normaliseRow({ merchant: '  Tesco ', date: '2026-11-24', total: '6.975' }),
    { merchant: 'Tesco', date: '2026-11-24', total: 6.98 });
  assert.deepEqual(normaliseRow({ merchant: '', date: '', total: null }),
    { merchant: '', date: '', total: '' });
});

test('table editing round-trip: edited row still exports cleanly', () => {
  const rows = [{ merchant: 'Tesco', date: '2026-11-24', total: 6.97 }];
  rows[0] = normaliseRow({ ...rows[0], merchant: 'Tesco Extra', total: 7.5 });
  assert.equal(rowsToCsv(rows).split('\r\n')[1], 'Tesco Extra,2026-11-24,7.50');
});
