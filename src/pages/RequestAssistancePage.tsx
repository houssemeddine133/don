import { useState, type ChangeEvent, type FormEvent } from 'react';
import { FileCheck2, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { Textarea } from '../components/ui/textarea';
import { useI18n } from '../i18n/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import {
  ALGERIA_WILAYAS,
  ALLOWED_CATEGORIES,
  validateAssistanceRequest,
  type ValidationErrors,
} from '../lib/validation';
import type { CaseCategory } from '../types/database';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function RequestAssistancePage() {
  const { t } = useI18n();
  const { token } = useAuth();

  const [category, setCategory] = useState<CaseCategory>('medical');
  const [wilaya, setWilaya] = useState('Algiers');
  const [requestedAmountDzd, setRequestedAmountDzd] = useState('');
  const [householdSize, setHouseholdSize] = useState('3');
  const [situationSummary, setSituationSummary] = useState('');
  const [privateContactEmail, setPrivateContactEmail] = useState('');
  const [privateContactPhone, setPrivateContactPhone] = useState('');
  const [documentFilename, setDocumentFilename] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null);

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmitError(null);
    setUploadingDoc(true);
    try {
      const base64Data = await readFileAsBase64(file);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/uploads', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          scope: 'private_doc',
          mimeType: file.type,
          base64Data,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'Document upload failed.');
        return;
      }
      setDocumentFilename(data.filename);
    } catch {
      setSubmitError('Unable to upload document.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      category,
      wilaya,
      requestedAmountDzd: Number(requestedAmountDzd),
      householdSize: Number(householdSize),
      situationSummary,
      privateContactEmail,
      privateContactPhone,
      documentFilename,
    };

    const validationErrors = validateAssistanceRequest(payload);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSubmitting(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/assistance-requests', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.errors) setErrors(data.errors);
        setSubmitError(data.error || 'Unable to submit request.');
        return;
      }

      setTicket(data.referenceTicket);
      setRequestedAmountDzd('');
      setSituationSummary('');
      setPrivateContactEmail('');
      setPrivateContactPhone('');
      setDocumentFilename(null);
    } catch {
      setSubmitError('Network error while submitting request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400 sm:text-4xl">
          {t('requestAid.title')}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#57534E] dark:text-stone-400">
          {t('requestAid.subtitle')}
        </p>
      </div>

      {ticket ? (
        <Card className="mt-8 border-[#065F46]/30 bg-white dark:bg-stone-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-[#065F46] dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
              {t('requestAid.successTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[#57534E] dark:text-stone-400">
              {t('requestAid.successBody')}
            </p>
            <div className="rounded-lg border border-[#E2DDD3] bg-[#F7F4EE] p-4 font-mono text-lg font-semibold text-[#1C1917] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100">
              {ticket}
            </div>
            <Button type="button" variant="outline" onClick={() => setTicket(null)}>
              {t('requestAid.submitAnother')}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="mt-8">
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="req-category">{t('requestAid.category')}</Label>
                  <Select
                    id="req-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CaseCategory)}
                  >
                    {ALLOWED_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {t(`categories.${cat}`)}
                      </option>
                    ))}
                  </Select>
                  {errors.category && (
                    <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.category)}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-wilaya">{t('requestAid.wilaya')}</Label>
                  <Select
                    id="req-wilaya"
                    value={wilaya}
                    onChange={(e) => setWilaya(e.target.value)}
                  >
                    {ALGERIA_WILAYAS.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </Select>
                  {errors.wilaya && (
                    <p className="text-xs text-[#991B1B] dark:text-red-400">{t(errors.wilaya)}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-amount">{t('requestAid.requestedAmount')}</Label>
                  <Input
                    id="req-amount"
                    type="number"
                    min={5000}
                    max={10000000}
                    placeholder="85000"
                    value={requestedAmountDzd}
                    onChange={(e) => setRequestedAmountDzd(e.target.value)}
                  />
                  {errors.requestedAmountDzd && (
                    <p className="text-xs text-[#991B1B] dark:text-red-400">
                      {t(errors.requestedAmountDzd)}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-household">{t('requestAid.householdSize')}</Label>
                  <Input
                    id="req-household"
                    type="number"
                    min={1}
                    max={50}
                    value={householdSize}
                    onChange={(e) => setHouseholdSize(e.target.value)}
                  />
                  {errors.householdSize && (
                    <p className="text-xs text-[#991B1B] dark:text-red-400">
                      {t(errors.householdSize)}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="req-summary">{t('requestAid.summary')}</Label>
                <Textarea
                  id="req-summary"
                  placeholder={t('requestAid.summaryPlaceholder')}
                  value={situationSummary}
                  onChange={(e) => setSituationSummary(e.target.value)}
                />
                {errors.situationSummary && (
                  <p className="text-xs text-[#991B1B] dark:text-red-400">
                    {t(errors.situationSummary)}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="req-email">{t('requestAid.email')}</Label>
                  <Input
                    id="req-email"
                    type="email"
                    placeholder="contact@example.org"
                    value={privateContactEmail}
                    onChange={(e) => setPrivateContactEmail(e.target.value)}
                  />
                  {errors.privateContactEmail && (
                    <p className="text-xs text-[#991B1B] dark:text-red-400">
                      {t(errors.privateContactEmail)}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="req-phone">{t('requestAid.phone')}</Label>
                  <Input
                    id="req-phone"
                    type="tel"
                    placeholder="+213 550 00 00 00"
                    value={privateContactPhone}
                    onChange={(e) => setPrivateContactPhone(e.target.value)}
                  />
                  {errors.privateContactPhone && (
                    <p className="text-xs text-[#991B1B] dark:text-red-400">
                      {t(errors.privateContactPhone)}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="req-doc">{t('requestAid.documentUpload')}</Label>
                <Input
                  id="req-doc"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleDocUpload}
                  disabled={uploadingDoc}
                />
                <p className="text-xs text-[#57534E] dark:text-stone-400">
                  {t('requestAid.documentHint')}
                </p>
                {documentFilename && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#065F46] dark:text-emerald-400">
                    <FileCheck2 className="h-4 w-4" />
                    {documentFilename}
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-[#E2DDD3] bg-[#F7F4EE] p-3.5 text-xs leading-relaxed text-[#57534E] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                {t('requestAid.privacyNotice')}
              </div>

              {submitError && (
                <p className="text-sm font-medium text-[#991B1B] dark:text-red-400">
                  {submitError}
                </p>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={submitting || uploadingDoc}>
                {submitting ? t('requestAid.submitting') : t('requestAid.submit')}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
