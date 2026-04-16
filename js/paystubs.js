/* ═══════════════════════════════════════════════════════════════════
   FleetCore — paystubs.js
   Paystub generation, deductions, approval workflow, print
   ═══════════════════════════════════════════════════════════════════ */

const Paystubs = (() => {
  let currentDriverFilter = '';
  let currentPaystubId    = null;

  // ── Init ───────────────────────────────────────────────────────────
  function init() {
    document.getElementById('generatePaystubBtn').addEventListener('click', openGeneratePaystubModal);

    document.getElementById('confirmGeneratePaystubBtn').addEventListener('click', generatePaystub);

    document.getElementById('paystubDriverFilter').addEventListener('change', (e) => {
      currentDriverFilter = e.target.value;
      renderPaystubs();
    });

    document.getElementById('deductionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveDeduction();
    });

    document.getElementById('printPaystubBtn').addEventListener('click', () => {
      window.print();
    });
  }

  // ── Open Generate Modal ────────────────────────────────────────────
  function openGeneratePaystubModal() {
    if (AppState.drivers.length === 0) {
      showToast('No drivers found. Add a driver first.', 'info');
      return;
    }

    const select = document.getElementById('generatePaystubDriverSelect');
    select.innerHTML = '<option value="">— Select a driver —</option>';
    AppState.drivers.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = `${d.firstName} ${d.lastName}`;
      select.appendChild(opt);
    });

    const now     = new Date();
    const weekEnd = now.toISOString().split('T')[0];
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const rangeEl = document.getElementById('generatePaystubWeekRange');
    if (rangeEl) rangeEl.textContent = `${formatDate(weekStart)} — ${formatDate(weekEnd)}`;

    openModal('generatePaystubModal');
  }

  // ── Generate Paystub ───────────────────────────────────────────────
  function generatePaystub() {
    const driverId = document.getElementById('generatePaystubDriverSelect').value;
    if (!driverId) { showToast('Select a driver', 'info'); return; }

    const driver = AppState.drivers.find(d => d.id === driverId);
    if (!driver) return;

    const now      = new Date();
    const weekEnd  = now.toISOString().split('T')[0];
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const existingDraft = AppState.paystubs.find(p =>
      p.driverId === driverId &&
      p.status === 'draft' &&
      p.weekStart === weekStart
    );

    if (existingDraft) {
      showToast('A draft paystub already exists for this driver this week', 'info');
      closeModal('generatePaystubModal');
      renderPaystubs();
      return;
    }

    const loads = AppState.loads.filter(l =>
      l.assignedDriverId === driverId &&
      l.status === 'completed' &&
      l.completedAt &&
      l.completedAt.split('T')[0] >= weekStart
    );

    const loadIds   = loads.map(l => l.id);
    const totalMiles = loads.reduce((s, l) => s + (parseFloat(l.totalMiles) || 0), 0);
    const grossPay   = parseFloat((totalMiles * (parseFloat(driver.ratePerMile) || 0)).toFixed(2));

    const paystub = {
      id: generateId(),
      driverId,
      weekStart,
      weekEnd,
      loadIds,
      totalMiles,
      grossPay,
      deductions: [],
      netPay: grossPay,
      status: 'draft',
      approvedAt: null,
      createdAt: new Date().toISOString()
    };

    AppState.paystubs.push(paystub);
    saveData();
    renderPaystubs();
    closeModal('generatePaystubModal');
    showToast(`Paystub generated for ${driver.firstName} ${driver.lastName}`, 'success');
  }

  // ── Approve Paystub ────────────────────────────────────────────────
  function approvePaystub(paystubId) {
    const ps = AppState.paystubs.find(p => p.id === paystubId);
    if (!ps || ps.status === 'approved') return;

    showConfirm(
      'Approve Paystub',
      'Approve and lock this paystub? This <strong>cannot be undone</strong>.',
      () => {
        ps.status     = 'approved';
        ps.approvedAt = new Date().toISOString();
        saveData();
        renderPaystubs();
        if (document.getElementById('paystubDetailModal')?.classList.contains('open')) {
          openPaystubDetail(paystubId);
        }
        showToast('Paystub approved and locked', 'success');
      },
      'Approve & Lock'
    );
  }

  // ── Delete Paystub ─────────────────────────────────────────────────
  function deletePaystub(paystubId) {
    const ps = AppState.paystubs.find(p => p.id === paystubId);
    if (!ps) return;
    if (ps.status === 'approved') {
      showToast('Cannot delete an approved paystub', 'info');
      return;
    }
    showConfirm('Delete Paystub', 'Delete this draft paystub? This cannot be undone.', () => {
      AppState.paystubs = AppState.paystubs.filter(p => p.id !== paystubId);
      saveData();
      renderPaystubs();
      showToast('Paystub deleted', 'success');
    }, 'Delete');
  }

  // ── Open Paystub Detail ────────────────────────────────────────────
  function openPaystubDetail(paystubId) {
    currentPaystubId = paystubId;
    const ps = AppState.paystubs.find(p => p.id === paystubId);
    if (!ps) return;

    const driver  = AppState.drivers.find(d => d.id === ps.driverId);
    const company = AppState.settings.companyName || 'My Fleet';
    const isApproved = ps.status === 'approved';

    const loadsHtml = ps.loadIds.length > 0
      ? `<table class="data-table" style="margin-bottom:12px;">
           <thead>
             <tr>
               <th>Load #</th>
               <th>Route</th>
               <th>Miles</th>
               <th>Rate/Mi</th>
               <th>Subtotal</th>
             </tr>
           </thead>
           <tbody>
             ${ps.loadIds.map(lid => {
               const load = AppState.loads.find(l => l.id === lid);
               if (!load) return `<tr><td colspan="5" style="color:var(--text-muted);">[Load deleted]</td></tr>`;
               const route = buildLoadRoute(load);
               const miles = parseFloat(load.totalMiles) || 0;
               const rate  = parseFloat(driver?.ratePerMile) || 0;
               return `<tr>
                 <td>${escapeHtml(load.loadNumber)}</td>
                 <td>${escapeHtml(route)}</td>
                 <td>${miles.toLocaleString()}</td>
                 <td>$${rate.toFixed(3)}</td>
                 <td>${formatCurrency(miles * rate)}</td>
               </tr>`;
             }).join('')}
           </tbody>
         </table>`
      : `<p style="color:var(--text-muted);font-size:0.85rem;margin-bottom:12px;">No completed loads in this period.</p>`;

    const deductionTotal = ps.deductions.reduce((s, d) => s + (parseFloat(d.amount) || 0), 0);

    const deductionsHtml = ps.deductions.length > 0
      ? `<table class="data-table" style="margin-bottom:8px;">
           <thead><tr><th>Description</th><th>Amount</th>${!isApproved ? '<th></th>' : ''}</tr></thead>
           <tbody>
             ${ps.deductions.map(d => `
               <tr>
                 <td>${escapeHtml(d.description)}</td>
                 <td style="color:var(--danger);">-${formatCurrency(d.amount)}</td>
                 ${!isApproved ? `<td><button class="btn btn-danger btn-sm btn-icon" onclick="Paystubs.removeDeduction('${paystubId}','${d.id}')">
                   <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
                 </button></td>` : ''}
               </tr>
             `).join('')}
           </tbody>
         </table>`
      : `<p style="color:var(--text-muted);font-size:0.85rem;margin-bottom:8px;">No deductions.</p>`;

    const content = document.getElementById('paystubDetailContent');
    if (!content) return;

    content.innerHTML = `
      <div class="paystub-header">
        <div>
          <div class="paystub-company-name">${escapeHtml(company)}</div>
          <div class="paystub-meta">Pay Statement</div>
        </div>
        <div style="text-align:right;">
          <div class="paystub-meta">Driver: <strong style="color:var(--text-primary);">${driver ? escapeHtml(driver.firstName + ' ' + driver.lastName) : 'Unknown'}</strong></div>
          <div class="paystub-meta">Period: ${formatDate(ps.weekStart)} — ${formatDate(ps.weekEnd)}</div>
          <div class="paystub-meta">Status: <span class="badge badge-${ps.status}">${ps.status.charAt(0).toUpperCase() + ps.status.slice(1)}</span></div>
        </div>
      </div>

      <h4 style="font-size:0.85rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:10px;">Load Summary</h4>
      ${loadsHtml}

      <h4 style="font-size:0.85rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:.05em;margin-bottom:10px;">Deductions</h4>
      ${deductionsHtml}

      ${!isApproved ? `
        <button class="btn btn-ghost btn-sm" onclick="Paystubs.openAddDeductionModal('${paystubId}')" style="margin-bottom:20px;">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add Deduction
        </button>
      ` : ''}

      <div class="paystub-totals">
        <div class="paystub-total-item">
          <span class="paystub-total-label">Total Miles</span>
          <span class="paystub-total-value">${ps.totalMiles.toLocaleString()} mi</span>
        </div>
        <div class="paystub-total-item">
          <span class="paystub-total-label">Rate Per Mile</span>
          <span class="paystub-total-value">$${(driver?.ratePerMile || 0).toFixed ? parseFloat(driver?.ratePerMile || 0).toFixed(3) : '0.000'}</span>
        </div>
        <div class="paystub-total-item">
          <span class="paystub-total-label">Gross Pay</span>
          <span class="paystub-total-value">${formatCurrency(ps.grossPay)}</span>
        </div>
        <div class="paystub-total-item">
          <span class="paystub-total-label">Deductions</span>
          <span class="paystub-total-value" style="color:var(--danger);">-${formatCurrency(deductionTotal)}</span>
        </div>
      </div>

      <div style="margin-top:16px;padding-top:16px;border-top:2px solid var(--accent);display:flex;align-items:center;justify-content:space-between;">
        <span style="font-size:1rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;">Net Pay</span>
        <span class="paystub-total-value net" style="font-size:1.6rem;">${formatCurrency(ps.netPay)}</span>
      </div>

      ${!isApproved ? `
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;">
          <button class="btn btn-warning" onclick="Paystubs.approvePaystub('${paystubId}')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>
            Approve &amp; Lock
          </button>
        </div>
      ` : `
        <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);">
          <span style="font-size:0.78rem;color:var(--text-muted);">Approved ${formatDate(ps.approvedAt?.split('T')[0])}</span>
        </div>
      `}
    `;

    openModal('paystubDetailModal');
  }

  // ── Add Deduction Modal ────────────────────────────────────────────
  function openAddDeductionModal(paystubId) {
    currentPaystubId = paystubId;
    document.getElementById('deductionPaystubId').value = paystubId;
    document.getElementById('deductionDescription').value = '';
    document.getElementById('deductionAmount').value = '';
    document.getElementById('deductionDescriptionError').textContent = '';
    document.getElementById('deductionAmountError').textContent = '';
    document.getElementById('deductionDescription').classList.remove('form-control--error');
    document.getElementById('deductionAmount').classList.remove('form-control--error');
    openModal('deductionModal');
  }

  // ── Save Deduction ─────────────────────────────────────────────────
  function saveDeduction() {
    const paystubId   = document.getElementById('deductionPaystubId').value;
    const description = document.getElementById('deductionDescription').value.trim();
    const amountRaw   = document.getElementById('deductionAmount').value;
    const amount      = parseFloat(amountRaw);

    let valid = true;

    if (!description) {
      document.getElementById('deductionDescriptionError').textContent = 'Description is required';
      document.getElementById('deductionDescription').classList.add('form-control--error');
      valid = false;
    }

    if (!amountRaw || isNaN(amount) || amount <= 0) {
      document.getElementById('deductionAmountError').textContent = 'Enter a valid positive amount';
      document.getElementById('deductionAmount').classList.add('form-control--error');
      valid = false;
    }

    if (!valid) return;

    const ps = AppState.paystubs.find(p => p.id === paystubId);
    if (!ps || ps.status === 'approved') {
      showToast('Cannot modify an approved paystub', 'info');
      return;
    }

    ps.deductions.push({ id: generateId(), description, amount });
    recalcNetPay(ps);
    saveData();
    closeModal('deductionModal');
    openPaystubDetail(paystubId);
    showToast('Deduction added', 'success');
  }

  // ── Remove Deduction ───────────────────────────────────────────────
  function removeDeduction(paystubId, deductionId) {
    const ps = AppState.paystubs.find(p => p.id === paystubId);
    if (!ps || ps.status === 'approved') return;
    ps.deductions = ps.deductions.filter(d => d.id !== deductionId);
    recalcNetPay(ps);
    saveData();
    openPaystubDetail(paystubId);
    showToast('Deduction removed', 'success');
  }

  // ── Render Paystubs ────────────────────────────────────────────────
  function renderPaystubs() {
    populatePaystubDriverFilter();

    const tbody = document.getElementById('paystubsTableBody');
    const empty = document.getElementById('paystubsEmptyState');
    const card  = document.getElementById('paystubsTableCard');
    if (!tbody) return;

    let stubs = AppState.paystubs;

    if (currentDriverFilter) {
      stubs = stubs.filter(p => p.driverId === currentDriverFilter);
    }

    stubs = stubs.slice().sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );

    if (stubs.length === 0) {
      tbody.innerHTML = '';
      if (empty) empty.style.display = 'flex';
      const tw = card?.querySelector('.table-wrapper');
      if (tw) tw.style.display = 'none';
      return;
    }

    if (empty) empty.style.display = 'none';
    const tw = card?.querySelector('.table-wrapper');
    if (tw) tw.style.display = '';

    tbody.innerHTML = stubs.map(ps => {
      const driver = AppState.drivers.find(d => d.id === ps.driverId);
      const driverName = driver
        ? escapeHtml(`${driver.firstName} ${driver.lastName}`)
        : '<span style="color:var(--text-muted)">Unknown</span>';
      const deductionTotal = ps.deductions.reduce((s, d) => s + (parseFloat(d.amount) || 0), 0);
      const statusClass    = ps.status === 'approved' ? 'badge-approved' : 'badge-draft';
      const isApproved     = ps.status === 'approved';

      return `
        <tr>
          <td style="font-weight:600;color:var(--text-primary);">${driverName}</td>
          <td style="font-size:0.82rem;">${formatDate(ps.weekStart)} — ${formatDate(ps.weekEnd)}</td>
          <td>${ps.loadIds.length}</td>
          <td>${ps.totalMiles.toLocaleString()} mi</td>
          <td style="color:var(--success);">${formatCurrency(ps.grossPay)}</td>
          <td style="color:var(--danger);">${deductionTotal > 0 ? '-' + formatCurrency(deductionTotal) : '—'}</td>
          <td style="font-weight:700;">${formatCurrency(ps.netPay)}</td>
          <td><span class="badge ${statusClass}">${ps.status.charAt(0).toUpperCase() + ps.status.slice(1)}</span></td>
          <td>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn btn-ghost btn-sm" data-view-paystub="${ps.id}">View</button>
              ${!isApproved ? `<button class="btn btn-warning btn-sm" data-approve-paystub="${ps.id}">Approve</button>` : ''}
              ${!isApproved ? `<button class="btn btn-danger btn-sm btn-icon" data-delete-paystub="${ps.id}" title="Delete">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
              </button>` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-view-paystub]').forEach(btn => {
      btn.addEventListener('click', () => openPaystubDetail(btn.dataset.viewPaystub));
    });

    tbody.querySelectorAll('[data-approve-paystub]').forEach(btn => {
      btn.addEventListener('click', () => approvePaystub(btn.dataset.approvePaystub));
    });

    tbody.querySelectorAll('[data-delete-paystub]').forEach(btn => {
      btn.addEventListener('click', () => deletePaystub(btn.dataset.deletePaystub));
    });
  }

  // ── Populate Driver Filter Dropdown ────────────────────────────────
  function populatePaystubDriverFilter() {
    const select = document.getElementById('paystubDriverFilter');
    if (!select) return;
    const current = select.value;
    select.innerHTML = '<option value="">All Drivers</option>';
    AppState.drivers.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = `${d.firstName} ${d.lastName}`;
      if (d.id === currentDriverFilter) opt.selected = true;
      select.appendChild(opt);
    });
    if (current && AppState.drivers.some(d => d.id === current)) {
      select.value = current;
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────
  function recalcNetPay(ps) {
    ps.netPay = parseFloat(
      (ps.grossPay - ps.deductions.reduce((s, d) => s + (parseFloat(d.amount) || 0), 0)).toFixed(2)
    );
  }

  function buildLoadRoute(load) {
    const pickup   = [load.pickupCity, load.pickupState].filter(Boolean).join(', ');
    const delivery = [load.deliveryCity, load.deliveryState].filter(Boolean).join(', ');
    if (pickup && delivery) return `${pickup} → ${delivery}`;
    return pickup || delivery || '—';
  }

  return {
    init,
    renderPaystubs,
    approvePaystub,
    openPaystubDetail,
    openAddDeductionModal,
    removeDeduction
  };
})();
