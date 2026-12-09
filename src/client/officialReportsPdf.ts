import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type {
  CertificateRecipient,
  OfficialReportId,
  TournamentReportBundle,
} from '../shared/types';
import { generateOfficialScoresheetsPdf } from './scoresheetPdf';

export type ReportGroupId = 'administration' | 'operations' | 'results' | 'finance_awards';

export interface OfficialReportCatalogItem {
  id: OfficialReportId;
  code: string;
  group: ReportGroupId;
  titleId: string;
  titleEn: string;
  descriptionId: string;
  descriptionEn: string;
  orientation: 'portrait' | 'landscape';
  supportsCategoryFilter?: boolean;
  supportsDateFilter?: boolean;
}

export const OFFICIAL_REPORT_CATALOG: OfficialReportCatalogItem[] = [
  {
    id: 'tournament_summary',
    code: 'RPT-01',
    group: 'administration',
    titleId: 'Ringkasan Eksekutif Turnamen',
    titleEn: 'Executive Tournament Summary',
    descriptionId: 'Profil turnamen, statistik operasional, progres kategori, dan ringkasan panitia.',
    descriptionEn: 'Tournament profile, operational KPIs, category completion, and official committee info.',
    orientation: 'portrait',
  },
  {
    id: 'participant_list',
    code: 'RPT-02',
    group: 'administration',
    titleId: 'Daftar Peserta Resmi',
    titleEn: 'Official Participant List',
    descriptionId: 'Seluruh entri terdaftar per kategori lengkap dengan klub, unggulan, dan status bayar.',
    descriptionEn: 'All registered entries by category with club affiliation, seeding, and payment status.',
    orientation: 'landscape',
    supportsCategoryFilter: true,
  },
  {
    id: 'club_delegation',
    code: 'RPT-03',
    group: 'administration',
    titleId: 'Daftar Delegasi Klub',
    titleEn: 'Club Delegation Roster',
    descriptionId: 'Rekapitulasi kontingen setiap klub beserta daftar kategori dan jumlah entri.',
    descriptionEn: 'Delegation breakdown per club including participating categories and entry totals.',
    orientation: 'portrait',
  },
  {
    id: 'seeding_list',
    code: 'RPT-04',
    group: 'administration',
    titleId: 'Daftar Unggulan (Seeding)',
    titleEn: 'Official Seeding List',
    descriptionId: 'Daftar pemain/pasangan unggulan (Seed) per kategori sebelum undian bagan.',
    descriptionEn: 'Seeded players and pairs per category prior to tournament draw publication.',
    orientation: 'portrait',
    supportsCategoryFilter: true,
  },
  {
    id: 'category_draw',
    code: 'RPT-05',
    group: 'operations',
    titleId: 'Bagan & Susunan Pertandingan',
    titleEn: 'Category Draw & Match Sheet',
    descriptionId: 'Susunan pertandingan tiap babak/grup dalam kategori lengkap dengan nomor laga.',
    descriptionEn: 'Round-by-round and group match pairings per category with official match numbers.',
    orientation: 'landscape',
    supportsCategoryFilter: true,
  },
  {
    id: 'daily_schedule',
    code: 'RPT-06',
    group: 'operations',
    titleId: 'Jadwal Pertandingan Harian',
    titleEn: 'Daily Order of Play',
    descriptionId: 'Order of Play terurut berdasarkan tanggal, jam main, dan nomor lapangan.',
    descriptionEn: 'Chronological Order of Play sorted by date, scheduled time, and court number.',
    orientation: 'landscape',
    supportsCategoryFilter: true,
    supportsDateFilter: true,
  },
  {
    id: 'court_schedule',
    code: 'RPT-07',
    group: 'operations',
    titleId: 'Jadwal per Lapangan',
    titleEn: 'Court-by-Court Schedule',
    descriptionId: 'Daftar antrean pertandingan terpisah untuk ditempel di meja wasit setiap lapangan.',
    descriptionEn: 'Per-court match schedule sheets ready for umpire desk posting.',
    orientation: 'portrait',
    supportsDateFilter: true,
  },
  {
    id: 'match_scoresheets_batch',
    code: 'RPT-08',
    group: 'operations',
    titleId: 'Cetak Massal Skorsheet Resmi BWF',
    titleEn: 'Batch Official BWF Scoresheets',
    descriptionId: 'Kumpulan lembar skorsheet A4 Landscape (1 laga per halaman) siap cetak meja wasit.',
    descriptionEn: 'Multi-page A4 Landscape official badminton scoresheets (1 match per page).',
    orientation: 'landscape',
    supportsCategoryFilter: true,
    supportsDateFilter: true,
  },
  {
    id: 'match_results',
    code: 'RPT-09',
    group: 'results',
    titleId: 'Rekapitulasi Hasil Pertandingan',
    titleEn: 'Official Match Results',
    descriptionId: 'Seluruh hasil pertandingan selesai lengkap dengan skor tiap gim, pemenang, dan durasi.',
    descriptionEn: 'All completed match results with game-by-game scores, winners, and duration.',
    orientation: 'landscape',
    supportsCategoryFilter: true,
    supportsDateFilter: true,
  },
  {
    id: 'group_standings',
    code: 'RPT-10',
    group: 'results',
    titleId: 'Klasemen Grup & Liga (Tie-Break BWF)',
    titleEn: 'BWF Group & League Standings',
    descriptionId: 'Tabel klasemen resmi dengan perhitungan Head-to-Head, selisih gim, dan selisih poin.',
    descriptionEn: 'Official group and league standings with BWF Head-to-Head, game diff, and point diff.',
    orientation: 'landscape',
    supportsCategoryFilter: true,
  },
  {
    id: 'winners_podium',
    code: 'RPT-11',
    group: 'results',
    titleId: 'Daftar Juara & Podium Resmi',
    titleEn: 'Official Winners & Podiums',
    descriptionId: 'Daftar Juara 1, Juara 2, dan Juara 3 / Semifinalis bersama setiap kategori.',
    descriptionEn: 'Official Gold, Silver, and Bronze / Joint 3rd place winners for every category.',
    orientation: 'portrait',
    supportsCategoryFilter: true,
  },
  {
    id: 'club_medals',
    code: 'RPT-12',
    group: 'results',
    titleId: 'Klasemen Perolehan Medali Klub',
    titleEn: 'Club Medal Standings',
    descriptionId: 'Peringkat klub berdasarkan perolehan Emas, Perak, Perunggu, dan rasio kemenangan.',
    descriptionEn: 'Club rankings sorted by Gold, Silver, Bronze medals, and total match wins.',
    orientation: 'portrait',
  },
  {
    id: 'player_statistics',
    code: 'RPT-13',
    group: 'results',
    titleId: 'Statistik Performa Pemain',
    titleEn: 'Player Performance Statistics',
    descriptionId: 'Statistik main, menang, win-rate, selisih poin, dan rata-rata durasi tiap pemain.',
    descriptionEn: 'Individual win-loss record, win rate, point differential, and average duration.',
    orientation: 'landscape',
  },
  {
    id: 'court_utilization',
    code: 'RPT-14',
    group: 'results',
    titleId: 'Utilisasi Lapangan & Shuttlecock',
    titleEn: 'Court Utilization & Shuttlecocks',
    descriptionId: 'Beban pertandingan per lapangan, total durasi bermain, dan konsumsi shuttlecock.',
    descriptionEn: 'Match workload per court, total playing duration, and shuttlecock consumption.',
    orientation: 'portrait',
  },
  {
    id: 'financial_summary',
    code: 'RPT-15',
    group: 'finance_awards',
    titleId: 'Laporan Keuangan & Buku Kas',
    titleEn: 'Tournament Financial Summary',
    descriptionId: 'Neraca pemasukan registrasi, sponsor, pengeluaran operasional, dan rincian transaksi.',
    descriptionEn: 'Balance sheet of registration fees, sponsorships, expenses, and full cash ledger.',
    orientation: 'landscape',
  },
  {
    id: 'certificates_pack',
    code: 'RPT-16',
    group: 'finance_awards',
    titleId: 'Paket Sertifikat Juara Resmi (A4)',
    titleEn: 'Official Winner Certificates Pack',
    descriptionId: 'Dokumen PDF A4 Landscape berisi sertifikat penghargaan resmi untuk seluruh peraih podium.',
    descriptionEn: 'A4 Landscape official award certificates ready to print for all podium medalists.',
    orientation: 'landscape',
    supportsCategoryFilter: true,
  },
];

function sanitizePdfText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const clean = sanitizePdfText(text);
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 3 && font.widthOfTextAtSize(`${out}...`, size) > maxWidth) {
    out = out.slice(0, -1);
  }
  return out.length > 0 ? `${out}...` : '';
}

function formatIdr(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.round(Math.abs(amount));
  const formatted = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp ${formatted}`;
}

function formatDateDisplay(iso: string | null | undefined): string {
  if (!iso) return '-';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return sanitizePdfText(iso);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

const COLORS = {
  emerald: rgb(0.082, 0.502, 0.239), // #15803D
  emeraldLight: rgb(0.94, 0.99, 0.955),
  ink: rgb(0.067, 0.094, 0.153), // #111827
  muted: rgb(0.39, 0.45, 0.52), // #64748B
  border: rgb(0.84, 0.87, 0.90),
  rowStripe: rgb(0.975, 0.98, 0.985),
  headerFill: rgb(0.11, 0.15, 0.21),
  white: rgb(1, 1, 1),
  gold: rgb(0.76, 0.56, 0.09),
  goldLight: rgb(0.995, 0.98, 0.93),
};

interface TableColumn {
  header: string;
  width: number;
  align?: 'left' | 'right' | 'center';
}

class PdfReportBuilder {
  public readonly doc: PDFDocument;
  private fontRegular!: PDFFont;
  private fontBold!: PDFFont;
  private fontMono!: PDFFont;
  private page!: PDFPage;
  private pages: PDFPage[] = [];
  private cursorY = 0;
  private readonly pageWidth: number;
  private readonly pageHeight: number;
  private readonly margin = 34;
  private readonly reportCode: string;
  private readonly reportTitle: string;
  private readonly bundle: TournamentReportBundle;
  private readonly language: 'id' | 'en';

  private constructor(
    doc: PDFDocument,
    orientation: 'portrait' | 'landscape',
    reportCode: string,
    reportTitle: string,
    bundle: TournamentReportBundle,
    language: 'id' | 'en'
  ) {
    this.doc = doc;
    this.pageWidth = orientation === 'landscape' ? 841.89 : 595.28;
    this.pageHeight = orientation === 'landscape' ? 595.28 : 841.89;
    this.reportCode = reportCode;
    this.reportTitle = reportTitle;
    this.bundle = bundle;
    this.language = language;
  }

  public static async create(
    orientation: 'portrait' | 'landscape',
    reportCode: string,
    reportTitle: string,
    bundle: TournamentReportBundle,
    language: 'id' | 'en'
  ): Promise<PdfReportBuilder> {
    const doc = await PDFDocument.create();
    const builder = new PdfReportBuilder(doc, orientation, reportCode, reportTitle, bundle, language);
    builder.fontRegular = await doc.embedFont(StandardFonts.Helvetica);
    builder.fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    builder.fontMono = await doc.embedFont(StandardFonts.Courier);
    builder.addPage();
    return builder;
  }

  public get contentWidth(): number {
    return this.pageWidth - this.margin * 2;
  }

  public addPage(): void {
    this.page = this.doc.addPage([this.pageWidth, this.pageHeight]);
    this.pages.push(this.page);

    // Top BWF Emerald accent bar
    this.page.drawRectangle({
      x: 0,
      y: this.pageHeight - 6,
      width: this.pageWidth,
      height: 6,
      color: COLORS.emerald,
    });

    const topY = this.pageHeight - 28;
    const org = sanitizePdfText(this.bundle.organizationName || 'AIPP Badminton Planner').toUpperCase();
    this.page.drawText(org, {
      x: this.margin,
      y: topY,
      size: 7.5,
      font: this.fontBold,
      color: COLORS.emerald,
    });

    const codeLabel = `${this.reportCode}  |  ${formatDateDisplay(this.bundle.generatedAt.slice(0, 10))}`;
    const codeW = this.fontMono.widthOfTextAtSize(codeLabel, 7.5);
    this.page.drawText(codeLabel, {
      x: this.pageWidth - this.margin - codeW,
      y: topY,
      size: 7.5,
      font: this.fontMono,
      color: COLORS.muted,
    });

    this.page.drawText(truncateText(this.reportTitle, this.fontBold, 14, this.contentWidth * 0.72), {
      x: this.margin,
      y: topY - 17,
      size: 14,
      font: this.fontBold,
      color: COLORS.ink,
    });

    const tMeta = sanitizePdfText(
      `${this.bundle.tournament.name}  •  ${this.bundle.tournament.venue || this.bundle.tournament.city || '-'}  •  ${formatDateDisplay(this.bundle.tournament.startDate)} - ${formatDateDisplay(this.bundle.tournament.endDate)}`
    );
    this.page.drawText(truncateText(tMeta, this.fontRegular, 8.5, this.contentWidth), {
      x: this.margin,
      y: topY - 30,
      size: 8.5,
      font: this.fontRegular,
      color: COLORS.muted,
    });

    this.page.drawLine({
      start: { x: this.margin, y: topY - 38 },
      end: { x: this.pageWidth - this.margin, y: topY - 38 },
      thickness: 0.8,
      color: COLORS.border,
    });

    this.cursorY = topY - 52;
  }

  public ensureSpace(neededHeight: number): void {
    if (this.cursorY - neededHeight < 42) {
      this.addPage();
    }
  }

  public drawSectionTitle(title: string, subtitle?: string): void {
    this.ensureSpace(subtitle ? 34 : 24);
    this.page.drawRectangle({
      x: this.margin,
      y: this.cursorY - 2,
      width: 3,
      height: 12,
      color: COLORS.emerald,
    });
    this.page.drawText(truncateText(title, this.fontBold, 10.5, this.contentWidth - 12), {
      x: this.margin + 8,
      y: this.cursorY,
      size: 10.5,
      font: this.fontBold,
      color: COLORS.ink,
    });
    this.cursorY -= 14;
    if (subtitle) {
      this.page.drawText(truncateText(subtitle, this.fontRegular, 8, this.contentWidth), {
        x: this.margin + 8,
        y: this.cursorY,
        size: 8,
        font: this.fontRegular,
        color: COLORS.muted,
      });
      this.cursorY -= 12;
    }
  }

  public drawKpiStrip(items: Array<{ label: string; value: string; sub?: string }>): void {
    const boxH = 44;
    this.ensureSpace(boxH + 12);
    const gap = 8;
    const boxW = (this.contentWidth - gap * (items.length - 1)) / items.length;

    items.forEach((item, idx) => {
      const x = this.margin + idx * (boxW + gap);
      const y = this.cursorY - boxH + 10;
      this.page.drawRectangle({
        x,
        y,
        width: boxW,
        height: boxH,
        color: COLORS.rowStripe,
        borderColor: COLORS.border,
        borderWidth: 0.6,
      });
      this.page.drawText(truncateText(item.label.toUpperCase(), this.fontBold, 6.8, boxW - 12), {
        x: x + 7,
        y: y + boxH - 12,
        size: 6.8,
        font: this.fontBold,
        color: COLORS.muted,
      });
      this.page.drawText(truncateText(item.value, this.fontBold, 12.5, boxW - 12), {
        x: x + 7,
        y: y + boxH - 27,
        size: 12.5,
        font: this.fontBold,
        color: COLORS.ink,
      });
      if (item.sub) {
        this.page.drawText(truncateText(item.sub, this.fontRegular, 7, boxW - 12), {
          x: x + 7,
          y: y + 6,
          size: 7,
          font: this.fontRegular,
          color: COLORS.muted,
        });
      }
    });

    this.cursorY -= boxH + 10;
  }

  public drawKeyValueGrid(pairs: Array<[string, string]>): void {
    const colW = this.contentWidth / 2;
    const rowH = 16;
    for (let i = 0; i < pairs.length; i += 2) {
      this.ensureSpace(rowH + 4);
      const pairL = pairs[i];
      const pairR = pairs[i + 1];

      const drawCell = (x: number, label: string, val: string) => {
        this.page.drawText(truncateText(`${label}:`, this.fontBold, 8, 105), {
          x,
          y: this.cursorY,
          size: 8,
          font: this.fontBold,
          color: COLORS.muted,
        });
        this.page.drawText(truncateText(val || '-', this.fontRegular, 8.2, colW - 118), {
          x: x + 110,
          y: this.cursorY,
          size: 8.2,
          font: this.fontRegular,
          color: COLORS.ink,
        });
      };

      drawCell(this.margin, pairL[0], pairL[1]);
      if (pairR) drawCell(this.margin + colW, pairR[0], pairR[1]);
      this.cursorY -= rowH;
    }
    this.cursorY -= 6;
  }

  public drawEmptyNote(message: string): void {
    this.ensureSpace(24);
    this.page.drawText(sanitizePdfText(message), {
      x: this.margin + 8,
      y: this.cursorY,
      size: 8.5,
      font: this.fontRegular,
      color: COLORS.muted,
    });
    this.cursorY -= 18;
  }

  public drawTable(columns: TableColumn[], rows: string[][]): void {
    const totalRequested = columns.reduce((s, c) => s + c.width, 0);
    const scale = totalRequested > 0 ? this.contentWidth / totalRequested : 1;
    const widths = columns.map((c) => c.width * scale);
    const headerH = 19;
    const rowH = 16;

    const drawHeader = () => {
      this.ensureSpace(headerH + rowH);
      const y = this.cursorY - headerH + 10;
      this.page.drawRectangle({
        x: this.margin,
        y,
        width: this.contentWidth,
        height: headerH,
        color: COLORS.headerFill,
      });
      let x = this.margin;
      columns.forEach((col, i) => {
        const txt = truncateText(col.header, this.fontBold, 7.3, widths[i] - 8);
        const tw = this.fontBold.widthOfTextAtSize(txt, 7.3);
        const tx =
          col.align === 'right'
            ? x + widths[i] - 4 - tw
            : col.align === 'center'
              ? x + (widths[i] - tw) / 2
              : x + 4;
        this.page.drawText(txt, {
          x: tx,
          y: y + 6,
          size: 7.3,
          font: this.fontBold,
          color: COLORS.white,
        });
        x += widths[i];
      });
      this.cursorY = y - 2;
    };

    drawHeader();

    if (rows.length === 0) {
      this.drawEmptyNote(this.language === 'id' ? 'Belum ada data tersedia.' : 'No records available.');
      return;
    }

    rows.forEach((row, rIdx) => {
      if (this.cursorY - rowH < 42) {
        this.addPage();
        drawHeader();
      }
      const y = this.cursorY - rowH + 2;
      if (rIdx % 2 === 1) {
        this.page.drawRectangle({
          x: this.margin,
          y,
          width: this.contentWidth,
          height: rowH,
          color: COLORS.rowStripe,
        });
      }
      this.page.drawLine({
        start: { x: this.margin, y },
        end: { x: this.margin + this.contentWidth, y },
        thickness: 0.35,
        color: COLORS.border,
      });

      let x = this.margin;
      columns.forEach((col, i) => {
        const cellText = truncateText(row[i] ?? '', this.fontRegular, 7.5, widths[i] - 8);
        const tw = this.fontRegular.widthOfTextAtSize(cellText, 7.5);
        const tx =
          col.align === 'right'
            ? x + widths[i] - 4 - tw
            : col.align === 'center'
              ? x + (widths[i] - tw) / 2
              : x + 4;
        this.page.drawText(cellText, {
          x: tx,
          y: y + 5,
          size: 7.5,
          font: this.fontRegular,
          color: COLORS.ink,
        });
        x += widths[i];
      });
      this.cursorY = y;
    });

    this.cursorY -= 12;
  }

  public async finalize(): Promise<Uint8Array> {
    const total = this.pages.length;
    const footerLeft = sanitizePdfText(
      `AIPP Badminton Planner  •  ${this.bundle.tournament.name}`
    );
    this.pages.forEach((p, idx) => {
      p.drawLine({
        start: { x: this.margin, y: 30 },
        end: { x: this.pageWidth - this.margin, y: 30 },
        thickness: 0.5,
        color: COLORS.border,
      });
      p.drawText(footerLeft, {
        x: this.margin,
        y: 18,
        size: 7,
        font: this.fontRegular,
        color: COLORS.muted,
      });
      const pageLabel =
        this.language === 'id' ? `Halaman ${idx + 1} / ${total}` : `Page ${idx + 1} of ${total}`;
      const w = this.fontMono.widthOfTextAtSize(pageLabel, 7);
      p.drawText(pageLabel, {
        x: this.pageWidth - this.margin - w,
        y: 18,
        size: 7,
        font: this.fontMono,
        color: COLORS.muted,
      });
    });

    return this.doc.save();
  }
}

export function buildCertificateRecipients(
  bundle: TournamentReportBundle,
  mode: 'winners' | 'participants',
  categoryId?: number
): CertificateRecipient[] {
  const recipients: CertificateRecipient[] = [];

  if (mode === 'winners') {
    const podiums = categoryId
      ? bundle.standings.podiums.filter((p) => p.categoryId === categoryId)
      : bundle.standings.podiums;

    for (const p of podiums) {
      for (const pl of p.placements) {
        const titleId =
          pl.rankLabel === '1'
            ? 'JUARA I (MEDALI EMAS)'
            : pl.rankLabel === '2'
              ? 'JUARA II (MEDALI PERAK)'
              : pl.rankLabel === '3'
                ? 'JUARA III (MEDALI PERUNGGU)'
                : 'JUARA III BERSAMA (SEMIFINALIS)';
        const titleEn =
          pl.rankLabel === '1'
            ? '1ST PLACE CHAMPION (GOLD MEDAL)'
            : pl.rankLabel === '2'
              ? '2ND PLACE RUNNER-UP (SILVER MEDAL)'
              : pl.rankLabel === '3'
                ? '3RD PLACE (BRONZE MEDAL)'
                : 'JOINT 3RD PLACE (SEMIFINALIST)';
        recipients.push({
          id: `win-${p.categoryId}-${pl.entryId}`,
          type: 'winner',
          recipientName: pl.label,
          clubName: pl.clubName || 'Independen',
          categoryCode: p.categoryCode,
          categoryName: p.categoryName,
          achievementTitleId: titleId,
          achievementTitleEn: titleEn,
          medal: pl.medal,
        });
      }
    }
  } else {
    const entries = bundle.entries.filter(
      (e) =>
        e.registrationStatus !== 'rejected' &&
        e.registrationStatus !== 'withdrawn' &&
        (!categoryId || e.categoryId === categoryId)
    );
    for (const e of entries) {
      recipients.push({
        id: `part-${e.id}`,
        type: 'participant',
        recipientName: e.displayName,
        clubName: e.clubNameSnapshot || 'Independen',
        categoryCode: e.categoryCode,
        categoryName: e.categoryName,
        achievementTitleId: 'PESERTA RESMI TURNAMEN',
        achievementTitleEn: 'OFFICIAL TOURNAMENT PARTICIPANT',
      });
    }
  }

  return recipients;
}

export interface CertificatePdfOptions {
  language?: 'id' | 'en';
  directorName?: string;
  directorTitle?: string;
  refereeName?: string;
  refereeTitle?: string;
  issueCity?: string;
  issueDate?: string;
}

export async function generateCertificatesPdf(
  recipients: CertificateRecipient[],
  bundle: TournamentReportBundle,
  options?: CertificatePdfOptions
): Promise<Uint8Array> {
  const lang = options?.language ?? 'id';
  const pdfDoc = await PDFDocument.create();
  const fontSerifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontSerifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageW = 841.89; // A4 Landscape
  const pageH = 595.28;

  const list: CertificateRecipient[] =
    recipients.length > 0
      ? recipients
      : [
          {
            id: 'sample',
            type: 'winner',
            recipientName: lang === 'id' ? 'Belum Ada Pemenang Terfinalisasi' : 'No Finalized Winners Yet',
            clubName: bundle.organizationName || 'AIPP Badminton Planner',
            categoryCode: '-',
            categoryName: bundle.tournament.name,
            achievementTitleId: 'SERTIFIKAT PENGHARGAAN',
            achievementTitleEn: 'CERTIFICATE OF ACHIEVEMENT',
          },
        ];

  const directorName = sanitizePdfText(
    options?.directorName || bundle.tournament.director || 'Ketua Panitia Pelaksana'
  );
  const directorTitle = sanitizePdfText(
    options?.directorTitle || (lang === 'id' ? 'Direktur Turnamen' : 'Tournament Director')
  );
  const refereeName = sanitizePdfText(
    options?.refereeName || bundle.tournament.referee || 'Referee Utama'
  );
  const refereeTitle = sanitizePdfText(
    options?.refereeTitle || (lang === 'id' ? 'Referee Resmi' : 'Chief Referee')
  );
  const issueCity = sanitizePdfText(options?.issueCity || bundle.tournament.city || 'Indonesia');
  const issueDate = formatDateDisplay(options?.issueDate || bundle.tournament.endDate);

  for (const r of list) {
    const page = pdfDoc.addPage([pageW, pageH]);

    // Outer emerald frame + inner gold accent frame
    page.drawRectangle({
      x: 24,
      y: 24,
      width: pageW - 48,
      height: pageH - 48,
      borderColor: COLORS.emerald,
      borderWidth: 3.5,
      color: COLORS.white,
    });
    page.drawRectangle({
      x: 34,
      y: 34,
      width: pageW - 68,
      height: pageH - 68,
      borderColor: COLORS.gold,
      borderWidth: 1.2,
    });

    // Subtle top emerald ribbon band
    page.drawRectangle({
      x: 34,
      y: pageH - 50,
      width: pageW - 68,
      height: 16,
      color: COLORS.emerald,
    });

    const centerText = (
      text: string,
      y: number,
      font: PDFFont,
      size: number,
      color = COLORS.ink,
      maxW = pageW - 140
    ) => {
      const safe = truncateText(text, font, size, maxW);
      const w = font.widthOfTextAtSize(safe, size);
      page.drawText(safe, {
        x: (pageW - w) / 2,
        y,
        size,
        font,
        color,
      });
    };

    centerText(
      sanitizePdfText(bundle.organizationName || 'AIPP BADMINTON PLANNER').toUpperCase(),
      pageH - 86,
      fontSansBold,
      11,
      COLORS.emerald
    );

    centerText(
      lang === 'id' ? 'SERTIFIKAT PENGHARGAAN' : 'CERTIFICATE OF ACHIEVEMENT',
      pageH - 134,
      fontSerifBold,
      34,
      COLORS.ink
    );

    // Decorative gold divider
    page.drawLine({
      start: { x: pageW / 2 - 140, y: pageH - 148 },
      end: { x: pageW / 2 + 140, y: pageH - 148 },
      thickness: 1.5,
      color: COLORS.gold,
    });

    centerText(
      lang === 'id' ? 'Dengan bangga diberikan kepada:' : 'This certificate is proudly presented to:',
      pageH - 184,
      fontSerifItalic,
      14,
      COLORS.muted
    );

    centerText(r.recipientName, pageH - 236, fontSerifBold, 30, COLORS.ink, pageW - 140);

    centerText(
      r.clubName ? sanitizePdfText(r.clubName).toUpperCase() : '',
      pageH - 262,
      fontSansBold,
      11,
      COLORS.muted
    );

    // Achievement highlight band
    const badgeW = 460;
    const badgeH = 34;
    const badgeX = (pageW - badgeW) / 2;
    const badgeY = pageH - 318;
    page.drawRectangle({
      x: badgeX,
      y: badgeY,
      width: badgeW,
      height: badgeH,
      color: r.type === 'winner' ? COLORS.goldLight : COLORS.emeraldLight,
      borderColor: r.type === 'winner' ? COLORS.gold : COLORS.emerald,
      borderWidth: 1,
    });
    centerText(
      lang === 'id' ? r.achievementTitleId : r.achievementTitleEn,
      badgeY + 11,
      fontSansBold,
      13.5,
      r.type === 'winner' ? COLORS.gold : COLORS.emerald,
      badgeW - 24
    );

    const categoryLine =
      lang === 'id'
        ? `Kategori ${r.categoryCode} — ${r.categoryName}`
        : `Category ${r.categoryCode} — ${r.categoryName}`;
    centerText(categoryLine, pageH - 352, fontSansBold, 12.5, COLORS.ink);

    const tournamentLine =
      lang === 'id'
        ? `Pada kejuaraan "${bundle.tournament.name}"`
        : `At the "${bundle.tournament.name}" tournament`;
    centerText(tournamentLine, pageH - 378, fontSans, 11.5, COLORS.muted);

    const venueLine = sanitizePdfText(
      `${bundle.tournament.venue || bundle.tournament.city || '-'}  •  ${formatDateDisplay(bundle.tournament.startDate)} - ${formatDateDisplay(bundle.tournament.endDate)}`
    );
    centerText(venueLine, pageH - 398, fontSans, 10, COLORS.muted);

    // Date & City line
    centerText(`${issueCity}, ${issueDate}`, 142, fontSans, 9.5, COLORS.muted);

    // Dual Signatories
    const sigLeftX = 165;
    const sigRightX = pageW - 345;
    const sigW = 180;

    const drawSignatureBlock = (x: number, name: string, title: string) => {
      page.drawLine({
        start: { x, y: 92 },
        end: { x: x + sigW, y: 92 },
        thickness: 0.8,
        color: COLORS.ink,
      });
      const nSafe = truncateText(name, fontSansBold, 10, sigW);
      const nw = fontSansBold.widthOfTextAtSize(nSafe, 10);
      page.drawText(nSafe, {
        x: x + (sigW - nw) / 2,
        y: 78,
        size: 10,
        font: fontSansBold,
        color: COLORS.ink,
      });
      const tSafe = truncateText(title, fontSans, 8.5, sigW);
      const tw = fontSans.widthOfTextAtSize(tSafe, 8.5);
      page.drawText(tSafe, {
        x: x + (sigW - tw) / 2,
        y: 65,
        size: 8.5,
        font: fontSans,
        color: COLORS.muted,
      });
    };

    drawSignatureBlock(sigLeftX, directorName, directorTitle);
    drawSignatureBlock(sigRightX, refereeName, refereeTitle);
  }

  return pdfDoc.save();
}

export interface GenerateReportOptions {
  language?: 'id' | 'en';
  categoryId?: number;
  scheduledDate?: string;
  certificateOptions?: CertificatePdfOptions;
}

export async function generateOfficialReportPdf(
  reportId: OfficialReportId,
  bundle: TournamentReportBundle,
  options?: GenerateReportOptions
): Promise<Uint8Array> {
  const lang = options?.language ?? 'id';
  const catalogItem =
    OFFICIAL_REPORT_CATALOG.find((r) => r.id === reportId) ?? OFFICIAL_REPORT_CATALOG[0];
  const title = lang === 'id' ? catalogItem.titleId : catalogItem.titleEn;

  const filteredMatches = bundle.matches.filter((m) => {
    if (options?.categoryId && m.categoryId !== options.categoryId) return false;
    if (options?.scheduledDate && m.scheduledDate !== options.scheduledDate) return false;
    return true;
  });

  const filteredEntries = bundle.entries.filter((e) => {
    if (options?.categoryId && e.categoryId !== options.categoryId) return false;
    return true;
  });

  // Report #8: Batch BWF Scoresheets (delegates directly to A4 Landscape Scoresheet PDF engine)
  if (reportId === 'match_scoresheets_batch') {
    const targetMatches = filteredMatches.filter(
      (m) => !m.isBye && (m.participantAName || m.participantBName)
    );
    return generateOfficialScoresheetsPdf(
      targetMatches.length > 0 ? targetMatches : filteredMatches.slice(0, 1),
      { organizationName: bundle.organizationName }
    );
  }

  // Report #16: Official Winner Certificates Pack
  if (reportId === 'certificates_pack') {
    const recipients = buildCertificateRecipients(bundle, 'winners', options?.categoryId);
    return generateCertificatesPdf(recipients, bundle, {
      language: lang,
      ...options?.certificateOptions,
    });
  }

  const builder = await PdfReportBuilder.create(
    catalogItem.orientation,
    catalogItem.code,
    title,
    bundle,
    lang
  );

  switch (reportId) {
    case 'tournament_summary': {
      builder.drawKpiStrip([
        {
          label: lang === 'id' ? 'Kategori' : 'Categories',
          value: String(bundle.categories.length),
          sub: `${bundle.standings.summary.finalizedCategories} ${lang === 'id' ? 'selesai' : 'finalized'}`,
        },
        {
          label: lang === 'id' ? 'Peserta / Entri' : 'Entries',
          value: String(bundle.entries.length),
          sub: `${bundle.standings.clubMedals.length} ${lang === 'id' ? 'klub' : 'clubs'}`,
        },
        {
          label: lang === 'id' ? 'Pertandingan' : 'Matches',
          value: `${bundle.standings.summary.completedMatches}/${bundle.standings.summary.totalMatches}`,
          sub: `${bundle.courts.length} ${lang === 'id' ? 'lapangan' : 'courts'}`,
        },
        {
          label: lang === 'id' ? 'Saldo Kas Bersih' : 'Net Cash Balance',
          value: formatIdr(bundle.finance.summary.netBalance),
          sub: `${bundle.standings.summary.totalShuttlesUsed} shuttles`,
        },
      ]);

      builder.drawSectionTitle(lang === 'id' ? 'Informasi Resmi Turnamen' : 'Official Tournament Details');
      builder.drawKeyValueGrid([
        [lang === 'id' ? 'Nama Turnamen' : 'Tournament', bundle.tournament.name],
        [lang === 'id' ? 'Penyelenggara' : 'Organizer', bundle.tournament.organizer || bundle.organizationName],
        [lang === 'id' ? 'Direktur' : 'Director', bundle.tournament.director || '-'],
        [lang === 'id' ? 'Referee' : 'Referee', bundle.tournament.referee || '-'],
        [lang === 'id' ? 'Lokasi / GOR' : 'Venue', `${bundle.tournament.venue || '-'}, ${bundle.tournament.city || '-'}`],
        [lang === 'id' ? 'Tanggal' : 'Dates', `${formatDateDisplay(bundle.tournament.startDate)} - ${formatDateDisplay(bundle.tournament.endDate)}`],
        [lang === 'id' ? 'Status' : 'Status', bundle.tournament.status.toUpperCase()],
        [lang === 'id' ? 'Rata-rata Durasi' : 'Avg Duration', bundle.standings.summary.avgMatchDurationMinutes ? `${bundle.standings.summary.avgMatchDurationMinutes} mnt` : '-'],
      ]);

      builder.drawSectionTitle(lang === 'id' ? 'Ringkasan Kategori & Progres' : 'Category Progress Summary');
      builder.drawTable(
        [
          { header: 'Kode', width: 55 },
          { header: lang === 'id' ? 'Nama Kategori' : 'Category Name', width: 170 },
          { header: 'Format', width: 95 },
          { header: 'Entri', width: 45, align: 'right' },
          { header: lang === 'id' ? 'Laga' : 'Matches', width: 65, align: 'right' },
          { header: 'Status', width: 95 },
        ],
        bundle.categories.map((c) => {
          const p = bundle.standings.podiums.find((x) => x.categoryId === c.id);
          return [
            c.code,
            c.name,
            c.competitionFormat.replace(/_/g, ' '),
            String(c.entryCount),
            `${p?.completedMatches ?? 0}/${p?.totalMatches ?? 0}`,
            p?.isFinalized ? (lang === 'id' ? 'Selesai' : 'Finalized') : c.drawPublished ? 'Draw Published' : 'Draft',
          ];
        })
      );
      break;
    }

    case 'participant_list': {
      builder.drawSectionTitle(
        lang === 'id' ? 'Daftar Peserta Terdaftar' : 'Registered Entries',
        `${filteredEntries.length} ${lang === 'id' ? 'entri' : 'entries'}`
      );
      builder.drawTable(
        [
          { header: '#', width: 32, align: 'right' },
          { header: lang === 'id' ? 'Kategori' : 'Cat', width: 62 },
          { header: lang === 'id' ? 'Nama Peserta / Pasangan' : 'Participant / Pair', width: 220 },
          { header: lang === 'id' ? 'Klub / Kontingen' : 'Club', width: 145 },
          { header: 'Seed', width: 45, align: 'center' },
          { header: lang === 'id' ? 'Status' : 'Reg Status', width: 85 },
          { header: lang === 'id' ? 'Pembayaran' : 'Payment', width: 80 },
        ],
        filteredEntries.map((e, i) => [
          String(i + 1),
          e.categoryCode,
          e.displayName,
          e.clubNameSnapshot || 'Independen',
          e.seedNumber ? `[${e.seedNumber}]` : '-',
          e.registrationStatus.toUpperCase(),
          e.paymentStatus.toUpperCase(),
        ])
      );
      break;
    }

    case 'club_delegation': {
      const clubMap = new Map<string, { entries: number; cats: Set<string>; paid: number }>();
      for (const e of bundle.entries) {
        if (e.registrationStatus === 'rejected' || e.registrationStatus === 'withdrawn') continue;
        const name = e.clubNameSnapshot || 'Independen';
        const cur = clubMap.get(name) ?? { entries: 0, cats: new Set<string>(), paid: 0 };
        cur.entries += 1;
        cur.cats.add(e.categoryCode);
        if (e.paymentStatus === 'paid') cur.paid += 1;
        clubMap.set(name, cur);
      }
      const clubRows = Array.from(clubMap.entries()).sort((a, b) => b[1].entries - a[1].entries);
      builder.drawSectionTitle(lang === 'id' ? 'Rekapitulasi Kontingen Klub' : 'Club Delegation Breakdown');
      builder.drawTable(
        [
          { header: '#', width: 32, align: 'right' },
          { header: lang === 'id' ? 'Nama Klub / Kontingen' : 'Club Name', width: 195 },
          { header: lang === 'id' ? 'Total Entri' : 'Entries', width: 65, align: 'right' },
          { header: lang === 'id' ? 'Lunas' : 'Paid', width: 55, align: 'right' },
          { header: lang === 'id' ? 'Kategori Diikuti' : 'Categories', width: 180 },
        ],
        clubRows.map(([club, info], i) => [
          String(i + 1),
          club,
          String(info.entries),
          `${info.paid}/${info.entries}`,
          Array.from(info.cats).sort().join(', '),
        ])
      );
      break;
    }

    case 'seeding_list': {
      const seeded = filteredEntries
        .filter((e) => e.seedNumber != null)
        .sort((a, b) => a.categoryCode.localeCompare(b.categoryCode) || (a.seedNumber ?? 99) - (b.seedNumber ?? 99));
      builder.drawSectionTitle(
        lang === 'id' ? 'Daftar Unggulan Resmi (Seeding)' : 'Official Seeded Entries',
        `${seeded.length} ${lang === 'id' ? 'unggulan terdaftar' : 'seeded entries'}`
      );
      builder.drawTable(
        [
          { header: lang === 'id' ? 'Kategori' : 'Category', width: 85 },
          { header: 'Seed', width: 50, align: 'center' },
          { header: lang === 'id' ? 'Pemain / Pasangan' : 'Player / Pair', width: 220 },
          { header: 'Klub', width: 165 },
        ],
        seeded.map((e) => [
          `${e.categoryCode} - ${e.categoryName}`,
          `#${e.seedNumber}`,
          e.displayName,
          e.clubNameSnapshot || 'Independen',
        ])
      );
      break;
    }

    case 'category_draw': {
      const cats = options?.categoryId
        ? bundle.categories.filter((c) => c.id === options.categoryId)
        : bundle.categories;
      for (const cat of cats) {
        const catMatches = filteredMatches
          .filter((m) => m.categoryId === cat.id)
          .sort((a, b) => a.roundNumber - b.roundNumber || a.matchOrder - b.matchOrder);
        builder.drawSectionTitle(
          `${cat.code} — ${cat.name}`,
          `${cat.competitionFormat.replace(/_/g, ' ')}  •  ${catMatches.length} ${lang === 'id' ? 'pertandingan' : 'matches'}`
        );
        builder.drawTable(
          [
            { header: 'No', width: 42, align: 'center' },
            { header: lang === 'id' ? 'Babak / Grup' : 'Round / Group', width: 95 },
            { header: lang === 'id' ? 'Sisi A' : 'Side A', width: 195 },
            { header: lang === 'id' ? 'Sisi B' : 'Side B', width: 195 },
            { header: lang === 'id' ? 'Jadwal' : 'Schedule', width: 105 },
            { header: lang === 'id' ? 'Skor' : 'Score', width: 120 },
          ],
          catMatches.map((m) => [
            m.matchNumber ? `#${m.matchNumber}` : `#${m.id}`,
            m.groupName ? `${m.groupName} / ${m.roundLabel}` : m.roundLabel,
            `${m.participantASeed ? `[${m.participantASeed}] ` : ''}${m.participantAName || 'TBD'}`,
            `${m.participantBSeed ? `[${m.participantBSeed}] ` : ''}${m.participantBName || 'TBD'}`,
            m.scheduledDate && m.scheduledTime
              ? `${formatDateDisplay(m.scheduledDate).slice(0, 5)} ${m.scheduledTime}${m.courtNumber ? ` C${m.courtNumber}` : ''}`
              : '-',
            m.scoreSummary || m.status.toUpperCase(),
          ])
        );
      }
      break;
    }

    case 'daily_schedule': {
      const sorted = [...filteredMatches].sort((a, b) => {
        const dA = a.scheduledDate || '9999-99-99';
        const dB = b.scheduledDate || '9999-99-99';
        if (dA !== dB) return dA.localeCompare(dB);
        const tA = a.scheduledTime || '99:99';
        const tB = b.scheduledTime || '99:99';
        if (tA !== tB) return tA.localeCompare(tB);
        return (a.courtNumber ?? 999) - (b.courtNumber ?? 999);
      });
      builder.drawSectionTitle(
        lang === 'id' ? 'Order of Play (Jadwal Pertandingan)' : 'Official Order of Play',
        `${sorted.length} ${lang === 'id' ? 'pertandingan' : 'matches'}`
      );
      builder.drawTable(
        [
          { header: lang === 'id' ? 'Tanggal' : 'Date', width: 68 },
          { header: lang === 'id' ? 'Jam' : 'Time', width: 45, align: 'center' },
          { header: lang === 'id' ? 'Lap.' : 'Court', width: 52, align: 'center' },
          { header: 'Kat', width: 50 },
          { header: lang === 'id' ? 'Babak' : 'Round', width: 70 },
          { header: lang === 'id' ? 'Sisi A' : 'Side A', width: 175 },
          { header: lang === 'id' ? 'Sisi B' : 'Side B', width: 175 },
          { header: lang === 'id' ? 'Wasit' : 'Umpire', width: 90 },
        ],
        sorted.map((m) => [
          formatDateDisplay(m.scheduledDate),
          m.scheduledTime || '-',
          m.courtNumber ? `C${m.courtNumber}` : '-',
          m.categoryCode,
          m.roundLabel,
          m.participantAName || 'TBD',
          m.participantBName || 'TBD',
          m.umpireName || '-',
        ])
      );
      break;
    }

    case 'court_schedule': {
      for (const court of bundle.courts) {
        const cMatches = filteredMatches
          .filter((m) => m.courtId === court.id)
          .sort((a, b) =>
            `${a.scheduledDate || ''}${a.scheduledTime || ''}`.localeCompare(
              `${b.scheduledDate || ''}${b.scheduledTime || ''}`
            )
          );
        builder.drawSectionTitle(
          `${court.name} (#${court.courtNumber})`,
          `${court.openTime} - ${court.closeTime}  •  ${cMatches.length} ${lang === 'id' ? 'pertandingan' : 'matches'}`
        );
        builder.drawTable(
          [
            { header: lang === 'id' ? 'Tanggal' : 'Date', width: 65 },
            { header: lang === 'id' ? 'Jam' : 'Time', width: 44, align: 'center' },
            { header: 'Kat', width: 48 },
            { header: lang === 'id' ? 'Babak' : 'Round', width: 65 },
            { header: lang === 'id' ? 'Pertandingan' : 'Matchup', width: 245 },
            { header: 'Status', width: 60 },
          ],
          cMatches.map((m) => [
            formatDateDisplay(m.scheduledDate),
            m.scheduledTime || '-',
            m.categoryCode,
            m.roundLabel,
            `${m.participantAName || 'TBD'} vs ${m.participantBName || 'TBD'}`,
            m.status.toUpperCase(),
          ])
        );
      }
      break;
    }

    case 'match_results': {
      const finished = filteredMatches.filter((m) =>
        ['completed', 'walkover', 'retired', 'abandoned'].includes(m.status)
      );
      builder.drawSectionTitle(
        lang === 'id' ? 'Hasil Pertandingan Resmi' : 'Official Match Results',
        `${finished.length} ${lang === 'id' ? 'pertandingan selesai' : 'completed matches'}`
      );
      builder.drawTable(
        [
          { header: 'No', width: 38, align: 'center' },
          { header: 'Kat', width: 48 },
          { header: lang === 'id' ? 'Babak' : 'Round', width: 66 },
          { header: lang === 'id' ? 'Pemenang' : 'Winner', width: 170 },
          { header: lang === 'id' ? 'Lawan' : 'Opponent', width: 170 },
          { header: lang === 'id' ? 'Skor' : 'Score', width: 120 },
          { header: 'Dur', width: 42, align: 'right' },
          { header: 'Kok', width: 38, align: 'right' },
        ],
        finished.map((m) => {
          const aWon = m.winnerEntryId != null && m.winnerEntryId === m.participantAEntryId;
          const winnerName = aWon ? m.participantAName || '-' : m.participantBName || '-';
          const loserName = aWon ? m.participantBName || '-' : m.participantAName || '-';
          return [
            m.matchNumber ? `#${m.matchNumber}` : `#${m.id}`,
            m.categoryCode,
            m.roundLabel,
            winnerName,
            loserName,
            m.scoreSummary || m.outcomeType.toUpperCase(),
            m.actualDurationMinutes ? `${m.actualDurationMinutes}m` : '-',
            String(m.shuttlesUsed || 0),
          ];
        })
      );
      break;
    }

    case 'group_standings': {
      const tables = options?.categoryId
        ? bundle.standings.groupStandings.filter((g) => g.categoryId === options.categoryId)
        : bundle.standings.groupStandings;
      if (tables.length === 0) {
        builder.drawEmptyNote(
          lang === 'id'
            ? 'Belum ada kategori berformat Grup / Round-Robin / Liga pada turnamen ini.'
            : 'No Group, Round-Robin, or League categories found in this tournament.'
        );
      }
      for (const tbl of tables) {
        builder.drawSectionTitle(
          `${tbl.categoryCode} — ${tbl.categoryName} (${tbl.groupName})`,
          lang === 'id'
            ? `Tie-Break Resmi BWF: Menang -> H2H -> Selisih Gim -> Selisih Poin`
            : `Official BWF Tie-Break: Wins -> H2H -> Game Diff -> Point Diff`
        );
        builder.drawTable(
          [
            { header: '#', width: 28, align: 'center' },
            { header: lang === 'id' ? 'Peserta / Pasangan' : 'Participant', width: 190 },
            { header: 'Klub', width: 120 },
            { header: 'M', width: 32, align: 'right' },
            { header: 'W', width: 32, align: 'right' },
            { header: 'L', width: 32, align: 'right' },
            { header: 'Gim', width: 55, align: 'center' },
            { header: 'GD', width: 40, align: 'right' },
            { header: 'Poin', width: 70, align: 'center' },
            { header: 'PD', width: 45, align: 'right' },
            { header: 'TB / Qual', width: 85 },
          ],
          tbl.rows.map((r) => [
            String(r.rank),
            r.label,
            r.clubName || '-',
            String(r.played),
            String(r.won),
            String(r.lost),
            `${r.gamesWon}-${r.gamesLost}`,
            r.gameDiff > 0 ? `+${r.gameDiff}` : String(r.gameDiff),
            `${r.pointsWon}-${r.pointsLost}`,
            r.pointDiff > 0 ? `+${r.pointDiff}` : String(r.pointDiff),
            `${r.qualified ? 'Q ' : ''}${r.tieBreakNote}`.trim() || '-',
          ])
        );
      }
      break;
    }

    case 'winners_podium': {
      const podiums = options?.categoryId
        ? bundle.standings.podiums.filter((p) => p.categoryId === options.categoryId)
        : bundle.standings.podiums;
      builder.drawSectionTitle(lang === 'id' ? 'Daftar Resmi Juara & Podium' : 'Official Podium & Medalists');
      const rows: string[][] = [];
      for (const p of podiums) {
        if (p.placements.length === 0) {
          rows.push([
            `${p.categoryCode} - ${p.categoryName}`,
            '-',
            lang === 'id' ? 'Belum Selesai' : 'In Progress',
            '-',
          ]);
        } else {
          for (const pl of p.placements) {
            const rankText =
              pl.rankLabel === '1'
                ? 'Juara 1 (Emas)'
                : pl.rankLabel === '2'
                  ? 'Juara 2 (Perak)'
                  : pl.rankLabel === '3'
                    ? 'Juara 3 (Perunggu)'
                    : 'Juara 3 Bersama';
            rows.push([`${p.categoryCode} - ${p.categoryName}`, rankText, pl.label, pl.clubName || 'Independen']);
          }
        }
      }
      builder.drawTable(
        [
          { header: lang === 'id' ? 'Kategori' : 'Category', width: 145 },
          { header: lang === 'id' ? 'Peringkat' : 'Placement', width: 105 },
          { header: lang === 'id' ? 'Pemain / Pasangan' : 'Winner', width: 165 },
          { header: 'Klub', width: 112 },
        ],
        rows
      );
      break;
    }

    case 'club_medals': {
      builder.drawSectionTitle(lang === 'id' ? 'Klasemen Perolehan Medali Klub' : 'Official Club Medal Table');
      builder.drawTable(
        [
          { header: '#', width: 30, align: 'center' },
          { header: lang === 'id' ? 'Klub / Kontingen' : 'Club / Delegation', width: 195 },
          { header: lang === 'id' ? 'Emas' : 'Gold', width: 48, align: 'right' },
          { header: lang === 'id' ? 'Perak' : 'Silver', width: 48, align: 'right' },
          { header: lang === 'id' ? 'Perunggu' : 'Bronze', width: 55, align: 'right' },
          { header: 'Total', width: 48, align: 'right' },
          { header: 'Entri', width: 45, align: 'right' },
          { header: 'W/P', width: 55, align: 'right' },
        ],
        bundle.standings.clubMedals.map((c) => [
          String(c.rank),
          c.clubName,
          String(c.gold),
          String(c.silver),
          String(c.bronze),
          String(c.totalMedals),
          String(c.entriesCount),
          `${c.matchesWon}/${c.matchesPlayed}`,
        ])
      );
      break;
    }

    case 'player_statistics': {
      builder.drawSectionTitle(lang === 'id' ? 'Statistik Performa Pemain' : 'Player Performance Statistics');
      builder.drawTable(
        [
          { header: '#', width: 28, align: 'right' },
          { header: lang === 'id' ? 'Nama Pemain' : 'Player Name', width: 175 },
          { header: 'Klub', width: 120 },
          { header: 'Kat', width: 70 },
          { header: 'Main', width: 42, align: 'right' },
          { header: 'W-L', width: 52, align: 'center' },
          { header: 'Win%', width: 48, align: 'right' },
          { header: 'Gim', width: 55, align: 'center' },
          { header: 'Poin', width: 75, align: 'center' },
          { header: 'PD', width: 48, align: 'right' },
          { header: 'Avg', width: 45, align: 'right' },
        ],
        bundle.standings.playerStats.map((s, idx) => [
          String(idx + 1),
          s.playerName,
          s.clubName,
          s.categories.join(', '),
          String(s.matchesPlayed),
          `${s.matchesWon}-${s.matchesLost}`,
          `${s.winRatePct}%`,
          `${s.gamesWon}-${s.gamesLost}`,
          `${s.pointsWon}-${s.pointsLost}`,
          s.pointDiff > 0 ? `+${s.pointDiff}` : String(s.pointDiff),
          s.avgMatchDurationMinutes ? `${s.avgMatchDurationMinutes}m` : '-',
        ])
      );
      break;
    }

    case 'court_utilization': {
      builder.drawKpiStrip([
        {
          label: lang === 'id' ? 'Total Lapangan' : 'Total Courts',
          value: String(bundle.courts.length),
        },
        {
          label: lang === 'id' ? 'Laga Selesai' : 'Matches Completed',
          value: `${bundle.standings.summary.completedMatches}/${bundle.standings.summary.totalMatches}`,
        },
        {
          label: lang === 'id' ? 'Total Shuttlecock' : 'Total Shuttles',
          value: String(bundle.standings.summary.totalShuttlesUsed),
        },
        {
          label: lang === 'id' ? 'Rata-rata Durasi' : 'Avg Duration',
          value: bundle.standings.summary.avgMatchDurationMinutes
            ? `${bundle.standings.summary.avgMatchDurationMinutes} mnt`
            : '-',
        },
      ]);
      builder.drawSectionTitle(lang === 'id' ? 'Utilisasi per Lapangan' : 'Per-Court Utilization');
      builder.drawTable(
        [
          { header: lang === 'id' ? 'Lapangan' : 'Court', width: 135 },
          { header: lang === 'id' ? 'Ditugaskan' : 'Assigned', width: 70, align: 'right' },
          { header: lang === 'id' ? 'Selesai' : 'Done', width: 65, align: 'right' },
          { header: lang === 'id' ? 'Berlangsung' : 'Live', width: 65, align: 'right' },
          { header: lang === 'id' ? 'Total Durasi' : 'Total Min', width: 75, align: 'right' },
          { header: 'Avg Min', width: 60, align: 'right' },
          { header: 'Kok', width: 55, align: 'right' },
        ],
        bundle.standings.courtUtilization.map((c) => [
          `${c.courtName} (#${c.courtNumber})`,
          String(c.totalAssigned),
          String(c.completedMatches),
          String(c.inProgressMatches),
          `${c.totalDurationMinutes} mnt`,
          c.avgDurationMinutes ? `${c.avgDurationMinutes} mnt` : '-',
          String(c.totalShuttlesUsed),
        ])
      );
      break;
    }

    case 'financial_summary': {
      const f = bundle.finance.summary;
      builder.drawKpiStrip([
        {
          label: lang === 'id' ? 'Total Pemasukan' : 'Total Income',
          value: formatIdr(f.totalIncome),
          sub: `Reg: ${formatIdr(f.registrationCollected)}`,
        },
        {
          label: lang === 'id' ? 'Total Pengeluaran' : 'Total Expense',
          value: formatIdr(f.totalExpense),
          sub: `Pending: ${formatIdr(f.pendingPayables)}`,
        },
        {
          label: lang === 'id' ? 'Saldo Bersih' : 'Net Balance',
          value: formatIdr(f.netBalance),
        },
        {
          label: lang === 'id' ? 'Piutang Registrasi' : 'Unpaid Reg Fees',
          value: formatIdr(f.registrationOutstanding),
          sub: `Target: ${formatIdr(f.registrationExpected)}`,
        },
      ]);

      builder.drawSectionTitle(lang === 'id' ? 'Rekapitulasi Biaya Registrasi per Kategori' : 'Registration Fee Summary by Category');
      builder.drawTable(
        [
          { header: 'Kode', width: 55 },
          { header: lang === 'id' ? 'Kategori' : 'Category', width: 175 },
          { header: lang === 'id' ? 'Tarif' : 'Fee', width: 95, align: 'right' },
          { header: 'Lunas', width: 60, align: 'right' },
          { header: 'Belum', width: 60, align: 'right' },
          { header: lang === 'id' ? 'Target' : 'Expected', width: 110, align: 'right' },
          { header: lang === 'id' ? 'Terkumpul' : 'Collected', width: 110, align: 'right' },
          { header: lang === 'id' ? 'Tunggakan' : 'Outstanding', width: 110, align: 'right' },
        ],
        bundle.finance.categoryFeeSummary.map((c) => [
          c.categoryCode,
          c.categoryName,
          formatIdr(c.feePerEntry),
          String(c.paidEntries),
          String(c.unpaidEntries),
          formatIdr(c.expectedAmount),
          formatIdr(c.collectedAmount),
          formatIdr(c.outstandingAmount),
        ])
      );

      builder.drawSectionTitle(lang === 'id' ? 'Buku Kas & Rincian Transaksi' : 'Tournament Cash Ledger');
      builder.drawTable(
        [
          { header: lang === 'id' ? 'Tanggal' : 'Date', width: 72 },
          { header: lang === 'id' ? 'Jenis' : 'Type', width: 95 },
          { header: lang === 'id' ? 'Pos / Kategori' : 'Label', width: 120 },
          { header: lang === 'id' ? 'Deskripsi' : 'Description', width: 225 },
          { header: lang === 'id' ? 'Metode' : 'Method', width: 72 },
          { header: 'Status', width: 65 },
          { header: lang === 'id' ? 'Nominal' : 'Amount', width: 120, align: 'right' },
        ],
        bundle.finance.records.map((r) => [
          formatDateDisplay(r.recordedDate),
          r.recordType.replace(/_/g, ' ').toUpperCase(),
          r.categoryLabel,
          r.description,
          r.paymentMethod,
          r.paymentStatus.toUpperCase(),
          `${r.recordType === 'expense' ? '-' : '+'}${formatIdr(r.amount)}`,
        ])
      );
      break;
    }
  }

  return builder.finalize();
}
