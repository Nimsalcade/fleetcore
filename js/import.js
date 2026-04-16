/* ═══════════════════════════════════════════════════════════════════
   FleetCore — import.js
   SheetJS/CSV parser, column mapper, import flow
   ═══════════════════════════════════════════════════════════════════ */

const Import = (() => {
  let parsedRows  = [];
  let headerRow   = [];
  let currentFile = null;

  const REQUIRED_FIELDS = [
    { key: 'date',        label: 'Date',        required: true  },
    { key: 'amount',      label: 'Amount',       required: true  },
    { key: 'description', label: 'Description',  required: false },
    { key: 'category',    label: 'Category',     required: false },
    { key: 'type',        label: 'Type (Rev/Exp)', required: false }
  ];

  const AUTO_DETECT_PATTERNS = {
    date:        /date|day|dt/i,
    amount:      /amount|amt|total|sum|pay|price|value/i,
    description: /desc|note|memo|detail|narr/i,
    category:    /cat|type|class|kind/i,
    type:        /^type$|revenue|expense|trans.*type/i
  };

  // ── Init ───────────────────────────────────────────────────────────
  function init() {
    const dropZone  = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    const browseBtn = document.getElementById('browseBtn');

    browseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput.click();
    });

    dropZone.addEventListener('click', () => fileInput.click());

    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) handleFile(file);
      fileInput.value = '';
    });

    document.getElementById('clearImportBtn').addEventListener('click', clearImport);

    document.getElementById('confirmImportBtn').addEventListener('click', confirmImport);
  }

  // ── Handle File ────────────────────────────────────────────────────
  function handleFile(file) {
    currentFile = file;
    const ext   = file.name.split('.').pop().toLowerCase();

    if (ext === 'csv') {
      parseCSV(file);
    } else if (['xlsx', 'xls'].includes(ext)) {
      parseXLSX(file);
    } else {
      showToast('Unsupported format. Use .xlsx, .xls, or .csv', 'error');
    }
  }

  // ── Parse XLSX ─────────────────────────────────────────────────────
  function parseXLSX(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const workbook = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const sheet    = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

        if (!jsonData || jsonData.length < 2) {
          showToast('File is empty or has no data rows', 'error');
          return;
        }

        headerRow  = jsonData[0].map(c => String(c).trim());
        parsedRows = jsonData.slice(1).filter(r => r.some(c => c !== '' && c != null));

        showFileInfo(file.name, parsedRows.length, sheetName);
        renderColumnMapper();
        renderPreview();
      } catch (err) {
        showToast('Error parsing Excel file: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  // ── Parse CSV ──────────────────────────────────────────────────────
  function parseCSV(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const lines = e.target.result
          .replace(/\r\n/g, '\n')
          .replace(/\r/g, '\n')
          .split('\n')
          .filter(l => l.trim() !== '');

        if (lines.length < 2) {
          showToast('CSV file has no data rows', 'error');
          return;
        }

        headerRow  = parseCSVLine(lines[0]);
        parsedRows = lines.slice(1).map(parseCSVLine).filter(r => r.some(c => c !== ''));

        showFileInfo(file.name, parsedRows.length, 'Sheet 1');
        renderColumnMapper();
        renderPreview();
      } catch (err) {
        showToast('Error parsing CSV: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  function parseCSVLine(line) {
    const result = [];
    let current  = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  }

  // ── Show File Info ─────────────────────────────────────────────────
  function showFileInfo(name, rowCount, sheetName) {
    document.getElementById('importFileName').textContent = name;
    document.getElementById('importFileMeta').textContent =
      `${rowCount} data row${rowCount !== 1 ? 's' : ''} · ${sheetName}`;
    document.getElementById('importMapper').style.display = '';
  }

  // ── Auto-detect column mapping ─────────────────────────────────────
  function autoDetect() {
    const map = {};
    REQUIRED_FIELDS.forEach(field => {
      const idx = headerRow.findIndex(h => AUTO_DETECT_PATTERNS[field.key]?.test(h));
      map[field.key] = idx !== -1 ? idx : -1;
    });
    return map;
  }

  // ── Render Column Mapper ───────────────────────────────────────────
  function renderColumnMapper() {
    const tbody   = document.getElementById('mapperTableBody');
    const detects = autoDetect();

    tbody.innerHTML = REQUIRED_FIELDS.map(field => {
      const selectedIdx = detects[field.key] ?? -1;
      const sampleVal   = selectedIdx >= 0 && parsedRows[0]
        ? String(parsedRows[0][selectedIdx] ?? '').slice(0, 30)
        : '';

      const options = [
        `<option value="-1">— Not mapped —</option>`,
        ...headerRow.map((h, i) => `<option value="${i}" ${i === selectedIdx ? 'selected' : ''}>${escapeHtml(h)}</option>`)
      ].join('');

      const reqClass = field.required ? 'mapper-field-required' : 'mapper-field-optional';
      const reqLabel = field.required ? `${field.label} *` : field.label;

      return `
        <tr>
          <td class="${reqClass}">${reqLabel}</td>
          <td>
            <select data-field="${field.key}" onchange="Import._onMapperChange(this)">
              ${options}
            </select>
          </td>
          <td class="sample-value" id="sampleVal_${field.key}">${escapeHtml(sampleVal)}</td>
        </tr>
      `;
    }).join('');

    updateConfirmButton();
  }

  function _onMapperChange(select) {
    const field = select.dataset.field;
    const idx   = parseInt(select.value);
    const sampleEl = document.getElementById(`sampleVal_${field}`);
    if (sampleEl) {
      sampleEl.textContent = idx >= 0 && parsedRows[0]
        ? String(parsedRows[0][idx] ?? '').slice(0, 30)
        : '';
    }
    updateConfirmButton();
    renderPreview();
  }

  function updateConfirmButton() {
    const btn     = document.getElementById('confirmImportBtn');
    const hasTruck = (document.getElementById('importTruckSelect')?.value || '') !== '';

    const dateSelect   = document.querySelector('[data-field="date"]');
    const amountSelect = document.querySelector('[data-field="amount"]');

    const hasDate   = dateSelect   && parseInt(dateSelect.value)   >= 0;
    const hasAmount = amountSelect && parseInt(amountSelect.value) >= 0;

    btn.disabled = !(hasDate && hasAmount && hasTruck);
  }

  // ── Render Preview ─────────────────────────────────────────────────
  function renderPreview() {
    const thead    = document.getElementById('previewThead');
    const tbody    = document.getElementById('previewTbody');
    const meta     = document.getElementById('previewMeta');
    const maxRows  = Math.min(10, parsedRows.length);

    const mappings = getMappings();
    const mappedIdxs = new Set(Object.values(mappings).filter(v => v >= 0));

    thead.innerHTML = '<tr>' +
      headerRow.map((h, i) =>
        `<th style="${mappedIdxs.has(i) ? 'color:var(--accent-light)' : ''}">${escapeHtml(h)}</th>`
      ).join('') + '</tr>';

    tbody.innerHTML = parsedRows.slice(0, maxRows).map(row =>
      '<tr>' + headerRow.map((_, i) =>
        `<td style="${mappedIdxs.has(i) ? 'color:var(--text-primary)' : ''}">${escapeHtml(String(row[i] ?? ''))}</td>`
      ).join('') + '</tr>'
    ).join('');

    meta.textContent = `Showing ${maxRows} of ${parsedRows.length} rows`;

    document.getElementById('importTruckSelect').addEventListener('change', updateConfirmButton);
  }

  // ── Get current mappings from selects ─────────────────────────────
  function getMappings() {
    const map = {};
    REQUIRED_FIELDS.forEach(field => {
      const sel = document.querySelector(`[data-field="${field.key}"]`);
      map[field.key] = sel ? parseInt(sel.value) : -1;
    });
    return map;
  }

  // ── Confirm Import ─────────────────────────────────────────────────
  function confirmImport() {
    const mappings   = getMappings();
    const truckId    = document.getElementById('importTruckSelect').value;
    const typeAssign = document.querySelector('input[name="typeAssign"]:checked')?.value || 'auto';

    if (!truckId) {
      showToast('Please select a truck to assign transactions to', 'error');
      return;
    }

    if (mappings.date < 0 || mappings.amount < 0) {
      showToast('Date and Amount columns must be mapped', 'error');
      return;
    }

    const fileName   = currentFile?.name || 'import';
    const imported   = [];
    const skipped    = [];

    parsedRows.forEach((row, rowIdx) => {
      const rawDate   = row[mappings.date];
      const rawAmount = row[mappings.amount];
      const rawDesc   = mappings.description >= 0 ? row[mappings.description] : '';
      const rawCat    = mappings.category >= 0    ? row[mappings.category]    : '';
      const rawType   = mappings.type >= 0        ? row[mappings.type]        : '';

      const amount    = parseAmount(rawAmount);
      const date      = parseImportDate(rawDate);

      if (isNaN(amount) || !date) {
        skipped.push(rowIdx + 1);
        return;
      }

      let type;
      if (typeAssign === 'all-revenue') {
        type = 'revenue';
      } else if (typeAssign === 'all-expense') {
        type = 'expense';
      } else if (typeAssign === 'column' && rawType) {
        type = /revenue|income|credit|deposit/i.test(String(rawType)) ? 'revenue' : 'expense';
      } else {
        type = parseAmount(rawAmount) >= 0 ? 'revenue' : 'expense';
      }

      const category = rawCat
        ? String(rawCat).trim()
        : (type === 'revenue' ? 'Other Revenue' : 'Miscellaneous');

      imported.push({
        id: generateId(),
        truckId,
        date,
        type,
        category,
        description: String(rawDesc || '').trim(),
        amount: Math.abs(amount),
        notes: '',
        importedFrom: fileName,
        createdAt: new Date().toISOString()
      });
    });

    if (imported.length === 0) {
      showToast('No valid rows found to import', 'error');
      return;
    }

    AppState.transactions.push(...imported);
    saveData();

    const skipMsg = skipped.length > 0 ? ` (${skipped.length} row(s) skipped)` : '';
    showToast(`Imported ${imported.length} transaction(s)${skipMsg}`, 'success');

    clearImport();
    Finance.renderFinanceView();
    switchSection('finances');
  }

  // ── Clear Import State ─────────────────────────────────────────────
  function clearImport() {
    parsedRows  = [];
    headerRow   = [];
    currentFile = null;
    document.getElementById('importMapper').style.display = 'none';
    document.getElementById('importFileName').textContent = '—';
    document.getElementById('importFileMeta').textContent = '—';
    document.getElementById('mapperTableBody').innerHTML  = '';
    document.getElementById('previewThead').innerHTML     = '';
    document.getElementById('previewTbody').innerHTML     = '';
    document.getElementById('confirmImportBtn').disabled  = true;
  }

  // ── Amount Parsing ─────────────────────────────────────────────────
  function parseAmount(raw) {
    if (raw === null || raw === undefined || raw === '') return NaN;
    if (typeof raw === 'number') return raw;
    let str = String(raw).trim();
    const isNeg = /^\(.*\)$/.test(str) || str.startsWith('-');
    str = str.replace(/[$€£¥,\s()]/g, '').replace(/[^0-9.-]/g, '');
    const val = parseFloat(str);
    if (isNaN(val)) return NaN;
    return isNeg && val > 0 ? -val : val;
  }

  // ── Date Parsing ───────────────────────────────────────────────────
  function parseImportDate(raw) {
    if (!raw) return null;

    if (raw instanceof Date) {
      if (!isNaN(raw.getTime())) return raw.toISOString().split('T')[0];
      return null;
    }

    if (typeof raw === 'number') {
      const jsDate = new Date(Math.round((raw - 25569) * 86400 * 1000));
      if (!isNaN(jsDate.getTime())) return jsDate.toISOString().split('T')[0];
      return null;
    }

    const str = String(raw).trim();

    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      const [, y, m, d] = isoMatch;
      return `${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;
    }

    const usMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (usMatch) {
      const [, m, d, y] = usMatch;
      const yr = y.length === 2 ? '20' + y : y;
      return `${yr}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;
    }

    const d = new Date(str);
    if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];

    return null;
  }

  return { init, _onMapperChange };
})();
