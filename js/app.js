/* ═══════════════════════════════════════════════════════════════════
   FleetCore — app.js
   Global state, persistence, utilities, navigation bootstrap
   ═══════════════════════════════════════════════════════════════════ */

// ── Global State ────────────────────────────────────────────────────
const AppState = {
  trucks: [],
  transactions: [],
  drivers: [],
  loads: [],
  paystubs: [],
  settings: {
    currency: 'USD',
    companyName: 'My Fleet'
  }
};

const LS_KEYS = {
  TRUCKS:       'fleetcore_trucks',
  TRANSACTIONS: 'fleetcore_transactions',
  DRIVERS:      'fleetcore_drivers',
  LOADS:        'fleetcore_loads',
  PAYSTUBS:     'fleetcore_paystubs',
  SETTINGS:     'fleetcore_settings',
  ACTIVE_TAB:   'fleetcore_active_tab'
};

// ── Persistence ──────────────────────────────────────────────────────
function saveData() {
  try {
    localStorage.setItem(LS_KEYS.TRUCKS,       JSON.stringify(AppState.trucks));
    localStorage.setItem(LS_KEYS.TRANSACTIONS, JSON.stringify(AppState.transactions));
    localStorage.setItem(LS_KEYS.DRIVERS,      JSON.stringify(AppState.drivers));
    localStorage.setItem(LS_KEYS.LOADS,        JSON.stringify(AppState.loads));
    localStorage.setItem(LS_KEYS.PAYSTUBS,     JSON.stringify(AppState.paystubs));
    localStorage.setItem(LS_KEYS.SETTINGS,     JSON.stringify(AppState.settings));

    const totalBytes = JSON.stringify(AppState).length;
    if (totalBytes > 4_000_000) {
      showToast('Warning: Storage is nearly full (>4MB). Consider exporting and resetting data.', 'info');
    }
  } catch (e) {
    showToast('Storage error: Could not save data. Storage may be full.', 'error');
  }
}

function loadData() {
  try {
    const trucks       = localStorage.getItem(LS_KEYS.TRUCKS);
    const transactions = localStorage.getItem(LS_KEYS.TRANSACTIONS);
    const drivers      = localStorage.getItem(LS_KEYS.DRIVERS);
    const loads        = localStorage.getItem(LS_KEYS.LOADS);
    const paystubs     = localStorage.getItem(LS_KEYS.PAYSTUBS);
    const settings     = localStorage.getItem(LS_KEYS.SETTINGS);

    if (trucks)       AppState.trucks       = JSON.parse(trucks);
    if (transactions) AppState.transactions = JSON.parse(transactions);
    if (drivers)      AppState.drivers      = JSON.parse(drivers);
    if (loads)        AppState.loads        = JSON.parse(loads);
    if (paystubs)     AppState.paystubs     = JSON.parse(paystubs);
    if (settings)     Object.assign(AppState.settings, JSON.parse(settings));
  } catch (e) {
    showToast('Could not load saved data. Data may be corrupted.', 'error');
  }
}

// ── ID Generation ────────────────────────────────────────────────────
function generateId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ── Currency Formatting ──────────────────────────────────────────────
function formatCurrency(amount) {
  const code = AppState.settings.currency || 'USD';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount || 0);
}

// ── Date Formatting ──────────────────────────────────────────────────
function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + (dateStr.length === 10 ? 'T00:00:00' : ''));
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

// ── Toast Notifications ──────────────────────────────────────────────
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const iconMap = {
    success: '<svg class="toast__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>',
    error:   '<svg class="toast__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    info:    '<svg class="toast__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
  };

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `${iconMap[type] || iconMap.info}<span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3100);
}

// ── Modal Helpers ────────────────────────────────────────────────────
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }
}

let confirmCallback = null;

function showConfirm(title, message, onConfirm, dangerLabel = 'Confirm') {
  document.getElementById('confirmModalTitle').textContent = title;
  document.getElementById('confirmModalMessage').innerHTML = message;
  const okBtn = document.getElementById('confirmModalOkBtn');
  okBtn.textContent = dangerLabel;
  confirmCallback = onConfirm;
  openModal('confirmModal');
}

// ── Download helpers ─────────────────────────────────────────────────
function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 100);
}

// ── Navigation ───────────────────────────────────────────────────────
function switchSection(sectionId) {
  if (sectionId === 'fleet') sectionId = 'trucks';

  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));

  const target = document.getElementById(sectionId);
  if (target) target.classList.add('active');

  const link = document.querySelector(`.nav-link[data-section="${sectionId}"]`);
  if (link) link.classList.add('active');

  localStorage.setItem(LS_KEYS.ACTIVE_TAB, sectionId);

  if (sectionId === 'dashboard') Dashboard.render();
  if (sectionId === 'reports')   Reports.render();
  if (sectionId === 'settings')  Settings.renderStorage();
  if (sectionId === 'trucks')    Fleet.renderFleetTable();
  if (sectionId === 'finances')  Finance.renderFinanceView();
  if (sectionId === 'drivers')   Drivers.renderDrivers();
  if (sectionId === 'loads')     Loads.renderLoads();
  if (sectionId === 'paystubs')  Paystubs.renderPaystubs();

  document.querySelector('.sidebar')?.classList.remove('open');
  document.getElementById('sidebarBackdrop')?.classList.remove('open');
  document.body.style.overflow = '';
}

function setupNavigation() {
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const section = link.dataset.section;
      if (section) switchSection(section);
    });
  });

  document.querySelectorAll('[data-section]').forEach(el => {
    if (!el.classList.contains('nav-link')) {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const section = el.dataset.section;
        if (section) switchSection(section);
      });
    }
  });

  document.querySelectorAll('[data-close]').forEach(el => {
    el.addEventListener('click', () => closeModal(el.dataset.close));
  });

  document.getElementById('confirmModalOkBtn').addEventListener('click', () => {
    if (typeof confirmCallback === 'function') {
      confirmCallback();
      confirmCallback = null;
    }
    closeModal('confirmModal');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal.open').forEach(m => {
        m.classList.remove('open');
        document.body.style.overflow = '';
      });
    }
  });
}

function setupMobileMenu() {
  const toggle   = document.getElementById('menuToggle');
  const sidebar  = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');

  if (toggle && sidebar) {
    toggle.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      backdrop?.classList.toggle('open');
      document.body.style.overflow = sidebar.classList.contains('open') ? 'hidden' : '';
    });
  }

  if (backdrop) {
    backdrop.addEventListener('click', () => {
      sidebar?.classList.remove('open');
      backdrop.classList.remove('open');
      document.body.style.overflow = '';
    });
  }
}

// ── Init ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadData();
  setupNavigation();
  setupMobileMenu();

  Fleet.init();
  Drivers.init();
  Loads.init();
  Finance.init();
  Paystubs.init();
  Import.init();
  Reports.init();
  Settings.init();

  const savedTab = localStorage.getItem(LS_KEYS.ACTIVE_TAB) || 'dashboard';
  switchSection(savedTab);

  document.getElementById('sidebarCompany').textContent =
    AppState.settings.companyName || 'My Fleet';
});
