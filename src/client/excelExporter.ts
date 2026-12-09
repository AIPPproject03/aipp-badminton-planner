import ExcelJS from 'exceljs';
import type { TournamentReportBundle } from '../shared/types';

/**
 * Neutralizes CSV/Spreadsheet formula injection (=, +, -, @, tab, CR) per OWASP guidance.
 */
function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmedStart = str.replace(/^[ \t]+/, '');
  const safe =
    /^[=+\-@\r\t]/.test(trimmedStart) && !/^-\d+(\.\d+)?$/.test(trimmedStart)
      ? `'${str}`
      : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildStandingsCsv(bundle: TournamentReportBundle): string {
  const rows: Array<Array<string | number>> = [];
  for (const tbl of bundle.standings.groupStandings) {
    for (const r of tbl.rows) {
      rows.push([
        tbl.categoryCode,
        tbl.categoryName,
        tbl.groupName,
        r.rank,
        r.label,
        r.clubName || 'Independen',
        r.played,
        r.won,
        r.lost,
        r.gamesWon,
        r.gamesLost,
        r.gameDiff,
        r.pointsWon,
        r.pointsLost,
        r.pointDiff,
        r.qualified ? 'YES' : 'NO',
        r.tieBreakNote,
      ]);
    }
  }
  return toCsv(
    [
      'Category Code',
      'Category Name',
      'Group',
      'Rank',
      'Participant',
      'Club',
      'Played',
      'Won',
      'Lost',
      'Games Won',
      'Games Lost',
      'Game Diff',
      'Points Won',
      'Points Lost',
      'Point Diff',
      'Qualified',
      'Tie Break',
    ],
    rows
  );
}

export function buildMatchesCsv(bundle: TournamentReportBundle): string {
  return toCsv(
    [
      'Match No',
      'Category',
      'Bracket',
      'Group',
      'Round',
      'Date',
      'Time',
      'Court',
      'Side A',
      'Club A',
      'Side B',
      'Club B',
      'Status',
      'Outcome',
      'Score',
      'Winner',
      'Duration (min)',
      'Shuttles',
      'Umpire',
    ],
    bundle.matches.map((m) => {
      const winnerName =
        m.winnerEntryId === m.participantAEntryId
          ? m.participantAName || ''
          : m.winnerEntryId === m.participantBEntryId
            ? m.participantBName || ''
            : '';
      return [
        m.matchNumber ?? m.id,
        m.categoryCode,
        m.bracketSection,
        m.groupName ?? '',
        m.roundLabel,
        m.scheduledDate ?? '',
        m.scheduledTime ?? '',
        m.courtName ?? '',
        m.participantAName ?? 'TBD',
        m.participantAClub,
        m.participantBName ?? 'TBD',
        m.participantBClub,
        m.status,
        m.outcomeType,
        m.scoreSummary ?? '',
        winnerName,
        m.actualDurationMinutes ?? '',
        m.shuttlesUsed,
        m.umpireName,
      ];
    })
  );
}

export function buildClubMedalsCsv(bundle: TournamentReportBundle): string {
  return toCsv(
    ['Rank', 'Club', 'Gold', 'Silver', 'Bronze', 'Total Medals', 'Entries', 'Matches Won', 'Matches Played'],
    bundle.standings.clubMedals.map((c) => [
      c.rank,
      c.clubName,
      c.gold,
      c.silver,
      c.bronze,
      c.totalMedals,
      c.entriesCount,
      c.matchesWon,
      c.matchesPlayed,
    ])
  );
}

export function buildPlayerStatsCsv(bundle: TournamentReportBundle): string {
  return toCsv(
    [
      'Player Name',
      'Club',
      'Categories',
      'Matches Played',
      'Won',
      'Lost',
      'Win Rate %',
      'Games Won',
      'Games Lost',
      'Points Won',
      'Points Lost',
      'Point Diff',
      'Avg Duration (min)',
    ],
    bundle.standings.playerStats.map((p) => [
      p.playerName,
      p.clubName,
      p.categories.join('; '),
      p.matchesPlayed,
      p.matchesWon,
      p.matchesLost,
      p.winRatePct,
      p.gamesWon,
      p.gamesLost,
      p.pointsWon,
      p.pointsLost,
      p.pointDiff,
      p.avgMatchDurationMinutes ?? '',
    ])
  );
}

export function buildFinanceCsv(bundle: TournamentReportBundle): string {
  return toCsv(
    ['Date', 'Type', 'Category', 'Description', 'Payment Method', 'Status', 'Reference Entry', 'Amount (IDR)'],
    bundle.finance.records.map((r) => [
      r.recordedDate,
      r.recordType,
      r.categoryLabel,
      r.description,
      r.paymentMethod,
      r.paymentStatus,
      r.referenceEntryLabel,
      r.recordType === 'expense' ? -r.amount : r.amount,
    ])
  );
}

function styleHeaderRow(ws: ExcelJS.Worksheet, rowNumber = 1): void {
  const row = ws.getRow(rowNumber);
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF15803D' }, // BWF Court Emerald
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF14532D' } },
      bottom: { style: 'thin', color: { argb: 'FF14532D' } },
      left: { style: 'thin', color: { argb: 'FF166534' } },
      right: { style: 'thin', color: { argb: 'FF166534' } },
    };
  });
  ws.views = [{ state: 'frozen', ySplit: rowNumber }];
}

function applyDataBorders(ws: ExcelJS.Worksheet, startRow: number): void {
  for (let r = startRow; r <= ws.rowCount; r += 1) {
    const row = ws.getRow(r);
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = cell.font ?? { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
      cell.border = {
        top: { style: 'hair', color: { argb: 'FFE5E7EB' } },
        bottom: { style: 'hair', color: { argb: 'FFE5E7EB' } },
        left: { style: 'hair', color: { argb: 'FFE5E7EB' } },
        right: { style: 'hair', color: { argb: 'FFE5E7EB' } },
      };
    });
  }
}

function safeExcelValue(val: unknown): string | number {
  if (typeof val === 'number') return val;
  const s = String(val ?? '');
  const trimmed = s.replace(/^[ \t]+/, '');
  if (/^[=+\-@\r\t]/.test(trimmed) && !/^-\d+(\.\d+)?$/.test(trimmed)) {
    return `'${s}`;
  }
  return s;
}

/**
 * Generates a full 7-worksheet production .xlsx Excel workbook using ExcelJS.
 */
export async function generateTournamentExcelWorkbook(
  bundle: TournamentReportBundle,
  language: 'id' | 'en' = 'id'
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AIPP Badminton Planner';
  wb.created = new Date();
  wb.title = bundle.tournament.name;

  // 1. Ringkasan / Summary
  const wsSummary = wb.addWorksheet(language === 'id' ? 'Ringkasan' : 'Summary');
  wsSummary.columns = [
    { header: language === 'id' ? 'Parameter' : 'Field', key: 'k', width: 28 },
    { header: language === 'id' ? 'Nilai' : 'Value', key: 'v', width: 48 },
  ];
  styleHeaderRow(wsSummary, 1);
  wsSummary.addRows([
    { k: language === 'id' ? 'Nama Turnamen' : 'Tournament', v: safeExcelValue(bundle.tournament.name) },
    { k: language === 'id' ? 'Organisasi' : 'Organization', v: safeExcelValue(bundle.organizationName) },
    { k: language === 'id' ? 'Penyelenggara' : 'Organizer', v: safeExcelValue(bundle.tournament.organizer) },
    { k: language === 'id' ? 'Direktur Turnamen' : 'Director', v: safeExcelValue(bundle.tournament.director) },
    { k: 'Referee', v: safeExcelValue(bundle.tournament.referee) },
    { k: language === 'id' ? 'Lokasi / GOR' : 'Venue', v: safeExcelValue(`${bundle.tournament.venue}, ${bundle.tournament.city}`) },
    { k: language === 'id' ? 'Tanggal Pelaksanaan' : 'Dates', v: `${bundle.tournament.startDate} s/d ${bundle.tournament.endDate}` },
    { k: language === 'id' ? 'Total Kategori' : 'Total Categories', v: bundle.categories.length },
    { k: language === 'id' ? 'Kategori Selesai' : 'Finalized Categories', v: bundle.standings.summary.finalizedCategories },
    { k: language === 'id' ? 'Total Peserta / Entri' : 'Total Entries', v: bundle.entries.length },
    { k: language === 'id' ? 'Total Pertandingan' : 'Total Matches', v: bundle.standings.summary.totalMatches },
    { k: language === 'id' ? 'Pertandingan Selesai' : 'Completed Matches', v: bundle.standings.summary.completedMatches },
    { k: language === 'id' ? 'Total Shuttlecock' : 'Shuttles Used', v: bundle.standings.summary.totalShuttlesUsed },
    { k: language === 'id' ? 'Total Pemasukan (IDR)' : 'Total Income (IDR)', v: bundle.finance.summary.totalIncome },
    { k: language === 'id' ? 'Total Pengeluaran (IDR)' : 'Total Expense (IDR)', v: bundle.finance.summary.totalExpense },
    { k: language === 'id' ? 'Saldo Bersih (IDR)' : 'Net Balance (IDR)', v: bundle.finance.summary.netBalance },
  ]);
  applyDataBorders(wsSummary, 2);

  // 2. Peserta / Entries
  const wsEntries = wb.addWorksheet(language === 'id' ? 'Peserta' : 'Participants');
  wsEntries.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'Kode', key: 'catCode', width: 10 },
    { header: language === 'id' ? 'Kategori' : 'Category', width: 26, key: 'catName' },
    { header: language === 'id' ? 'Nama Peserta / Pasangan' : 'Participant', key: 'name', width: 32 },
    { header: 'Klub', key: 'club', width: 22 },
    { header: 'Seed', key: 'seed', width: 8 },
    { header: 'Status', key: 'status', width: 14 },
    { header: language === 'id' ? 'Pembayaran' : 'Payment', key: 'pay', width: 14 },
  ];
  styleHeaderRow(wsEntries, 1);
  bundle.entries.forEach((e, i) => {
    wsEntries.addRow({
      no: i + 1,
      catCode: safeExcelValue(e.categoryCode),
      catName: safeExcelValue(e.categoryName),
      name: safeExcelValue(e.displayName),
      club: safeExcelValue(e.clubNameSnapshot || 'Independen'),
      seed: e.seedNumber ?? '',
      status: e.registrationStatus,
      pay: e.paymentStatus,
    });
  });
  applyDataBorders(wsEntries, 2);

  // 3. Jadwal / Schedule
  const wsSchedule = wb.addWorksheet(language === 'id' ? 'Jadwal' : 'Schedule');
  wsSchedule.columns = [
    { header: 'No', key: 'num', width: 8 },
    { header: language === 'id' ? 'Tanggal' : 'Date', key: 'date', width: 14 },
    { header: language === 'id' ? 'Jam' : 'Time', key: 'time', width: 9 },
    { header: language === 'id' ? 'Lapangan' : 'Court', key: 'court', width: 14 },
    { header: 'Kat', key: 'cat', width: 10 },
    { header: language === 'id' ? 'Babak' : 'Round', key: 'round', width: 14 },
    { header: 'Sisi A', key: 'sideA', width: 28 },
    { header: 'Sisi B', key: 'sideB', width: 28 },
    { header: 'Wasit', key: 'umpire', width: 18 },
    { header: 'Status', key: 'status', width: 13 },
  ];
  styleHeaderRow(wsSchedule, 1);
  const sortedMatches = [...bundle.matches].sort((a, b) =>
    `${a.scheduledDate || '9999'}${a.scheduledTime || '99:99'}`.localeCompare(
      `${b.scheduledDate || '9999'}${b.scheduledTime || '99:99'}`
    )
  );
  sortedMatches.forEach((m) => {
    wsSchedule.addRow({
      num: m.matchNumber ?? m.id,
      date: m.scheduledDate ?? '',
      time: m.scheduledTime ?? '',
      court: safeExcelValue(m.courtName ?? ''),
      cat: safeExcelValue(m.categoryCode),
      round: safeExcelValue(m.roundLabel),
      sideA: safeExcelValue(m.participantAName ?? 'TBD'),
      sideB: safeExcelValue(m.participantBName ?? 'TBD'),
      umpire: safeExcelValue(m.umpireName),
      status: m.status,
    });
  });
  applyDataBorders(wsSchedule, 2);

  // 4. Hasil Laga / Results
  const wsResults = wb.addWorksheet(language === 'id' ? 'Hasil Laga' : 'Match Results');
  wsResults.columns = [
    { header: 'No', key: 'num', width: 8 },
    { header: 'Kat', key: 'cat', width: 10 },
    { header: language === 'id' ? 'Babak' : 'Round', key: 'round', width: 14 },
    { header: language === 'id' ? 'Pemenang' : 'Winner', key: 'winner', width: 28 },
    { header: language === 'id' ? 'Lawan' : 'Opponent', key: 'loser', width: 28 },
    { header: language === 'id' ? 'Skor' : 'Score', key: 'score', width: 20 },
    { header: 'Outcome', key: 'outcome', width: 12 },
    { header: 'Dur (m)', key: 'dur', width: 10 },
    { header: 'Kok', key: 'kok', width: 8 },
  ];
  styleHeaderRow(wsResults, 1);
  bundle.matches
    .filter((m) => ['completed', 'walkover', 'retired', 'abandoned'].includes(m.status))
    .forEach((m) => {
      const aWon = m.winnerEntryId === m.participantAEntryId;
      wsResults.addRow({
        num: m.matchNumber ?? m.id,
        cat: safeExcelValue(m.categoryCode),
        round: safeExcelValue(m.roundLabel),
        winner: safeExcelValue(aWon ? m.participantAName || '-' : m.participantBName || '-'),
        loser: safeExcelValue(aWon ? m.participantBName || '-' : m.participantAName || '-'),
        score: safeExcelValue(m.scoreSummary ?? ''),
        outcome: m.outcomeType,
        dur: m.actualDurationMinutes ?? '',
        kok: m.shuttlesUsed,
      });
    });
  applyDataBorders(wsResults, 2);

  // 5. Klasemen & Podium
  const wsStandings = wb.addWorksheet(language === 'id' ? 'Klasemen & Podium' : 'Standings & Podium');
  wsStandings.columns = [
    { header: 'Tipe', key: 'type', width: 12 },
    { header: 'Kategori', key: 'cat', width: 24 },
    { header: 'Grup / Podium', key: 'grp', width: 16 },
    { header: 'Rank', key: 'rank', width: 8 },
    { header: 'Peserta / Juara', key: 'label', width: 30 },
    { header: 'Klub', key: 'club', width: 22 },
    { header: 'W-L', key: 'wl', width: 10 },
    { header: 'GD', key: 'gd', width: 8 },
    { header: 'PD', key: 'pd', width: 8 },
    { header: 'Catatan', key: 'note', width: 14 },
  ];
  styleHeaderRow(wsStandings, 1);
  for (const p of bundle.standings.podiums) {
    for (const pl of p.placements) {
      wsStandings.addRow({
        type: 'PODIUM',
        cat: safeExcelValue(`${p.categoryCode} - ${p.categoryName}`),
        grp: pl.medal.toUpperCase(),
        rank: pl.rankLabel,
        label: safeExcelValue(pl.label),
        club: safeExcelValue(pl.clubName || 'Independen'),
        wl: '',
        gd: '',
        pd: '',
        note: '',
      });
    }
  }
  for (const tbl of bundle.standings.groupStandings) {
    for (const r of tbl.rows) {
      wsStandings.addRow({
        type: 'GROUP',
        cat: safeExcelValue(`${tbl.categoryCode} - ${tbl.categoryName}`),
        grp: safeExcelValue(tbl.groupName),
        rank: r.rank,
        label: safeExcelValue(r.label),
        club: safeExcelValue(r.clubName || 'Independen'),
        wl: `${r.won}-${r.lost}`,
        gd: r.gameDiff,
        pd: r.pointDiff,
        note: `${r.qualified ? 'Q ' : ''}${r.tieBreakNote}`.trim(),
      });
    }
  }
  applyDataBorders(wsStandings, 2);

  // 6. Medali Klub & Statistik Pemain
  const wsMedals = wb.addWorksheet(language === 'id' ? 'Medali Klub' : 'Club Medals');
  wsMedals.columns = [
    { header: 'Rank', key: 'rank', width: 8 },
    { header: 'Klub / Kontingen', key: 'club', width: 28 },
    { header: 'Emas', key: 'gold', width: 10 },
    { header: 'Perak', key: 'silver', width: 10 },
    { header: 'Perunggu', key: 'bronze', width: 12 },
    { header: 'Total Medali', key: 'total', width: 14 },
    { header: 'Entri', key: 'entries', width: 10 },
    { header: 'Menang', key: 'won', width: 10 },
    { header: 'Main', key: 'played', width: 10 },
  ];
  styleHeaderRow(wsMedals, 1);
  bundle.standings.clubMedals.forEach((c) => {
    wsMedals.addRow({
      rank: c.rank,
      club: safeExcelValue(c.clubName),
      gold: c.gold,
      silver: c.silver,
      bronze: c.bronze,
      total: c.totalMedals,
      entries: c.entriesCount,
      won: c.matchesWon,
      played: c.matchesPlayed,
    });
  });
  applyDataBorders(wsMedals, 2);

  // 7. Keuangan / Finance
  const wsFinance = wb.addWorksheet(language === 'id' ? 'Keuangan' : 'Finance');
  wsFinance.columns = [
    { header: 'Tanggal', key: 'date', width: 14 },
    { header: 'Jenis', key: 'type', width: 18 },
    { header: 'Kategori Pos', key: 'cat', width: 22 },
    { header: 'Deskripsi', key: 'desc', width: 38 },
    { header: 'Metode', key: 'method', width: 14 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Nominal (IDR)', key: 'amount', width: 18 },
  ];
  styleHeaderRow(wsFinance, 1);
  bundle.finance.records.forEach((r) => {
    const row = wsFinance.addRow({
      date: r.recordedDate,
      type: r.recordType,
      cat: safeExcelValue(r.categoryLabel),
      desc: safeExcelValue(r.description),
      method: safeExcelValue(r.paymentMethod),
      status: r.paymentStatus,
      amount: r.recordType === 'expense' ? -r.amount : r.amount,
    });
    row.getCell('amount').numFmt = '#,##0';
  });
  applyDataBorders(wsFinance, 2);

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}
