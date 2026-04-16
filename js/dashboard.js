/* ═══════════════════════════════════════════════════════════════════
   FleetCore — dashboard.js
   Chart.js renders, stat cards, recent transactions
   ═══════════════════════════════════════════════════════════════════ */

const Dashboard = (() => {
  let revenueByTruckChart   = null;
  let monthlyTrendChart     = null;
  let expenseBreakdownChart = null;

  const CHART_COLORS = [
    '#9d4edd', '#7b2fbe', '#5a0fa0', '#c77dff',
    '#e0aaff', '#3d007a', '#d4a0ff', '#6a0dad'
  ];

  const CHART_TOOLTIP_STYLE = {
    backgroundColor:  '#2a0050',
    titleColor:       '#f0e6ff',
    bodyColor:        '#a78bca',
    borderColor:      'rgba(157,78,221,0.4)',
    borderWidth:      1,
    padding:          10,
    cornerRadius:     8
  };

  // ── Setup Chart defaults ───────────────────────────────────────────
  function applyChartDefaults() {
    if (typeof Chart === 'undefined') return;
    Chart.defaults.color      = '#a78bca';
    Chart.defaults.borderColor = 'rgba(157,78,221,0.12)';
    Chart.defaults.font.family = "'Inter', 'Segoe UI', sans-serif";
    Chart.defaults.font.size   = 12;
  }

  // ── Main Render ────────────────────────────────────────────────────
  function render() {
    applyChartDefaults();
    renderStatCards();
    renderRevenueByTruckChart();
    renderMonthlyTrendChart();
    renderExpenseBreakdownChart();
    renderRecentTransactions();
  }

  // ── Stat Cards ────────────────────────────────────────────────────
  function renderStatCards() {
    const summary      = Finance.getAllSummary();
    const activeCount  = AppState.trucks.filter(t => t.status === 'active').length;
    const totalLoads   = (AppState.loads || []).length;
    const completedLoads  = (AppState.loads || []).filter(l => l.status === 'completed').length;
    const inTransitLoads  = (AppState.loads || []).filter(l => l.status === 'in-transit').length;
    const pendingLoads    = (AppState.loads || []).filter(l => l.status === 'pending').length;
    const activeDrivers   = (AppState.drivers || []).filter(d => d.assignedTruckId !== null).length;

    document.getElementById('totalRevenue').textContent  = formatCurrency(summary.revenue);
    document.getElementById('totalExpenses').textContent = formatCurrency(summary.expenses);

    const netEl = document.getElementById('netProfit');
    netEl.textContent = formatCurrency(summary.net);
    netEl.style.color = summary.net >= 0 ? 'var(--success)' : 'var(--danger)';

    document.getElementById('activeTrucks').textContent = activeCount;

    const totalLoadsEl = document.getElementById('totalLoads');
    if (totalLoadsEl) totalLoadsEl.textContent = totalLoads;

    const loadsBreakdownEl = document.getElementById('loadsBreakdown');
    if (loadsBreakdownEl) {
      loadsBreakdownEl.textContent = `${completedLoads} completed · ${inTransitLoads} in-transit · ${pendingLoads} pending`;
    }

    const activeDriversEl = document.getElementById('activeDrivers');
    if (activeDriversEl) activeDriversEl.textContent = activeDrivers;
  }

  // ── Revenue by Truck (Doughnut) ───────────────────────────────────
  function renderRevenueByTruckChart() {
    const canvas = document.getElementById('revenueByTruckChart');
    if (!canvas || typeof Chart === 'undefined') return;

    const trucks     = AppState.trucks;
    const data       = trucks.map(t => Finance.getTruckSummary(t.id).revenue);
    const labels     = trucks.map(t => t.truckNumber);
    const hasData    = data.some(v => v > 0);

    if (revenueByTruckChart) {
      revenueByTruckChart.destroy();
      revenueByTruckChart = null;
    }

    if (!hasData) {
      renderEmptyChart(canvas, 'No revenue data yet');
      return;
    }

    revenueByTruckChart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: CHART_COLORS.slice(0, trucks.length),
          borderColor:     'rgba(157,78,221,0.15)',
          borderWidth:     2,
          hoverOffset:     6
        }]
      },
      options: {
        responsive:          true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'right',
            labels: {
              color:    '#f0e6ff',
              padding:  14,
              font:     { size: 12 },
              boxWidth: 14
            }
          },
          tooltip: {
            ...CHART_TOOLTIP_STYLE,
            callbacks: {
              label: ctx => ` ${ctx.label}: ${formatCurrency(ctx.raw)}`
            }
          }
        }
      }
    });
  }

  // ── Monthly Trend (Bar) ───────────────────────────────────────────
  function renderMonthlyTrendChart() {
    const canvas = document.getElementById('monthlyTrendChart');
    if (!canvas || typeof Chart === 'undefined') return;

    const months    = getLastNMonths(6);
    const revenues  = [];
    const expenses  = [];

    months.forEach(({ year, month }) => {
      const txns = AppState.transactions.filter(t => {
        const d = new Date(t.date + 'T00:00:00');
        return d.getFullYear() === year && d.getMonth() + 1 === month;
      });
      revenues.push(txns.filter(t => t.type === 'revenue').reduce((s, t) => s + (t.amount || 0), 0));
      expenses.push(txns.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount || 0), 0));
    });

    const labels = months.map(({ year, month }) => {
      return new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
    });

    if (monthlyTrendChart) {
      monthlyTrendChart.destroy();
      monthlyTrendChart = null;
    }

    const hasData = revenues.some(v => v > 0) || expenses.some(v => v > 0);

    if (!hasData) {
      renderEmptyChart(canvas, 'No transaction data yet');
      return;
    }

    monthlyTrendChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label:           'Revenue',
            data:            revenues,
            backgroundColor: 'rgba(34, 197, 94, 0.65)',
            borderColor:     'rgba(34, 197, 94, 0.9)',
            borderWidth:     1,
            borderRadius:    4
          },
          {
            label:           'Expenses',
            data:            expenses,
            backgroundColor: 'rgba(239, 68, 68, 0.65)',
            borderColor:     'rgba(239, 68, 68, 0.9)',
            borderWidth:     1,
            borderRadius:    4
          }
        ]
      },
      options: {
        responsive:          true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: { color: '#f0e6ff', padding: 14, font: { size: 12 }, boxWidth: 14 }
          },
          tooltip: {
            ...CHART_TOOLTIP_STYLE,
            callbacks: {
              label: ctx => ` ${ctx.dataset.label}: ${formatCurrency(ctx.raw)}`
            }
          }
        },
        scales: {
          x: {
            ticks: { color: '#a78bca', font: { size: 11 } },
            grid:  { color: 'rgba(157,78,221,0.08)' }
          },
          y: {
            ticks: {
              color:    '#a78bca',
              font:     { size: 11 },
              callback: v => '$' + (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v)
            },
            grid: { color: 'rgba(157,78,221,0.08)' }
          }
        }
      }
    });
  }

  // ── Expense Breakdown (Doughnut) ──────────────────────────────────
  function renderExpenseBreakdownChart() {
    const canvas = document.getElementById('expenseBreakdownChart');
    if (!canvas || typeof Chart === 'undefined') return;

    const expenseTxns = AppState.transactions.filter(t => t.type === 'expense');
    const catMap      = {};

    expenseTxns.forEach(t => {
      catMap[t.category] = (catMap[t.category] || 0) + (t.amount || 0);
    });

    const sorted = Object.entries(catMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    const labels = sorted.map(([k]) => k);
    const data   = sorted.map(([, v]) => v);

    if (expenseBreakdownChart) {
      expenseBreakdownChart.destroy();
      expenseBreakdownChart = null;
    }

    if (data.length === 0) {
      renderEmptyChart(canvas, 'No expense data yet');
      return;
    }

    expenseBreakdownChart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: [
            'rgba(239,68,68,0.75)',
            'rgba(245,158,11,0.75)',
            'rgba(157,78,221,0.75)',
            'rgba(56,189,248,0.75)',
            'rgba(34,197,94,0.55)',
            'rgba(199,125,255,0.75)',
            'rgba(239,68,68,0.45)',
            'rgba(245,158,11,0.45)'
          ],
          borderColor:  'rgba(157,78,221,0.15)',
          borderWidth:  2,
          hoverOffset:  6
        }]
      },
      options: {
        responsive:          true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'right',
            labels: {
              color:    '#f0e6ff',
              padding:  12,
              font:     { size: 11 },
              boxWidth: 12
            }
          },
          tooltip: {
            ...CHART_TOOLTIP_STYLE,
            callbacks: {
              label: ctx => ` ${ctx.label}: ${formatCurrency(ctx.raw)}`
            }
          }
        }
      }
    });
  }

  // ── Recent Transactions ───────────────────────────────────────────
  function renderRecentTransactions() {
    const container = document.getElementById('recentTransactions');
    if (!container) return;

    const recent = AppState.transactions
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10);

    if (recent.length === 0) {
      container.innerHTML = '<div class="empty-recent">No transactions yet</div>';
      return;
    }

    container.innerHTML = recent.map(t => {
      const truck     = Fleet.getTruckById(t.truckId);
      const truckName = truck ? truck.truckNumber : '—';
      const amtClass  = t.type === 'revenue' ? 'revenue' : 'expense';
      const amtSign   = t.type === 'revenue' ? '+' : '-';
      return `
        <div class="recent-item">
          <span class="recent-item__date">${formatDate(t.date)}</span>
          <span class="recent-item__truck">${escapeHtml(truckName)}</span>
          <span class="recent-item__cat">${escapeHtml(t.category)}</span>
          <span class="recent-item__amount ${amtClass}">${amtSign}${formatCurrency(t.amount)}</span>
        </div>
      `;
    }).join('');
  }

  // ── Helpers ────────────────────────────────────────────────────────
  function getLastNMonths(n) {
    const months = [];
    const now    = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ year: d.getFullYear(), month: d.getMonth() + 1 });
    }
    return months;
  }

  function renderEmptyChart(canvas, msg) {
    const ctx = canvas.getContext('2d');
    const w   = canvas.parentElement.offsetWidth  || 300;
    const h   = canvas.parentElement.offsetHeight || 280;
    canvas.width  = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle    = 'rgba(157,78,221,0.08)';
    ctx.strokeStyle  = 'rgba(157,78,221,0.2)';
    ctx.lineWidth    = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.roundRect ? ctx.roundRect(10, 10, w - 20, h - 20, 10) : ctx.rect(10, 10, w - 20, h - 20);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle  = '#6b5080';
    ctx.font       = '13px Inter, sans-serif';
    ctx.textAlign  = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, w / 2, h / 2);
  }

  return { render };
})();
