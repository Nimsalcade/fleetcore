# FleetCore — Logistics Trucking Management System

A comprehensive, browser-based trucking fleet management system. No backend or build step required — open `index.html` directly in any modern browser.

## Features

- **Fleet Management** — Add, edit, and delete trucks with details (truck number, driver, plate, model, year, status)
- **Revenue & Expense Tracking** — Per-truck transaction ledger with categories and summaries
- **Excel / CSV Import** — Drag-and-drop file import with intelligent column mapping and auto-detection
- **Analytics Dashboard** — Real-time charts: revenue by truck (doughnut), monthly trend (bar), expense breakdown (doughnut)
- **Reports** — Filterable, sortable transaction table with CSV and JSON export
- **Settings** — Full JSON backup/restore, data reset, company name, currency selection
- **localStorage Persistence** — All data stored in the browser (no server needed)
- **Mobile Responsive** — Works on desktop, tablet, and mobile

## Tech Stack

| Library | Purpose |
|---------|---------|
| [Chart.js 4.4](https://www.chartjs.org/) | Analytics charts (CDN) |
| [SheetJS (xlsx) 0.18.5](https://sheetjs.com/) | Excel/CSV parsing (CDN) |
| Vanilla JS (ES6+) | No framework |
| CSS Custom Properties | Design system |

## Getting Started

```bash
# Clone and open
git clone <repo-url>
open index.html
```

Or simply open `index.html` in your browser.

## File Structure

```
├── index.html          # App shell, HTML sections, modals
├── style.css           # Design system (dark/purple theme)
├── js/
│   ├── app.js          # Bootstrap, state, navigation, utilities
│   ├── fleet.js        # Truck CRUD and fleet grid
│   ├── finance.js      # Transaction CRUD and ledger
│   ├── import.js       # File parsing and column mapper
│   ├── dashboard.js    # Chart.js renders and stat cards
│   ├── reports.js      # Filtered reports and exports
│   └── settings.js     # Settings, backup/restore, storage info
```

## Supported Import Formats

- `.xlsx` / `.xls` — Excel workbooks (first sheet is imported)
- `.csv` — Comma-separated values with auto-quote handling

The column mapper auto-detects Date, Amount, Description, Category, and Type columns by name. Amounts support `$1,234.56`, `(500)` (negative), and plain numbers.

## Data Storage

All data is stored in `localStorage` under the keys:
- `fleetcore_trucks`
- `fleetcore_transactions`
- `fleetcore_settings`

Use **Settings → Export All Data** to create a JSON backup and **Settings → Import Data** to restore.
# fleetcore
