// private-receipt-scanner — UI glue. Parser lives in assets/receipt.js.
// OCR runs in the browser via Tesseract.js (loaded from CDN on demand).
// Nothing is uploaded anywhere.
'use strict';

(function () {
  const P = window.ReceiptParser;
  const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

  // The built-in sample receipt. Drawn on a canvas at runtime — no photo file.
  const SAMPLE_LINES = [
    'THE CORNER CAFE',
    '12 Market Square',
    '24 Nov 2026',
    '',
    'Flat White        3.20',
    'Croissant         2.80',
    'Orange Juice      2.45',
    '',
    'TOTAL             8.45',
    '',
    'Thank you!',
  ];

  const $ = (id) => document.getElementById(id);
  const statusEl = $('status');
  const canvas = $('preview');
  const ctx = canvas.getContext('2d');

  let rows = [];
  let tesseractLoading = null;

  function setStatus(msg) { statusEl.textContent = msg; }

  function drawSampleReceipt() {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(SAMPLE_LINES[0], canvas.width / 2, 70);
    ctx.font = '26px monospace';
    ctx.fillText(SAMPLE_LINES[1], canvas.width / 2, 115);
    ctx.fillText(SAMPLE_LINES[2], canvas.width / 2, 155);
    ctx.textAlign = 'left';
    ctx.font = '30px monospace';
    let y = 250;
    for (let i = 4; i <= 6; i++) { ctx.fillText(SAMPLE_LINES[i], 60, y); y += 55; }
    ctx.font = 'bold 34px monospace';
    ctx.fillText(SAMPLE_LINES[8], 60, y + 30);
    ctx.font = '26px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(SAMPLE_LINES[10], canvas.width / 2, y + 110);
    canvas.style.display = 'block';
    $('previewHint').style.display = 'none';
    $('scanBtn').disabled = false;
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractLoading) return tesseractLoading;
    tesseractLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TESSERACT_CDN;
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => reject(new Error('Could not load Tesseract.js from the CDN. Check your connection and try again.'));
      document.head.appendChild(s);
    });
    return tesseractLoading;
  }

  async function scanCanvas() {
    const btn = $('scanBtn');
    btn.disabled = true;
    try {
      setStatus('Loading text recognition (first scan downloads the OCR engine)…');
      const Tesseract = await loadTesseract();
      setStatus('Reading the receipt… this takes a few seconds.');
      const result = await Tesseract.recognize(canvas, 'eng', {
        logger: (m) => {
          if (m.status === 'recognizing text' && m.progress != null) {
            setStatus('Reading the receipt… ' + Math.round(m.progress * 100) + '%');
          }
        },
      });
      handleOcrText(result.data.text || '');
    } catch (err) {
      setStatus('Scan failed: ' + err.message + ' You can still paste the receipt text below and parse it.');
    } finally {
      btn.disabled = false;
    }
  }

  function handleOcrText(text) {
    $('ocrText').textContent = text.trim() || '(no text recognised — try a clearer photo)';
    const parsed = P.parseReceiptText(text);
    const totalIsGuess = !/total|amount due|balance due|to pay/i.test(text);
    addRow(parsed);
    if (!parsed.merchant && parsed.total === null) {
      setStatus('Could not read this receipt. Try a flatter photo with better light, or paste the text below.');
    } else if (totalIsGuess) {
      setStatus('Added — but no TOTAL line was found, so the total is a guess (largest amount). Please check it.');
    } else {
      setStatus('Added to the table. Check the values, then export CSV when ready.');
    }
  }

  function renderTable() {
    const body = $('tableBody');
    body.innerHTML = '';
    if (rows.length === 0) {
      body.innerHTML = '<tr><td colspan="4" class="empty">No receipts yet — scan one above.</td></tr>';
      return;
    }
    rows.forEach((row, i) => {
      const tr = document.createElement('tr');
      tr.innerHTML =
        '<td><input aria-label="Merchant" value=""></td>' +
        '<td><input aria-label="Date" value=""></td>' +
        '<td><input aria-label="Total" value=""></td>' +
        '<td><button type="button" class="rowbtn" aria-label="Remove row">×</button></td>';
      const inputs = tr.querySelectorAll('input');
      inputs[0].value = row.merchant;
      inputs[1].value = row.date;
      inputs[2].value = row.total === '' || row.total === null ? '' : Number(row.total).toFixed(2);
      inputs.forEach((input, j) => {
        input.addEventListener('input', () => {
          const key = ['merchant', 'date', 'total'][j];
          rows[i][key] = key === 'total' ? input.value : input.value;
        });
      });
      tr.querySelector('.rowbtn').addEventListener('click', () => {
        rows.splice(i, 1);
        renderTable();
      });
      body.appendChild(tr);
    });
  }

  function addRow(parsed) {
    rows.push(P.normaliseRow({
      merchant: parsed.merchant || '',
      date: parsed.date || '',
      total: parsed.total === null ? '' : parsed.total,
    }));
    renderTable();
  }

  function exportCsv() {
    if (rows.length === 0) { setStatus('Nothing to export yet — scan a receipt first.'); return; }
    const csv = P.rowsToCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'receipts.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setStatus('Exported ' + rows.length + ' receipt' + (rows.length === 1 ? '' : 's') + ' to receipts.csv.');
  }

  // --- wiring ---
  $('sampleBtn').addEventListener('click', () => {
    drawSampleReceipt();
    setStatus('Sample receipt ready. Press "Scan the photo above" to run OCR on it.');
  });

  $('scanBtn').addEventListener('click', scanCanvas);

  $('fileInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, canvas.width / img.width);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.style.display = 'block';
        $('previewHint').style.display = 'none';
        $('scanBtn').disabled = false;
        setStatus('Photo loaded. Press "Scan the photo above".');
      };
      img.onerror = () => setStatus('That file could not be read as an image.');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  $('pasteBtn').addEventListener('click', () => {
    const text = $('pasteBox').value;
    if (!text.trim()) { setStatus('Paste some receipt text first.'); return; }
    handleOcrText(text);
  });

  $('addRowBtn').addEventListener('click', () => {
    addRow({ merchant: '', date: '', total: '' });
    setStatus('Empty row added — type the values in.');
  });

  $('csvBtn').addEventListener('click', exportCsv);

  $('clearBtn').addEventListener('click', () => {
    rows = [];
    renderTable();
    setStatus('Table cleared.');
  });

  renderTable();
})();
