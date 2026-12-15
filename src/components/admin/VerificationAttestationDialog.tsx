import { AlertCircle, CheckCircle2, FileCheck2, Printer, ShieldCheck } from 'lucide-react';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { useI18n } from '../../i18n/I18nContext';
import {
  buildSimulatedAttestation,
  type SimulatedAttestationContext,
} from '../../lib/attestation';
import { formatDzd } from '../../lib/utils';

export interface AttestationPreviewTarget extends SimulatedAttestationContext {
  fallbackFromMissingFile?: boolean;
}

interface VerificationAttestationDialogProps {
  target: AttestationPreviewTarget | null;
  onClose: () => void;
}

export function VerificationAttestationDialog({
  target,
  onClose,
}: VerificationAttestationDialogProps) {
  const { t, locale } = useI18n();

  if (!target) {
    return null;
  }

  const attestation = buildSimulatedAttestation(target, locale);

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl p-6 sm:p-8">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#065F46] dark:text-emerald-400">
            <FileCheck2 className="h-5 w-5 shrink-0" />
            <span>{t('dashboards.attestationModalTitle')}</span>
          </DialogTitle>
          <DialogDescription>
            {target.label ? `${target.label} · ` : ''}
            <span className="font-mono">{target.filename}</span>
          </DialogDescription>
        </DialogHeader>

        {/* Explicit Simulation Notice */}
        <div
          role="status"
          data-testid="attestation-simulation-notice"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-400/70 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <div className="space-y-0.5">
            <p>{t('dashboards.attestationSimulationNotice')}</p>
            {target.fallbackFromMissingFile && (
              <p className="font-normal text-amber-900/90 dark:text-amber-200/90">
                {t('dashboards.attestationFallbackNote')}
              </p>
            )}
          </div>
        </div>

        {/* Archival Institutional Document Sheet */}
        <div
          data-testid="attestation-document-sheet"
          className="mt-3 rounded-xl border border-[#D6CEBE] bg-[#FBF9F5] p-4 text-[#1C1917] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 sm:p-5"
        >
          <div className="rounded-lg border border-[#065F46]/25 p-4 sm:p-5 dark:border-emerald-800/60">
            {/* Document Header */}
            <div className="flex flex-col justify-between gap-4 border-b border-[#D6CEBE] pb-4 dark:border-stone-700 sm:flex-row sm:items-start">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-[#57534E] dark:text-stone-400">
                  صدقتي · SADAQATI · {attestation.referenceCode}
                </p>
                <h2
                  dir="ltr"
                  className="mt-1 font-display text-2xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400"
                >
                  {attestation.certificateTitle}
                </h2>
                <p className="mt-0.5 text-xs text-[#57534E] dark:text-stone-400">
                  {attestation.localizedSubtitle}
                </p>
              </div>

              <div className="flex items-center gap-2 self-start rounded-lg border border-[#065F46]/25 bg-white px-3 py-2 text-xs font-semibold text-[#065F46] dark:border-emerald-800 dark:bg-stone-950 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span className="font-mono tabular-nums">#{attestation.attestationNumber}</span>
              </div>
            </div>

            {/* Attestation Kind & Statement */}
            <div className="mt-4 space-y-2">
              <h3 className="text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                {attestation.documentKindTitle}
              </h3>
              <p className="text-sm leading-relaxed text-[#44403C] dark:text-stone-300">
                {attestation.statement}
              </p>
            </div>

            {/* Accession Metadata Definition Grid */}
            <dl className="mt-4 divide-y divide-[#E7E2D8] border-y border-[#E7E2D8] text-xs dark:divide-stone-800 dark:border-stone-800">
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-[#57534E] dark:text-stone-400">
                  {t('dashboards.attestationReference')}
                </dt>
                <dd className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                  {attestation.referenceCode}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-[#57534E] dark:text-stone-400">
                  {t('dashboards.attestationFile')}
                </dt>
                <dd className="font-mono text-[#1C1917] dark:text-stone-200">{target.filename}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-[#57534E] dark:text-stone-400">
                  {t('dashboards.attestationCaseCode')}
                </dt>
                <dd className="font-mono font-semibold text-[#1C1917] dark:text-stone-200">
                  {attestation.caseCode}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-[#57534E] dark:text-stone-400">
                  {t('dashboards.attestationWilaya')}
                </dt>
                <dd className="font-medium text-[#1C1917] dark:text-stone-200">
                  {attestation.wilaya} · {attestation.country}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-[#57534E] dark:text-stone-400">
                  {t('dashboards.attestationOrganizer')}
                </dt>
                <dd className="font-medium text-[#1C1917] dark:text-stone-200">
                  {attestation.organizerName}
                </dd>
              </div>
              {attestation.targetAmountDzd !== null && (
                <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <dt className="text-[#57534E] dark:text-stone-400">
                    {t('dashboards.attestationTargetGoal')}
                  </dt>
                  <dd className="font-semibold tabular-nums text-[#065F46] dark:text-emerald-400">
                    {formatDzd(attestation.targetAmountDzd, locale)}
                  </dd>
                </div>
              )}
              {attestation.integrityScore !== null && (
                <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <dt className="text-[#57534E] dark:text-stone-400">
                    {t('dashboards.attestationIntegrityScore')}
                  </dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#065F46] dark:text-emerald-400">
                    {attestation.integrityScore}/100
                  </dd>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <dt className="text-[#57534E] dark:text-stone-400">
                  {t('dashboards.attestationIssuedDate')}
                </dt>
                <dd className="font-mono tabular-nums text-[#1C1917] dark:text-stone-200">
                  {attestation.issuedDate}
                </dd>
              </div>
            </dl>

            {/* Verification Checklist */}
            <div className="mt-4">
              <p className="text-xs font-semibold text-[#1C1917] dark:text-stone-200">
                {t('dashboards.attestationChecklistTitle')}
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-[#44403C] dark:text-stone-300">
                {attestation.checklist.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#065F46] dark:text-emerald-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {attestation.verificationNotes && (
              <div className="mt-4 rounded-lg border border-[#E7E2D8] bg-white/80 p-3 text-xs text-[#44403C] dark:border-stone-800 dark:bg-stone-950/60 dark:text-stone-300">
                <span className="font-semibold text-[#1C1917] dark:text-stone-100">
                  {t('dashboards.attestationVerificationNotes')}:{' '}
                </span>
                {attestation.verificationNotes}
              </div>
            )}

            {/* Official Simulation Sign-off */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#D6CEBE] pt-4 text-xs dark:border-stone-700">
              <div>
                <p className="font-semibold text-[#065F46] dark:text-emerald-400">
                  {t('dashboards.attestationSealAuthority')}
                </p>
                <p className="font-mono text-[11px] text-[#57534E] dark:text-stone-400">
                  {attestation.referenceCode} · {attestation.issuedDate}
                </p>
              </div>
              <div className="rounded border border-dashed border-[#065F46]/40 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#065F46] dark:border-emerald-700 dark:text-emerald-400">
                SIMULATED VERIFICATION STAMP
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            {t('dashboards.attestationPrintBtn')}
          </Button>
          <Button type="button" onClick={onClose}>
            {t('nav.closeMenu')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
