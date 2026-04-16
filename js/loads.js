/* ═══════════════════════════════════════════════════════════════════
   FleetCore — loads.js
   Load CRUD, status workflow, Finance sync
   ═══════════════════════════════════════════════════════════════════ */

const Loads = (() => {
  let editingLoadId      = null;
  let activeStatusFilter = 'all';
  let searchQuery        = '';

  // ── Init ───────────────────────────────────────────────────────────
  function init() {
    document.getElementById('addLoadBtn').addEventListener('click', () => openLoadModal(null));

    document.getElementById('loadForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveLoad();
    });

    document.getElementById('loadSearch').addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderLoads();
    });

    document.getElementById('loadStatusFilter').addEventListener('click', (e) => {
      const pill = e.target.closest('.pill');
      if (!pill) return;
      document.querySelectorAll('#loadStatusFilter .pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      activeStatusFilter = pill.dataset.status;
      renderLoads();
    });

    document.getElementById('loadsTableBody').addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-load-status]');
      if (!sel) return;
      updateLoadStatus(sel.dataset.loadStatus, sel.value);
    });
  }

  // ── Open Load Modal ────────────────────────────────────────────────
  function openLoadModal(loadId) {
    editingLoadId = loadId;
    clearLoadErrors();
    Drivers.populateDriverDropdowns();

    const titleEl = document.getElementById('loadModalTitle');

    if (loadId) {
      const load = getLoadById(loadId);
      if (!load) return;
      titleEl.textContent = 'Edit Load';
      document.getElementById('loadNumber').value         = load.loadNumber        || '';
      document.getElementById('loadPickupCity').value     = load.pickupCity        || '';
      document.getElementById('loadPickupState').value    = load.pickupState       || '';
      document.getElementById('loadDeliveryCity').value   = load.deliveryCity      || '';
      document.getElementById('loadDeliveryState').value  = load.deliveryState     || '';
      document.getElementById('loadPickupDateTime').value = load.pickupDateTime    || '';
      document.getElementById('loadDeliveryDateTime').value = load.deliveryDateTime || '';
      document.getElementById('loadTotalMiles').value     = load.totalMiles        || '';
      document.getElementById('loadRateAmount').value     = load.rateAmount        || '';
      document.getElementById('loadStatus').value         = load.status            || 'pending';
      document.getElementById('loadDriverSelect').value  = load.assignedDriverId  || '';
    } else {
      titleEl.textContent = 'Add Load';
      document.getElementById('loadForm').reset();
      document.getElementById('loadStatus').value = 'pending';
    }

    openModal('loadModal');
  }

  // ── Save Load ──────────────────────────────────────────────────────
  function saveLoad() {
    clearLoadErrors();

    const loadNumber        = document.getElementById('loadNumber').value.trim();
    const pickupCity        = document.getElementById('loadPickupCity').value.trim();
    const pickupState       = document.getElementById('loadPickupState').value.trim();
    const deliveryCity      = document.getElementById('loadDeliveryCity').value.trim();
    const deliveryState     = document.getElementById('loadDeliveryState').value.trim();
    const pickupDateTime    = document.getElementById('loadPickupDateTime').value;
    const deliveryDateTime  = document.getElementById('loadDeliveryDateTime').value;
    const totalMiles        = parseFloat(document.getElementById('loadTotalMiles').value) || 0;
    const rateAmount        = parseFloat(document.getElementById('loadRateAmount').value) || 0;
    const status            = document.getElementById('loadStatus').value || 'pending';
    const assignedDriverId  = document.getElementById('loadDriverSelect').value || null;

    let valid = true;

    if (!loadNumber) {
      showLoadError('loadNumberError', 'Load number is required');
      document.getElementById('loadNumber').classList.add('form-control--error');
      valid = false;
    }

    if (!valid) return;

    if (editingLoadId) {
      const idx = AppState.loads.findIndex(l => l.id === editingLoadId);
      if (idx !== -1) {
        const existing = AppState.loads[idx];
        const wasCompleted = existing.status === 'completed';
        const nowCompleted = status === 'completed';

        AppState.loads[idx] = Object.assign(existing, {
          loadNumber, pickupCity, pickupState, deliveryCity, deliveryState,
          pickupDateTime, deliveryDateTime, totalMiles, rateAmount, status, assignedDriverId,
          completedAt: nowCompleted
            ? (existing.completedAt || new Date().toISOString())
            : (wasCompleted && !nowCompleted ? null : existing.completedAt)
        });
        Finance.syncLoadTransaction(AppState.loads[idx]);
        showToast(`Load ${loadNumber} updated`, 'success');
      }
    } else {
      const newLoad = {
        id: generateId(),
        loadNumber, pickupCity, pickupState, deliveryCity, deliveryState,
        pickupDateTime, deliveryDateTime, totalMiles, rateAmount, status, assignedDriverId,
        completedAt: status === 'completed' ? new Date().toISOString() : null,
        createdAt: new Date().toISOString()
      };
      AppState.loads.push(newLoad);
      Finance.syncLoadTransaction(newLoad);
      showToast(`Load ${loadNumber} added`, 'success');
    }

    saveData();
    renderLoads();
    closeModal('loadModal');
  }

  // ── Delete Load ────────────────────────────────────────────────────
  function deleteLoad(loadId) {
    const load = getLoadById(loadId);
    if (!load) return;

    showConfirm(
      'Delete Load',
      `<strong>Delete load "${load.loadNumber}"?</strong><br>Any associated revenue transaction will also be removed. This cannot be undone.`,
      () => {
        Finance.removeLoadTransaction(loadId);
        AppState.loads = AppState.loads.filter(l => l.id !== loadId);
        saveData();
        renderLoads();
        showToast(`Load ${load.loadNumber} deleted`, 'success');
      },
      'Delete'
    );
  }

  // ── Update Load Status ─────────────────────────────────────────────
  function updateLoadStatus(loadId, newStatus) {
    const load = getLoadById(loadId);
    if (!load) return;

    const wasCompleted = load.status === 'completed';
    load.status = newStatus;

    if (newStatus === 'completed' && !load.completedAt) {
      load.completedAt = new Date().toISOString();
    } else if (newStatus !== 'completed' && wasCompleted) {
      load.completedAt = null;
    }

    Finance.syncLoadTransaction(load);
    saveData();
    renderLoads();
  }

  // ── Render Loads ───────────────────────────────────────────────────
  function renderLoads() {
    const tbody  = document.getElementById('loadsTableBody');
    const empty  = document.getElementById('loadsEmptyState');
    const card   = document.getElementById('loadsTableCard');
    if (!tbody) return;

    let loads = AppState.loads;

    if (activeStatusFilter !== 'all') {
      loads = loads.filter(l => l.status === activeStatusFilter);
    }

    if (searchQuery) {
      loads = loads.filter(l =>
        (l.loadNumber    || '').toLowerCase().includes(searchQuery) ||
        (l.pickupCity    || '').toLowerCase().includes(searchQuery) ||
        (l.deliveryCity  || '').toLowerCase().includes(searchQuery) ||
        (l.pickupState   || '').toLowerCase().includes(searchQuery) ||
        (l.deliveryState || '').toLowerCase().includes(searchQuery)
      );
    }

    loads = loads.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    if (loads.length === 0) {
      tbody.innerHTML = '';
      if (empty) empty.style.display = 'flex';
      const tw = card?.querySelector('.table-wrapper');
      if (tw) tw.style.display = 'none';
      return;
    }

    if (empty) empty.style.display = 'none';
    const tw = card?.querySelector('.table-wrapper');
    if (tw) tw.style.display = '';

    tbody.innerHTML = loads.map(load => {
      const driver = AppState.drivers.find(d => d.id === load.assignedDriverId);
      const driverName = driver
        ? escapeHtml(`${driver.firstName} ${driver.lastName}`)
        : '<span style="color:var(--text-muted)">Unassigned</span>';

      const route = buildRouteString(load);
      const statusClass = getStatusBadgeClass(load.status);
      const statusLabel = formatStatusLabel(load.status);

      const statusOptions = ['pending', 'in-transit', 'completed']
        .map(s => `<option value="${s}" ${load.status === s ? 'selected' : ''}>${formatStatusLabel(s)}</option>`)
        .join('');

      return `
        <tr>
          <td style="font-weight:600;color:var(--text-primary);">${escapeHtml(load.loadNumber)}</td>
          <td>${escapeHtml(route)}</td>
          <td>${load.pickupDateTime ? formatDate(load.pickupDateTime.split('T')[0]) : '<span style="color:var(--text-muted)">—</span>'}</td>
          <td>${load.deliveryDateTime ? formatDate(load.deliveryDateTime.split('T')[0]) : '<span style="color:var(--text-muted)">—</span>'}</td>
          <td>${load.totalMiles ? load.totalMiles.toLocaleString() + ' mi' : '<span style="color:var(--text-muted)">—</span>'}</td>
          <td>${load.rateAmount ? formatCurrency(load.rateAmount) : '<span style="color:var(--text-muted)">—</span>'}</td>
          <td>
            <select class="status-select-inline" data-load-status="${load.id}">
              ${statusOptions}
            </select>
          </td>
          <td>${driverName}</td>
          <td>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-ghost btn-sm btn-icon" title="Edit" data-edit-load="${load.id}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="btn btn-danger btn-sm btn-icon" title="Delete" data-delete-load="${load.id}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-edit-load]').forEach(btn => {
      btn.addEventListener('click', () => openLoadModal(btn.dataset.editLoad));
    });

    tbody.querySelectorAll('[data-delete-load]').forEach(btn => {
      btn.addEventListener('click', () => deleteLoad(btn.dataset.deleteLoad));
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────
  function buildRouteString(load) {
    const pickup   = [load.pickupCity, load.pickupState].filter(Boolean).join(', ');
    const delivery = [load.deliveryCity, load.deliveryState].filter(Boolean).join(', ');
    if (pickup && delivery) return `${pickup} → ${delivery}`;
    if (pickup) return pickup;
    if (delivery) return delivery;
    return '—';
  }

  function getStatusBadgeClass(status) {
    const map = { pending: 'badge-pending', 'in-transit': 'badge-in-transit', completed: 'badge-completed' };
    return map[status] || 'badge-pending';
  }

  function formatStatusLabel(status) {
    const map = { pending: 'Pending', 'in-transit': 'In-Transit', completed: 'Completed' };
    return map[status] || status;
  }

  function getLoadById(id) {
    return AppState.loads.find(l => l.id === id) || null;
  }

  function clearLoadErrors() {
    ['loadNumber'].forEach(f => {
      const el = document.getElementById(f);
      if (el) el.classList.remove('form-control--error');
    });
    ['loadNumberError'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
  }

  function showLoadError(elId, msg) {
    const el = document.getElementById(elId);
    if (el) el.textContent = msg;
  }

  return { init, renderLoads, getLoadById, openLoadModal };
})();
