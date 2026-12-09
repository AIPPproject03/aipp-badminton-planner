# AIPP Badminton Planner

Professional offline-first desktop badminton tournament management system built with **Electron**, **React**, **TypeScript**, **Vite**, and persistent local **SQLite (`better-sqlite3`, WAL mode)**.

## Implemented Modules (Phases 1–6 Complete)

1. **Foundation & Local SQLite Storage (`v6`)**: Transactional migrations, WAL concurrency, integrity checks (`PRAGMA integrity_check`), path-confined backups, and automatic pre-restore safety snapshots.
2. **Tournament Data & Registration**: Multi-tournament lifecycle, category regulations & standard MS/WS/MD/WD/XD presets, global reusable club & player directories, team rosters, eligibility validation, CSV import/export, and immutable tournament entry snapshots.
3. **Draw & Competition Engine**: Single Elimination (+ 3rd-place playoff), Double Elimination (Winners/Losers/Grand Final), Round Robin / League (Berger Circle Method), Group Stage + Knockout, BWF seeding separation, Bye auto-advancement, draft slot swapping, and publish registration lock.
4. **Match Operations & Live Control Center**: Court management, auto-scheduler with conflict detection (court overlap, player overlap, rest window, court hours), BWF rally-point 21/30 scoring engine with automatic bracket progression, audit trail, and print-ready official A4 Landscape BWF Scoresheets.
5. **Standings, Official Reports, Certificates & Finance**: Official BWF tie-break standings (Wins -> H2H -> Game Diff -> Point Diff), category podiums, club medal table, player statistics, court utilization, **16 Official PDF Reports**, **7-sheet styled Excel (`.xlsx`) Workbook**, CSV exports, A4 Landscape Certificate Studio, and Tournament Cash Ledger with atomic registration fee settlement.
6. **Desktop Architecture & Windows Packaging**: Hardened Electron runtime (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, single-instance lock, IPC input validation, safe download handling, custom Windows `.ico` icons, NSIS Installer & Portable `.exe` targets).

## Local Development (Web / Hybrid Mode)

```bash
npm install
npm run dev
```

Runs Express + Vite on `http://localhost:3000` with SQLite storage in `./data/aipp-badminton-planner.sqlite`.

## Running the Desktop App & Automated Tests

```bash
# Run full automated test suite (backend, draw/scoring engines, PDF/Excel exports, Electron IPC parity)
npm test

# Compile Vite frontend + Electron TypeScript main/preload + Windows icon assets
npm run build:electron

# Launch Electron desktop window directly (on desktop OS with display server)
npm run electron:start
```

## Building Windows Installer (`Setup.exe`) & Portable `.exe`

Run the build command on a **Windows 10/11 (64-bit)** machine (with Node.js 20/22 LTS and C++ Build Tools if rebuilding `better-sqlite3` for Electron):

```bash
npm install
npx electron-rebuild -f -w better-sqlite3
npm run dist:win
```

Outputs generated in `release/`:
- **`AIPP-Badminton-Planner-1.0.0-x64-Setup.exe`** — Professional Windows NSIS Setup Installer (Start Menu & Desktop shortcuts, custom install path, preserves user data on upgrade/uninstall).
- **`AIPP-Badminton-Planner-Portable-1.0.0.exe`** — Single-file portable Windows executable (zero installation wizard required; great for USB / tournament venue laptops).

### Desktop Data Persistence & Security
- Installed Windows app stores its SQLite database and backup files safely in `%APPDATA%\AIPP Badminton Planner\aipp-data\`.
- `deleteAppDataOnUninstall: false` prevents accidental tournament data loss when upgrading or uninstalling.
- Renderer runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, relative asset loading (`base: './'`), and Zod + positive-ID validation across every IPC handler.
