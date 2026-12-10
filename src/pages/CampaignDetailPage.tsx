import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Flag,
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
import { formatDzd } from '../lib/utils';
import type { PublicBeneficiaryCase } from '../types/database';

interface PublicDonationEntry {
  id: string;
  receiptNumber: string;
  donorDisplayName: string;
  isAnonymous: boolean;
  amountDzd: number;
  pledgeKind: string;
  paymentMethod: string;
  status: string;
  message: string | null;
  createdAt: string;
}

export function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { user, token } = useAuth();

  const [campaign, setCampaign] = useState<PublicBeneficiaryCase | null>(null);
  const [donations, setDonations] = useState<PublicDonationEntry[]>([]);
  const [loading, setLoading] = useState(true);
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
    if (!id) return;
    setLoading(true);
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    fetch(`/api/cases/${id}`, { headers })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.campaign) {
          setCampaign(data.campaign);
          setDonations(data.donations || []);
        } else {
          setCampaign(null);
        }
      })
      .finally(() => setLoading(false));
  }, [id, token]);

  useEffect(() => {
    if (user?.email) setReportEmail(user.email);
  }, [user]);

  const handleReportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!campaign) return;
    setReportError(null);
    setReporting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          campaignId: campaign.id,
          reason: reportReason,
          details: reportDetails,
          reporterEmail: reportEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReportError(data.error || 'Unable to submit report.');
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
      <div className="mx-auto max-w-6xl px-4 py-16 text-sm text-[#57534E] dark:text-stone-400">
        Loading campaign...
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#1C1917] dark:text-stone-100">
          Campaign not found
        </h1>
        <Button asChild className="mt-6">
          <Link to="/discover">{t('campaignDetail.backToDiscover')}</Link>
        </Button>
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
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#065F46] hover:underline dark:text-emerald-400"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {t('campaignDetail.backToDiscover')}
      </Link>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left column: Cover, Description, Updates timeline, Recent Donors */}
        <div className="space-y-8 lg:col-span-7">
          <div className="overflow-hidden rounded-xl border border-[#E2DDD3] bg-[#EDE8DF] dark:border-stone-800 dark:bg-stone-900">
            {campaign.urgency === 'emergency' && (
              <div className="flex items-center justify-between bg-[#991B1B] px-4 py-2 text-xs font-semibold text-white">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" />
                  {t('featured.emergencyBadge')}
                </span>
                <span className="font-mono">{campaign.publicCode}</span>
              </div>
            )}
            <img
              src={campaign.imageUrl}
              alt={campaign.title[locale]}
              className="aspect-[16/10] w-full object-cover"
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E] dark:text-stone-400">
              <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                {campaign.publicCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>{t(`countries.${campaign.country}`) || campaign.country}</span>
              <span aria-hidden="true">·</span>
              <span>{campaign.wilaya}</span>
              <span aria-hidden="true">·</span>
              <span>{t(`categories.${campaign.category}`)}</span>
            </div>

            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
              {campaign.title[locale]}
            </h1>

            {campaign.organizerName && (
              <p className="mt-2 text-sm text-[#57534E] dark:text-stone-400">
                {t('campaignDetail.organizerLabel')}:{' '}
                <strong className="text-[#1C1917] dark:text-stone-200">
                  {campaign.organizerName}
                </strong>
              </p>
            )}

            <p className="mt-5 text-base leading-relaxed text-[#57534E] dark:text-stone-300">
              {campaign.summary[locale]}
            </p>
          </div>

          {/* Share & Report Bar */}
          <Card>
            <CardContent className="flex flex-col justify-between gap-4 pt-6 sm:flex-row sm:items-center">
              <div>
                <p className="mb-2 text-xs font-semibold text-[#57534E] dark:text-stone-400">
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
                <p className="text-sm text-[#57534E] dark:text-stone-400">
                  {t('campaignDetail.noUpdates')}
                </p>
              ) : (
                <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                  {campaign.updates.map((u) => (
                    <li key={u.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                          {u.title}
                        </h4>
                        <span className="font-mono text-xs text-[#57534E] dark:text-stone-400">
                          {u.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-[#57534E] dark:text-stone-300">{u.body}</p>
                      <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#065F46] dark:text-emerald-400">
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
                <p className="text-sm text-[#57534E] dark:text-stone-400">
                  {t('campaignDetail.noDonors')}
                </p>
              ) : (
                <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
                  {donations.map((d) => (
                    <li key={d.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#1C1917] dark:text-stone-100">
                          {d.isAnonymous ? t('campaignDetail.anonymousDonor') : d.donorDisplayName}
                        </span>
                        <span className="font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                          {formatDzd(d.amountDzd, locale)}
                        </span>
                      </div>
                      {d.message && (
                        <p className="mt-1 text-xs italic text-[#57534E] dark:text-stone-400">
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
                <p className="font-display text-3xl font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                  {formatDzd(campaign.pledgedAmountDzd, locale)}
                </p>
                <p className="mt-1 text-xs text-[#57534E] dark:text-stone-400 tabular-nums">
                  {t('featured.pledgedOf')} {formatDzd(campaign.targetAmountDzd, locale)} ({progress}%)
                </p>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDE8DF] dark:bg-stone-800">
                <div
                  className="h-full rounded-full bg-[#065F46] dark:bg-emerald-500"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52525B] dark:text-stone-400">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Users className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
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

              <Button asChild size="lg" className="w-full">
                <Link to={`/donate/${campaign.id}`}>{t('featured.viewCase')}</Link>
              </Button>

              {/* Hybrid Verification Trust Card */}
              <div className="rounded-xl border border-[#065F46]/25 bg-[#ECFDF5]/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#065F46] dark:text-emerald-400">
                  <ShieldCheck className="h-5 w-5" />
                  {t('campaignDetail.trustTitle')}
                </div>

                <ul className="mt-3 space-y-2 text-xs text-[#1C1917] dark:text-stone-200">
                  <li className="flex items-center justify-between">
                    <span className="text-[#57534E] dark:text-stone-400">
                      {t('campaignDetail.autoCheckScore')}
                    </span>
                    <span className="font-mono font-semibold text-[#065F46] dark:text-emerald-400">
                      {campaign.autoCheckScore}/100
                    </span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#065F46] dark:text-emerald-400 shrink-0" />
                    <span>{t('campaignDetail.verifiedByAdmin')}</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span className="text-[#57534E] dark:text-stone-400">
                      {t('campaignDetail.supportingDocsCount')}
                    </span>
                    <span className="font-mono font-semibold">{campaign.documentCount}</span>
                  </li>
                </ul>

                {campaign.verificationNotes && (
                  <div className="mt-3 border-t border-[#065F46]/15 pt-2.5 text-xs text-[#57534E] dark:border-emerald-900 dark:text-stone-300">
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
          if (id) {
            fetch(`/api/cases/${id}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (d?.donations) setDonations(d.donations);
              })
              .catch(() => {});
          }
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
              <div className="rounded-lg border border-[#065F46]/30 bg-[#ECFDF5] p-4 text-sm text-[#065F46] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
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
