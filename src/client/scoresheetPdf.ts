import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { OperationalMatchRecord } from '../shared/types';

function sanitizePdfText(raw: string | null | undefined): string {
  if (!raw) return '';
  // WinAnsi safe normalization for Helvetica standard font
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
}

function formatScoresheetDate(isoDate: string | null): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const wd = days[dt.getUTCDay()];
  const dd = String(parts[2]).padStart(2, '0');
  const mm = String(parts[1]).padStart(2, '0');
  return `${wd} ${dd}/${mm}/${parts[0]}`;
}

function formatIsoClock(iso: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function splitSideDisplay(
  fullDisplay: string | null,
  player1: string | null,
  player2: string | null,
  club: string
): { line1: string; line2: string; line3: string } {
  const p1 = sanitizePdfText(player1 || fullDisplay || '');
  const p2 = sanitizePdfText(player2 || '');
  const c = sanitizePdfText(club || '');
  if (!p2 && p1.includes(' / ')) {
    const [a, b] = p1.split(' / ');
    return { line1: a.trim(), line2: b.trim(), line3: c };
  }
  return { line1: p1, line2: p2, line3: c };
}

/**
 * Generates an official BWF / Tournament Software style A4 Landscape PDF scoresheet.
 * Supports single match OR batch multi-page PDF (1 official scoresheet per page).
 */
export async function generateOfficialScoresheetsPdf(
  matches: OperationalMatchRecord[],
  options?: { organizationName?: string }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // A4 Landscape in PDF points: 841.89 x 595.28
  const PAGE_W = 841.89;
  const PAGE_H = 595.28;
  const MARGIN_X = 32;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;

  const black = rgb(0, 0, 0);
  const grayFill = rgb(0.76, 0.76, 0.76);
  const lightLine = rgb(0.2, 0.2, 0.2);

  for (const match of matches) {
    const page = pdfDoc.addPage([PAGE_W, PAGE_H]);

    const sideA = splitSideDisplay(
      match.participantAName,
      match.participantAPlayer1,
      match.participantAPlayer2,
      match.participantAClub
    );
    const sideB = splitSideDisplay(
      match.participantBName,
      match.participantBPlayer1,
      match.participantBPlayer2,
      match.participantBClub
    );

    // --- 1. TOP LEFT METADATA ---
    const topY = PAGE_H - 36;
    page.drawText(sanitizePdfText(match.tournamentName || 'AIPP Badminton Tournament'), {
      x: MARGIN_X,
      y: topY,
      size: 13.5,
      font: fontBold,
      color: black,
    });

    const metaY1 = topY - 34;
    const metaY2 = metaY1 - 19;
    const metaY3 = metaY2 - 19;

    const eventLabel = sanitizePdfText(
      match.groupName ? `${match.categoryCode} - ${match.groupName}` : `${match.categoryCode}`
    );
    const matchNoLabel = sanitizePdfText(
      `${match.roundLabel} - #${match.matchNumber ?? match.matchOrder}`
    );
    const dateLabel = formatScoresheetDate(match.scheduledDate);
    const timeLabel = sanitizePdfText(match.scheduledTime ?? '');

    page.drawText('Event:', { x: MARGIN_X, y: metaY1, size: 9, font: fontRegular, color: black });
    page.drawText(eventLabel, { x: MARGIN_X + 36, y: metaY1, size: 10.5, font: fontBold, color: black });

    page.drawText('No:', { x: MARGIN_X, y: metaY2, size: 9, font: fontRegular, color: black });
    page.drawText(matchNoLabel, { x: MARGIN_X + 36, y: metaY2, size: 10.5, font: fontBold, color: black });

    page.drawText('Date:', { x: MARGIN_X, y: metaY3, size: 9, font: fontRegular, color: black });
    page.drawText(dateLabel || '—', { x: MARGIN_X + 36, y: metaY3, size: 9.5, font: fontBold, color: black });

    page.drawText('Time:', { x: MARGIN_X + 124, y: metaY3, size: 9, font: fontRegular, color: black });
    page.drawText(timeLabel || '—', { x: MARGIN_X + 154, y: metaY3, size: 9.5, font: fontBold, color: black });

    // --- 2. TOP CENTER PLAYER & SCORE BOXES ---
    const boxTopY = topY - 14;
    const rowH = 19.5;
    const boxH = rowH * 3;
    const boxBottomY = boxTopY - boxH;
    const sideBoxW = 148;
    const scoreBoxW = 78;
    const smallFlagW = 16;

    const sideAX = 236;
    const scoreX = sideAX + sideBoxW + 12;
    const sideBX = scoreX + scoreBoxW + 12;

    // Small outer left L/R square on Side A
    page.drawRectangle({
      x: sideAX - smallFlagW,
      y: boxTopY - rowH,
      width: smallFlagW,
      height: rowH,
      borderColor: black,
      borderWidth: 1,
    });

    // Side A Box (White, 3 stacked rows)
    page.drawRectangle({
      x: sideAX,
      y: boxBottomY,
      width: sideBoxW,
      height: boxH,
      borderColor: black,
      borderWidth: 1.1,
    });
    for (let r = 1; r <= 2; r += 1) {
      page.drawLine({
        start: { x: sideAX, y: boxTopY - r * rowH },
        end: { x: sideAX + sideBoxW, y: boxTopY - r * rowH },
        thickness: 0.7,
        color: black,
      });
    }
    const drawCenteredInRow = (text: string, x: number, w: number, rowIndex: number, size = 9.5) => {
      if (!text) return;
      const truncated = text.length > 26 ? `${text.slice(0, 25)}…` : text;
      const tw = fontRegular.widthOfTextAtSize(truncated, size);
      const tx = x + Math.max(4, (w - tw) / 2);
      const ty = boxTopY - (rowIndex + 1) * rowH + 5.5;
      page.drawText(truncated, { x: tx, y: ty, size, font: fontRegular, color: black });
    };
    const sideALine1 = match.participantASeed ? `[${match.participantASeed}] ${sideA.line1}` : sideA.line1;
    drawCenteredInRow(sideALine1, sideAX, sideBoxW, 0, 9.5);
    drawCenteredInRow(sideA.line2, sideAX, sideBoxW, 1, 9);
    drawCenteredInRow(sideA.line3, sideAX, sideBoxW, 2, 8);

    // Center Score Box
    const scoreTitleW = fontRegular.widthOfTextAtSize('Score', 8.5);
    page.drawText('Score', {
      x: scoreX + (scoreBoxW - scoreTitleW) / 2,
      y: boxTopY + 5,
      size: 8.5,
      font: fontRegular,
      color: black,
    });
    page.drawRectangle({
      x: scoreX,
      y: boxBottomY,
      width: scoreBoxW,
      height: boxH,
      borderColor: black,
      borderWidth: 1.1,
    });
    for (let r = 1; r <= 2; r += 1) {
      page.drawLine({
        start: { x: scoreX, y: boxTopY - r * rowH },
        end: { x: scoreX + scoreBoxW, y: boxTopY - r * rowH },
        thickness: 0.7,
        color: black,
      });
    }
    for (let gIdx = 0; gIdx < 3; gIdx += 1) {
      const game = match.games.find((g) => g.gameNumber === gIdx + 1);
      const text = game ? `${game.scoreA}  :  ${game.scoreB}` : ':';
      const tw = fontRegular.widthOfTextAtSize(text, 9.5);
      page.drawText(text, {
        x: scoreX + (scoreBoxW - tw) / 2,
        y: boxTopY - (gIdx + 1) * rowH + 5.5,
        size: 9.5,
        font: game ? fontBold : fontRegular,
        color: black,
      });
    }

    // Side B Box (Shaded Gray, 3 stacked rows)
    page.drawRectangle({
      x: sideBX,
      y: boxBottomY,
      width: sideBoxW,
      height: boxH,
      color: grayFill,
      borderColor: black,
      borderWidth: 1.1,
    });
    for (let r = 1; r <= 2; r += 1) {
      page.drawLine({
        start: { x: sideBX, y: boxTopY - r * rowH },
        end: { x: sideBX + sideBoxW, y: boxTopY - r * rowH },
        thickness: 0.7,
        color: black,
      });
    }
    // Small outer right L/R square on Side B
    page.drawRectangle({
      x: sideBX + sideBoxW,
      y: boxTopY - rowH,
      width: smallFlagW,
      height: rowH,
      color: grayFill,
      borderColor: black,
      borderWidth: 1,
    });
    const sideBLine1 = match.participantBSeed ? `[${match.participantBSeed}] ${sideB.line1}` : sideB.line1;
    drawCenteredInRow(sideBLine1, sideBX, sideBoxW, 0, 9.5);
    drawCenteredInRow(sideB.line2, sideBX, sideBoxW, 1, 9);
    drawCenteredInRow(sideB.line3, sideBX, sideBoxW, 2, 8);

    // --- 3. TOP RIGHT OFFICIALS & TIMING ---
    const rightLabelX = sideBX + sideBoxW + 30;
    const rightValX = rightLabelX + 66;
    const dots = '....................................';
    const rightRows: Array<[string, string]> = [
      ['Court :', sanitizePdfText(match.courtName || (match.courtNumber ? `Court ${match.courtNumber}` : ''))],
      ['Umpire:', sanitizePdfText(match.umpireName)],
      ['Service Judge:', sanitizePdfText(match.serviceJudgeName)],
      ['Start Match:', formatIsoClock(match.startedAt)],
      ['End Match:', formatIsoClock(match.endedAt)],
      ['Duration:', match.actualDurationMinutes ? `${match.actualDurationMinutes} min` : ''],
    ];

    rightRows.forEach(([label, val], idx) => {
      const ry = topY + 2 - idx * 19.5;
      page.drawText(label, { x: rightLabelX, y: ry, size: 8.5, font: fontRegular, color: black });
      page.drawText(val || dots, {
        x: rightValX,
        y: ry,
        size: 8.5,
        font: val ? fontBold : fontRegular,
        color: black,
      });
    });

    // Shuttles label aligned right below Side B box
    const shuttlesY = topY + 2 - 5 * 19.5;
    page.drawText(
      `Shuttles: ${match.shuttlesUsed > 0 ? String(match.shuttlesUsed) : ''}`,
      {
        x: sideBX + 52,
        y: shuttlesY,
        size: 8.5,
        font: fontRegular,
        color: black,
      }
    );

    // --- 4. BRAND LINE ABOVE GRID ---
    const gridTopY = shuttlesY - 14;
    const brandText = options?.organizationName
      ? `AIPP Badminton Planner  -  ${sanitizePdfText(options.organizationName)}`
      : 'AIPP Badminton Planner';
    page.drawText(brandText, {
      x: MARGIN_X + 6,
      y: gridTopY + 5,
      size: 8.5,
      font: fontBold,
      color: black,
    });

    // --- 5. SIX STACKED RALLY-POINT SCORING BANDS ---
    const BAND_COUNT = 6;
    const BAND_GAP = 6.5;
    const ROW_H = 13.5;
    const BAND_H = ROW_H * 4;
    const NAME_COL_W = 114;
    const SR_COL_W = 18;
    const RALLY_COLS = 35;
    const CELL_W = (CONTENT_W - NAME_COL_W - SR_COL_W) / RALLY_COLS;

    const shortA1 = sideA.line1.length > 22 ? `${sideA.line1.slice(0, 21)}…` : sideA.line1;
    const shortA2 = sideA.line2.length > 22 ? `${sideA.line2.slice(0, 21)}…` : sideA.line2;
    const shortB1 = sideB.line1.length > 22 ? `${sideB.line1.slice(0, 21)}…` : sideB.line1;
    const shortB2 = sideB.line2.length > 22 ? `${sideB.line2.slice(0, 21)}…` : sideB.line2;

    for (let band = 0; band < BAND_COUNT; band += 1) {
      const bTop = gridTopY - band * (BAND_H + BAND_GAP);
      const bBottom = bTop - BAND_H;

      // Shaded gray background for bottom 2 rows (Side B)
      page.drawRectangle({
        x: MARGIN_X,
        y: bBottom,
        width: CONTENT_W,
        height: ROW_H * 2,
        color: grayFill,
      });

      // Outer border of band
      page.drawRectangle({
        x: MARGIN_X,
        y: bBottom,
        width: CONTENT_W,
        height: BAND_H,
        borderColor: black,
        borderWidth: 1.05,
      });

      // Horizontal internal dividers
      for (let r = 1; r <= 3; r += 1) {
        const y = bTop - r * ROW_H;
        page.drawLine({
          start: { x: MARGIN_X, y },
          end: { x: MARGIN_X + CONTENT_W, y },
          thickness: r === 2 ? 0.9 : 0.5,
          color: r === 2 ? black : lightLine,
        });
      }

      // Vertical divider after Name column & S/R column
      const xAfterName = MARGIN_X + NAME_COL_W;
      const xAfterSR = xAfterName + SR_COL_W;
      page.drawLine({
        start: { x: xAfterName, y: bTop },
        end: { x: xAfterName, y: bBottom },
        thickness: 0.85,
        color: black,
      });
      page.drawLine({
        start: { x: xAfterSR, y: bTop },
        end: { x: xAfterSR, y: bBottom },
        thickness: 0.85,
        color: black,
      });

      // Vertical rally grid dividers (35 columns)
      for (let c = 1; c < RALLY_COLS; c += 1) {
        const cx = xAfterSR + c * CELL_W;
        page.drawLine({
          start: { x: cx, y: bTop },
          end: { x: cx, y: bBottom },
          thickness: 0.45,
          color: lightLine,
        });
      }

      // Draw participant names inside each band
      if (shortA1) {
        page.drawText(shortA1, {
          x: MARGIN_X + 4,
          y: bTop - ROW_H + 3.8,
          size: 7.5,
          font: fontRegular,
          color: black,
        });
      }
      if (shortA2) {
        page.drawText(shortA2, {
          x: MARGIN_X + 4,
          y: bTop - 2 * ROW_H + 3.8,
          size: 7.5,
          font: fontRegular,
          color: black,
        });
      }
      if (shortB1) {
        page.drawText(shortB1, {
          x: MARGIN_X + 4,
          y: bTop - 3 * ROW_H + 3.8,
          size: 7.5,
          font: fontRegular,
          color: black,
        });
      }
      if (shortB2) {
        page.drawText(shortB2, {
          x: MARGIN_X + 4,
          y: bTop - 4 * ROW_H + 3.8,
          size: 7.5,
          font: fontRegular,
          color: black,
        });
      }
    }

    // --- 6. BOTTOM SIGNATURE LINE ---
    const footerLineY = 56;
    page.drawLine({
      start: { x: MARGIN_X, y: footerLineY },
      end: { x: PAGE_W - MARGIN_X, y: footerLineY },
      thickness: 0.9,
      color: black,
    });
    page.drawText('Umpire:', {
      x: 372,
      y: footerLineY + 3,
      size: 8.5,
      font: fontBold,
      color: black,
    });
    page.drawText('Referee:', {
      x: 604,
      y: footerLineY + 3,
      size: 8.5,
      font: fontBold,
      color: black,
    });
  }

  return pdfDoc.save();
}
