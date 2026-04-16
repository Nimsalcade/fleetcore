/* ═══════════════════════════════════════════════════════════════════
   FleetCore — finance.js
   Transaction CRUD, per-truck ledger, financial summaries
   ═══════════════════════════════════════════════════════════════════ */

const Finance = (() => {
  const EXPENSE_CATEGORIES = [
    'Fuel', 'Maintenance', 'Insurance', 'Tolls', 'Permits',
    'Driver Pay', 'Tires', 'Repairs', 'Miscellaneous'
  ];

  const REVENUE_CATEGORIES = [
    'Freight Haul', 'Hauling Contract', 'Load Payment',
    'Fuel Surcharge', 'Other Revenue'
  ];

  let currentTruckId   = null;
  let editingTransId   = null;
  let currentType      = 'revenue';

  // ── Init ───────────────────────────────────────────────────────────
  function init() {
    document.getElementById('addTransactionBtn').addEventListener('click', () => {
      openTransactionModal(null);
    });

    document.getElementById('financeTruckSelect').addEventListener('change', (e) => {
      currentTruckId = e.target.value || null;
      renderFinanceView();
    });

    document.getElementById('transactionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveTransaction();
    });

    document.querySelectorAll('.type-toggle__btn').forEach(btn => {
      btn.addEventListener('click', () => setTransactionType(btn.dataset.type));
    });

    setCategoryOptions('revenue');
  }

  // ── Open Transaction Modal ─────────────────────────────────────────
  function openTransactionModal(transId) {
    if (transId) {
      const trans = AppState.transactions.find(t => t.id === transId);
      if (!trans) return;
      if (trans.sourceLoadId) {
        showToast('This transaction is auto-generated from a load. Edit the load to update it.', 'info');
        return;
      }
    }

    editingTransId = transId;
    clearTransactionErrors();

    const titleEl = document.getElementById('transactionModalTitle');

    if (transId) {
      const trans = AppState.transactions.find(t => t.id === transId);
      if (!trans) return;
      titleEl.textContent = 'Edit Transaction';
      document.getElementById('transactionTruck').value       = trans.truckId      || '';
      document.getElementById('transactionDate').value        = trans.date          || '';
      document.getElementById('transactionAmount').value      = trans.amount        || '';
      document.getElementById('transactionDescription').value = trans.description   || '';
      document.getElementById('transactionNotes').value       = trans.notes         || '';
      setTransactionType(trans.type || 'revenue');
      document.getElementById('transactionCategory').value    = trans.category      || '';
    } else {
      titleEl.textContent = 'Add Transaction';
      document.getElementById('transactionForm').reset();
      document.getElementById('transactionDate').value = todayISO();
      setTransactionType('revenue');
      if (currentTruckId) {
        document.getElementById('transactionTruck').value = currentTruckId;
      }
    }

    openModal('transactionModal');
  }

  // ── Set Transaction Type (Revenue / Expense) ───────────────────────
  function setTransactionType(type) {
    currentType = type;
    document.getElementById('transactionType').value = type;

    document.querySelectorAll('.type-toggle__btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.type === type);
    });

    setCategoryOptions(type);
  }

  function setCategoryOptions(type) {
    const select = document.getElementById('transactionCategory');
    const cats   = type === 'revenue' ? REVENUE_CATEGORIES : EXPENSE_CATEGORIES;
    const current = select.value;
    select.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join('');
    if (cats.includes(current)) select.value = current;
  }

  // ── Save Transaction ───────────────────────────────────────────────
  function saveTransaction() {
    clearTransactionErrors();

    const truckId     = document.getElementById('transactionTruck').value;
    const date        = document.getElementById('transactionDate').value;
    const type        = document.getElementById('transactionType').value;
    const category    = document.getElementById('transactionCategory').value;
    const amountRaw   = document.getElementById('transactionAmount').value;
    const description = document.getElementById('transactionDescription').value.trim();
    const notes       = document.getElementById('transactionNotes').value.trim();
    const amount      = parseFloat(amountRaw);

    let valid = true;

    if (!truckId) {
      showTransError('transactionTruckError', 'Please select a truck');
      document.getElementById('transactionTruck').classList.add('form-control--error');
      valid = false;
    }

    if (!date) {
      showTransError('transactionDateError', 'Date is required');
      document.getElementById('transactionDate').classList.add('form-control--error');
      valid = false;
    }

    if (!category) {
      showTransError('transactionCategoryError', 'Category is required');
      document.getElementById('transactionCategory').classList.add('form-control--error');
      valid = false;
    }

    if (!amountRaw || isNaN(amount) || amount <= 0) {
      showTransError('transactionAmountError', 'Enter a valid positive amount');
      document.getElementById('transactionAmount').classList.add('form-control--error');
      valid = false;
    }

    if (!valid) return;

    if (editingTransId) {
      const idx = AppState.transactions.findIndex(t => t.id === editingTransId);
      if (idx !== -1) {
        AppState.transactions[idx] = Object.assign(AppState.transactions[idx], {
          truckId, date, type, category, amount, description, notes
        });
        showToast('Transaction updated', 'success');
      }
    } else {
      AppState.transactions.push({
        id: generateId(),
        truckId, date, type, category, amount, description, notes,
        importedFrom: null,
        sourceLoadId: null,
        createdAt: new Date().toISOString()
      });
      showToast('Transaction added', 'success');
    }

    saveData();
    renderFinanceView();
    closeModal('transactionModal');
  }

  // ── Delete Transaction ─────────────────────────────────────────────
  function deleteTransaction(transId) {
    const trans = AppState.transactions.find(t => t.id === transId);
    if (trans && trans.sourceLoadId) {
      showToast('This transaction is auto-generated from a load. Delete the load to remove it.', 'info');
      return;
    }
    showConfirm('Delete Transaction', 'Are you sure you want to delete this transaction?', () => {
      AppState.transactions = AppState.transactions.filter(t => t.id !== transId);
      saveData();
      renderFinanceView();
      showToast('Transaction deleted', 'success');
    }, 'Delete');
  }

  // ── Sync Load Transaction ──────────────────────────────────────────
  function syncLoadTransaction(load) {
    if (!load.rateAmount || load.rateAmount <= 0) {
      removeLoadTransaction(load.id);
      return;
    }

    const driver = AppState.drivers.find(d => d.id === load.assignedDriverId);
    const truckId = driver ? (driver.assignedTruckId || null) : null;

    const date = load.completedAt
      ? load.completedAt.split('T')[0]
      : (load.pickupDateTime ? load.pickupDateTime.split('T')[0] : todayISO());

    const existing = AppState.transactions.find(t => t.sourceLoadId === load.id);

    if (existing) {
      Object.assign(existing, {
        truckId,
        date,
        amount: parseFloat(load.rateAmount),
        description: 'Load #' + load.loadNumber
      });
    } else {
      AppState.transactions.push({
        id: generateId(),
        truckId,
        date,
        type: 'revenue',
        category: 'Freight Haul',
        amount: parseFloat(load.rateAmount),
        description: 'Load #' + load.loadNumber,
        notes: '',
        importedFrom: null,
        sourceLoadId: load.id,
        createdAt: new Date().toISOString()
      });
    }
  }

  // ── Remove Load Transaction ────────────────────────────────────────
  function removeLoadTransaction(loadId) {
    AppState.transactions = AppState.transactions.filter(t => t.sourceLoadId !== loadId);
  }

  // ── Render Finance View ────────────────────────────────────────────
  function renderFinanceView() {
    const select = document.getElementById('financeTruckSelect');
    if (!select) return;

    if (AppState.trucks.length === 0) {
      showFinanceEmptyState('No trucks added yet. Add a truck in the Trucks section first.');
      return;
    }

    if (!currentTruckId && select.value) {
      currentTruckId = select.value;
    }

    if (!currentTruckId && AppState.trucks.length > 0) {
      currentTruckId = AppState.trucks[0].id;
      select.value = currentTruckId;
    }

    const transactions = currentTruckId
      ? getTransactionsByTruck(currentTruckId).slice().sort((a, b) => b.date.localeCompare(a.date))
      : [];

    renderSummaryStrip(currentTruckId);
    renderTransactionTable(transactions);
  }

  function renderSummaryStrip(truckId) {
    const strip = document.getElementById('financeSummaryStrip');
    if (!truckId) {
      if (strip) strip.style.display = 'none';
      return;
    }

    const s = getTruckSummary(truckId);
    if (strip) strip.style.display = 'flex';

    document.getElementById('truckRevenue').textContent  = formatCurrency(s.revenue);
    document.getElementById('truckExpenses').textContent = formatCurrency(s.expenses);
    const netEl = document.getElementById('truckNet');
    netEl.textContent = formatCurrency(s.net);
    netEl.className   = 'summary-value ' + (s.net >= 0 ? 'success' : 'danger');
  }

  function renderTransactionTable(transactions) {
    const tbody   = document.getElementById('financeTableBody');
    const empty   = document.getElementById('financeEmptyState');
    const card    = document.getElementById('financeTableCard');

    if (!tbody) return;

    if (transactions.length === 0) {
      tbody.innerHTML = '';
      if (empty) empty.style.display = 'flex';
      const tw = card?.querySelector('.table-wrapper');
      if (tw) tw.style.display = 'none';
      return;
    }

    if (empty) empty.style.display = 'none';
    const tw = card?.querySelector('.table-wrapper');
    if (tw) tw.style.display = '';

    tbody.innerHTML = transactions.map(t => {
      const amtClass  = t.type === 'revenue' ? 'amount-revenue' : 'amount-expense';
      const amtSign   = t.type === 'revenue' ? '+' : '-';
      const isAutoGen = !!t.sourceLoadId;
      const actions   = isAutoGen
        ? `<span style="font-size:0.73rem;color:var(--text-muted);white-space:nowrap;">Auto — from Load</span>`
        : `<div style="display:flex;gap:6px;">
             <button class="btn btn-ghost btn-sm btn-icon" title="Edit" data-edit-trans="${t.id}">
               <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
             </button>
             <button class="btn btn-danger btn-sm btn-icon" title="Delete" data-delete-trans="${t.id}">
               <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
             </button>
           </div>`;

      return `
        <tr>
          <td>${formatDate(t.date)}</td>
          <td><span class="badge badge-${t.type}">${capitalize(t.type)}</span></td>
          <td>${escapeHtml(t.category)}</td>
          <td>${escapeHtml(t.description) || '<span style="color:var(--text-muted)">—</span>'}</td>
          <td class="${amtClass}">${amtSign}${formatCurrency(t.amount)}</td>
          <td>${actions}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-edit-trans]').forEach(btn => {
      btn.addEventListener('click', () => openTransactionModal(btn.dataset.editTrans));
    });

    tbody.querySelectorAll('[data-delete-trans]').forEach(btn => {
      btn.addEventListener('click', () => deleteTransaction(btn.dataset.deleteTrans));
    });
  }

  function showFinanceEmptyState(msg) {
    const empty = document.getElementById('financeEmptyState');
    const tw    = document.querySelector('#financeTableCard .table-wrapper');
    const strip = document.getElementById('financeSummaryStrip');
    if (strip) strip.style.display = 'none';
    if (tw)    tw.style.display    = 'none';
    if (empty) {
      empty.style.display = 'flex';
      const p = empty.querySelector('p');
      if (p) p.textContent = msg || 'No transactions yet';
    }
  }

  // ── Summary Calculations ───────────────────────────────────────────
  function getTruckSummary(truckId) {
    if (!truckId) return { revenue: 0, expenses: 0, net: 0 };
    const txns     = getTransactionsByTruck(truckId);
    const revenue  = txns.filter(t => t.type === 'revenue').reduce((s, t) => s + (t.amount || 0), 0);
    const expenses = txns.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount || 0), 0);
    return { revenue, expenses, net: revenue - expenses };
  }

  function getAllSummary() {
    const revenue  = AppState.transactions.filter(t => t.type === 'revenue').reduce((s, t) => s + (t.amount || 0), 0);
    const expenses = AppState.transactions.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount || 0), 0);
    return { revenue, expenses, net: revenue - expenses };
  }

  function getTransactionsByTruck(truckId) {
    return AppState.transactions.filter(t => t.truckId === truckId);
  }

  // ── Helpers ────────────────────────────────────────────────────────
  function clearTransactionErrors() {
    ['transactionTruck', 'transactionDate', 'transactionCategory', 'transactionAmount'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('form-control--error');
    });
    ['transactionTruckError', 'transactionDateError', 'transactionCategoryError', 'transactionAmountError'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
  }

  function showTransError(elId, msg) {
    const el = document.getElementById(elId);
    if (el) el.textContent = msg;
  }

  function capitalize(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
  }

  return {
    init,
    renderFinanceView,
    getTruckSummary,
    getAllSummary,
    getTransactionsByTruck,
    openTransactionModal,
    syncLoadTransaction,
    removeLoadTransaction,
    EXPENSE_CATEGORIES,
    REVENUE_CATEGORIES
  };
})();
