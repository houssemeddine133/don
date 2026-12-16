import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Flag,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { Textarea } from '../components/ui/textarea';
import { PledgeDialog } from '../components/cases/PledgeDialog';
import { ShareButtons } from '../components/cases/ShareButtons';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { fetchWithTimeout, parseJsonSafely } from '../lib/auth-client';
import { fetchCampaignDetailSafe, type PublicDonationEntry } from '../lib/campaign-client';
import { formatDzd } from '../lib/utils';
import type { PublicBeneficiaryCase } from '../types/database';

export function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { user, token } = useAuth();
  const { client: supabaseClient } = useSupabase();

  const [campaign, setCampaign] = useState<PublicBeneficiaryCase | null>(null);
  const [donations, setDonations] = useState<PublicDonationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [inactiveStatus, setInactiveStatus] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [pledgeTarget, setPledgeTarget] = useState<PublicBeneficiaryCase | null>(null);

  // Fraud reporting modal
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Misleading information');
  const [reportDetails, setReportDetails] = useState('');
  const [reportEmail, setReportEmail] = useState(user?.email || '');
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setNotFound(false);
    setInactiveStatus(null);
    setLoadError(null);
    setImgError(false);

    fetchCampaignDetailSafe(id, { token, supabaseClient })
      .then((outcome) => {
        if (!active) return;
        if (outcome.kind === 'ok') {
          setCampaign(outcome.campaign);
          setDonations(outcome.donations);
          if (outcome.isInactiveForDonation) {
            setInactiveStatus(outcome.campaign.status);
          }
        } else if (outcome.kind === 'inactive') {
          setCampaign(null);
          setDonations([]);
          setInactiveStatus(outcome.status);
        } else if (outcome.kind === 'not_found') {
          setCampaign(null);
          setDonations([]);
          setNotFound(true);
        } else {
          setCampaign(null);
          setDonations([]);
          setLoadError(outcome.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, token, supabaseClient, reloadNonce]);

  useEffect(() => {
    if (user?.email) setReportEmail(user.email);
  }, [user]);

  const handleReportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!campaign) return;
    setReportError(null);
    setReporting(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetchWithTimeout('/api/reports', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          campaignId: campaign.id,
          reason: reportReason,
          details: reportDetails,
          reporterEmail: reportEmail,
        }),
      });
      const parsed = await parseJsonSafely<{ error?: string }>(res);
      if (!res.ok) {
        setReportError(parsed.data?.error || parsed.nonJsonError || 'Unable to submit report.');
        return;
      }
      setReportSuccess(true);
      setReportDetails('');
    } catch {
      setReportError('Network error submitting report.');
    } finally {
      setReporting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-sm text-[#526058] dark:text-[#B4C4BA]">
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <Link
        to="/discover"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#176B45] hover:underline dark:text-[#48B884]"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {t('campaignDetail.backToDiscover')}
      </Link>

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

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left column: Cover, Description, Updates timeline, Recent Donors */}
        <div className="space-y-8 lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-[#DCE5DF] bg-[#EFF4F1] dark:border-[#25382F] dark:bg-[#131E19]">
            {campaign.urgency === 'emergency' && (
              <div className="flex items-center justify-between bg-[#991B1B] px-4 py-2 text-xs font-semibold text-white">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" />
                  {t('featured.emergencyBadge')}
                </span>
                <span className="font-mono">{campaign.publicCode}</span>
              </div>
            )}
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
                <ShieldCheck className="h-10 w-10 text-[#176B45] dark:text-[#48B884]" />
                <span className="mt-2 font-mono text-xs text-[#526058] dark:text-[#B4C4BA]">
                  {campaign.publicCode}
                </span>
              </div>
            )}
            <p className="border-t border-[#DCE5DF] bg-[#F8FAF9] px-4 py-2 text-[11px] leading-snug text-[#526058] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#B4C4BA]">
              {t('featured.illustrativeImageNote')}
            </p>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#526058] dark:text-[#B4C4BA]">
              <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                {campaign.publicCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>{t(`countries.${campaign.country}`) || campaign.country}</span>
              <span aria-hidden="true">·</span>
              <span>{campaign.wilaya}</span>
              <span aria-hidden="true">·</span>
              <span>{t(`categories.${campaign.category}`)}</span>
            </div>

            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#202A25] dark:text-[#F2F6F3]">
              {campaign.title[locale]}
            </h1>

            {campaign.organizerName && (
              <p className="mt-2 text-sm text-[#526058] dark:text-[#B4C4BA]">
                {t('campaignDetail.organizerLabel')}:{' '}
                <strong className="text-[#202A25] dark:text-[#F2F6F3]">
                  {campaign.organizerName}
                </strong>
              </p>
            )}

            <p className="mt-5 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
              {campaign.summary[locale]}
            </p>
          </div>

          {/* Share & Report Bar */}
          <Card>
            <CardContent className="flex flex-col justify-between gap-4 pt-6 sm:flex-row sm:items-center">
              <div>
                <p className="mb-2 text-xs font-semibold text-[#526058] dark:text-[#B4C4BA]">
                  {t('campaignDetail.shareTitle')}
                </p>
                <ShareButtons campaignId={campaign.id} title={campaign.title[locale]} />
              </div>

              <button
                type="button"
                onClick={() => {
                  setReportSuccess(false);
                  setReportError(null);
                  setReportOpen(true);
                }}
                className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-[#991B1B] hover:underline dark:text-red-400 cursor-pointer sm:self-end"
              >
                <Flag className="h-3.5 w-3.5" />
                {t('campaignDetail.reportTrigger')}
              </button>
            </CardContent>
          </Card>

          {/* Progress & Expenditure Updates */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('campaignDetail.updatesTitle')}</CardTitle>
            </CardHeader>
            <CardContent>
              {!campaign.updates || campaign.updates.length === 0 ? (
                <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                  {t('campaignDetail.noUpdates')}
                </p>
              ) : (
                <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                  {campaign.updates.map((u) => (
                    <li key={u.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                          {u.title}
                        </h4>
                        <span className="font-mono text-xs text-[#526058] dark:text-[#B4C4BA]">
                          {u.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-[#526058] dark:text-[#B4C4BA]">{u.body}</p>
                      <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#176B45] dark:text-[#48B884]">
                        {u.amountSpentDzd > 0 && (
                          <span className="font-semibold tabular-nums">
                            {t('campaignDetail.amountSpent')}: {formatDzd(u.amountSpentDzd, locale)}
                          </span>
                        )}
                        {u.documentName && (
                          <span className="inline-flex items-center gap-1">
                            <FileText className="h-3.5 w-3.5" />
                            {t('campaignDetail.documentAttached')}: {u.documentName}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Recent Donors */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('campaignDetail.donorsTitle')}</CardTitle>
            </CardHeader>
            <CardContent>
              {donations.length === 0 ? (
                <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                  {t('campaignDetail.noDonors')}
                </p>
              ) : (
                <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                  {donations.map((d) => (
                    <li key={d.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#202A25] dark:text-[#F2F6F3]">
                          {d.isAnonymous ? t('campaignDetail.anonymousDonor') : d.donorDisplayName}
                        </span>
                        <span className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                          {formatDzd(d.amountDzd, locale)}
                        </span>
                      </div>
                      {d.message && (
                        <p className="mt-1 text-xs italic text-[#526058] dark:text-[#B4C4BA]">
                          “{d.message}”
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right column: Funding Progress, Donate CTA, Trust & Verification Breakdown */}
        <div className="space-y-6 lg:col-span-5">
          <Card className="sticky top-24">
            <CardContent className="space-y-5 pt-6">
              <div>
                <p className="font-display text-3xl font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                  {formatDzd(campaign.pledgedAmountDzd, locale)}
                </p>
                <p className="mt-1 text-xs text-[#526058] dark:text-[#B4C4BA] tabular-nums">
                  {t('featured.pledgedOf')} {formatDzd(campaign.targetAmountDzd, locale)} ({progress}%)
                </p>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#DCE5DF] dark:bg-[#25382F]">
                <div
                  className="h-full rounded-full bg-[#176B45] dark:bg-[#228B5B]"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#526058] dark:text-[#B4C4BA]">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Users className="h-4 w-4 text-[#176B45] dark:text-[#48B884]" />
                  {campaign.donorsCount} {t('featured.donorsCount')} ·{' '}
                  {campaign.beneficiariesHelped || campaign.householdDependents}{' '}
                  {t('featured.beneficiaries')}
                </span>
                <span>
                  {campaign.donationType === 'both'
                    ? t('discover.both')
                    : t(`discover.${campaign.donationType}`)}
                </span>
              </div>

              {inactiveStatus ? (
                <Button type="button" size="lg" className="w-full" disabled>
                  {t('campaignDetail.inactiveTitle')}
                </Button>
              ) : (
                <Button asChild size="lg" className="w-full">
                  <Link to={`/donate/${campaign.id}`}>{t('featured.viewCase')}</Link>
                </Button>
              )}

              {/* Hybrid Verification Trust Card */}
              <div className="rounded-xl border border-[#176B45]/25 bg-[#E8F5ED]/65 p-4 dark:border-[#25382F] dark:bg-[#176B45]/15">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#176B45] dark:text-[#48B884]">
                  <ShieldCheck className="h-5 w-5" />
                  {t('campaignDetail.trustTitle')}
                </div>

                <ul className="mt-3 space-y-2 text-xs text-[#202A25] dark:text-[#F2F6F3]">
                  <li className="flex items-center justify-between">
                    <span className="text-[#526058] dark:text-[#B4C4BA]">
                      {t('campaignDetail.autoCheckScore')}
                    </span>
                    <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                      {campaign.autoCheckScore}/100
                    </span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#176B45] dark:text-[#48B884] shrink-0" />
                    <span>{t('campaignDetail.verifiedByAdmin')}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="text-[#526058] dark:text-[#B4C4BA]">
                      {t('campaignDetail.supportingDocsCount')}
                    </span>
                    <span className="font-mono font-semibold">{campaign.documentCount}</span>
                  </li>
                </ul>

                {campaign.verificationNotes && (
                  <div className="mt-3 border-t border-[#176B45]/15 pt-2.5 text-xs text-[#526058] dark:border-[#25382F] dark:text-[#B4C4BA]">
                    <span className="font-semibold">{t('campaignDetail.verificationNotes')}: </span>
                    {campaign.verificationNotes}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Donation Dialog */}
      <PledgeDialog
        selectedCase={pledgeTarget}
        onClose={() => setPledgeTarget(null)}
        onPledgeSuccess={(updated) => {
          setCampaign((prev) => (prev ? { ...prev, ...updated } : updated));
          fetchCampaignDetailSafe(id, { token, supabaseClient }).then((outcome) => {
            if (outcome.kind === 'ok') {
              setDonations(outcome.donations);
            }
          });
        }}
      />

      {/* Report Suspicious Activity Dialog */}
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('campaignDetail.reportTitle')}</DialogTitle>
            <DialogDescription>{t('campaignDetail.reportSubtitle')}</DialogDescription>
          </DialogHeader>

          {reportSuccess ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-lg border border-[#176B45]/30 bg-[#E8F5ED] p-4 text-sm text-[#176B45] dark:border-[#25382F] dark:bg-[#176B45]/20 dark:text-[#48B884]">
                {t('campaignDetail.reportSuccess')}
              </div>
              <Button type="button" onClick={() => setReportOpen(false)}>
                {t('nav.closeMenu')}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleReportSubmit} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="rep-reason">{t('campaignDetail.reportReason')}</Label>
                <Select
                  id="rep-reason"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                >
                  <option value="Misleading information">Misleading information</option>
                  <option value="Duplicate campaign">Duplicate campaign</option>
                  <option value="Suspicious financial claim">Suspicious financial claim</option>
                  <option value="Other concern">Other concern</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rep-email">{t('campaignDetail.reportEmail')}</Label>
                <Input
                  id="rep-email"
                  type="email"
                  required
                  value={reportEmail}
                  onChange={(e) => setReportEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rep-details">{t('campaignDetail.reportDetails')}</Label>
                <Textarea
                  id="rep-details"
                  required
                  minLength={10}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                />
              </div>

              {reportError && (
                <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">{reportError}</p>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setReportOpen(false)}>
                  {t('nav.closeMenu')}
                </Button>
                <Button type="submit" variant="destructive" disabled={reporting}>
                  {t('campaignDetail.reportSubmit')}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
