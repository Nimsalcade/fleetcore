/* ═══════════════════════════════════════════════════════════════════
   FleetCore — reports.js
   Filterable / sortable transaction table + CSV/JSON export
   ═══════════════════════════════════════════════════════════════════ */

const Reports = (() => {
  let filteredTransactions = [];
  let sortCol = 'date';
  let sortDir = 'desc';

  const ALL_CATEGORIES = [
    'Fuel', 'Maintenance', 'Insurance', 'Tolls', 'Permits',
    'Driver Pay', 'Tires', 'Repairs', 'Miscellaneous',
    'Freight Haul', 'Hauling Contract', 'Load Payment',
    'Fuel Surcharge', 'Other Revenue'
  ];

  // ── Init ───────────────────────────────────────────────────────────
  function init() {
    document.getElementById('applyFiltersBtn').addEventListener('click', applyFilters);
    document.getElementById('resetFiltersBtn').addEventListener('click', resetFilters);
    document.getElementById('exportCsvBtn').addEventListener('click', exportCSV);
    document.getElementById('exportJsonBtn').addEventListener('click', exportJSON);

    document.querySelectorAll('#reportsTable .sortable').forEach(th => {
      th.addEventListener('click', () => {
        const col = th.dataset.col;
        if (sortCol === col) {
          sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          sortCol = col;
          sortDir = 'asc';
        }
        updateSortHeaders();
        renderTable(filteredTransactions);
      });
    });

    populateCategoryFilter();
  }

  // ── Render (called on section switch) ─────────────────────────────
  function render() {
    Fleet.populateTruckDropdowns();
    populateCategoryFilter();
    applyFilters();
  }

  // ── Populate category filter ───────────────────────────────────────
  function populateCategoryFilter() {
    const select = document.getElementById('reportCategorySelect');
    if (!select) return;
    const current = select.value;
    select.innerHTML = '<option value="">All Categories</option>';

    const usedCats = [...new Set(AppState.transactions.map(t => t.category).filter(Boolean))];
    const cats     = usedCats.length > 0 ? usedCats.sort() : ALL_CATEGORIES;

    cats.forEach(cat => {
      const opt = document.createElement('option');
      opt.value       = cat;
      opt.textContent = cat;
      if (cat === current) opt.selected = true;
      select.appendChild(opt);
    });
  }

  // ── Apply Filters ─────────────────────────────────────────────────
  function applyFilters() {
    const dateFrom  = document.getElementById('reportDateFrom').value;
    const dateTo    = document.getElementById('reportDateTo').value;
    const truckId   = document.getElementById('reportTruckSelect').value;
    const type      = document.getElementById('reportTypeSelect').value;
    const category  = document.getElementById('reportCategorySelect').value;

    let txns = [...AppState.transactions];

    if (dateFrom)  txns = txns.filter(t => t.date >= dateFrom);
    if (dateTo)    txns = txns.filter(t => t.date <= dateTo);
    if (truckId)   txns = txns.filter(t => t.truckId === truckId);
    if (type)      txns = txns.filter(t => t.type === type);
    if (category)  txns = txns.filter(t => t.category === category);

    filteredTransactions = sortTransactions(txns, sortCol, sortDir);
    renderTable(filteredTransactions);
    renderSummaryStrip(filteredTransactions);
  }

  // ── Reset Filters ─────────────────────────────────────────────────
  function resetFilters() {
    document.getElementById('reportDateFrom').value = '';
    document.getElementById('reportDateTo').value   = '';
    document.getElementById('reportTruckSelect').value    = '';
    document.getElementById('reportTypeSelect').value     = '';
    document.getElementById('reportCategorySelect').value = '';
    applyFilters();
  }

  // ── Sort ───────────────────────────────────────────────────────────
  function sortTransactions(txns, col, dir) {
    return txns.slice().sort((a, b) => {
      let av, bv;
      switch (col) {
        case 'date':     av = a.date     || ''; bv = b.date     || ''; break;
        case 'truck':    av = getTruckLabel(a.truckId); bv = getTruckLabel(b.truckId); break;
        case 'type':     av = a.type     || ''; bv = b.type     || ''; break;
        case 'category': av = a.category || ''; bv = b.category || ''; break;
        case 'amount':   av = a.amount   || 0;  bv = b.amount   || 0;  break;
        default:         av = a.date     || ''; bv = b.date     || '';
      }
      if (av < bv) return dir === 'asc' ? -1 : 1;
      if (av > bv) return dir === 'asc' ?  1 : -1;
      return 0;
    });
  }

  function updateSortHeaders() {
    document.querySelectorAll('#reportsTable .sortable').forEach(th => {
      th.classList.remove('sort-asc', 'sort-desc');
      if (th.dataset.col === sortCol) {
        th.classList.add(sortDir === 'asc' ? 'sort-asc' : 'sort-desc');
        const icon = th.querySelector('.sort-icon');
        if (icon) icon.textContent = sortDir === 'asc' ? '↑' : '↓';
      } else {
        const icon = th.querySelector('.sort-icon');
        if (icon) icon.textContent = '↕';
      }
    });
  }

  // ── Render Table ──────────────────────────────────────────────────
  function renderTable(transactions) {
    const tbody = document.getElementById('reportsTableBody');
    const empty = document.getElementById('reportsEmptyState');
    const tw    = document.querySelector('#reportsTable').closest('.table-wrapper');

    if (!tbody) return;

    if (transactions.length === 0) {
      tbody.innerHTML = '';
      if (empty) empty.style.display = 'flex';
      if (tw)    tw.style.display    = 'none';
      return;
    }

    if (empty) empty.style.display = 'none';
    if (tw)    tw.style.display    = '';

    tbody.innerHTML = transactions.map(t => {
      const truck = Fleet.getTruckById(t.truckId);
      const truckNum = truck ? escapeHtml(truck.truckNumber) : '—';
      const driver = truck
        ? (AppState.drivers || []).find(d => d.id === truck.assignedDriverId)
        : null;
      const driverName = driver
        ? escapeHtml(`${driver.firstName} ${driver.lastName}`)
        : (truck && truck.driverName ? escapeHtml(truck.driverName) : '—');
      const amtClass  = t.type === 'revenue' ? 'amount-revenue' : 'amount-expense';
      const amtSign   = t.type === 'revenue' ? '+' : '-';
      const typeClass = t.type === 'revenue' ? 'badge-revenue' : 'badge-expense';
      const typeLabel = t.type === 'revenue' ? 'Revenue' : 'Expense';
      const isAutoGen = !!t.sourceLoadId;

      return `
        <tr>
          <td>${formatDate(t.date)}</td>
          <td>${truckNum}</td>
          <td>${driverName}</td>
          <td><span class="badge ${typeClass}">${typeLabel}</span></td>
          <td>${escapeHtml(t.category)}</td>
          <td>${escapeHtml(t.description) || '<span style="color:var(--text-muted)">—</span>'}</td>
          <td class="${amtClass}">${amtSign}${formatCurrency(t.amount)}</td>
          <td>
            ${isAutoGen
              ? `<span style="font-size:0.73rem;color:var(--text-muted);white-space:nowrap;">Auto — Load</span>`
              : `<div style="display:flex;gap:6px;">
                   <button class="btn btn-ghost btn-sm btn-icon" title="Edit" data-edit-trans="${t.id}">
                     <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                   </button>
                   <button class="btn btn-danger btn-sm btn-icon" title="Delete" data-delete-trans="${t.id}">
                     <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
                   </button>
                 </div>`
            }
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-edit-trans]').forEach(btn => {
      btn.addEventListener('click', () => {
        Finance.openTransactionModal(btn.dataset.editTrans);
      });
    });

    tbody.querySelectorAll('[data-delete-trans]').forEach(btn => {
      btn.addEventListener('click', () => {
        const trans = AppState.transactions.find(t => t.id === btn.dataset.deleteTrans);
        if (trans && trans.sourceLoadId) {
          showToast('This transaction is auto-generated from a load. Delete the load to remove it.', 'info');
          return;
        }
        showConfirm('Delete Transaction', 'Delete this transaction? This cannot be undone.', () => {
          AppState.transactions = AppState.transactions.filter(t => t.id !== btn.dataset.deleteTrans);
          saveData();
          applyFilters();
          Finance.renderFinanceView();
          showToast('Transaction deleted', 'success');
        }, 'Delete');
      });
    });
  }

  // ── Summary Strip ─────────────────────────────────────────────────
  function renderSummaryStrip(transactions) {
    const strip = document.getElementById('reportSummaryStrip');
    if (!strip) return;

    if (transactions.length === 0) {
      strip.style.display = 'none';
      return;
    }

    strip.style.display = 'flex';
    const revenue  = transactions.filter(t => t.type === 'revenue').reduce((s, t) => s + (t.amount || 0), 0);
    const expenses = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount || 0), 0);
    const net      = revenue - expenses;

    document.getElementById('reportRevenue').textContent  = formatCurrency(revenue);
    document.getElementById('reportExpenses').textContent = formatCurrency(expenses);

    const netEl = document.getElementById('reportNet');
    netEl.textContent = formatCurrency(net);
    netEl.className   = 'summary-value ' + (net >= 0 ? 'success' : 'danger');

    document.getElementById('reportCount').textContent = transactions.length;
  }

  // ── Export CSV ─────────────────────────────────────────────────────
  function exportCSV() {
    if (filteredTransactions.length === 0) {
      showToast('No transactions to export', 'info');
      return;
    }

    const headers = ['Date', 'Truck Number', 'Driver', 'Type', 'Category', 'Description', 'Amount', 'Notes', 'Imported From'];
    const rows    = filteredTransactions.map(t => {
      const truck = Fleet.getTruckById(t.truckId);
      const driver = truck
        ? (AppState.drivers || []).find(d => d.id === truck.assignedDriverId)
        : null;
      const driverName = driver
        ? `${driver.firstName} ${driver.lastName}`
        : (truck && truck.driverName ? truck.driverName : '');
      return [
        t.date,
        truck ? truck.truckNumber : '',
        driverName,
        t.type,
        t.category,
        t.description,
        t.type === 'expense' ? -t.amount : t.amount,
        t.notes || '',
        t.importedFrom || ''
      ].map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',');
    });

    const csv      = [headers.join(','), ...rows].join('\n');
    const filename = `fleetcore-report-${new Date().toISOString().split('T')[0]}.csv`;
    downloadFile(csv, filename, 'text/csv;charset=utf-8;');
    showToast(`Exported ${filteredTransactions.length} rows to CSV`, 'success');
  }

  // ── Export JSON ────────────────────────────────────────────────────
  function exportJSON() {
    if (filteredTransactions.length === 0) {
      showToast('No transactions to export', 'info');
      return;
    }

    const exportData = {
      exportedAt:   new Date().toISOString(),
      transactions: filteredTransactions,
      trucks:       AppState.trucks
    };

    const json     = JSON.stringify(exportData, null, 2);
    const filename = `fleetcore-report-${new Date().toISOString().split('T')[0]}.json`;
    downloadFile(json, filename, 'application/json');
    showToast(`Exported ${filteredTransactions.length} transactions to JSON`, 'success');
  }

  // ── Helpers ────────────────────────────────────────────────────────
  function getTruckLabel(truckId) {
    const truck = Fleet.getTruckById(truckId);
    return truck ? truck.truckNumber : '';
  }

  return { init, render };
})();
