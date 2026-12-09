import React, { useEffect, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { downloadBinaryFile } from '../../client/download';
import { generateOfficialScoresheetsPdf } from '../../client/scoresheetPdf';
import type { LanguageCode, OperationalMatchRecord } from '../../shared/types';
import { Button } from '../ui/Primitives';

interface OfficialScoresheetModalProps {
  open: boolean;
  match: OperationalMatchRecord | null;
  organizationName?: string;
  language: LanguageCode;
  onClose: () => void;
}

function formatDateEn(isoDate: string | null): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${days[dt.getUTCDay()]} ${String(parts[2]).padStart(2, '0')}/${String(parts[1]).padStart(2, '0')}/${parts[0]}`;
}

function formatClock(iso: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

function fitHtmlFontSize(text: string, maxWidthPx: number, basePx: number, minPx = 5.5): number {
  const trimmed = text.trim();
  if (!trimmed) return basePx;
  const estWidth = trimmed.length * basePx * 0.56;
  if (estWidth <= maxWidthPx) return basePx;
  const scaled = maxWidthPx / (trimmed.length * 0.56);
  return Math.max(minPx, Math.floor(scaled * 10) / 10);
}

function splitSide(
  fullDisplay: string | null,
  player1: string | null,
  player2: string | null,
  club: string
) {
  const p1 = (player1 || fullDisplay || '').trim();
  const p2 = (player2 || '').trim();
  if (!p2 && p1.includes(' / ')) {
    const [a, b] = p1.split(' / ');
    return { line1: a.trim(), line2: b.trim(), line3: club.trim() };
  }
  return { line1: p1, line2: p2, line3: club.trim() };
}

const BANDS = [0, 1, 2, 3, 4, 5];
const RALLY_COLUMNS = Array.from({ length: 35 }, (_, i) => i);

export function OfficialScoresheetModal({
  open,
  match,
  organizationName,
  language,
  onClose,
}: OfficialScoresheetModalProps) {
  const isId = language === 'id';
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !match) return null;

  const sideA = splitSide(
    match.participantAName,
    match.participantAPlayer1,
    match.participantAPlayer2,
    match.participantAClub
  );
  const sideB = splitSide(
    match.participantBName,
    match.participantBPlayer1,
    match.participantBPlayer2,
    match.participantBClub
  );

  const sideALine1Full = match.participantASeed ? `[${match.participantASeed}] ${sideA.line1}` : sideA.line1;
  const sideBLine1Full = match.participantBSeed ? `[${match.participantBSeed}] ${sideB.line1}` : sideB.line1;

  const eventLabel = match.groupName
    ? `${match.categoryCode} - ${match.groupName}`
    : match.categoryCode;
  const matchNoLabel = `${match.roundLabel} - #${match.matchNumber ?? match.matchOrder}`;

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const pdfBytes = await generateOfficialScoresheetsPdf([match], { organizationName });
      const safeCode = match.categoryCode.replace(/[^a-zA-Z0-9_-]/g, '');
      downloadBinaryFile(
        `scoresheet-${safeCode}-M${match.matchNumber ?? match.matchOrder}.pdf`,
        pdfBytes
      );
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    document.body.classList.add('aipp-printing-scoresheet');
    const cleanup = () => {
      document.body.classList.remove('aipp-printing-scoresheet');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(() => {
      document.body.classList.remove('aipp-printing-scoresheet');
    }, 1000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isId ? 'Pratinjau Skorsheet Resmi BWF' : 'Official BWF Scoresheet Preview'}
    >
      <div className="bg-white rounded-lg border border-[#E5E7EB] w-full max-w-[1160px] max-h-[94vh] flex flex-col overflow-hidden shadow-xl">
        {/* Modal Toolbar (hidden in print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#E5E7EB] bg-[#F9FAFB]">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              {isId ? 'Skorsheet Pertandingan Resmi (A4 Landscape)' : 'Official Match Scoresheet (A4 Landscape)'}
            </h2>
            <p className="text-xs text-[#6B7280] font-mono tabular-nums">
              {match.tournamentName} · {eventLabel} · {matchNoLabel}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handlePrint}
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isId ? 'Cetak Langsung' : 'Print Sheet'}</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleDownloadPdf()}
              disabled={downloading}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {downloading
                  ? isId
                    ? 'Menyiapkan PDF...'
                    : 'Generating PDF...'
                  : isId
                    ? 'Unduh PDF Resmi (A4)'
                    : 'Download Official PDF'}
              </span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isId ? 'Tutup pratinjau skorsheet' : 'Close scoresheet preview'}
              className="p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#E5E7EB]/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Sheet Canvas */}
        <div className="p-5 overflow-auto bg-[#F3F4F6] flex justify-center">
          <div className="aipp-scoresheet-print-root bg-white text-black w-[1060px] shrink-0 p-7 border border-[#D1D5DB] shadow-xs select-text">
            {/* TOP HEADER BLOCK */}
            <div className="grid grid-cols-12 gap-3 items-start mb-2">
              {/* Top Left: Tournament & Match Metadata */}
              <div className="col-span-3 space-y-2.5">
                <h1 className="text-[16px] font-bold tracking-tight leading-tight text-black">
                  {match.tournamentName}
                </h1>
                <div className="space-y-1 text-[11px] leading-tight">
                  <div className="flex items-baseline gap-2">
                    <span className="w-10 shrink-0 text-black">Event:</span>
                    <span className="font-bold text-[12px]">{eventLabel}</span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="w-10 shrink-0 text-black">No:</span>
                    <span className="font-bold text-[12px]">{matchNoLabel}</span>
                  </div>
                  <div className="flex items-baseline gap-3 pt-0.5">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-black">Date:</span>
                      <span className="font-bold whitespace-nowrap">
                        {formatDateEn(match.scheduledDate) || '-'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-black">Time:</span>
                      <span className="font-bold whitespace-nowrap">
                        {match.scheduledTime || '-'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Top Center: Side A (White) | Score | Side B (Gray) */}
              <div className="col-span-6 pt-3">
                <div className="flex items-end justify-center gap-2">
                  {/* Side A + outer small L/R square */}
                  <div className="flex items-start shrink-0">
                    <div className="w-5 h-[26px] border border-black border-r-0 bg-white shrink-0" />
                    <div className="w-[166px] border border-black bg-white text-[11px]">
                      <div
                        className="h-[26px] px-1.5 flex items-center justify-center border-b border-black font-medium whitespace-nowrap overflow-hidden"
                        style={{ fontSize: `${fitHtmlFontSize(sideALine1Full, 154, 11)}px` }}
                      >
                        {sideALine1Full || '\u00A0'}
                      </div>
                      <div
                        className="h-[24px] px-1.5 flex items-center justify-center border-b border-black whitespace-nowrap overflow-hidden"
                        style={{ fontSize: `${fitHtmlFontSize(sideA.line2, 154, 11)}px` }}
                      >
                        {sideA.line2 || '\u00A0'}
                      </div>
                      <div
                        className="h-[24px] px-1.5 flex items-center justify-center whitespace-nowrap overflow-hidden"
                        style={{ fontSize: `${fitHtmlFontSize(sideA.line3, 154, 10)}px` }}
                      >
                        {sideA.line3 || '\u00A0'}
                      </div>
                    </div>
                  </div>

                  {/* Center Score Box */}
                  <div className="w-[86px] shrink-0">
                    <p className="text-center text-[10px] mb-0.5 text-black">Score</p>
                    <div className="border border-black bg-white text-[11px] font-mono tabular-nums">
                      {[1, 2, 3].map((gNum) => {
                        const game = match.games.find((g) => g.gameNumber === gNum);
                        return (
                          <div
                            key={gNum}
                            className={`h-[24.6px] flex items-center justify-center ${
                              gNum < 3 ? 'border-b border-black' : ''
                            } ${game ? 'font-bold' : ''}`}
                          >
                            {game ? `${game.scoreA} : ${game.scoreB}` : ':'}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Side B (Shaded Gray) + outer small L/R square */}
                  <div className="flex items-start shrink-0">
                    <div className="w-[166px] border border-black bg-[#C4C4C4] text-[11px]">
                      <div
                        className="h-[26px] px-1.5 flex items-center justify-center border-b border-black font-medium whitespace-nowrap overflow-hidden"
                        style={{ fontSize: `${fitHtmlFontSize(sideBLine1Full, 154, 11)}px` }}
                      >
                        {sideBLine1Full || '\u00A0'}
                      </div>
                      <div
                        className="h-[24px] px-1.5 flex items-center justify-center border-b border-black whitespace-nowrap overflow-hidden"
                        style={{ fontSize: `${fitHtmlFontSize(sideB.line2, 154, 11)}px` }}
                      >
                        {sideB.line2 || '\u00A0'}
                      </div>
                      <div
                        className="h-[24px] px-1.5 flex items-center justify-center whitespace-nowrap overflow-hidden"
                        style={{ fontSize: `${fitHtmlFontSize(sideB.line3, 154, 10)}px` }}
                      >
                        {sideB.line3 || '\u00A0'}
                      </div>
                    </div>
                    <div className="w-5 h-[26px] border border-black border-l-0 bg-[#C4C4C4] shrink-0" />
                  </div>
                </div>

                {/* Shuttles row aligned under Side B */}
                <div className="flex justify-end pr-6 pt-2 text-[10.5px]">
                  <span>
                    Shuttles:{' '}
                    <strong className="font-mono">
                      {match.shuttlesUsed > 0 ? match.shuttlesUsed : ''}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Top Right: Court, Umpire, Service Judge, Timing */}
              <div className="col-span-3 space-y-1.5 text-[10.5px] leading-tight">
                {(
                  [
                    ['Court :', match.courtName || (match.courtNumber ? `Court ${match.courtNumber}` : '')],
                    ['Umpire:', match.umpireName],
                    ['Service Judge:', match.serviceJudgeName],
                    ['Start Match:', formatClock(match.startedAt)],
                    ['End Match:', formatClock(match.endedAt)],
                    [
                      'Duration:',
                      match.actualDurationMinutes ? `${match.actualDurationMinutes} min` : '',
                    ],
                  ] as Array<[string, string]>
                ).map(([label, value]) => (
                  <div key={label} className="flex items-baseline gap-1.5">
                    <span className="w-[78px] shrink-0">{label}</span>
                    {value ? (
                      <span className="font-bold border-b border-dotted border-black flex-1 truncate pb-0.5">
                        {value}
                      </span>
                    ) : (
                      <span className="border-b border-dotted border-black flex-1">&nbsp;</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* BRAND STRIP DIRECTLY ABOVE GRID */}
            <div className="flex items-center justify-between text-[10px] font-bold mb-1 px-1">
              <span>
                AIPP Badminton Planner
                {organizationName ? ` · ${organizationName}` : ''}
              </span>
              <span className="font-normal text-[9.5px]">
                Best of {match.matchBestOf} · {match.pointsToWin} pts (max {match.maxPoints})
              </span>
            </div>

            {/* 6 STACKED RALLY-POINT SCORING BANDS */}
            <div className="space-y-2">
              {BANDS.map((bandIdx) => (
                <table
                  key={bandIdx}
                  className="w-full border-collapse border-[1.5px] border-black table-fixed text-[9.5px]"
                >
                  <tbody>
                    {/* Side A Row 1 (Player 1) */}
                    <tr className="h-[17px] bg-white">
                      <td
                        className="w-[148px] border border-black px-1 whitespace-nowrap overflow-hidden leading-none"
                        style={{ fontSize: `${fitHtmlFontSize(sideA.line1, 138, 9.5)}px` }}
                      >
                        {sideA.line1}
                      </td>
                      <td className="w-[22px] border border-black" />
                      {RALLY_COLUMNS.map((c) => (
                        <td key={c} className="border border-black/80" />
                      ))}
                    </tr>
                    {/* Side A Row 2 (Partner / Blank for Singles) */}
                    <tr className="h-[17px] bg-white">
                      <td
                        className="border border-black border-b-[1.5px] px-1 whitespace-nowrap overflow-hidden leading-none"
                        style={{ fontSize: `${fitHtmlFontSize(sideA.line2, 138, 9.5)}px` }}
                      >
                        {sideA.line2}
                      </td>
                      <td className="border border-black border-b-[1.5px]" />
                      {RALLY_COLUMNS.map((c) => (
                        <td key={c} className="border border-black/80 border-b-[1.5px] border-b-black" />
                      ))}
                    </tr>
                    {/* Side B Row 3 (Player 1 - Shaded Gray) */}
                    <tr className="h-[17px] bg-[#C4C4C4]">
                      <td
                        className="border border-black px-1 whitespace-nowrap overflow-hidden leading-none"
                        style={{ fontSize: `${fitHtmlFontSize(sideB.line1, 138, 9.5)}px` }}
                      >
                        {sideB.line1}
                      </td>
                      <td className="border border-black" />
                      {RALLY_COLUMNS.map((c) => (
                        <td key={c} className="border border-black/80" />
                      ))}
                    </tr>
                    {/* Side B Row 4 (Partner - Shaded Gray) */}
                    <tr className="h-[17px] bg-[#C4C4C4]">
                      <td
                        className="border border-black px-1 whitespace-nowrap overflow-hidden leading-none"
                        style={{ fontSize: `${fitHtmlFontSize(sideB.line2, 138, 9.5)}px` }}
                      >
                        {sideB.line2}
                      </td>
                      <td className="border border-black" />
                      {RALLY_COLUMNS.map((c) => (
                        <td key={c} className="border border-black/80" />
                      ))}
                    </tr>
                  </tbody>
                </table>
              ))}
            </div>

            {/* FOOTER SIGNATURES */}
            <div className="mt-7 pt-1 border-t border-black flex items-center text-[10.5px] font-bold">
              <div className="w-[44%]" />
              <div className="w-[28%]">Umpire:</div>
              <div className="w-[28%]">Referee:</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
