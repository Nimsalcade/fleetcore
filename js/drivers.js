/* ═══════════════════════════════════════════════════════════════════
   FleetCore — drivers.js
   Driver CRUD, CDL tracking, truck assignment
   ═══════════════════════════════════════════════════════════════════ */

const Drivers = (() => {
  let editingDriverId = null;
  let searchQuery = '';

  // ── Init ───────────────────────────────────────────────────────────
  function init() {
    document.getElementById('addDriverBtn').addEventListener('click', () => openDriverModal(null));

    document.getElementById('driverForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveDriver();
    });

    document.getElementById('driverSearch').addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderDrivers();
    });

    document.getElementById('assignTruckForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const driverId = document.getElementById('assignTruckDriverId').value;
      const truckId  = document.getElementById('assignTruckSelect').value;
      if (!truckId) { showToast('Select a truck to assign', 'info'); return; }
      assignTruck(driverId, truckId);
      closeModal('assignTruckModal');
    });
  }

  // ── Open Driver Modal ──────────────────────────────────────────────
  function openDriverModal(driverId) {
    editingDriverId = driverId;
    clearDriverErrors();

    const titleEl = document.getElementById('driverModalTitle');

    if (driverId) {
      const driver = getDriverById(driverId);
      if (!driver) return;
      titleEl.textContent = 'Edit Driver';
      document.getElementById('driverFirstName').value    = driver.firstName    || '';
      document.getElementById('driverLastName').value     = driver.lastName     || '';
      document.getElementById('driverPhone').value        = driver.phone        || '';
      document.getElementById('driverEmail').value        = driver.email        || '';
      document.getElementById('driverCdlNumber').value    = driver.cdlNumber    || '';
      document.getElementById('driverCdlExpiry').value    = driver.cdlExpiry    || '';
      document.getElementById('driverRatePerMile').value  = driver.ratePerMile  || '';
      document.getElementById('driverNotes').value        = driver.notes        || '';
    } else {
      titleEl.textContent = 'Add Driver';
      document.getElementById('driverForm').reset();
    }

    openModal('driverModal');
  }

  // ── Save Driver ────────────────────────────────────────────────────
  function saveDriver() {
    clearDriverErrors();

    const firstName   = document.getElementById('driverFirstName').value.trim();
    const lastName    = document.getElementById('driverLastName').value.trim();
    const phone       = document.getElementById('driverPhone').value.trim();
    const email       = document.getElementById('driverEmail').value.trim();
    const cdlNumber   = document.getElementById('driverCdlNumber').value.trim();
    const cdlExpiry   = document.getElementById('driverCdlExpiry').value;
    const ratePerMile = parseFloat(document.getElementById('driverRatePerMile').value) || 0;
    const notes       = document.getElementById('driverNotes').value.trim();

    let valid = true;

    if (!firstName) {
      showDriverError('driverFirstNameError', 'First name is required');
      document.getElementById('driverFirstName').classList.add('form-control--error');
      valid = false;
    }

    if (!lastName) {
      showDriverError('driverLastNameError', 'Last name is required');
      document.getElementById('driverLastName').classList.add('form-control--error');
      valid = false;
    }

    if (!valid) return;

    if (editingDriverId) {
      const idx = AppState.drivers.findIndex(d => d.id === editingDriverId);
      if (idx !== -1) {
        AppState.drivers[idx] = Object.assign(AppState.drivers[idx], {
          firstName, lastName, phone, email, cdlNumber, cdlExpiry, ratePerMile, notes
        });
        const affectedLoads = AppState.loads.filter(l => l.assignedDriverId === editingDriverId);
        affectedLoads.forEach(l => Finance.syncLoadTransaction(l));
        showToast(`${firstName} ${lastName} updated`, 'success');
      }
    } else {
      const newDriver = {
        id: generateId(),
        firstName, lastName, phone, email, cdlNumber, cdlExpiry, ratePerMile, notes,
        assignedTruckId: null,
        createdAt: new Date().toISOString()
      };
      AppState.drivers.push(newDriver);
      showToast(`${firstName} ${lastName} added`, 'success');
    }

    saveData();
    renderDrivers();
    populateDriverDropdowns();
    Fleet.populateTruckDropdowns();
    closeModal('driverModal');
  }

  // ── Delete Driver ──────────────────────────────────────────────────
  function deleteDriver(driverId) {
    const driver = getDriverById(driverId);
    if (!driver) return;

    showConfirm(
      'Delete Driver',
      `<strong>Delete "${driver.firstName} ${driver.lastName}"?</strong><br>This action cannot be undone.`,
      () => {
        if (driver.assignedTruckId) {
          const truck = Fleet.getTruckById(driver.assignedTruckId);
          if (truck) truck.assignedDriverId = null;
        }
        AppState.drivers = AppState.drivers.filter(d => d.id !== driverId);
        AppState.loads.forEach(l => {
          if (l.assignedDriverId === driverId) l.assignedDriverId = null;
        });
        saveData();
        renderDrivers();
        populateDriverDropdowns();
        Fleet.renderFleetTable();
        Fleet.populateTruckDropdowns();
        showToast(`${driver.firstName} ${driver.lastName} deleted`, 'success');
      },
      'Delete'
    );
  }

  // ── Assign Truck to Driver ─────────────────────────────────────────
  function assignTruck(driverId, truckId) {
    const driver = getDriverById(driverId);
    const truck  = Fleet.getTruckById(truckId);
    if (!driver || !truck) return;

    if (driver.assignedTruckId) {
      const prev = Fleet.getTruckById(driver.assignedTruckId);
      if (prev) prev.assignedDriverId = null;
    }

    if (truck.assignedDriverId) {
      const prev = AppState.drivers.find(d => d.id === truck.assignedDriverId);
      if (prev) prev.assignedTruckId = null;
    }

    driver.assignedTruckId = truckId;
    truck.assignedDriverId = driverId;

    const affectedLoads = AppState.loads.filter(l => l.assignedDriverId === driverId);
    affectedLoads.forEach(l => Finance.syncLoadTransaction(l));

    saveData();
    renderDrivers();
    Fleet.renderFleetTable();
    Fleet.populateTruckDropdowns();
    showToast(`${driver.firstName} ${driver.lastName} assigned to ${truck.truckNumber}`, 'success');
  }

  // ── Release Truck from Driver ──────────────────────────────────────
  function releaseTruck(driverId) {
    const driver = getDriverById(driverId);
    if (!driver || !driver.assignedTruckId) return;
    const truck = Fleet.getTruckById(driver.assignedTruckId);
    if (truck) truck.assignedDriverId = null;
    driver.assignedTruckId = null;

    const affectedLoads = AppState.loads.filter(l => l.assignedDriverId === driverId);
    affectedLoads.forEach(l => Finance.syncLoadTransaction(l));

    saveData();
    renderDrivers();
    Fleet.renderFleetTable();
    Fleet.populateTruckDropdowns();
    showToast('Truck released from driver', 'success');
  }

  // ── Open Assign Truck Modal ────────────────────────────────────────
  function openAssignTruckModal(driverId) {
    const driver = getDriverById(driverId);
    if (!driver) return;

    document.getElementById('assignTruckDriverId').value = driverId;
    document.getElementById('assignTruckModalTitle').textContent =
      `Assign Truck to ${driver.firstName} ${driver.lastName}`;

    const select = document.getElementById('assignTruckSelect');
    select.innerHTML = '<option value="">— Select a truck —</option>';
    const available = AppState.trucks.filter(t => !t.assignedDriverId || t.assignedDriverId === driverId);
    if (available.length === 0) {
      select.innerHTML = '<option value="">No unassigned trucks available</option>';
    } else {
      available.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = `${t.truckNumber}${t.licensePlate ? ' — ' + t.licensePlate : ''}`;
        select.appendChild(opt);
      });
    }

    openModal('assignTruckModal');
  }

  // ── CDL Warning ────────────────────────────────────────────────────
  function getCdlWarningClass(cdlExpiry) {
    if (!cdlExpiry) return null;
    const days = (new Date(cdlExpiry + 'T00:00:00') - new Date()) / (1000 * 60 * 60 * 24);
    if (days < 0) return 'expired';
    if (days < 60) return 'warning';
    return null;
  }

  // ── Render Drivers ─────────────────────────────────────────────────
  function renderDrivers() {
    const grid = document.getElementById('driverGrid');
    if (!grid) return;

    let drivers = AppState.drivers;

    if (searchQuery) {
      drivers = drivers.filter(d =>
        (`${d.firstName} ${d.lastName}`).toLowerCase().includes(searchQuery) ||
        (d.cdlNumber  || '').toLowerCase().includes(searchQuery) ||
        (d.phone      || '').toLowerCase().includes(searchQuery) ||
        (d.email      || '').toLowerCase().includes(searchQuery)
      );
    }

    if (drivers.length === 0) {
      const isFiltered = searchQuery;
      grid.innerHTML = isFiltered
        ? `<div class="empty-state" style="grid-column:1/-1;">
             <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
             <p>No drivers match your search</p>
             <span>Try adjusting your search term</span>
           </div>`
        : `<div class="empty-state" style="grid-column:1/-1;">
             <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
             <p>No drivers added yet</p>
             <span>Add your first driver to get started</span>
             <button class="btn btn-primary" onclick="Drivers.openDriverModal(null)">Add Driver</button>
           </div>`;
      return;
    }

    grid.innerHTML = drivers.map(driver => buildDriverCard(driver)).join('');

    grid.querySelectorAll('[data-edit-driver]').forEach(btn => {
      btn.addEventListener('click', () => openDriverModal(btn.dataset.editDriver));
    });

    grid.querySelectorAll('[data-delete-driver]').forEach(btn => {
      btn.addEventListener('click', () => deleteDriver(btn.dataset.deleteDriver));
    });

    grid.querySelectorAll('[data-assign-truck-driver]').forEach(btn => {
      btn.addEventListener('click', () => openAssignTruckModal(btn.dataset.assignTruckDriver));
    });

    grid.querySelectorAll('[data-release-truck-driver]').forEach(btn => {
      btn.addEventListener('click', () => releaseTruck(btn.dataset.releaseTruckDriver));
    });

    grid.querySelectorAll('[data-view-paystubs-driver]').forEach(btn => {
      btn.addEventListener('click', () => {
        switchSection('paystubs');
        const filterEl = document.getElementById('paystubDriverFilter');
        if (filterEl) {
          filterEl.value = btn.dataset.viewPaystubsDriver;
          Paystubs.renderPaystubs();
        }
      });
    });
  }

  function buildDriverCard(driver) {
    const truck = Fleet.getTruckById(driver.assignedTruckId);
    const truckDisplay = truck
      ? escapeHtml(truck.truckNumber)
      : '<span style="color:var(--text-muted)">No Truck Assigned</span>';

    const cdlWarn = getCdlWarningClass(driver.cdlExpiry);
    let cdlBadge = '';
    if (driver.cdlExpiry) {
      if (cdlWarn === 'expired') {
        cdlBadge = `<span class="badge badge-cdl-expired" style="margin-left:6px;">Expired</span>`;
      } else if (cdlWarn === 'warning') {
        cdlBadge = `<span class="badge badge-cdl-warning" style="margin-left:6px;">Expiring Soon</span>`;
      }
    }

    const assignTruckBtn = driver.assignedTruckId
      ? `<button class="btn btn-ghost btn-sm" data-release-truck-driver="${driver.id}" style="font-size:0.75rem;">
           <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
           Release Truck
         </button>`
      : `<button class="btn btn-ghost btn-sm" data-assign-truck-driver="${driver.id}" style="font-size:0.75rem;">
           <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M1 3H15V16H1V3Z" stroke-linejoin="round"/><path d="M15 7H19L23 11V16H15V7Z" stroke-linejoin="round"/></svg>
           Assign Truck
         </button>`;

    return `
      <div class="truck-card">
        <div class="truck-card__header">
          <div>
            <div class="truck-card__number">${escapeHtml(driver.firstName)} ${escapeHtml(driver.lastName)}</div>
            <div class="truck-card__model">${driver.ratePerMile ? '$' + parseFloat(driver.ratePerMile).toFixed(3) + '/mi' : 'Rate not set'}</div>
          </div>
        </div>
        <div class="truck-card__info">
          ${driver.phone ? `<div class="truck-card__row">
            <span class="truck-card__row-label">Phone</span>
            <span class="truck-card__row-value">${escapeHtml(driver.phone)}</span>
          </div>` : ''}
          ${driver.email ? `<div class="truck-card__row">
            <span class="truck-card__row-label">Email</span>
            <span class="truck-card__row-value">${escapeHtml(driver.email)}</span>
          </div>` : ''}
          ${driver.cdlNumber ? `<div class="truck-card__row">
            <span class="truck-card__row-label">CDL</span>
            <span class="truck-card__row-value">${escapeHtml(driver.cdlNumber)}${cdlBadge}</span>
          </div>` : ''}
          ${driver.cdlExpiry ? `<div class="truck-card__row">
            <span class="truck-card__row-label">CDL Exp</span>
            <span class="truck-card__row-value">${formatDate(driver.cdlExpiry)}</span>
          </div>` : ''}
          <div class="truck-card__row">
            <span class="truck-card__row-label">Truck</span>
            <span class="truck-card__row-value">${truckDisplay}</span>
          </div>
        </div>
        <div class="truck-card__footer">
          <div class="truck-card__actions" style="flex-wrap:wrap;gap:4px;">
            ${assignTruckBtn}
            <button class="btn btn-ghost btn-sm" data-view-paystubs-driver="${driver.id}" style="font-size:0.75rem;">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              Paystubs
            </button>
            <button class="btn btn-ghost btn-sm" data-edit-driver="${driver.id}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              Edit
            </button>
            <button class="btn btn-danger btn-sm" data-delete-driver="${driver.id}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
              Delete
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // ── Populate Driver Dropdowns ──────────────────────────────────────
  function populateDriverDropdowns() {
    document.querySelectorAll('.driver-select').forEach(select => {
      const currentVal = select.value;
      const isFilter = select.dataset.allOption === 'true';
      select.innerHTML = isFilter
        ? '<option value="">All Drivers</option>'
        : '<option value="">— Select a driver —</option>';

      AppState.drivers.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.id;
        const truck = Fleet.getTruckById(d.assignedTruckId);
        opt.textContent = `${d.firstName} ${d.lastName}${truck ? ' (' + truck.truckNumber + ')' : ''}`;
        select.appendChild(opt);
      });

      if (currentVal && AppState.drivers.some(d => d.id === currentVal)) {
        select.value = currentVal;
      }
    });
  }

  // ── Utilities ──────────────────────────────────────────────────────
  function getDriverById(id) {
    return AppState.drivers.find(d => d.id === id) || null;
  }

  function getDriverLabel(driverId) {
    const d = getDriverById(driverId);
    return d ? `${d.firstName} ${d.lastName}` : '—';
  }

  function clearDriverErrors() {
    ['driverFirstName', 'driverLastName'].forEach(f => {
      const el = document.getElementById(f);
      if (el) el.classList.remove('form-control--error');
    });
    ['driverFirstNameError', 'driverLastNameError'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
  }

  function showDriverError(elId, msg) {
    const el = document.getElementById(elId);
    if (el) el.textContent = msg;
  }

  return {
    init,
    renderDrivers,
    getDriverById,
    getDriverLabel,
    openDriverModal,
    populateDriverDropdowns
  };
})();
