import { PDFDocument, PDFPage, PDFFont, StandardFonts, rgb } from 'pdf-lib';
import type {
    CategoryDrawOverview,
    DrawMatchRecord,
    LanguageCode,
    TournamentRecord,
} from '../shared/types';

function sanitizePdfText(text: string): string {
    return String(text ?? '')
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/\u2022/g, '|')
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function truncateText(text: string, font: PDFFont, size: number, maxWidth: number): string {
    const clean = sanitizePdfText(text);
    if (!clean) return '';
    if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
    let out = clean;
    while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > maxWidth) {
        out = out.slice(0, -1);
    }
    return out ? `${out}...` : '';
}

function formatShortDate(isoDate: string | null): string {
    if (!isoDate) return '';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}`;
}

function formatFullDate(isoDate: string | null): string {
    if (!isoDate) return '-';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatMatchScheduleLabel(
    match: Pick<DrawMatchRecord, 'scheduledDate' | 'scheduledTime' | 'courtNumber' | 'isBye'>,
    language: LanguageCode
): string {
    if (match.isBye) return 'BYE';
    const parts: string[] = [];
    if (match.scheduledDate) {
        parts.push(formatShortDate(match.scheduledDate));
    }
    if (match.scheduledTime) {
        parts.push(match.scheduledTime);
    }
    if (match.courtNumber !== null && match.courtNumber !== undefined) {
        parts.push(language === 'id' ? `Lap ${match.courtNumber}` : `Ct ${match.courtNumber}`);
    }
    if (parts.length === 0) {
        return language === 'id' ? 'Belum dijadwalkan' : 'Unscheduled';
    }
    return parts.join(' ');
}

function localizedRoundLabel(roundLabel: string, lang: LanguageCode): string {
    const isId = lang === 'id';
    const clean = roundLabel.replace(/^(W|L)-/, '');
    const prefix = roundLabel.startsWith('W-')
        ? isId
            ? 'Menang - '
            : 'Winners - '
        : roundLabel.startsWith('L-')
            ? isId
                ? 'Kalah - '
                : 'Losers - '
            : '';
    if (clean === 'GF') return 'Grand Final';
    if (clean === '3P') return isId ? 'Juara 3' : '3rd Place';
    if (clean === 'F') return `${prefix}Final`;
    if (clean === 'SF') return `${prefix}Semifinal`;
    if (clean === 'QF') return `${prefix}${isId ? 'Perempat Final' : 'Quarterfinal'}`;
    if (clean.startsWith('R')) {
        return `${prefix}${isId ? `Babak ${clean.slice(1)}` : `Round ${clean.slice(1)}`}`;
    }
    return roundLabel;
}

const C = {
    ink: rgb(0.067, 0.094, 0.153),
    muted: rgb(0.37, 0.41, 0.47),
    border: rgb(0.81, 0.84, 0.88),
    cardHeader: rgb(0.965, 0.972, 0.98),
    emerald: rgb(0.082, 0.502, 0.239),
    emeraldSoft: rgb(0.937, 0.992, 0.957),
    emeraldDark: rgb(0.078, 0.325, 0.176),
    amberText: rgb(0.573, 0.251, 0.055),
    rowStripe: rgb(0.976, 0.98, 0.985),
    white: rgb(1, 1, 1),
    connector: rgb(0.68, 0.72, 0.78),
};

interface BracketPdfContext {
    doc: PDFDocument;
    pages: PDFPage[];
    fontRegular: PDFFont;
    fontBold: PDFFont;
    fontMono: PDFFont;
    tournament: TournamentRecord;
    overview: CategoryDrawOverview;
    organizationName: string;
    language: LanguageCode;
    pageWidth: number;
    pageHeight: number;
    margin: number;
}

function addFormattedPage(ctx: BracketPdfContext, subtitleSuffix?: string): { page: PDFPage; bodyTopY: number } {
    const page = ctx.doc.addPage([ctx.pageWidth, ctx.pageHeight]);
    ctx.pages.push(page);
    const isId = ctx.language === 'id';
    const contentW = ctx.pageWidth - ctx.margin * 2;

    page.drawRectangle({
        x: 0,
        y: ctx.pageHeight - 6,
        width: ctx.pageWidth,
        height: 6,
        color: C.emerald,
    });

    const topY = ctx.pageHeight - 24;
    page.drawText(
        truncateText(
            `${ctx.organizationName || 'AIPP Badminton Planner'}  |  ${isId ? 'SKEMA PERTANDINGAN & JADWAL RESMI' : 'OFFICIAL DRAW & MATCH SCHEDULE'
                }`.toUpperCase(),
            ctx.fontBold,
            7.5,
            contentW * 0.7
        ),
        { x: ctx.margin, y: topY, size: 7.5, font: ctx.fontBold, color: C.emerald }
    );

    const statusTag =
        ctx.overview.draw?.status === 'published'
            ? isId
                ? 'UNDIAN RESMI'
                : 'OFFICIAL DRAW'
            : 'DRAFT';
    const statusW = ctx.fontMono.widthOfTextAtSize(statusTag, 7.5);
    page.drawText(statusTag, {
        x: ctx.pageWidth - ctx.margin - statusW,
        y: topY,
        size: 7.5,
        font: ctx.fontMono,
        color: ctx.overview.draw?.status === 'published' ? C.emeraldDark : C.amberText,
    });

    const catHeader = `${ctx.overview.category.code} - ${ctx.overview.category.name}${subtitleSuffix ? ` (${subtitleSuffix})` : ''
        }`;
    page.drawText(truncateText(catHeader, ctx.fontBold, 13.5, contentW), {
        x: ctx.margin,
        y: topY - 16,
        size: 13.5,
        font: ctx.fontBold,
        color: C.ink,
    });

    const venuePart = [ctx.tournament.venue, ctx.tournament.city].filter(Boolean).join(', ') || '-';
    const metaLine = `${ctx.tournament.name}  |  ${venuePart}  |  ${formatFullDate(
        ctx.tournament.startDate
    )} - ${formatFullDate(ctx.tournament.endDate)}`;
    page.drawText(truncateText(metaLine, ctx.fontRegular, 8.2, contentW), {
        x: ctx.margin,
        y: topY - 29,
        size: 8.2,
        font: ctx.fontRegular,
        color: C.muted,
    });

    page.drawLine({
        start: { x: ctx.margin, y: topY - 36 },
        end: { x: ctx.pageWidth - ctx.margin, y: topY - 36 },
        thickness: 0.75,
        color: C.border,
    });

    return { page, bodyTopY: topY - 48 };
}

function drawMatchBoxPdf(
    ctx: BracketPdfContext,
    page: PDFPage,
    match: DrawMatchRecord,
    x: number,
    yBottom: number,
    width: number,
    height: number
): void {
    const isId = ctx.language === 'id';
    const headerH = 11.5;
    const hasScore = Boolean(match.scoreSummary && !match.isBye);
    const footerH = hasScore ? 10.5 : 0;
    const rowH = (height - headerH - footerH) / 2;

    // Outer Card
    page.drawRectangle({
        x,
        y: yBottom,
        width,
        height,
        color: C.white,
        borderColor: match.isBye ? C.border : C.connector,
        borderWidth: 0.7,
    });

    // Top Header Strip (Match # + Schedule)
    const headerY = yBottom + height - headerH;
    page.drawRectangle({
        x,
        y: headerY,
        width,
        height: headerH,
        color: C.cardHeader,
    });
    page.drawLine({
        start: { x, y: headerY },
        end: { x: x + width, y: headerY },
        thickness: 0.5,
        color: C.border,
    });

    const mLabel = `M${match.matchNumber ?? match.matchOrder}`;
    page.drawText(mLabel, {
        x: x + 4,
        y: headerY + 3,
        size: 6.8,
        font: ctx.fontMono,
        color: C.ink,
    });

    const schedLabel = formatMatchScheduleLabel(match, ctx.language);
    const hasAssignedSched = Boolean(
        !match.isBye && (match.scheduledDate || match.scheduledTime || match.courtNumber !== null)
    );
    const schedSafe = truncateText(schedLabel, ctx.fontMono, 6.4, width - 34);
    const schedW = ctx.fontMono.widthOfTextAtSize(schedSafe, 6.4);
    page.drawText(schedSafe, {
        x: x + width - 4 - schedW,
        y: headerY + 3.2,
        size: 6.4,
        font: ctx.fontMono,
        color: hasAssignedSched ? C.emeraldDark : C.muted,
    });

    // Row A & Row B
    const drawParticipantRow = (
        rowY: number,
        name: string | null,
        club: string,
        seed: number | null,
        isByeSlot: boolean,
        isWinner: boolean
    ) => {
        if (isWinner && !isByeSlot) {
            page.drawRectangle({
                x: x + 0.5,
                y: rowY,
                width: width - 1,
                height: rowH,
                color: C.emeraldSoft,
            });
        }
        const seedPrefix = seed !== null ? `[${seed}] ` : '';
        const displayText = isByeSlot
            ? 'BYE'
            : name
                ? `${seedPrefix}${name}${club ? ` (${club})` : ''}`
                : isId
                    ? 'Menunggu'
                    : 'TBD';
        const fontToUse = isWinner && !isByeSlot ? ctx.fontBold : ctx.fontRegular;
        const colorToUse = isByeSlot
            ? C.muted
            : isWinner
                ? C.emeraldDark
                : name
                    ? C.ink
                    : C.muted;

        page.drawText(truncateText(displayText, fontToUse, 7.1, width - 10), {
            x: x + 4,
            y: rowY + (rowH - 7.1) / 2 + 1,
            size: 7.1,
            font: fontToUse,
            color: colorToUse,
        });
    };

    const rowAY = yBottom + footerH + rowH;
    const rowBY = yBottom + footerH;
    const aIsBye = Boolean(match.isBye && !match.participantAEntryId);
    const bIsBye = Boolean(match.isBye && !match.participantBEntryId);

    drawParticipantRow(
        rowAY,
        match.participantAName,
        match.participantAClub,
        match.participantASeed,
        aIsBye,
        Boolean(match.winnerEntryId && match.winnerEntryId === match.participantAEntryId)
    );

    page.drawLine({
        start: { x, y: rowAY },
        end: { x: x + width, y: rowAY },
        thickness: 0.4,
        color: C.border,
    });

    drawParticipantRow(
        rowBY,
        match.participantBName,
        match.participantBClub,
        match.participantBSeed,
        bIsBye,
        Boolean(match.winnerEntryId && match.winnerEntryId === match.participantBEntryId)
    );

    if (hasScore && match.scoreSummary) {
        page.drawLine({
            start: { x, y: yBottom + footerH },
            end: { x: x + width, y: yBottom + footerH },
            thickness: 0.4,
            color: C.border,
        });
        page.drawText(
            truncateText(
                `${isId ? 'Skor' : 'Score'}: ${match.scoreSummary}`,
                ctx.fontMono,
                6.3,
                width - 8
            ),
            {
                x: x + 4,
                y: yBottom + 2.5,
                size: 6.3,
                font: ctx.fontMono,
                color: C.ink,
            }
        );
    }
}

function renderKnockoutPages(
    ctx: BracketPdfContext,
    matches: DrawMatchRecord[],
    sectionTitle: string,
    thirdPlaceMatch: DrawMatchRecord | null
): void {
    if (matches.length === 0) return;

    const roundMap = new Map<number, DrawMatchRecord[]>();
    for (const m of matches) {
        if (!roundMap.has(m.roundNumber)) roundMap.set(m.roundNumber, []);
        roundMap.get(m.roundNumber)!.push(m);
    }
    const rounds = Array.from(roundMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([roundNumber, list]) => ({
            roundNumber,
            label: list[0]?.roundLabel ?? `R${roundNumber}`,
            matches: list.sort((a, b) => a.matchOrder - b.matchOrder),
        }));

    const isId = ctx.language === 'id';
    const contentW = ctx.pageWidth - ctx.margin * 2;
    const maxColsPerPage = 4;
    const maxR1RowsPerPage = 8;

    // Slice into vertical pages if Round 1 has > 8 matches (e.g. 32-draw has 16 R1 matches)
    const firstRoundMatches = rounds[0]?.matches.length ?? 1;
    const verticalSlices = Math.max(1, Math.ceil(firstRoundMatches / maxR1RowsPerPage));

    for (let colStart = 0; colStart < rounds.length; colStart += maxColsPerPage) {
        const colChunk = rounds.slice(colStart, colStart + maxColsPerPage);
        const localFirstCount = colChunk[0]?.matches.length ?? 1;
        const localSlices =
            colStart === 0 ? verticalSlices : Math.max(1, Math.ceil(localFirstCount / maxR1RowsPerPage));

        for (let vSlice = 0; vSlice < localSlices; vSlice += 1) {
            const sliceSuffix =
                localSlices > 1
                    ? `${sectionTitle} (${vSlice + 1}/${localSlices})`
                    : rounds.length > maxColsPerPage
                        ? `${sectionTitle} (${colChunk[0].label}-${colChunk[colChunk.length - 1].label})`
                        : sectionTitle;

            const { page, bodyTopY } = addFormattedPage(ctx, sliceSuffix);
            const bodyBottomY = 38;
            const colHeaderH = 18;
            const availableH = bodyTopY - bodyBottomY - colHeaderH;

            const gapX = 18;
            const cols = Math.max(colChunk.length, thirdPlaceMatch && colStart + maxColsPerPage >= rounds.length && colChunk.length < 4 ? colChunk.length : colChunk.length);
            const colW = Math.min(182, (contentW - gapX * (cols - 1)) / cols);

            const centerByRoundAndIdx = new Map<string, { xRight: number; xLeft: number; yMid: number }>();

            colChunk.forEach((round, cIdx) => {
                const colX = ctx.margin + cIdx * (colW + gapX);
                page.drawText(truncateText(localizedRoundLabel(round.label, ctx.language), ctx.fontBold, 8.5, colW - 32), {
                    x: colX,
                    y: bodyTopY - 4,
                    size: 8.5,
                    font: ctx.fontBold,
                    color: C.ink,
                });
                const countLabel = `${round.matches.length} ${isId ? 'laga' : 'matches'}`;
                const countW = ctx.fontMono.widthOfTextAtSize(countLabel, 7);
                page.drawText(countLabel, {
                    x: colX + colW - countW,
                    y: bodyTopY - 4,
                    size: 7,
                    font: ctx.fontMono,
                    color: C.muted,
                });
                page.drawLine({
                    start: { x: colX, y: bodyTopY - 9 },
                    end: { x: colX + colW, y: bodyTopY - 9 },
                    thickness: 0.6,
                    color: C.border,
                });

                const ratio = Math.pow(2, cIdx);
                const r0SliceCount = Math.min(
                    maxR1RowsPerPage,
                    Math.ceil(localFirstCount / localSlices)
                );
                const matchesInThisColSlice = Math.max(1, Math.ceil(r0SliceCount / ratio));
                const startIdx = vSlice * matchesInThisColSlice;
                const slicedMatches = round.matches.slice(startIdx, startIdx + matchesInThisColSlice);

                const slotH = availableH / Math.max(1, slicedMatches.length);
                const boxH = Math.min(52, Math.max(40, slotH - 6));

                slicedMatches.forEach((m, mIdx) => {
                    const slotTop = bodyTopY - colHeaderH - mIdx * slotH;
                    const yBottom = slotTop - slotH / 2 - boxH / 2;
                    drawMatchBoxPdf(ctx, page, m, colX, yBottom, colW, boxH);
                    centerByRoundAndIdx.set(`${cIdx}:${mIdx}`, {
                        xLeft: colX,
                        xRight: colX + colW,
                        yMid: yBottom + boxH / 2,
                    });
                });

                // Draw crisp orthogonal connectors from previous column into this column
                if (cIdx > 0 && slicedMatches.length > 0) {
                    const prevRatio = Math.max(1, Math.round(
                        Math.max(1, Math.ceil(r0SliceCount / Math.pow(2, cIdx - 1))) / slicedMatches.length
                    ));
                    if (prevRatio === 2) {
                        slicedMatches.forEach((_, mIdx) => {
                            const target = centerByRoundAndIdx.get(`${cIdx}:${mIdx}`);
                            const srcA = centerByRoundAndIdx.get(`${cIdx - 1}:${mIdx * 2}`);
                            const srcB = centerByRoundAndIdx.get(`${cIdx - 1}:${mIdx * 2 + 1}`);
                            if (!target || !srcA) return;
                            const midX = srcA.xRight + gapX / 2;

                            page.drawLine({
                                start: { x: srcA.xRight, y: srcA.yMid },
                                end: { x: midX, y: srcA.yMid },
                                thickness: 0.75,
                                color: C.connector,
                            });
                            if (srcB) {
                                page.drawLine({
                                    start: { x: srcB.xRight, y: srcB.yMid },
                                    end: { x: midX, y: srcB.yMid },
                                    thickness: 0.75,
                                    color: C.connector,
                                });
                                page.drawLine({
                                    start: { x: midX, y: srcB.yMid },
                                    end: { x: midX, y: srcA.yMid },
                                    thickness: 0.75,
                                    color: C.connector,
                                });
                            }
                            page.drawLine({
                                start: { x: midX, y: target.yMid },
                                end: { x: target.xLeft, y: target.yMid },
                                thickness: 0.75,
                                color: C.connector,
                            });
                        });
                    } else if (prevRatio === 1) {
                        slicedMatches.forEach((_, mIdx) => {
                            const target = centerByRoundAndIdx.get(`${cIdx}:${mIdx}`);
                            const src = centerByRoundAndIdx.get(`${cIdx - 1}:${mIdx}`);
                            if (target && src) {
                                page.drawLine({
                                    start: { x: src.xRight, y: src.yMid },
                                    end: { x: target.xLeft, y: target.yMid },
                                    thickness: 0.75,
                                    color: C.connector,
                                });
                            }
                        });
                    }
                }
            });

            // Draw optional 3rd Place Playoff box beneath final round on the last chunk
            if (thirdPlaceMatch && colStart + maxColsPerPage >= rounds.length && vSlice === localSlices - 1) {
                const lastColX = ctx.margin + (colChunk.length - 1) * (colW + gapX);
                const boxH = 48;
                const boxY = bodyBottomY + 8;
                page.drawText(
                    isId ? 'Perebutan Juara 3' : '3rd-Place Playoff',
                    {
                        x: lastColX,
                        y: boxY + boxH + 4,
                        size: 7.5,
                        font: ctx.fontBold,
                        color: C.muted,
                    }
                );
                drawMatchBoxPdf(ctx, page, thirdPlaceMatch, lastColX, boxY, colW, boxH);
            }
        }
    }
}

function renderGroupPages(ctx: BracketPdfContext): void {
    const isId = ctx.language === 'id';
    const groups = Array.from(
        new Set(
            ctx.overview.slots
                .filter((s) => s.groupName !== 'MAIN' && s.groupName !== 'KNOCKOUT')
                .map((s) => s.groupName)
        )
    ).sort();

    const contentW = ctx.pageWidth - ctx.margin * 2;

    for (const gName of groups) {
        const title =
            gName === 'ALL' ? (isId ? 'Daftar Pertandingan & Jadwal' : 'Round Robin Schedule') : gName;
        let { page, bodyTopY } = addFormattedPage(ctx, title);
        let cursorY = bodyTopY;

        const groupSlots = ctx.overview.slots
            .filter((s) => s.groupName === gName)
            .sort((a, b) => a.slotNumber - b.slotNumber);
        const standings = ctx.overview.groupStandings[gName] ?? [];
        const groupMatches = ctx.overview.matches
            .filter((m) => m.bracketSection === 'group' && (m.groupName ?? 'ALL') === gName)
            .sort((a, b) => a.roundNumber - b.roundNumber || a.matchOrder - b.matchOrder);

        // Compact participants/standings strip
        page.drawText(
            `${title} — ${groupSlots.length} ${isId ? 'Peserta' : 'Entries'}`,
            { x: ctx.margin, y: cursorY, size: 9.5, font: ctx.fontBold, color: C.ink }
        );
        cursorY -= 14;

        const slotCols = [
            { header: '#', w: 30, align: 'center' as const },
            { header: isId ? 'Peserta / Pasangan' : 'Participant', w: 280, align: 'left' as const },
            { header: isId ? 'Klub' : 'Club', w: 180, align: 'left' as const },
            { header: isId ? 'Main' : 'P', w: 50, align: 'right' as const },
            { header: isId ? 'M' : 'W', w: 50, align: 'right' as const },
            { header: isId ? 'K' : 'L', w: 50, align: 'right' as const },
        ];
        const totalSlotW = slotCols.reduce((s, c) => s + c.w, 0);
        const slotScale = contentW / totalSlotW;

        const drawSimpleTable = (
            cols: Array<{ header: string; w: number; align: 'left' | 'right' | 'center' }>,
            rows: string[][]
        ) => {
            const rowH = 15;
            const headerH = 17;
            const scale = contentW / cols.reduce((s, c) => s + c.w, 0);
            const widths = cols.map((c) => c.w * scale);

            const drawHdr = () => {
                if (cursorY - headerH - rowH < 40) {
                    ({ page, bodyTopY } = addFormattedPage(ctx, title));
                    cursorY = bodyTopY;
                }
                const y = cursorY - headerH + 8;
                page.drawRectangle({ x: ctx.margin, y, width: contentW, height: headerH, color: C.ink });
                let x = ctx.margin;
                cols.forEach((c, idx) => {
                    const txt = truncateText(c.header, ctx.fontBold, 7.2, widths[idx] - 6);
                    const tw = ctx.fontBold.widthOfTextAtSize(txt, 7.2);
                    const tx =
                        c.align === 'right'
                            ? x + widths[idx] - 4 - tw
                            : c.align === 'center'
                                ? x + (widths[idx] - tw) / 2
                                : x + 4;
                    page.drawText(txt, { x: tx, y: y + 5, size: 7.2, font: ctx.fontBold, color: C.white });
                    x += widths[idx];
                });
                cursorY = y - 2;
            };

            drawHdr();
            rows.forEach((r, rIdx) => {
                if (cursorY - rowH < 40) {
                    ({ page, bodyTopY } = addFormattedPage(ctx, title));
                    cursorY = bodyTopY;
                    drawHdr();
                }
                const y = cursorY - rowH + 2;
                if (rIdx % 2 === 1) {
                    page.drawRectangle({ x: ctx.margin, y, width: contentW, height: rowH, color: C.rowStripe });
                }
                page.drawLine({
                    start: { x: ctx.margin, y },
                    end: { x: ctx.margin + contentW, y },
                    thickness: 0.35,
                    color: C.border,
                });
                let x = ctx.margin;
                cols.forEach((c, idx) => {
                    const txt = truncateText(r[idx] ?? '', ctx.fontRegular, 7.4, widths[idx] - 6);
                    const tw = ctx.fontRegular.widthOfTextAtSize(txt, 7.4);
                    const tx =
                        c.align === 'right'
                            ? x + widths[idx] - 4 - tw
                            : c.align === 'center'
                                ? x + (widths[idx] - tw) / 2
                                : x + 4;
                    page.drawText(txt, { x: tx, y: y + 4.5, size: 7.4, font: ctx.fontRegular, color: C.ink });
                    x += widths[idx];
                });
                cursorY = y;
            });
            cursorY -= 14;
        };

        drawSimpleTable(
            slotCols,
            groupSlots.map((s) => {
                const st = standings.find((row) => row.entryId === s.entryId);
                return [
                    String(s.slotNumber),
                    `${s.seedNumber ? `[${s.seedNumber}] ` : ''}${s.displayName ?? '-'}`,
                    s.clubName || '-',
                    String(st?.played ?? 0),
                    String(st?.wins ?? 0),
                    String(st?.losses ?? 0),
                ];
            })
        );
        void totalSlotW;
        void slotScale;

        if (cursorY < 80) {
            ({ page, bodyTopY } = addFormattedPage(ctx, title));
            cursorY = bodyTopY;
        }

        page.drawText(
            isId ? 'Jadwal & Susunan Laga Grup' : 'Group Match Schedule & Results',
            { x: ctx.margin, y: cursorY, size: 9.5, font: ctx.fontBold, color: C.ink }
        );
        cursorY -= 14;

        drawSimpleTable(
            [
                { header: 'No', w: 42, align: 'center' },
                { header: isId ? 'Ronde' : 'Round', w: 62, align: 'center' },
                { header: isId ? 'Sisi A' : 'Side A', w: 195, align: 'left' },
                { header: isId ? 'Sisi B' : 'Side B', w: 195, align: 'left' },
                { header: isId ? 'Jadwal & Lapangan' : 'Date, Time & Court', w: 135, align: 'left' },
                { header: isId ? 'Skor' : 'Score', w: 110, align: 'left' },
            ],
            groupMatches.map((m) => [
                `M${m.matchNumber ?? m.matchOrder}`,
                `R${m.roundNumber}`,
                `${m.participantASeed ? `[${m.participantASeed}] ` : ''}${m.participantAName || 'TBD'}`,
                `${m.participantBSeed ? `[${m.participantBSeed}] ` : ''}${m.participantBName || 'TBD'}`,
                formatMatchScheduleLabel(m, ctx.language),
                m.scoreSummary || (isId ? 'Belum main' : 'Pending'),
            ])
        );
    }
}

export async function generateBracketSchedulePdf(
    tournament: TournamentRecord,
    overview: CategoryDrawOverview,
    options?: {
        organizationName?: string;
        language?: LanguageCode;
    }
): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    const fontMono = await doc.embedFont(StandardFonts.Courier);
    const lang: LanguageCode = options?.language ?? 'id';
    const isId = lang === 'id';

    const ctx: BracketPdfContext = {
        doc,
        pages: [],
        fontRegular,
        fontBold,
        fontMono,
        tournament,
        overview,
        organizationName: options?.organizationName || tournament.organizer || 'AIPP Badminton Planner',
        language: lang,
        pageWidth: 841.89,
        pageHeight: 595.28,
        margin: 28,
    };

    const format = overview.draw?.format ?? overview.category.competitionFormat;
    const thirdPlaceMatch =
        overview.matches.find((m) => m.bracketSection === 'third_place') ?? null;

    if (format === 'single_elimination' || format === 'custom') {
        const mainMatches = overview.matches.filter((m) => m.bracketSection === 'main');
        renderKnockoutPages(
            ctx,
            mainMatches,
            isId ? 'Bagan Sistem Gugur' : 'Knockout Bracket',
            thirdPlaceMatch
        );
    } else if (format === 'double_elimination') {
        const winners = overview.matches.filter((m) => m.bracketSection === 'winners');
        const losers = overview.matches.filter((m) => m.bracketSection === 'losers');
        const gf = overview.matches.filter((m) => m.bracketSection === 'grand_final');
        renderKnockoutPages(ctx, winners, isId ? 'Bagan Menang' : 'Winners Bracket', null);
        renderKnockoutPages(ctx, losers, isId ? 'Bagan Kalah' : 'Losers Bracket', null);
        renderKnockoutPages(ctx, gf, 'Grand Final', null);
    } else if (format === 'round_robin' || format === 'league') {
        renderGroupPages(ctx);
    } else if (format === 'group_knockout') {
        renderGroupPages(ctx);
        const ko = overview.matches.filter((m) => m.bracketSection === 'knockout');
        if (ko.length > 0) {
            renderKnockoutPages(ctx, ko, isId ? 'Babak Gugur' : 'Knockout Stage', thirdPlaceMatch);
        }
    }

    if (ctx.pages.length === 0) {
        addFormattedPage(ctx, isId ? 'Belum Ada Undian' : 'Empty Draw');
    }

    // Stamp footer on all pages
    const total = ctx.pages.length;
    const footerLeft = sanitizePdfText(
        `${ctx.organizationName}  |  ${tournament.name}  |  ${overview.category.code}`
    );
    ctx.pages.forEach((p, idx) => {
        p.drawLine({
            start: { x: ctx.margin, y: 26 },
            end: { x: ctx.pageWidth - ctx.margin, y: 26 },
            thickness: 0.5,
            color: C.border,
        });
        p.drawText(footerLeft, {
            x: ctx.margin,
            y: 14,
            size: 7,
            font: fontRegular,
            color: C.muted,
        });
        const pText = isId ? `Halaman ${idx + 1} / ${total}` : `Page ${idx + 1} of ${total}`;
        const pw = fontMono.widthOfTextAtSize(pText, 7);
        p.drawText(pText, {
            x: ctx.pageWidth - ctx.margin - pw,
            y: 14,
            size: 7,
            font: fontMono,
            color: C.muted,
        });
    });

    return doc.save();
}
