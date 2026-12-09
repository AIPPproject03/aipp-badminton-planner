<div align="center">

<img src="src/icon.png" alt="AIPP Badminton Planner Logo" width="88" />

# AIPP Badminton Planner

**Professional Offline-First Desktop Badminton Tournament Management System**

[![Electron](https://img.shields.io/badge/Electron-42.x-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4.x-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Platform](https://img.shields.io/badge/Windows-x64%20Setup%20%26%20Portable-0078D6?style=flat-square&logo=windows&logoColor=white)](#windows-desktop-packaging)

<br />

<img src="docs/assets/hero-banner.svg" alt="AIPP Badminton Planner Hero Banner" width="100%" />

</div>

---

## Overview

**AIPP Badminton Planner** is an offline-first desktop application designed for badminton tournament organizers, referees, and sports clubs. Built with **Electron**, **React**, **TypeScript**, and **SQLite (`better-sqlite3` in WAL mode)**, it handles the complete tournament lifecycle — from player & club registration to BWF-compliant bracket generation, conflict-free court scheduling, live match scoring, official PDF/Excel reporting, and tournament cash ledger management — without requiring an internet connection at the venue.

---

## Interface & UI Mockup

<div align="center">
  <img src="docs/assets/ui-mockup.svg" alt="AIPP Badminton Planner Desktop UI Mockup" width="100%" />
  <p><sub>Desktop workspace featuring Live Court Control, BWF Bracket Engine, Global Search (<code>Ctrl+K</code>), and local SQLite WAL persistence.</sub></p>
</div>

---

## Key Capabilities

| Module | Core Features |
| :--- | :--- |
| **1. Foundation & SQLite Storage** | Transactional schema migrations (`v6`), SQLite WAL mode concurrency, `PRAGMA integrity_check`, path-confined backups, and automatic pre-restore safety snapshots. |
| **2. Tournament Data & Registration** | Multi-tournament lifecycle, standard **MS / WS / MD / WD / XD** category presets, reusable club & player directories, team rosters, eligibility validation, CSV import/export, and immutable entry snapshots. |
| **3. Draw & Competition Engine** | **Single Elimination** (+ 3rd-place playoff), **Double Elimination** (Winners/Losers/Grand Final), **Round Robin** (Berger Circle Method), **Group Stage + Knockout**, BWF seeding separation, Bye auto-advancement, draft slot swapping, and publish registration lock. |
| **4. Match Operations & Live Control** | Court management, auto-scheduler with conflict detection (court overlap, player overlap, rest window, court hours), **BWF rally-point 21/30** scoring engine, automatic bracket progression, audit trail, and print-ready **A4 Landscape BWF Scoresheets**. |
| **5. Reports, Certificates & Finance** | Official BWF tie-break standings (`Wins → H2H → Game Diff → Point Diff`), category podiums, club medal table, **16 Official PDF Reports**, **7-sheet styled Excel (`.xlsx`) Workbook**, CSV exports, A4 Landscape Certificate Studio, and Tournament Cash Ledger with atomic fee settlement. |
| **6. Hardened Desktop Runtime** | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, single-instance lock, Zod + positive-ID IPC validation, safe download handling, and Windows NSIS Installer & Portable `.exe` targets. |

---

## System Architecture

```mermaid
flowchart LR
  subgraph UI["Renderer Process (React 19 + Tailwind CSS v4)"]
    Views["Views: Dashboard, Draws, Scheduling, Live Control, Reports, Finance"]
    API["Unified Client API (src/client/api.ts)"]
  end

  subgraph Bridge["Dual Runtime Transport"]
    IPC["Electron Preload & IPC (window.aippBridge)"]
    HTTP["Express REST Server (Hybrid Web Dev Mode)"]
  end

  subgraph Core["Backend Services & Engines"]
    Services["Tournament, Draw, MatchOps, Standings & Finance Services"]
    DB["SQLite Manager (better-sqlite3 · WAL Mode)"]
  end

  Views --> API
  API -->|"Desktop Mode"| IPC
  API -->|"Web Dev Mode"| HTTP
  IPC --> Services
  HTTP --> Services
  Services --> DB
```

---

## Getting Started

### Prerequisites
- **Node.js** 20 or 22 LTS
- **npm** 10+

### 1. Local Development (Hybrid Web Mode)

```bash
npm install
npm run dev
```

Starts Express + Vite on `http://localhost:3000` with local SQLite storage in `./data/aipp-badminton-planner.sqlite`.

### 2. Run Automated Tests & Type Checking

```bash
# TypeScript type check
npm run lint

# Full test suite (DB migrations, BWF draw/scoring engines, PDF/Excel exports, Electron IPC parity)
npm test
```

### 3. Launch Desktop App (Electron)

```bash
npm run build:electron
npm run electron:start
```

---

## Windows Desktop Packaging

Build production Windows binaries on **Windows 10/11 (64-bit)**:

```bash
# NSIS Setup Installer (release/AIPP-Badminton-Planner-1.0.0-x64-Setup.exe)
npm run dist:win

# Single-file Portable Executable (release/AIPP-Badminton-Planner-Portable-1.0.0.exe)
npm run dist:win:portable
```

<details>
<summary><strong>Packaged Artifacts &amp; Data Persistence Details</strong></summary>

- **`release/AIPP-Badminton-Planner-1.0.0-x64-Setup.exe`** — Standard Windows NSIS installer with Start Menu & Desktop shortcuts, custom install path, and `deleteAppDataOnUninstall: false` to protect tournament data during upgrades.
- **`release/AIPP-Badminton-Planner-Portable-1.0.0.exe`** — Zero-install single executable ideal for tournament venue laptops or USB distribution.
- **Database Location**: Installed desktop builds store SQLite data and backups in `%APPDATA%\AIPP Badminton Planner\aipp-data\`.

</details>

---

## Project Structure

```text
├── build/                  # Windows .ico & .png application icons
├── docs/assets/            # Vector banners and UI mockups for documentation
├── electron/               # Main process, sandboxed preload bridge, IPC parity tests
├── scripts/                # Electron build preparation & icon boundary scripts
├── src/
│   ├── client/             # API adapter, PDF (pdf-lib) & Excel (exceljs) exporters
│   ├── components/         # Layout, Draws, Matches, UI primitives, and Feature Views
│   ├── server/             # SQLite database manager, migrations, and domain services
│   └── shared/             # Zod validation schemas, BWF formatters, i18n (ID/EN), types
├── electron-builder.json   # NSIS, Portable, and Linux target configuration
├── package.json            # Scripts & dependencies
└── vite.config.ts          # Vite bundler config (base: './' for Electron file://)
```

---

## Security & Reliability

- **Strict Electron Sandbox**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`.
- **Validated IPC Boundary**: Every IPC channel is parity-tested against `preload.ts` and validated with Zod schemas and positive-ID checks.
- **Atomic Backups**: Pre-restore safety snapshots are created automatically before any database restore operation.

---

<div align="center">
  <sub>Built by <strong>AIPP Sports Systems</strong> · Offline-First Badminton Tournament Operations</sub>
</div>
