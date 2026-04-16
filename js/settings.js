/* ═══════════════════════════════════════════════════════════════════
   FleetCore — settings.js
   Data import/export/reset, general settings persistence
   ═══════════════════════════════════════════════════════════════════ */

const Settings = (() => {
  // ── Init ───────────────────────────────────────────────────────────
  function init() {
    document.getElementById('saveSettingsBtn').addEventListener('click', saveSettings);
    document.getElementById('exportAllBtn').addEventListener('click', exportAll);
    document.getElementById('importDataBtn').addEventListener('click', () => {
      document.getElementById('restoreFileInput').click();
    });
    document.getElementById('restoreFileInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) importAll(file);
      e.target.value = '';
    });
    document.getElementById('resetDataBtn').addEventListener('click', confirmReset);

    loadSettingsUI();
    renderStorage();
  }

  // ── Load Settings into UI ──────────────────────────────────────────
  function loadSettingsUI() {
    const s = AppState.settings;
    const nameEl = document.getElementById('settingCompanyName');
    const currEl = document.getElementById('settingCurrency');
    if (nameEl) nameEl.value = s.companyName || '';
    if (currEl) currEl.value = s.currency    || 'USD';
  }

  // ── Save Settings ─────────────────────────────────────────────────
  function saveSettings() {
    const companyName = document.getElementById('settingCompanyName').value.trim() || 'My Fleet';
    const currency    = document.getElementById('settingCurrency').value || 'USD';

    AppState.settings.companyName = companyName;
    AppState.settings.currency    = currency;
    saveData();

    const sidebarEl = document.getElementById('sidebarCompany');
    if (sidebarEl) sidebarEl.textContent = companyName;

    showToast('Settings saved', 'success');
  }

  // ── Export All Data ────────────────────────────────────────────────
  function exportAll() {
    const data = {
      version:      '2.0',
      exportedAt:   new Date().toISOString(),
      trucks:       AppState.trucks,
      transactions: AppState.transactions,
      drivers:      AppState.drivers,
      loads:        AppState.loads,
      paystubs:     AppState.paystubs,
      settings:     AppState.settings
    };

    const json     = JSON.stringify(data, null, 2);
    const filename = `fleetcore-backup-${new Date().toISOString().split('T')[0]}.json`;
    downloadFile(json, filename, 'application/json');
    showToast('Backup downloaded', 'success');
  }

  // ── Import All Data ────────────────────────────────────────────────
  function importAll(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);

        if (!data.trucks || !data.transactions) {
          showToast('Invalid backup file format', 'error');
          return;
        }

        const truckCount  = data.trucks.length;
        const transCount  = data.transactions.length;
        const driverCount = (data.drivers || []).length;
        const loadCount   = (data.loads || []).length;

        showConfirm(
          'Import Backup',
          `This will <strong>replace all current data</strong> with:<br>
           <strong>${truckCount} truck(s)</strong>, <strong>${transCount} transaction(s)</strong>,
           <strong>${driverCount} driver(s)</strong>, <strong>${loadCount} load(s)</strong>.<br>
           This action cannot be undone.`,
          () => {
            AppState.trucks       = data.trucks;
            AppState.transactions = data.transactions;
            AppState.drivers      = data.drivers      || [];
            AppState.loads        = data.loads        || [];
            AppState.paystubs     = data.paystubs     || [];
            if (data.settings) Object.assign(AppState.settings, data.settings);

            saveData();
            Fleet.renderFleetTable();
            Fleet.populateTruckDropdowns();
            Finance.renderFinanceView();
            Drivers.renderDrivers();
            Drivers.populateDriverDropdowns();
            Loads.renderLoads();
            Paystubs.renderPaystubs();
            loadSettingsUI();
            renderStorage();

            const sidebarEl = document.getElementById('sidebarCompany');
            if (sidebarEl) sidebarEl.textContent = AppState.settings.companyName || 'My Fleet';

            showToast(`Imported ${truckCount} truck(s), ${transCount} transaction(s), ${driverCount} driver(s)`, 'success');
          },
          'Import & Replace'
        );
      } catch (err) {
        showToast('Failed to parse backup file: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  // ── Reset All Data ─────────────────────────────────────────────────
  function confirmReset() {
    showConfirm(
      'Reset All Data',
      '<strong style="color:var(--danger)">⚠ Warning:</strong> This will permanently delete <strong>all trucks, transactions, drivers, loads, and paystubs</strong>. Settings will be preserved. This action cannot be undone.',
      () => {
        AppState.trucks       = [];
        AppState.transactions = [];
        AppState.drivers      = [];
        AppState.loads        = [];
        AppState.paystubs     = [];
        saveData();

        Fleet.renderFleetTable();
        Fleet.populateTruckDropdowns();
        Finance.renderFinanceView();
        Drivers.renderDrivers();
        Drivers.populateDriverDropdowns();
        Loads.renderLoads();
        Paystubs.renderPaystubs();
        renderStorage();

        showToast('All data has been reset', 'success');
      },
      'Delete Everything'
    );
  }

  // ── Storage Usage ─────────────────────────────────────────────────
  function renderStorage() {
    const totalBytes   = new Blob([JSON.stringify(AppState)]).size;
    const maxBytes     = 5 * 1024 * 1024;
    const percentUsed  = Math.min((totalBytes / maxBytes) * 100, 100);
    const kbUsed       = (totalBytes / 1024).toFixed(1);
    const mbMax        = (maxBytes / (1024 * 1024)).toFixed(0);

    const bar   = document.getElementById('storageBarFill');
    const label = document.getElementById('storageLabel');

    if (bar)   bar.style.width = percentUsed.toFixed(1) + '%';
    if (label) label.textContent = `${kbUsed} KB / ${mbMax} MB`;

    const truckCountEl  = document.getElementById('storageTruckCount');
    const transCountEl  = document.getElementById('storageTransCount');
    const driverCountEl = document.getElementById('storageDriverCount');
    const loadCountEl   = document.getElementById('storageLoadCount');
    const paystubCountEl = document.getElementById('storagePaystubCount');

    if (truckCountEl)   truckCountEl.textContent   = AppState.trucks.length;
    if (transCountEl)   transCountEl.textContent   = AppState.transactions.length;
    if (driverCountEl)  driverCountEl.textContent  = AppState.drivers.length;
    if (loadCountEl)    loadCountEl.textContent    = AppState.loads.length;
    if (paystubCountEl) paystubCountEl.textContent = AppState.paystubs.length;
  }

  return { init, renderStorage, loadSettingsUI };
})();
