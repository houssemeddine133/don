import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../ui/dialog';
import { useI18n } from '../../i18n/I18nContext';
import {
  buildSimulatedAttestation,
  type SimulatedAttestationContext,
} from '../../lib/attestation';
import { generateAttestationPdfBlob } from '../../lib/pdf-attestation';
import { formatDzd } from '../../lib/utils';

export interface AttestationPreviewTarget extends SimulatedAttestationContext {
  fallbackFromMissingFile?: boolean;
}

interface VerificationAttestationDialogProps {
  target: AttestationPreviewTarget | null;
  onClose: () => void;
}

function buildDeterministicMatrix(seed: string): boolean[] {
  const cells: boolean[] = [];
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  for (let row = 0; row < 9; row += 1) {
    for (let col = 0; col < 9; col += 1) {
      const isCorner =
        (row < 3 && col < 3) || (row < 3 && col >= 6) || (row >= 6 && col < 3);
      if (isCorner) {
        const border =
          row === 0 || row === 2 || row === 6 || row === 8 || col === 0 || col === 2 || col === 6 || col === 8;
        const center = (row === 1 && col === 1) || (row === 1 && col === 7) || (row === 7 && col === 1);
        cells.push(border || center);
      } else {
        h = (Math.imul(h ^ (row * 31 + col * 17), 1103515245) + 12345) >>> 0;
        cells.push((h & 1) === 1);
      }
    }
  }
  return cells;
}

export function VerificationAttestationDialog({
  target,
  onClose,
}: VerificationAttestationDialogProps) {
  const { t, locale } = useI18n();
  const [downloading, setDownloading] = useState(false);

  const attestation = useMemo(
    () => (target ? buildSimulatedAttestation(target, locale) : null),
    [target, locale]
  );

  const qrCells = useMemo(
    () => (attestation ? buildDeterministicMatrix(attestation.verificationFingerprint) : []),
    [attestation]
  );

  if (!target || !attestation) {
    return null;
  }

  const formattedTargetAmount =
    attestation.targetAmountDzd !== null
      ? formatDzd(attestation.targetAmountDzd, locale)
      : null;

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const blob = await generateAttestationPdfBlob({
        attestation,
        filename: target.filename,
        formattedTargetAmount,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = target.filename.toLowerCase().endsWith('.pdf')
        ? target.filename
        : `${target.filename}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl overflow-hidden border-[#27272A] bg-[#292524] p-0 text-white dark:border-stone-700 dark:bg-[#1C1917] [&>button:last-child]:hidden">
        <DialogTitle className="sr-only">{t('dashboards.attestationModalTitle')}</DialogTitle>
        <DialogDescription className="sr-only">
          {attestation.formalRef} · {target.filename}
        </DialogDescription>

        {/* Realistic PDF Viewer Top Toolbar */}
        <div
          dir="ltr"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-700 bg-[#1C1917] px-4 py-3 text-xs text-stone-200"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="truncate font-mono font-medium text-white">
              {target.filename}
            </span>
            <span className="hidden text-stone-400 sm:inline">·</span>
            <span className="hidden font-mono text-stone-400 sm:inline">Page 1 / 1</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="h-8 bg-[#176B45] text-white hover:bg-[#125637]"
              disabled={downloading}
              data-testid="download-attestation-pdf"
              onClick={handleDownloadPdf}
            >
              <Download className="h-3.5 w-3.5" />
              {t('dashboards.attestationDownloadPdfBtn')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 border-stone-600 bg-stone-800 text-stone-100 hover:bg-stone-700 hover:text-white"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" />
              {t('dashboards.attestationPrintBtn')}
            </Button>
            <button
              type="button"
              aria-label={t('nav.closeMenu')}
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-300 hover:bg-stone-700 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Simulation Notice Bar */}
        <div
          role="status"
          data-testid="attestation-simulation-notice"
          className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-950/60 px-4 py-2 text-[11px] font-medium text-amber-100"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>
            {t('dashboards.attestationSimulationNotice')}
            {target.fallbackFromMissingFile ? ` — ${t('dashboards.attestationFallbackNote')}` : ''}
          </span>
        </div>

        {/* Scrollable PDF Viewport Canvas */}
        <div className="max-h-[76vh] overflow-y-auto bg-[#3F3A36] p-4 sm:p-7">
          {/* Authentic A4 Paper Document Sheet */}
          <article
            data-testid="attestation-document-sheet"
            className="mx-auto max-w-[740px] bg-white p-4 text-[#202A25] shadow-2xl sm:p-6"
          >
            {/* Outer & Inner Institutional Double Frame */}
            <div className="border-2 border-[#176B45] p-1">
              <div className="border border-[#C7BFA9] px-5 py-6 sm:px-8 sm:py-8">
                {/* Bilingual Institutional Letterhead */}
                <header className="grid grid-cols-1 items-center gap-4 border-b-2 border-[#176B45] pb-4 sm:grid-cols-12">
                  <div dir="ltr" className="text-start sm:col-span-5">
                    <p className="font-display text-xs font-bold tracking-wider text-[#176B45]">
                      PLATEFORME HUMANITAIRE SADAQATI
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#44403C]">
                      Comité Indépendant de Vérification
                    </p>
                    <p className="text-[11px] text-[#78716C]">Alger · Algérie</p>
                  </div>

                  <div className="flex justify-center sm:col-span-2">
                    <img
                      src="/assets/aistudio/Logo_caritatif_islamique___________9072494c.png"
                      alt="صدقتي"
                      className="h-12 w-12 object-contain"
                    />
                  </div>

                  <div dir="rtl" className="text-start sm:col-span-5 sm:text-end">
                    <p className="text-sm font-bold text-[#176B45]">منصة صدقتي للعمل الإنساني</p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#44403C]">
                      اللجنة المستقلة للتحقق والحوكمة
                    </p>
                    <p className="text-[11px] text-[#78716C]">الجزائر العاصمة · الجزائر</p>
                  </div>
                </header>

                {/* Reference & Date Line */}
                <div
                  dir="ltr"
                  className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#292524]"
                >
                  <p className="font-mono font-semibold">
                    Réf. : <span className="text-[#176B45]">{attestation.formalRef}</span>
                  </p>
                  <p className="tabular-nums">Alger, le {attestation.issuedDate}</p>
                </div>

                {/* Centered Official Title */}
                <div className="mt-6 text-center">
                  <h2
                    dir="ltr"
                    className="font-display text-2xl font-bold tracking-wide text-[#176B45] sm:text-[28px]"
                  >
                    {attestation.certificateTitle}
                  </h2>
                  <p dir="rtl" className="mt-1 text-base font-bold text-[#202A25]">
                    {attestation.arabicTitle}
                  </p>
                  <div className="mx-auto mt-3 h-[2px] w-40 bg-[#C7BFA9]" />
                  <p className="mt-3 text-xs font-semibold text-[#176B45]">
                    {attestation.documentKindTitle}
                  </p>
                </div>

                {/* Formal Attestation Statement */}
                <p className="mt-5 text-sm leading-relaxed text-[#292524]">
                  {attestation.statement}
                </p>

                {/* Structured Administrative Summary Box */}
                <dl className="mt-5 divide-y divide-[#E7E2D8] border border-[#D6CEBE] bg-[#FCFBF8] text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                    <dt className="text-[#526058]">{t('dashboards.attestationCaseCode')}</dt>
                    <dd className="font-mono font-bold text-[#176B45]">{attestation.caseCode}</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                    <dt className="text-[#526058]">{t('dashboards.attestationFile')}</dt>
                    <dd className="font-mono text-[#202A25]">{target.filename}</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                    <dt className="text-[#526058]">{t('dashboards.attestationWilaya')}</dt>
                    <dd className="font-medium text-[#202A25]">
                      {attestation.wilaya} · {attestation.country}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                    <dt className="text-[#526058]">{t('dashboards.attestationOrganizer')}</dt>
                    <dd className="font-medium text-[#202A25]">{attestation.organizerName}</dd>
                  </div>
                  {formattedTargetAmount && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                      <dt className="text-[#526058]">{t('dashboards.attestationTargetGoal')}</dt>
                      <dd className="font-bold tabular-nums text-[#176B45]">
                        {formattedTargetAmount}
                      </dd>
                    </div>
                  )}
                  {attestation.integrityScore !== null && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                      <dt className="text-[#526058]">
                        {t('dashboards.attestationIntegrityScore')}
                      </dt>
                      <dd className="font-mono font-bold tabular-nums text-[#176B45]">
                        {attestation.integrityScore}/100
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Verification Checklist */}
                <div className="mt-5">
                  <p className="text-xs font-bold text-[#202A25]">
                    {t('dashboards.attestationChecklistTitle')}
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#292524]">
                    {attestation.checklist.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#176B45]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {attestation.verificationNotes && (
                  <p className="mt-4 border-t border-dashed border-[#D6CEBE] pt-3 text-xs text-[#44403C]">
                    <span className="font-semibold text-[#202A25]">
                      {t('dashboards.attestationVerificationNotes')} :{' '}
                    </span>
                    {attestation.verificationNotes}
                  </p>
                )}

                <p className="mt-4 text-xs italic leading-relaxed text-[#44403C]">
                  {attestation.closingClause}
                </p>

                {/* Bottom Official Seal, Signature & Digital Verification Matrix */}
                <footer
                  dir="ltr"
                  className="mt-7 flex flex-col justify-between gap-6 border-t border-[#D6CEBE] pt-5 sm:flex-row sm:items-end"
                >
                  {/* Digital Verification QR-Style Block */}
                  <div className="flex items-center gap-3">
                    <svg
                      viewBox="0 0 90 90"
                      className="h-16 w-16 shrink-0 border border-[#D6CEBE] bg-white p-1"
                      aria-hidden="true"
                    >
                      {qrCells.map((filled, idx) =>
                        filled ? (
                          <rect
                            key={idx}
                            x={(idx % 9) * 10}
                            y={Math.floor(idx / 9) * 10}
                            width="9"
                            height="9"
                            fill="#202A25"
                          />
                        ) : null
                      )}
                    </svg>
                    <div className="font-mono text-[10px] leading-snug text-[#526058]">
                      <p className="font-bold text-[#202A25]">{attestation.referenceCode}</p>
                      <p>HASH: {attestation.verificationFingerprint}</p>
                      <p className="text-amber-800">SPECIMEN · MODE SIMULATION</p>
                    </div>
                  </div>

                  {/* Signature & Circular Cachet Stamp */}
                  <div className="relative flex items-center gap-5 self-end">
                    <div className="text-center">
                      <p className="text-[11px] font-semibold text-[#202A25]">
                        Pour le Comité de Vérification
                      </p>
                      <p className="text-[10px] text-[#78716C]">Direction de la Conformité</p>
                      {/* Handwritten-style SVG Signature */}
                      <svg
                        viewBox="0 0 180 48"
                        className="mx-auto mt-1 h-10 w-36 text-[#1E3A8A]"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M12 34 C 24 10, 36 38, 48 22 C 56 12, 62 34, 76 24 C 92 14, 98 30, 118 20 C 132 14, 146 28, 168 18"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                        />
                        <path
                          d="M28 38 Q 88 33 152 36"
                          stroke="currentColor"
                          strokeWidth="1.2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>

                    {/* Circular Institutional Cachet Stamp */}
                    <svg
                      viewBox="0 0 120 120"
                      className="h-24 w-24 shrink-0 -rotate-6 text-[#176B45]"
                      aria-label="Cachet de vérification simulé"
                    >
                      <circle
                        cx="60"
                        cy="60"
                        r="54"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r="44"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1"
                        strokeDasharray="3 2"
                      />
                      <text
                        x="60"
                        y="33"
                        textAnchor="middle"
                        fill="currentColor"
                        fontSize="7.5"
                        fontWeight="700"
                        letterSpacing="0.8"
                      >
                        COMITÉ SADAQATI
                      </text>
                      <rect
                        x="22"
                        y="48"
                        width="76"
                        height="22"
                        rx="2"
                        fill="#E8F5ED"
                        stroke="currentColor"
                        strokeWidth="1.4"
                      />
                      <text
                        x="60"
                        y="63"
                        textAnchor="middle"
                        fill="currentColor"
                        fontSize="10.5"
                        fontWeight="800"
                        fontFamily="monospace"
                      >
                        VÉRIFIÉ
                      </text>
                      <text
                        x="60"
                        y="84"
                        textAnchor="middle"
                        fill="currentColor"
                        fontSize="6.5"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        SPECIMEN SIMULÉ
                      </text>
                      <text
                        x="60"
                        y="95"
                        textAnchor="middle"
                        fill="currentColor"
                        fontSize="6.5"
                        fontFamily="monospace"
                      >
                        {attestation.issuedDate}
                      </text>
                    </svg>
                  </div>
                </footer>
              </div>
            </div>
          </article>
        </div>
      </DialogContent>
    </Dialog>
  );
}
