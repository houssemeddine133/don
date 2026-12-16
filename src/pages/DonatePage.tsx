import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Printer,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { Textarea } from '../components/ui/textarea';
import { SimulatedCibCheckout } from '../components/cases/SimulatedCibCheckout';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { fetchWithTimeout, parseJsonSafely } from '../lib/auth-client';
import { fetchCampaignDetailSafe } from '../lib/campaign-client';
import { DEMO_PAYMENT_NOTICE, FICTIONAL_CIB_TEST_PROFILES } from '../lib/demo-cib';
import { isStaffRole } from '../lib/admin-rbac';
import { formatDzd } from '../lib/utils';
import type {
  DonationPledgeRecord,
  PaymentGatewayStatus,
  PaymentMethod,
  PledgeKind,
  PublicBeneficiaryCase,
} from '../types/database';

const PRESET_AMOUNTS = [1000, 2500, 5000, 15000, 30000];

export function DonatePage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { user, token, startPreviewSession } = useAuth();
  const { client: supabaseClient } = useSupabase();

  const [campaign, setCampaign] = useState<PublicBeneficiaryCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [inactiveStatus, setInactiveStatus] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [gateways, setGateways] = useState<PaymentGatewayStatus[]>([]);

  const [amountDzd, setAmountDzd] = useState('5000');
  const [pledgeKind, setPledgeKind] = useState<PledgeKind>('zakat');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cib');
  const [demoProfileId, setDemoProfileId] = useState<string>(FICTIONAL_CIB_TEST_PROFILES[0].id);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [message, setMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DonationPledgeRecord | null>(null);
  const [providerMessage, setProviderMessage] = useState<string | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setNotFound(false);
    setInactiveStatus(null);
    setLoadError(null);
    setImgError(false);
    setError(null);
    setReceipt(null);
    setProviderMessage(null);
    setDemoNotice(null);

    fetchCampaignDetailSafe(id, { token, supabaseClient })
      .then((outcome) => {
        if (!active) return;
        if (outcome.kind === 'ok') {
          setCampaign(outcome.campaign);
          setPledgeKind(outcome.campaign.donationType === 'sadaqah' ? 'sadaqah' : 'zakat');
          if (outcome.isInactiveForDonation) {
            setInactiveStatus(outcome.campaign.status);
          }
        } else if (outcome.kind === 'inactive') {
          setCampaign(null);
          setInactiveStatus(outcome.status);
        } else if (outcome.kind === 'not_found') {
          setCampaign(null);
          setNotFound(true);
        } else {
          setCampaign(null);
          setLoadError(outcome.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    fetch('/api/payment-gateways', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.gateways) setGateways(data.gateways);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [id, token, supabaseClient, reloadNonce]);

  const selectedGateway = gateways.find((g) => g.method === paymentMethod);
  const isDemoGateway =
    selectedGateway?.mode === 'demo_mode' ||
    (!selectedGateway && paymentMethod === 'cib');
  const requiresMerchantConfig =
    paymentMethod !== 'pledge_intent' && selectedGateway?.mode === 'configuration_required';

  const canDonate =
    user && (user.role === 'donor' || user.role === 'organizer' || isStaffRole(user.role));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!campaign || !user || inactiveStatus) return;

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
          caseId: campaign.id,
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
      if (!res.ok || !data?.pledge) {
        setError(data?.error || parsed.nonJsonError || 'Unable to record contribution.');
        return;
      }
      setReceipt(data.pledge);
      setProviderMessage(data.paymentIntent?.providerMessage || null);
      setDemoNotice(data.paymentIntent?.demoNotice || null);
      if (data.updatedCase) {
        setCampaign(data.updatedCase);
      }
    } catch {
      setError('Network error while recording donation.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-sm text-[#526058] dark:text-[#B4C4BA]">
        {t('campaignDetail.loading')}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="mx-auto max-w-lg rounded-2xl border border-amber-300 bg-amber-50/70 p-8 dark:border-amber-800 dark:bg-amber-950/30">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-700 dark:text-amber-300" />
          <h1 className="mt-4 font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3]">
            {t('campaignDetail.loadErrorTitle')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
            {loadError || t('campaignDetail.loadErrorBody')}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button type="button" onClick={() => setReloadNonce((n) => n + 1)}>
              <RefreshCw className="h-4 w-4" />
              {t('campaignDetail.retryBtn')}
            </Button>
            <Button asChild variant="outline">
              <Link to="/discover">{t('campaignDetail.backToDiscover')}</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (inactiveStatus && !campaign) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#DCE5DF] bg-white p-8 shadow-sm dark:border-[#25382F] dark:bg-[#131E19]">
          <AlertCircle className="mx-auto h-10 w-10 text-[#8A5E0B] dark:text-[#D9A441]" />
          <h1 className="mt-4 font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3]">
            {t('campaignDetail.inactiveTitle')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
            {t('campaignDetail.inactiveBody')}
          </p>
          <p className="mt-3 font-mono text-xs font-semibold text-[#176B45] dark:text-[#48B884]">
            {t(`statuses.${inactiveStatus}`) || inactiveStatus}
          </p>
          <Button asChild className="mt-6">
            <Link to="/discover">{t('campaignDetail.backToDiscover')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (notFound || !campaign) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#DCE5DF] bg-white p-8 shadow-sm dark:border-[#25382F] dark:bg-[#131E19]">
          <h1 className="font-display text-2xl font-semibold text-[#202A25] dark:text-[#F2F6F3]">
            {t('campaignDetail.notFoundTitle')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
            {t('campaignDetail.notFoundBody')}
          </p>
          <Button asChild className="mt-6">
            <Link to="/discover">{t('campaignDetail.backToDiscover')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const progress = Math.min(
    100,
    Math.round((campaign.pledgedAmountDzd / Math.max(1, campaign.targetAmountDzd)) * 100)
  );
  const remainingDzd = Math.max(0, campaign.targetAmountDzd - campaign.pledgedAmountDzd);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <Link
        to={`/campaigns/${campaign.id}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#176B45] hover:underline dark:text-[#48B884]"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {t('donatePage.backToCampaign')}
      </Link>

      <div className="mt-5 max-w-2xl">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884] sm:text-4xl">
          {t('donatePage.title')}
        </h1>
        <p className="mt-2 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
          {t('donatePage.subtitle')}
        </p>
      </div>

      {/* Explicit University Demo Mode Banner */}
      <div
        role="status"
        className="mt-6 flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
      >
        <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <span>{t('donatePage.demoBanner')}</span>
      </div>

      {inactiveStatus && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-[#991B1B] dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {t('campaignDetail.inactiveTitle')}: {t('campaignDetail.inactiveBody')} (
            {t(`statuses.${inactiveStatus}`) || inactiveStatus})
          </span>
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Donation Form / Receipt */}
        <div className="lg:col-span-7">
          {receipt ? (
            <Card className="border-[#DCE5DF] dark:border-[#25382F]">
              <CardContent className="space-y-5 pt-6">
                {receipt.status === 'pending_gateway' ? (
                  <div className="rounded-xl border border-amber-400/70 bg-amber-50 p-4 dark:border-amber-700/70 dark:bg-amber-950/40">
                    <div className="flex items-center gap-2 text-base font-semibold text-amber-950 dark:text-amber-200">
                      <Clock className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
                      {t('discover.pledgePendingGatewayTitle')}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-amber-900 dark:text-amber-100/90">
                      {providerMessage || t('discover.pledgePendingGatewayBody')}
                    </p>
                  </div>
                ) : receipt.isDemo || receipt.paymentMode === 'demo' || demoNotice ? (
                  <div className="rounded-xl border border-amber-400/70 bg-amber-50 p-4 dark:border-amber-700/70 dark:bg-amber-950/40">
                    <div className="flex items-center gap-2 text-base font-semibold text-amber-950 dark:text-amber-200">
                      <AlertCircle className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
                      {t('discover.demoReceiptNoticeTitle')}
                    </div>
                    <p className="mt-1.5 text-xs font-semibold leading-relaxed text-amber-900 dark:text-amber-100" dir="ltr">
                      {demoNotice || DEMO_PAYMENT_NOTICE}
                    </p>
                    {providerMessage && (
                      <p className="mt-1 text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                        {providerMessage}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#176B45]/30 bg-[#E8F5ED] p-4 dark:border-[#25382F] dark:bg-[#176B45]/20">
                    <div className="flex items-center gap-2 text-base font-semibold text-[#176B45] dark:text-[#48B884]">
                      <CheckCircle2 className="h-5 w-5" />
                      {t('discover.pledgeRecorded')}
                    </div>
                    {providerMessage && (
                      <p className="mt-1.5 text-xs leading-relaxed text-[#202A25] dark:text-[#E8F5ED]">
                        {providerMessage}
                      </p>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-5 text-sm dark:border-[#25382F] dark:bg-[#0D1411]">
                  <div className="flex items-center justify-between border-b border-[#DCE5DF] pb-3 dark:border-[#25382F]">
                    <span className="font-display font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                      {t('discover.receiptTitle')}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#176B45] dark:text-[#48B884]">
                      {receipt.receiptNumber}
                    </span>
                  </div>

                  <dl className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-[#526058] dark:text-[#B4C4BA]">{t('discover.receiptCase')}</dt>
                      <dd className="font-mono font-medium text-[#202A25] dark:text-[#F2F6F3]">
                        {receipt.caseCode}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#526058] dark:text-[#B4C4BA]">{t('discover.receiptAmount')}</dt>
                      <dd className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                        {formatDzd(receipt.amountDzd, locale)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#526058] dark:text-[#B4C4BA]">{t('discover.receiptMethod')}</dt>
                      <dd className="font-medium text-[#202A25] dark:text-[#F2F6F3]">
                        {t(`discover.paymentMethods.${receipt.paymentMethod}`)}
                      </dd>
                    </div>
                    {receipt.gatewayReference && (
                      <div className="flex justify-between">
                        <dt className="text-[#526058] dark:text-[#B4C4BA]">
                          {t('discover.receiptGatewayRef')}
                        </dt>
                        <dd className="font-mono text-[#202A25] dark:text-[#F2F6F3]" dir="ltr">
                          {receipt.gatewayReference}
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <dt className="text-[#526058] dark:text-[#B4C4BA]">{t('discover.receiptStatus')}</dt>
                      <dd className="font-medium text-[#202A25] dark:text-[#F2F6F3]">
                        {t(`statuses.${receipt.status}`)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#526058] dark:text-[#B4C4BA]">{t('discover.receiptDate')}</dt>
                      <dd className="font-mono text-[#202A25] dark:text-[#F2F6F3]">
                        {receipt.createdAt.slice(0, 10)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex flex-wrap justify-between gap-3">
                  <Button type="button" variant="outline" onClick={() => window.print()}>
                    <Printer className="h-4 w-4" />
                    {t('discover.printReceipt')}
                  </Button>
                  <Button asChild>
                    <Link to="/dashboard/donor">{t('footer.donorDashboard')}</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : inactiveStatus ? (
            <Card>
              <CardContent className="space-y-4 pt-6">
                <h2 className="text-base font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                  {t('campaignDetail.inactiveTitle')}
                </h2>
                <p className="text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('campaignDetail.inactiveBody')}
                </p>
                <Button asChild>
                  <Link to="/discover">{t('campaignDetail.backToDiscover')}</Link>
                </Button>
              </CardContent>
            </Card>
          ) : !canDonate ? (
            <Card>
              <CardContent className="space-y-4 pt-6">
                <p className="text-sm leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                  {t('discover.signInToPledge')}
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button asChild>
                    <Link to="/login">{t('nav.signIn')}</Link>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => startPreviewSession('donor')}
                  >
                    {t('auth.quickPreviewDonor')}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="pt-6">
                <form onSubmit={handleSubmit} className="space-y-6">
                  {/* Step 1: Amount & Contribution Kind */}
                  <div className="space-y-3">
                    <h2 className="text-sm font-semibold text-[#176B45] dark:text-[#48B884]">
                      {t('donatePage.stepAmount')}
                    </h2>

                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {PRESET_AMOUNTS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAmountDzd(String(preset))}
                          className={`rounded-lg border py-2.5 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                            Number(amountDzd) === preset
                              ? 'border-[#176B45] bg-[#176B45] text-white'
                              : 'border-[#DCE5DF] bg-[#F8FAF9] text-[#202A25] hover:bg-[#E8F5ED] dark:border-[#25382F] dark:bg-[#0D1411] dark:text-[#F2F6F3]'
                          }`}
                        >
                          {preset.toLocaleString()}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="donate-amount">{t('discover.pledgeAmount')}</Label>
                        <Input
                          id="donate-amount"
                          type="number"
                          min={500}
                          max={10000000}
                          value={amountDzd}
                          onChange={(e) => setAmountDzd(e.target.value)}
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="donate-kind">{t('discover.pledgeKind')}</Label>
                        <Select
                          id="donate-kind"
                          value={pledgeKind}
                          onChange={(e) => setPledgeKind(e.target.value as PledgeKind)}
                        >
                          <option value="zakat">{t('discover.zakat')}</option>
                          <option value="sadaqah">{t('discover.sadaqah')}</option>
                        </Select>
                      </div>
                    </div>
                  </div>

                  {/* Step 2: Payment Method */}
                  <div className="space-y-3 border-t border-[#DCE5DF] pt-5 dark:border-[#25382F]">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-[#176B45] dark:text-[#48B884]">
                      <CreditCard className="h-4 w-4" />
                      {t('donatePage.stepMethod')}
                    </h2>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {(['cib', 'edahabia', 'international_card', 'pledge_intent'] as PaymentMethod[]).map(
                        (method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`flex items-center justify-between rounded-lg border px-3.5 py-3 text-start text-xs font-semibold transition-colors cursor-pointer ${
                              paymentMethod === method
                                ? 'border-[#176B45] bg-[#E8F5ED] text-[#176B45] dark:border-[#228B5B] dark:bg-[#176B45]/25 dark:text-[#48B884]'
                                : 'border-[#DCE5DF] bg-white text-[#202A25] hover:bg-[#EFF4F1] dark:border-[#25382F] dark:bg-[#0D1411] dark:text-[#F2F6F3]'
                            }`}
                          >
                            <span>{t(`discover.paymentMethods.${method}`)}</span>
                          </button>
                        )
                      )}
                    </div>

                    {requiresMerchantConfig && (
                      <p className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        {t('discover.gatewayConfigNotice')}
                      </p>
                    )}

                    {paymentMethod === 'cib' && isDemoGateway && (
                      <SimulatedCibCheckout
                        amountDzd={Number(amountDzd)}
                        caseCode={campaign.publicCode}
                        selectedProfileId={demoProfileId}
                        onSelectProfile={setDemoProfileId}
                      />
                    )}

                    {paymentMethod !== 'cib' && isDemoGateway && (
                      <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-amber-400/70 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-100"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                        <span dir="ltr">{selectedGateway?.demoNotice || DEMO_PAYMENT_NOTICE}</span>
                      </div>
                    )}
                  </div>

                  {/* Step 3: Anonymity & Message */}
                  <div className="space-y-4 border-t border-[#DCE5DF] pt-5 dark:border-[#25382F]">
                    <h2 className="text-sm font-semibold text-[#176B45] dark:text-[#48B884]">
                      {t('donatePage.stepOptions')}
                    </h2>

                    <label className="flex items-start gap-2.5 rounded-lg border border-[#DCE5DF] bg-[#F8FAF9] p-3.5 text-xs cursor-pointer dark:border-[#25382F] dark:bg-[#0D1411]">
                      <input
                        type="checkbox"
                        checked={isAnonymous}
                        onChange={(e) => setIsAnonymous(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-[#DCE5DF] text-[#176B45] focus:ring-[#176B45]"
                      />
                      <div>
                        <span className="font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                          {t('discover.anonymousLabel')}
                        </span>
                        <p className="mt-0.5 text-[#526058] dark:text-[#B4C4BA]">
                          {t('discover.anonymousHint')}
                        </p>
                      </div>
                    </label>

                    <div className="space-y-1.5">
                      <Label htmlFor="donate-message">{t('discover.optionalMessage')}</Label>
                      <Textarea
                        id="donate-message"
                        rows={2}
                        placeholder={t('discover.optionalMessagePlaceholder')}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                      />
                    </div>
                  </div>

                  {error && (
                    <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">{error}</p>
                  )}

                  <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                    {paymentMethod === 'cib' && isDemoGateway
                      ? t('discover.confirmSimulatedCib')
                      : t('discover.confirmPledge')}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: Campaign Summary Sidebar */}
        <div className="lg:col-span-5">
          <Card className="sticky top-24 overflow-hidden">
            {!imgError ? (
              <img
                src={campaign.imageUrl}
                alt={campaign.title[locale]}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="aspect-[4/3] w-full object-cover"
              />
            ) : (
              <div className="flex aspect-[4/3] w-full flex-col items-center justify-center bg-[#E8F5ED] p-6 text-center dark:bg-[#192821]">
                <ShieldCheck className="h-9 w-9 text-[#176B45] dark:text-[#48B884]" />
                <span className="mt-2 font-mono text-xs text-[#526058] dark:text-[#B4C4BA]">
                  {campaign.publicCode}
                </span>
              </div>
            )}
            <p className="border-b border-[#DCE5DF] bg-[#F8FAF9] px-4 py-2 text-[11px] leading-snug text-[#526058] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#B4C4BA]">
              {t('featured.illustrativeImageNote')}
            </p>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between text-xs text-[#526058] dark:text-[#B4C4BA]">
                <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                  {campaign.publicCode}
                </span>
                <span>{t(`categories.${campaign.category}`)}</span>
              </div>
              <CardTitle className="mt-1 text-lg">{campaign.title[locale]}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="line-clamp-3 text-xs leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
                {campaign.summary[locale]}
              </p>

              <div className="space-y-2 rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-4 dark:border-[#25382F] dark:bg-[#0D1411]">
                <div className="flex justify-between text-xs tabular-nums">
                  <span className="font-semibold text-[#176B45] dark:text-[#48B884]">
                    {formatDzd(campaign.pledgedAmountDzd, locale)}
                  </span>
                  <span className="text-[#526058] dark:text-[#B4C4BA]">
                    {t('featured.pledgedOf')} {formatDzd(campaign.targetAmountDzd, locale)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCE5DF] dark:bg-[#25382F]">
                  <div
                    className="h-full rounded-full bg-[#176B45] dark:bg-[#228B5B]"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="flex items-center justify-between pt-1 text-xs text-[#526058] dark:text-[#B4C4BA] tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-[#176B45] dark:text-[#48B884]" />
                    {campaign.donorsCount} {t('featured.donorsCount')}
                  </span>
                  <span>
                    {t('donatePage.remainingNeeded')}:{' '}
                    <strong className="text-[#202A25] dark:text-[#F2F6F3]">
                      {formatDzd(remainingDzd, locale)}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-[#C7E5D3] bg-[#E8F5ED] p-3 text-xs text-[#176B45] dark:border-[#25382F] dark:bg-[#176B45]/20 dark:text-[#48B884]">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{t('discover.pledgeModalNotice')}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
