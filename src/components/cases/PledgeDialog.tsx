import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Printer, ShieldCheck } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select } from '../ui/select';
import { Textarea } from '../ui/textarea';
import { SimulatedCibCheckout } from './SimulatedCibCheckout';
import { useI18n } from '../../i18n/I18nContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchWithTimeout, parseJsonSafely } from '../../lib/auth-client';
import { DEMO_PAYMENT_NOTICE, FICTIONAL_CIB_TEST_PROFILES } from '../../lib/demo-cib';
import { isStaffRole } from '../../lib/admin-rbac';
import { formatDzd } from '../../lib/utils';
import type {
  DonationPledgeRecord,
  PaymentGatewayStatus,
  PaymentMethod,
  PledgeKind,
  PublicBeneficiaryCase,
} from '../../types/database';

interface PledgeDialogProps {
  selectedCase: PublicBeneficiaryCase | null;
  onClose: () => void;
  onPledgeSuccess: (updatedCase: PublicBeneficiaryCase) => void;
}

const PRESET_AMOUNTS = [1000, 2500, 5000, 15000];

export function PledgeDialog({ selectedCase, onClose, onPledgeSuccess }: PledgeDialogProps) {
  const { t, locale } = useI18n();
  const { user, token, startPreviewSession } = useAuth();
  const [amountDzd, setAmountDzd] = useState('5000');
  const [pledgeKind, setPledgeKind] = useState<PledgeKind>('zakat');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cib');
  const [demoProfileId, setDemoProfileId] = useState<string>(FICTIONAL_CIB_TEST_PROFILES[0].id);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [message, setMessage] = useState('');
  const [gateways, setGateways] = useState<PaymentGatewayStatus[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DonationPledgeRecord | null>(null);
  const [providerMessage, setProviderMessage] = useState<string | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedCase) return;
    setPledgeKind(selectedCase.donationType === 'sadaqah' ? 'sadaqah' : 'zakat');
    fetch('/api/payment-gateways')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.gateways) setGateways(data.gateways);
      })
      .catch(() => {});
  }, [selectedCase]);

  const handleClose = () => {
    setError(null);
    setReceipt(null);
    setProviderMessage(null);
    setDemoNotice(null);
    setMessage('');
    onClose();
  };

  const selectedGateway = gateways.find((g) => g.method === paymentMethod);
  const isDemoGateway =
    selectedGateway?.mode === 'demo_mode' ||
    (!selectedGateway && paymentMethod === 'cib');
  const requiresMerchantConfig =
    paymentMethod !== 'pledge_intent' && selectedGateway?.mode === 'configuration_required';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCase || !user) return;

    const numericAmount = Number(amountDzd);
    if (!Number.isFinite(numericAmount) || numericAmount < 500 || numericAmount > 10000000) {
      setError('Enter an amount between 500 and 10,000,000 DZD.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetchWithTimeout('/api/pledges', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          caseId: selectedCase.id,
          amountDzd: numericAmount,
          pledgeKind,
          paymentMethod,
          demoProfileId: paymentMethod === 'cib' ? demoProfileId : undefined,
          isAnonymous,
          message: message.trim() || null,
        }),
      });
      const parsed = await parseJsonSafely<{
        pledge?: DonationPledgeRecord;
        updatedCase?: PublicBeneficiaryCase;
        paymentIntent?: { providerMessage?: string; demoNotice?: string };
        error?: string;
      }>(res);
      const data = parsed.data;
      if (!res.ok || !data?.pledge || !data?.updatedCase) {
        setError(data?.error || parsed.nonJsonError || 'Unable to record contribution.');
        return;
      }
      setReceipt(data.pledge);
      setProviderMessage(data.paymentIntent?.providerMessage || null);
      setDemoNotice(data.paymentIntent?.demoNotice || null);
      onPledgeSuccess(data.updatedCase);
    } catch {
      setError('Network error while recording contribution.');
    } finally {
      setSubmitting(false);
    }
  };

  const canDonate =
    user && (user.role === 'donor' || user.role === 'organizer' || isStaffRole(user.role));

  return (
    <Dialog open={Boolean(selectedCase)} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        {selectedCase && (
          <>
            <DialogHeader>
              <div className="text-xs font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                {selectedCase.publicCode} · {selectedCase.wilaya}
              </div>
              <DialogTitle>{t('discover.pledgeModalTitle')}</DialogTitle>
              <DialogDescription>{selectedCase.title[locale]}</DialogDescription>
            </DialogHeader>

            {receipt ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-[#065F46]/30 bg-[#ECFDF5] p-4 dark:border-emerald-800 dark:bg-emerald-950/50">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#065F46] dark:text-emerald-300">
                    <CheckCircle2 className="h-5 w-5" />
                    {t('discover.pledgeRecorded')}
                  </div>
                  {providerMessage && (
                    <p className="mt-1.5 text-xs leading-relaxed text-[#047857] dark:text-emerald-200/90">
                      {providerMessage}
                    </p>
                  )}
                </div>

                {(receipt.isDemo || receipt.paymentMode === 'demo' || demoNotice) && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg border border-amber-400/70 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                    <span dir="ltr">{demoNotice || DEMO_PAYMENT_NOTICE}</span>
                  </div>
                )}

                {/* Printable Receipt Card */}
                <div className="rounded-xl border border-[#E2DDD3] bg-[#F7F4EE] p-5 text-sm dark:border-stone-700 dark:bg-stone-900">
                  <div className="flex items-center justify-between border-b border-[#D6CFC3] pb-3 dark:border-stone-700">
                    <span className="font-display font-semibold text-[#1C1917] dark:text-stone-100">
                      {t('discover.receiptTitle')}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#065F46] dark:text-emerald-400">
                      {receipt.receiptNumber}
                    </span>
                  </div>

                  <dl className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-[#57534E] dark:text-stone-400">
                        {t('discover.receiptCase')}
                      </dt>
                      <dd className="font-mono font-medium text-[#1C1917] dark:text-stone-100">
                        {receipt.caseCode}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#57534E] dark:text-stone-400">
                        {t('discover.receiptAmount')}
                      </dt>
                      <dd className="font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                        {formatDzd(receipt.amountDzd, locale)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#57534E] dark:text-stone-400">
                        {t('discover.receiptMethod')}
                      </dt>
                      <dd className="font-medium text-[#1C1917] dark:text-stone-100">
                        {t(`discover.paymentMethods.${receipt.paymentMethod}`)}
                      </dd>
                    </div>
                    {receipt.gatewayReference && (
                      <div className="flex justify-between">
                        <dt className="text-[#57534E] dark:text-stone-400">
                          {t('discover.receiptGatewayRef')}
                        </dt>
                        <dd className="font-mono text-[#1C1917] dark:text-stone-100" dir="ltr">
                          {receipt.gatewayReference}
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <dt className="text-[#57534E] dark:text-stone-400">
                        {t('discover.receiptStatus')}
                      </dt>
                      <dd className="font-medium text-[#1C1917] dark:text-stone-100">
                        {t(`statuses.${receipt.status}`)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#57534E] dark:text-stone-400">
                        {t('discover.receiptDate')}
                      </dt>
                      <dd className="font-mono text-[#1C1917] dark:text-stone-100">
                        {receipt.createdAt.slice(0, 10)}
                      </dd>
                    </div>
                  </dl>

                  <p className="mt-3 border-t border-[#D6CFC3] pt-2.5 text-xs text-[#57534E] dark:border-stone-700 dark:text-stone-400">
                    {t('discover.receiptEmailNotice')}
                  </p>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => window.print()}>
                    <Printer className="h-4 w-4" />
                    {t('discover.printReceipt')}
                  </Button>
                  <Button asChild>
                    <Link to="/dashboard/donor" onClick={handleClose}>
                      {t('footer.donorDashboard')}
                    </Link>
                  </Button>
                </div>
              </div>
            ) : !canDonate ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-lg border border-[#E2DDD3] bg-[#F7F4EE] p-3.5 text-xs leading-relaxed text-[#57534E] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                  {t('discover.pledgeModalNotice')}
                </div>
                <p className="text-sm text-[#57534E] dark:text-stone-300">
                  {t('discover.signInToPledge')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link to="/login" onClick={handleClose}>
                      {t('nav.signIn')}
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => startPreviewSession('donor')}
                  >
                    {t('auth.quickPreviewDonor')}
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <div className="space-y-2">
                  <Label>{t('discover.quickAmounts')}</Label>
                  <div className="grid grid-cols-4 gap-2">
                    {PRESET_AMOUNTS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmountDzd(String(preset))}
                        className={`rounded-lg border py-2 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                          Number(amountDzd) === preset
                            ? 'border-[#065F46] bg-[#065F46] text-white'
                            : 'border-[#D6CFC3] bg-white text-[#1C1917] hover:bg-[#F7F4EE] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100'
                        }`}
                      >
                        {preset.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="pledge-amount">{t('discover.pledgeAmount')}</Label>
                    <Input
                      id="pledge-amount"
                      type="number"
                      min={500}
                      max={10000000}
                      value={amountDzd}
                      onChange={(e) => setAmountDzd(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="pledge-kind">{t('discover.pledgeKind')}</Label>
                    <Select
                      id="pledge-kind"
                      value={pledgeKind}
                      onChange={(e) => setPledgeKind(e.target.value as PledgeKind)}
                    >
                      <option value="zakat">{t('discover.zakat')}</option>
                      <option value="sadaqah">{t('discover.sadaqah')}</option>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pledge-payment">{t('discover.paymentMethodLabel')}</Label>
                  <Select
                    id="pledge-payment"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  >
                    <option value="cib">{t('discover.paymentMethods.cib')}</option>
                    <option value="pledge_intent">{t('discover.paymentMethods.pledge_intent')}</option>
                    <option value="edahabia">{t('discover.paymentMethods.edahabia')}</option>
                    <option value="international_card">
                      {t('discover.paymentMethods.international_card')}
                    </option>
                  </Select>

                  {requiresMerchantConfig && (
                    <p className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      {t('discover.gatewayConfigNotice')}
                    </p>
                  )}
                </div>

                {paymentMethod === 'cib' && isDemoGateway && (
                  <SimulatedCibCheckout
                    amountDzd={Number(amountDzd)}
                    caseCode={selectedCase.publicCode}
                    selectedProfileId={demoProfileId}
                    onSelectProfile={setDemoProfileId}
                  />
                )}

                {paymentMethod !== 'cib' && isDemoGateway && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg border border-amber-400/70 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                    <span dir="ltr">{selectedGateway?.demoNotice || DEMO_PAYMENT_NOTICE}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="pledge-message">{t('discover.optionalMessage')}</Label>
                  <Textarea
                    id="pledge-message"
                    rows={2}
                    placeholder={t('discover.optionalMessagePlaceholder')}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-lg border border-[#E2DDD3] bg-[#F7F4EE] p-3 text-xs cursor-pointer dark:border-stone-700 dark:bg-stone-800/70">
                  <input
                    type="checkbox"
                    checked={isAnonymous}
                    onChange={(e) => setIsAnonymous(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#D6CFC3] text-[#065F46] focus:ring-[#065F46]"
                  />
                  <div>
                    <span className="font-semibold text-[#1C1917] dark:text-stone-100">
                      {t('discover.anonymousLabel')}
                    </span>
                    <p className="mt-0.5 text-[#57534E] dark:text-stone-400">
                      {t('discover.anonymousHint')}
                    </p>
                  </div>
                </label>

                <div className="flex items-center gap-2 text-xs text-[#57534E] dark:text-stone-400">
                  <ShieldCheck className="h-4 w-4 text-[#065F46] dark:text-emerald-400 shrink-0" />
                  <span>{t('discover.pledgeModalNotice')}</span>
                </div>

                {error && <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">{error}</p>}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={handleClose}>
                    {t('nav.closeMenu')}
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    {paymentMethod === 'cib' && isDemoGateway
                      ? t('discover.confirmSimulatedCib')
                      : t('discover.confirmPledge')}
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
