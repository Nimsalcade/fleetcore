/* ═══════════════════════════════════════════════════════════════════
   FleetCore — fleet.js
   Truck CRUD, fleet grid render, status management
   ═══════════════════════════════════════════════════════════════════ */

const Fleet = (() => {
  let editingTruckId  = null;
  let activeFilter    = 'all';
  let searchQuery     = '';

  // ── Init ───────────────────────────────────────────────────────────
  function init() {
    document.getElementById('addTruckBtn').addEventListener('click', () => openTruckModal(null));

    document.getElementById('truckForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveTruck();
    });

    document.getElementById('fleetSearch').addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderFleetTable();
    });

    document.getElementById('statusFilter').addEventListener('click', (e) => {
      const pill = e.target.closest('.pill');
      if (!pill) return;
      document.querySelectorAll('#statusFilter .pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      activeFilter = pill.dataset.status;
      renderFleetTable();
    });

    document.getElementById('assignDriverForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const truckId = document.getElementById('assignDriverTruckId').value;
      const driverId = document.getElementById('assignDriverSelect').value;
      if (!driverId) { showToast('Select a driver to assign', 'info'); return; }
      assignDriver(truckId, driverId);
      closeModal('assignDriverModal');
    });
  }

  // ── Open Truck Modal ───────────────────────────────────────────────
  function openTruckModal(truckId) {
    editingTruckId = truckId;
    clearTruckErrors();

    const titleEl = document.getElementById('truckModalTitle');

    if (truckId) {
      const truck = getTruckById(truckId);
      if (!truck) return;
      titleEl.textContent = 'Edit Truck';
      document.getElementById('truckNumber').value   = truck.truckNumber  || '';
      document.getElementById('licensePlate').value  = truck.licensePlate || '';
      document.getElementById('truckModel').value    = truck.model        || 'Semi-Truck';
      document.getElementById('truckYear').value     = truck.year         || '';
      document.getElementById('truckNotes').value    = truck.notes        || '';
      const statusRadio = document.querySelector(`input[name="truckStatus"][value="${truck.status}"]`);
      if (statusRadio) statusRadio.checked = true;
    } else {
      titleEl.textContent = 'Add Truck';
      document.getElementById('truckForm').reset();
      const activeRadio = document.querySelector('input[name="truckStatus"][value="active"]');
      if (activeRadio) activeRadio.checked = true;
    }

    openModal('truckModal');
  }

  // ── Save Truck ─────────────────────────────────────────────────────
  function saveTruck() {
    clearTruckErrors();

    const truckNumber  = document.getElementById('truckNumber').value.trim();
    const licensePlate = document.getElementById('licensePlate').value.trim();
    const model        = document.getElementById('truckModel').value;
    const year         = document.getElementById('truckYear').value;
    const notes        = document.getElementById('truckNotes').value.trim();
    const statusRadio  = document.querySelector('input[name="truckStatus"]:checked');
    const status       = statusRadio ? statusRadio.value : 'active';

    let valid = true;

    if (!truckNumber) {
      showFieldError('truckNumberError', 'Truck number is required');
      document.getElementById('truckNumber').classList.add('form-control--error');
      valid = false;
    }

    if (!valid) return;

    if (editingTruckId) {
      const idx = AppState.trucks.findIndex(t => t.id === editingTruckId);
      if (idx !== -1) {
        AppState.trucks[idx] = Object.assign(AppState.trucks[idx], {
          truckNumber, licensePlate, model,
          year: year ? parseInt(year) : null,
          status, notes
        });
        showToast(`Truck ${truckNumber} updated`, 'success');
      }
    } else {
      const newTruck = {
        id: generateId(),
        truckNumber, licensePlate, model,
        year: year ? parseInt(year) : null,
        status, notes,
        assignedDriverId: null,
        createdAt: new Date().toISOString()
      };
      AppState.trucks.push(newTruck);
      showToast(`Truck ${truckNumber} added`, 'success');
    }

    saveData();
    renderFleetTable();
    populateTruckDropdowns();
    closeModal('truckModal');
  }

  // ── Delete Truck ───────────────────────────────────────────────────
  function deleteTruck(truckId) {
    const truck = getTruckById(truckId);
    if (!truck) return;

    const txnCount = AppState.transactions.filter(t => t.truckId === truckId).length;
    const warnMsg  = txnCount > 0
      ? `<strong>Delete "${truck.truckNumber}"?</strong><br>This will also delete <strong>${txnCount} transaction(s)</strong>. This action cannot be undone.`
      : `<strong>Delete "${truck.truckNumber}"?</strong><br>This action cannot be undone.`;

    showConfirm('Delete Truck', warnMsg, () => {
      if (truck.assignedDriverId) {
        const driver = AppState.drivers.find(d => d.id === truck.assignedDriverId);
        if (driver) driver.assignedTruckId = null;
      }
      AppState.trucks = AppState.trucks.filter(t => t.id !== truckId);
      AppState.transactions = AppState.transactions.filter(t => t.truckId !== truckId);
      saveData();
      renderFleetTable();
      populateTruckDropdowns();
      if (typeof Drivers !== 'undefined') Drivers.renderDrivers();
      showToast(`Truck ${truck.truckNumber} deleted`, 'success');
    }, 'Delete');
  }

  // ── Assign Driver ──────────────────────────────────────────────────
  function assignDriver(truckId, driverId) {
    const truck = getTruckById(truckId);
    const driver = AppState.drivers.find(d => d.id === driverId);
    if (!truck || !driver) return;

    if (truck.assignedDriverId) {
      const prev = AppState.drivers.find(d => d.id === truck.assignedDriverId);
      if (prev) prev.assignedTruckId = null;
    }

    if (driver.assignedTruckId) {
      const prevTruck = getTruckById(driver.assignedTruckId);
      if (prevTruck) prevTruck.assignedDriverId = null;
    }

    truck.assignedDriverId = driverId;
    driver.assignedTruckId = truckId;

    const affectedLoads = AppState.loads.filter(l => l.assignedDriverId === driverId);
    affectedLoads.forEach(l => Finance.syncLoadTransaction(l));

    saveData();
    renderFleetTable();
    populateTruckDropdowns();
    if (typeof Drivers !== 'undefined') Drivers.renderDrivers();
    showToast(`${driver.firstName} ${driver.lastName} assigned to ${truck.truckNumber}`, 'success');
  }

  // ── Release Driver ─────────────────────────────────────────────────
  function releaseDriver(truckId) {
    const truck = getTruckById(truckId);
    if (!truck || !truck.assignedDriverId) return;
    const driver = AppState.drivers.find(d => d.id === truck.assignedDriverId);
    if (driver) driver.assignedTruckId = null;
    truck.assignedDriverId = null;

    const affectedLoads = driver ? AppState.loads.filter(l => l.assignedDriverId === driver.id) : [];
    affectedLoads.forEach(l => Finance.syncLoadTransaction(l));

    saveData();
    renderFleetTable();
    populateTruckDropdowns();
    if (typeof Drivers !== 'undefined') Drivers.renderDrivers();
    showToast(`Driver released from ${truck.truckNumber}`, 'success');
  }

  // ── Open Assign Driver Modal ───────────────────────────────────────
  function openAssignDriverModal(truckId) {
    const truck = getTruckById(truckId);
    if (!truck) return;

    document.getElementById('assignDriverTruckId').value = truckId;
    document.getElementById('assignDriverModalTitle').textContent = `Assign Driver to ${truck.truckNumber}`;

    const select = document.getElementById('assignDriverSelect');
    select.innerHTML = '<option value="">— Select a driver —</option>';
    const available = AppState.drivers.filter(d => !d.assignedTruckId || d.assignedTruckId === truckId);
    if (available.length === 0) {
      select.innerHTML = '<option value="">No unassigned drivers available</option>';
    } else {
      available.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = `${d.firstName} ${d.lastName}${d.cdlNumber ? ' — CDL: ' + d.cdlNumber : ''}`;
        select.appendChild(opt);
      });
    }

    openModal('assignDriverModal');
  }

  // ── Render Fleet Grid ──────────────────────────────────────────────
  function renderFleetTable() {
    const grid = document.getElementById('fleetGrid');
    if (!grid) return;

    let trucks = AppState.trucks;

    if (activeFilter !== 'all') {
      trucks = trucks.filter(t => t.status === activeFilter);
    }

    if (searchQuery) {
      trucks = trucks.filter(t => {
        const driver = AppState.drivers.find(d => d.id === t.assignedDriverId);
        const driverName = driver ? `${driver.firstName} ${driver.lastName}`.toLowerCase() : '';
        return (
          (t.truckNumber  || '').toLowerCase().includes(searchQuery) ||
          driverName.includes(searchQuery) ||
          (t.licensePlate || '').toLowerCase().includes(searchQuery) ||
          (t.model        || '').toLowerCase().includes(searchQuery)
        );
      });
    }

    if (trucks.length === 0) {
      grid.innerHTML = buildEmptyFleetState();
      return;
    }

    grid.innerHTML = trucks.map(truck => buildTruckCard(truck)).join('');

    grid.querySelectorAll('[data-edit-truck]').forEach(btn => {
      btn.addEventListener('click', () => openTruckModal(btn.dataset.editTruck));
    });

    grid.querySelectorAll('[data-delete-truck]').forEach(btn => {
      btn.addEventListener('click', () => deleteTruck(btn.dataset.deleteTruck));
    });

    grid.querySelectorAll('[data-assign-driver-truck]').forEach(btn => {
      btn.addEventListener('click', () => openAssignDriverModal(btn.dataset.assignDriverTruck));
    });

    grid.querySelectorAll('[data-release-driver-truck]').forEach(btn => {
      btn.addEventListener('click', () => releaseDriver(btn.dataset.releaseDriverTruck));
    });
  }

  function buildTruckCard(truck) {
    const summary  = Finance.getTruckSummary(truck.id);
    const netClass = summary.net >= 0 ? 'positive' : 'negative';
    const netVal   = formatCurrency(summary.net);
    const statusClass = `badge-${truck.status}`;
    const statusLabel = truck.status.charAt(0).toUpperCase() + truck.status.slice(1);

    const driver = AppState.drivers.find(d => d.id === truck.assignedDriverId);
    const driverDisplay = driver
      ? escapeHtml(`${driver.firstName} ${driver.lastName}`)
      : '<span style="color:var(--text-muted)">Unassigned</span>';

    const assignBtn = driver
      ? `<button class="btn btn-ghost btn-sm" data-release-driver-truck="${truck.id}" style="font-size:0.75rem;">
           <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
           Release
         </button>`
      : `<button class="btn btn-ghost btn-sm" data-assign-driver-truck="${truck.id}" style="font-size:0.75rem;">
           <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
           Assign
         </button>`;

    return `
      <div class="truck-card">
        <div class="truck-card__header">
          <div>
            <div class="truck-card__number">${escapeHtml(truck.truckNumber)}</div>
            <div class="truck-card__model">${escapeHtml(truck.model || '')}${truck.year ? ' · ' + truck.year : ''}</div>
          </div>
          <span class="badge ${statusClass}">${statusLabel}</span>
        </div>
        <div class="truck-card__info">
          <div class="truck-card__row">
            <span class="truck-card__row-label">Driver</span>
            <span class="truck-card__row-value">${driverDisplay}</span>
          </div>
          ${truck.licensePlate ? `
          <div class="truck-card__row">
            <span class="truck-card__row-label">Plate</span>
            <span class="truck-card__row-value">${escapeHtml(truck.licensePlate)}</span>
          </div>` : ''}
          <div class="truck-card__row">
            <span class="truck-card__row-label">Revenue</span>
            <span class="truck-card__row-value" style="color:var(--success)">${formatCurrency(summary.revenue)}</span>
          </div>
          <div class="truck-card__row">
            <span class="truck-card__row-label">Expenses</span>
            <span class="truck-card__row-value" style="color:var(--danger)">${formatCurrency(summary.expenses)}</span>
          </div>
        </div>
        <div class="truck-card__footer">
          <span class="truck-card__net ${netClass}">Net: ${netVal}</span>
          <div class="truck-card__actions">
            ${assignBtn}
            <button class="btn btn-ghost btn-sm" data-edit-truck="${truck.id}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              Edit
            </button>
            <button class="btn btn-danger btn-sm" data-delete-truck="${truck.id}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
              Delete
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function buildEmptyFleetState() {
    const isFiltered = activeFilter !== 'all' || searchQuery;
    if (isFiltered) {
      return `<div class="empty-state" style="grid-column:1/-1;">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <p>No trucks match your search</p>
        <span>Try adjusting your filter or search term</span>
      </div>`;
    }
    return `<div class="empty-state" style="grid-column:1/-1;">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 3H15V16H1V3Z" stroke-linejoin="round"/><path d="M15 7H19L23 11V16H15V7Z" stroke-linejoin="round"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
      <p>No trucks in your fleet yet</p>
      <span>Add your first truck to get started</span>
      <button class="btn btn-primary" onclick="Fleet.openTruckModal(null)">Add Truck</button>
    </div>`;
  }

  // ── Populate Dropdowns ─────────────────────────────────────────────
  function populateTruckDropdowns() {
    document.querySelectorAll('.truck-select').forEach(select => {
      const currentVal = select.value;
      const keepFirst  = select.id === 'reportTruckSelect';
      select.innerHTML = keepFirst
        ? '<option value="">All Trucks</option>'
        : '<option value="">— Select a truck —</option>';

      AppState.trucks.forEach(truck => {
        const driver = AppState.drivers.find(d => d.id === truck.assignedDriverId);
        const label  = driver
          ? `${truck.truckNumber} — ${driver.firstName} ${driver.lastName}`
          : `${truck.truckNumber} — Unassigned`;
        const opt = document.createElement('option');
        opt.value       = truck.id;
        opt.textContent = label;
        select.appendChild(opt);
      });

      if (currentVal && AppState.trucks.some(t => t.id === currentVal)) {
        select.value = currentVal;
      }
    });
  }

  // ── Utilities ──────────────────────────────────────────────────────
  function getTruckById(id) {
    return AppState.trucks.find(t => t.id === id) || null;
  }

  function clearTruckErrors() {
    ['truckNumber'].forEach(f => {
      const el = document.getElementById(f);
      if (el) el.classList.remove('form-control--error');
    });
    ['truckNumberError'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
  }

  function showFieldError(elId, msg) {
    const el = document.getElementById(elId);
    if (el) el.textContent = msg;
  }

  return {
    init,
    renderFleetTable,
    getTruckById,
    populateTruckDropdowns,
    openTruckModal,
    assignDriver,
    releaseDriver,
    openAssignDriverModal
  };
})();

// ── Escape HTML ────────────────────────────────────────────────────
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
