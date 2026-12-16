import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, FilePlus2, FileText, ImagePlus } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { Textarea } from '../components/ui/textarea';
import { NotificationsPanel, ProfileEditorCard } from '../components/dashboard/AccountPanels';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import {
  ALGERIA_WILAYAS,
  ALLOWED_CATEGORIES,
  ALLOWED_DONATION_TYPES,
  ALLOWED_URGENCIES,
  SUPPORTED_COUNTRIES,
  validateCampaignInput,
  validateUploadFileMeta,
  type ValidationErrors,
} from '../lib/validation';
import { formatDzd } from '../lib/utils';
import type {
  CampaignUrgency,
  CaseCategory,
  DonationPledgeRecord,
  DonationTypeFilter,
  NotificationRecord,
  PublicBeneficiaryCase,
} from '../types/database';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function OrganizerDashboardPage() {
  const { t, locale } = useI18n();
  const { user, token, logout, startPreviewSession, isSessionRestoring } = useAuth();

  const [organizerApproved, setOrganizerApproved] = useState(Boolean(user?.organizerApproved));
  const [campaigns, setCampaigns] = useState<PublicBeneficiaryCase[]>([]);
  const [contributions, setContributions] = useState<DonationPledgeRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Create campaign state
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState<CaseCategory>('medical');
  const [country, setCountry] = useState('Algeria');
  const [wilaya, setWilaya] = useState('Algiers');
  const [urgency, setUrgency] = useState<CampaignUrgency>('normal');
  const [donationType, setDonationType] = useState<DonationTypeFilter>('both');
  const [targetAmountDzd, setTargetAmountDzd] = useState('250000');
  const [beneficiariesHelped, setBeneficiariesHelped] = useState('5');
  const [imageUrl, setImageUrl] = useState('');
  const [documentFilename, setDocumentFilename] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Expense/Progress Update modal
  const [updateTarget, setUpdateTarget] = useState<PublicBeneficiaryCase | null>(null);
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateBody, setUpdateBody] = useState('');
  const [updateSpent, setUpdateSpent] = useState('0');
  const [updateDocName, setUpdateDocName] = useState('');
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [postingUpdate, setPostingUpdate] = useState(false);

  const loadSummary = useCallback(() => {
    if (!token || user?.role !== 'organizer') return;
    setLoading(true);
    fetch('/api/dashboard/summary', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.role === 'organizer') {
          setOrganizerApproved(Boolean(data.organizerApproved));
          setCampaigns(data.campaigns || []);
          setContributions(data.contributions || []);
          setNotifications(data.notifications || []);
        }
      })
      .finally(() => setLoading(false));
  }, [token, user]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    scope: 'public_image' | 'private_doc'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setSubmitError(null);

    const metaError = validateUploadFileMeta({
      mimeType: file.type,
      sizeBytes: file.size,
      scope,
    });
    if (metaError) {
      setSubmitError(t(metaError));
      e.target.value = '';
      return;
    }

    setUploading(true);
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await fetch('/api/uploads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scope, mimeType: file.type, base64Data }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'File upload failed.');
        e.target.value = '';
        return;
      }
      if (scope === 'public_image') setImageUrl(data.url);
      else setDocumentFilename(data.filename);
    } catch {
      setSubmitError('Network error uploading file.');
      e.target.value = '';
    } finally {
      setUploading(false);
    }
  };

  const handleCreateCampaign = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;

    const payload = {
      title,
      summary,
      category,
      country,
      wilaya,
      urgency,
      donationType,
      targetAmountDzd: Number(targetAmountDzd),
      beneficiariesHelped: Number(beneficiariesHelped),
      imageUrl: imageUrl || undefined,
      documentFilename,
    };

    const validationErrors = validateCampaignInput(payload);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setSubmitMessage(null);
    setSubmitError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/organizer/campaigns', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.errors) setErrors(data.errors);
        setSubmitError(data.error || 'Unable to submit campaign.');
        return;
      }

      setSubmitMessage(
        `${data.campaign.publicCode} submitted · Preliminary trust score: ${data.preliminary.score}/100.`
      );
      setTitle('');
      setSummary('');
      setImageUrl('');
      setDocumentFilename(null);
      loadSummary();
    } catch {
      setSubmitError('Network error submitting campaign.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !updateTarget) return;
    setUpdateError(null);
    setPostingUpdate(true);
    try {
      const res = await fetch(`/api/organizer/campaigns/${updateTarget.id}/updates`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: updateTitle,
          body: updateBody,
          amountSpentDzd: Number(updateSpent) || 0,
          documentName: updateDocName.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUpdateError(data.error || 'Unable to post update.');
        return;
      }
      setUpdateTarget(null);
      setUpdateTitle('');
      setUpdateBody('');
      setUpdateSpent('0');
      setUpdateDocName('');
      loadSummary();
    } catch {
      setUpdateError('Network error posting update.');
    } finally {
      setPostingUpdate(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    if (!token) return;
    await fetch(`/api/notifications/${id}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#DCE5DF] pb-6 dark:border-[#25382F] sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884]">
            {t('organizer.title')}
          </h1>
          <p className="mt-1.5 text-sm text-[#526058] dark:text-[#B4C4BA]">
            {t('organizer.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/discover">{t('nav.discover')}</Link>
          </Button>
          {user ? (
            <Button type="button" size="sm" variant="secondary" onClick={logout}>
              {t('auth.signOut')}
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={() => startPreviewSession('organizer')}>
              {t('auth.quickPreviewOrganizer')}
            </Button>
          )}
        </div>
      </div>

      {!isSessionRestoring && (!user || user.role !== 'organizer') && (
        <div className="mt-6 rounded-xl border border-[#DCE5DF] bg-[#EFF4F1] p-4 text-sm text-[#202A25] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#F2F6F3]">
          {t('dashboards.authRequired')}{' '}
          <Link to="/login" className="font-semibold text-[#176B45] underline dark:text-[#48B884]">
            {t('nav.signIn')}
          </Link>
        </div>
      )}

      {user?.role === 'organizer' && !organizerApproved && (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-[#D9A441]/50 bg-[#D9A441]/10 p-4 text-sm text-[#6F4B08] dark:border-[#D9A441]/40 dark:bg-[#D9A441]/10 dark:text-[#F4D078]">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">{t('organizer.pendingApprovalTitle')}</p>
            <p className="mt-1 text-xs">{t('organizer.pendingApprovalBody')}</p>
          </div>
        </div>
      )}

      {user?.role === 'organizer' && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Create Campaign Form */}
          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FilePlus2 className="h-5 w-5 text-[#176B45] dark:text-[#48B884]" />
                {t('organizer.createCampaignTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateCampaign} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="org-title">{t('organizer.campaignTitle')}</Label>
                  <Input
                    id="org-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    disabled={!organizerApproved}
                  />
                  {errors.title && (
                    <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.title)}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="org-summary">{t('organizer.campaignSummary')}</Label>
                  <Textarea
                    id="org-summary"
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    disabled={!organizerApproved}
                  />
                  {errors.summary && (
                    <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.summary)}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="org-category">{t('requestAid.category')}</Label>
                    <Select
                      id="org-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as CaseCategory)}
                      disabled={!organizerApproved}
                    >
                      {ALLOWED_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {t(`categories.${c}`)}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="org-urgency">{t('organizer.urgency')}</Label>
                    <Select
                      id="org-urgency"
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as CampaignUrgency)}
                      disabled={!organizerApproved}
                    >
                      {ALLOWED_URGENCIES.map((u) => (
                        <option key={u} value={u}>
                          {t(`urgencies.${u}`)}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="org-country">{t('auth.country')}</Label>
                    <Select
                      id="org-country"
                      value={country}
                      onChange={(e) => {
                        const next = e.target.value;
                        setCountry(next);
                        setWilaya(next === 'Algeria' ? 'Algiers' : next);
                      }}
                      disabled={!organizerApproved}
                    >
                      {SUPPORTED_COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {t(`countries.${c}`) || c}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="org-wilaya">{t('auth.wilaya')}</Label>
                    {country === 'Algeria' ? (
                      <Select
                        id="org-wilaya"
                        value={wilaya}
                        onChange={(e) => setWilaya(e.target.value)}
                        disabled={!organizerApproved}
                      >
                        {ALGERIA_WILAYAS.map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        id="org-wilaya"
                        value={wilaya}
                        onChange={(e) => setWilaya(e.target.value)}
                        disabled={!organizerApproved}
                      />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="org-target">{t('organizer.targetAmount')}</Label>
                    <Input
                      id="org-target"
                      type="number"
                      min={10000}
                      max={50000000}
                      value={targetAmountDzd}
                      onChange={(e) => setTargetAmountDzd(e.target.value)}
                      disabled={!organizerApproved}
                    />
                    {errors.targetAmountDzd && (
                      <p className="text-xs text-[#991B1B] dark:text-red-400">
                        {t(errors.targetAmountDzd)}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="org-beneficiaries">{t('organizer.beneficiariesCount')}</Label>
                    <Input
                      id="org-beneficiaries"
                      type="number"
                      min={1}
                      max={10000}
                      value={beneficiariesHelped}
                      onChange={(e) => setBeneficiariesHelped(e.target.value)}
                      disabled={!organizerApproved}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="org-donation-type">{t('organizer.donationType')}</Label>
                  <Select
                    id="org-donation-type"
                    value={donationType}
                    onChange={(e) => setDonationType(e.target.value as DonationTypeFilter)}
                    disabled={!organizerApproved}
                  >
                    {ALLOWED_DONATION_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {t(`discover.${dt}`)}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="org-cover" className="flex items-center gap-1.5">
                      <ImagePlus className="h-4 w-4" />
                      {t('organizer.coverImageUpload')}
                    </Label>
                    <Input
                      id="org-cover"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => handleUpload(e, 'public_image')}
                      disabled={!organizerApproved || uploading}
                    />
                    <p className="text-[11px] text-[#526058] dark:text-[#B4C4BA]">
                      JPG, PNG, WebP · max 2 MB
                    </p>
                    {imageUrl && (
                      <p className="text-xs text-[#176B45] dark:text-[#48B884]">Image ready</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="org-doc" className="flex items-center gap-1.5">
                      <FileText className="h-4 w-4" />
                      {t('organizer.verificationDocUpload')}
                    </Label>
                    <Input
                      id="org-doc"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => handleUpload(e, 'private_doc')}
                      disabled={!organizerApproved || uploading}
                    />
                    <p className="text-[11px] text-[#526058] dark:text-[#B4C4BA]">
                      {t('requestAid.fileRulesHint')}
                    </p>
                    {documentFilename && (
                      <p className="text-xs text-[#176B45] dark:text-[#48B884]">
                        {documentFilename}
                      </p>
                    )}
                  </div>
                </div>

                {submitMessage && (
                  <div className="flex items-center gap-2 rounded-lg border border-[#176B45]/30 bg-[#E8F5ED] p-3 text-xs font-medium text-[#176B45] dark:border-[#25382F] dark:bg-[#176B45]/15 dark:text-[#48B884]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{submitMessage}</span>
                  </div>
                )}

                {submitError && (
                  <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">
                    {submitError}
                  </p>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={!organizerApproved || submitting || uploading}
                >
                  {t('organizer.submitCampaign')}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* My Campaigns + Received Contributions */}
          <div className="space-y-6 lg:col-span-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{t('organizer.myCampaigns')}</CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">Loading...</p>
                ) : campaigns.length === 0 ? (
                  <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                    No campaigns created yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                    {campaigns.map((c) => (
                      <li key={c.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-semibold text-[#176B45] dark:text-[#48B884]">
                            {c.publicCode} · {t(`statuses.${c.status}`)}
                          </span>
                          <span className="font-mono text-[#526058] dark:text-[#B4C4BA]">
                            Score: {c.autoCheckScore}/100
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                          {c.title[locale]}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#526058] dark:text-[#B4C4BA]">
                          <span className="tabular-nums">
                            {formatDzd(c.pledgedAmountDzd, locale)} /{' '}
                            {formatDzd(c.targetAmountDzd, locale)}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => setUpdateTarget(c)}
                          >
                            {t('organizer.postUpdate')}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{t('organizer.contributionsTitle')}</CardTitle>
              </CardHeader>
              <CardContent>
                {contributions.length === 0 ? (
                  <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
                    {t('dashboards.noPledges')}
                  </p>
                ) : (
                  <ul className="divide-y divide-[#DCE5DF] dark:divide-[#25382F]">
                    {contributions.slice(0, 10).map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-medium text-[#202A25] dark:text-[#F2F6F3]">
                            {d.isAnonymous ? t('campaignDetail.anonymousDonor') : d.donorDisplayName}
                          </p>
                          <p className="font-mono text-[#526058] dark:text-[#B4C4BA]">
                            {d.caseCode} · {d.receiptNumber}
                          </p>
                        </div>
                        <span className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                          {formatDzd(d.amountDzd, locale)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {user && (
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ProfileEditorCard />
          <NotificationsPanel notifications={notifications} onMarkRead={handleMarkRead} />
        </div>
      )}

      {/* Post Progress / Expense Update Dialog */}
      <Dialog open={Boolean(updateTarget)} onOpenChange={(o) => !o && setUpdateTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('organizer.postUpdate')} · {updateTarget?.publicCode}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handlePostUpdate} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="upd-title">{t('organizer.updateTitle')}</Label>
              <Input
                id="upd-title"
                required
                minLength={4}
                value={updateTitle}
                onChange={(e) => setUpdateTitle(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="upd-body">{t('organizer.updateBody')}</Label>
              <Textarea
                id="upd-body"
                required
                minLength={10}
                value={updateBody}
                onChange={(e) => setUpdateBody(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="upd-spent">{t('organizer.updateSpent')}</Label>
                <Input
                  id="upd-spent"
                  type="number"
                  min={0}
                  value={updateSpent}
                  onChange={(e) => setUpdateSpent(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="upd-doc">{t('organizer.updateDocName')}</Label>
                <Input
                  id="upd-doc"
                  value={updateDocName}
                  onChange={(e) => setUpdateDocName(e.target.value)}
                  placeholder="Invoice #2026-04"
                />
              </div>
            </div>

            {updateError && (
              <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">{updateError}</p>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setUpdateTarget(null)}>
                {t('nav.closeMenu')}
              </Button>
              <Button type="submit" disabled={postingUpdate}>
                {t('organizer.saveUpdate')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
