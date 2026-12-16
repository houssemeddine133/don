import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, FileCheck2, LockKeyhole, ShieldCheck } from 'lucide-react';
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
  SUPPORTED_COUNTRIES,
  formatAssistanceLocation,
  isValidCcpOrRib,
  isValidEmail,
  isValidPhone,
  maskAccountNumber,
  validateAssistanceRequest,
  validateUploadFileMeta,
  type ValidationErrors,
} from '../lib/validation';
import { formatDzd } from '../lib/utils';
import type { CaseCategory, PayoutMethod } from '../types/database';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function RequestAssistancePage() {
  const { t, locale } = useI18n();
  const { user, token } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Personal & contact
  const [applicantFullName, setApplicantFullName] = useState(user?.fullName || '');
  const [country, setCountry] = useState(user?.country || 'Algeria');
  const [wilaya, setWilaya] = useState(user?.wilaya || 'Algiers');
  const [city, setCity] = useState('');
  const [privateContactEmail, setPrivateContactEmail] = useState(user?.email || '');
  const [privateContactPhone, setPrivateContactPhone] = useState(user?.phone || '');

  // Step 2: Situation & amount
  const [category, setCategory] = useState<CaseCategory>('medical');
  const [requestedAmountDzd, setRequestedAmountDzd] = useState('');
  const [householdSize, setHouseholdSize] = useState('3');
  const [situationSummary, setSituationSummary] = useState('');

  // Step 3: Supporting docs
  const [documentFilename, setDocumentFilename] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Step 4: Private CCP / Bank RIB
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('ccp');
  const [payoutAccountHolder, setPayoutAccountHolder] = useState(user?.fullName || '');
  const [payoutBankName, setPayoutBankName] = useState('Algérie Poste');
  const [payoutAccountNumber, setPayoutAccountNumber] = useState('');

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null);

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmitError(null);

    const metaError = validateUploadFileMeta({
      mimeType: file.type,
      sizeBytes: file.size,
      scope: 'private_doc',
    });
    if (metaError) {
      setSubmitError(t(metaError));
      e.target.value = '';
      return;
    }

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
        e.target.value = '';
        return;
      }
      setDocumentFilename(data.filename);
    } catch {
      setSubmitError('Unable to upload document.');
      e.target.value = '';
    } finally {
      setUploadingDoc(false);
    }
  };

  const validateCurrentStep = (targetStep: number): boolean => {
    const stepErrors: ValidationErrors = {};
    if (targetStep === 1) {
      if (!applicantFullName || applicantFullName.trim().length < 2) {
        stepErrors.applicantFullName = 'validation.fullNameRequired';
      }
      if (!country || !SUPPORTED_COUNTRIES.includes(country)) {
        stepErrors.country = 'validation.countryRequired';
      }
      if (country === 'Algeria' && (!wilaya || !ALGERIA_WILAYAS.includes(wilaya))) {
        stepErrors.wilaya = 'validation.wilayaRequired';
      }
      if (!city || city.trim().length < 2) {
        stepErrors.city = 'validation.cityRequired';
      }
      if (!isValidEmail(privateContactEmail)) {
        stepErrors.privateContactEmail = 'validation.emailInvalid';
      }
      if (!isValidPhone(privateContactPhone)) {
        stepErrors.privateContactPhone = 'validation.phoneInvalid';
      }
    } else if (targetStep === 2) {
      if (!ALLOWED_CATEGORIES.includes(category)) {
        stepErrors.category = 'validation.categoryRequired';
      }
      const amt = Number(requestedAmountDzd);
      if (!Number.isFinite(amt) || amt < 5000 || amt > 10000000) {
        stepErrors.requestedAmountDzd = 'validation.amountRange';
      }
      const hh = Number(householdSize);
      if (!Number.isInteger(hh) || hh < 1 || hh > 50) {
        stepErrors.householdSize = 'validation.householdSize';
      }
      if (!situationSummary || situationSummary.trim().length < 20) {
        stepErrors.situationSummary = 'validation.summaryMin';
      }
    }

    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return false;
    }
    setErrors({});
    if (targetStep === 1 && !payoutAccountHolder.trim()) {
      setPayoutAccountHolder(applicantFullName.trim());
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep(step)) return;
    setStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : prev));
  };

  const handlePrev = () => {
    setErrors({});
    setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : prev));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (step < 4) {
      handleNext();
      return;
    }

    const effectiveWilaya = country === 'Algeria' ? wilaya : country;
    const payload = {
      applicantFullName: applicantFullName.trim(),
      category,
      country,
      wilaya: effectiveWilaya,
      city: city.trim(),
      requestedAmountDzd: Number(requestedAmountDzd),
      householdSize: Number(householdSize),
      situationSummary: situationSummary.trim(),
      privateContactEmail: privateContactEmail.trim(),
      privateContactPhone: privateContactPhone.trim(),
      documentFilename,
      payoutMethod,
      payoutAccountHolder: payoutAccountHolder.trim(),
      payoutBankName: payoutBankName.trim() || null,
      payoutAccountNumber: payoutAccountNumber.trim(),
    };

    const validationErrors = validateAssistanceRequest(payload);
    if (!isValidCcpOrRib(payoutMethod, payload.payoutAccountNumber)) {
      validationErrors.payoutAccountNumber = 'validation.payoutAccountInvalid';
    }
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
      setStep(1);
      setCity('');
      setRequestedAmountDzd('');
      setSituationSummary('');
      setPayoutAccountNumber('');
      setDocumentFilename(null);
    } catch {
      setSubmitError('Network error while submitting request.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepLabels = [
    t('requestAid.step1Title'),
    t('requestAid.step2Title'),
    t('requestAid.step3Title'),
    t('requestAid.step4Title'),
  ];

  const locationDisplay = formatAssistanceLocation({
    country,
    wilaya: country === 'Algeria' ? wilaya : country,
    city: city.trim(),
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884] sm:text-4xl">
          {t('requestAid.title')}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
          {t('requestAid.subtitle')}
        </p>
      </div>

      {ticket ? (
        <Card className="mt-8 border-[#176B45]/30 bg-white dark:bg-[#131E19]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-[#176B45] dark:text-[#48B884]">
              <ShieldCheck className="h-5 w-5" />
              {t('requestAid.successTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[#526058] dark:text-[#B4C4BA]">
              {t('requestAid.successBody')}
            </p>
            <div className="rounded-lg border border-[#C7E5D3] bg-[#E8F5ED] p-4 font-mono text-lg font-semibold text-[#176B45] dark:border-[#25382F] dark:bg-[#176B45]/15 dark:text-[#48B884]">
              {ticket}
            </div>
            <div className="flex items-start gap-2.5 rounded-lg border border-[#D9A441]/45 bg-[#D9A441]/10 p-3.5 text-xs leading-relaxed text-[#6F4B08] dark:border-[#D9A441]/40 dark:bg-[#D9A441]/10 dark:text-[#F4D078]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{t('requestAid.nonGuaranteeNotice')}</span>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setTicket(null)}>
                {t('requestAid.submitAnother')}
              </Button>
              <Button asChild>
                <Link to="/dashboard/beneficiary">{t('footer.beneficiaryDashboard')}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-8 space-y-6">
          {/* Step Progress Bar */}
          <div className="rounded-xl border border-[#DCE5DF] bg-white p-4 dark:border-[#25382F] dark:bg-[#131E19]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#176B45] dark:text-[#48B884]">
              <span>
                {t('requestAid.stepProgress')} {step} {t('requestAid.of')} 4
              </span>
              <span>{stepLabels[step - 1]}</span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => {
                    if (num < step) setStep(num as 1 | 2 | 3 | 4);
                  }}
                  aria-label={stepLabels[num - 1]}
                  className={`h-2 rounded-full transition-colors ${
                    num <= step
                      ? 'bg-[#176B45] dark:bg-[#228B5B]'
                      : 'bg-[#DCE5DF] dark:bg-[#25382F]'
                  }`}
                />
              ))}
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg text-[#176B45] dark:text-[#48B884]">
                {stepLabels[step - 1]}
              </CardTitle>
              <p className="text-xs text-[#526058] dark:text-[#B4C4BA]">
                {t(`requestAid.step${step}Desc`)}
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {step === 1 && (
                  <div className="space-y-5">
                    <div className="flex items-start gap-2.5 rounded-lg border border-[#D9A441]/45 bg-[#D9A441]/10 p-3.5 text-xs leading-relaxed text-[#6F4B08] dark:border-[#D9A441]/40 dark:bg-[#D9A441]/10 dark:text-[#F4D078]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{t('requestAid.nonGuaranteeNotice')}</span>
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="req-fullname">{t('requestAid.fullName')}</Label>
                        <Input
                          id="req-fullname"
                          placeholder={t('requestAid.fullNamePlaceholder')}
                          value={applicantFullName}
                          onChange={(e) => setApplicantFullName(e.target.value)}
                        />
                        {errors.applicantFullName && (
                          <p className="text-xs text-[#991B1B] dark:text-red-400">
                            {t(errors.applicantFullName)}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="req-country">{t('requestAid.country')}</Label>
                        <Select
                          id="req-country"
                          value={country}
                          onChange={(e) => {
                            const nextCountry = e.target.value;
                            setCountry(nextCountry);
                            setWilaya(nextCountry === 'Algeria' ? 'Algiers' : nextCountry);
                          }}
                        >
                          {SUPPORTED_COUNTRIES.map((c) => (
                            <option key={c} value={c}>
                              {t(`countries.${c}`) || c}
                            </option>
                          ))}
                        </Select>
                        {errors.country && (
                          <p className="text-xs text-[#991B1B] dark:text-red-400">
                            {t(errors.country)}
                          </p>
                        )}
                      </div>

                      {country === 'Algeria' && (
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
                            <p className="text-xs text-[#991B1B] dark:text-red-400">
                              {t(errors.wilaya)}
                            </p>
                          )}
                        </div>
                      )}

                      <div className={`space-y-1.5 ${country === 'Algeria' ? 'sm:col-span-2' : ''}`}>
                        <Label htmlFor="req-city">{t('requestAid.city')}</Label>
                        <Input
                          id="req-city"
                          placeholder={t('requestAid.cityPlaceholder')}
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                        />
                        {errors.city && (
                          <p className="text-xs text-[#991B1B] dark:text-red-400">
                            {t(errors.city)}
                          </p>
                        )}
                      </div>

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
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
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
                          <p className="text-xs text-[#991B1B] dark:text-red-400">
                            {t(errors.category)}
                          </p>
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
                        rows={4}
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
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="req-doc">{t('requestAid.documentUpload')}</Label>
                      <Input
                        id="req-doc"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={handleDocUpload}
                        disabled={uploadingDoc}
                      />
                      <p className="text-xs text-[#526058] dark:text-[#B4C4BA]">
                        {t('requestAid.documentHint')}
                      </p>
                      <p className="text-[11px] font-medium text-[#526058] dark:text-[#B4C4BA]">
                        {t('requestAid.fileRulesHint')}
                      </p>
                      {documentFilename && (
                        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#176B45] dark:text-[#48B884]">
                          <FileCheck2 className="h-4 w-4" />
                          {documentFilename}
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg border border-[#C7E5D3] bg-[#E8F5ED] p-4 text-xs leading-relaxed text-[#176B45] dark:border-[#25382F] dark:bg-[#176B45]/15 dark:text-[#48B884]">
                      {t('requestAid.privacyNotice')}
                    </div>
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-5">
                    <div className="flex items-start gap-2.5 rounded-lg border border-[#C7E5D3] bg-[#E8F5ED] p-3.5 text-xs text-[#176B45] dark:border-[#25382F] dark:bg-[#176B45]/15 dark:text-[#48B884]">
                      <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{t('requestAid.payoutPrivacyGuarantee')}</span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="req-payout-method">{t('requestAid.payoutMethod')}</Label>
                        <Select
                          id="req-payout-method"
                          value={payoutMethod}
                          onChange={(e) => {
                            const next = e.target.value as PayoutMethod;
                            setPayoutMethod(next);
                            if (next === 'ccp' && !payoutBankName) setPayoutBankName('Algérie Poste');
                          }}
                        >
                          <option value="ccp">{t('requestAid.payoutCcp')}</option>
                          <option value="bank_rib">{t('requestAid.payoutRib')}</option>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="req-payout-holder">{t('requestAid.payoutAccountHolder')}</Label>
                        <Input
                          id="req-payout-holder"
                          value={payoutAccountHolder}
                          onChange={(e) => setPayoutAccountHolder(e.target.value)}
                        />
                        {errors.payoutAccountHolder && (
                          <p className="text-xs text-[#991B1B] dark:text-red-400">
                            {t(errors.payoutAccountHolder)}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="req-payout-bank">{t('requestAid.payoutBankName')}</Label>
                        <Input
                          id="req-payout-bank"
                          placeholder={payoutMethod === 'ccp' ? 'Algérie Poste' : 'BNA / CPA / AGB'}
                          value={payoutBankName}
                          onChange={(e) => setPayoutBankName(e.target.value)}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="req-payout-number">{t('requestAid.payoutAccountNumber')}</Label>
                        <Input
                          id="req-payout-number"
                          dir="ltr"
                          placeholder={payoutMethod === 'ccp' ? '00799999001234567890' : '00100640030000123456'}
                          value={payoutAccountNumber}
                          onChange={(e) => setPayoutAccountNumber(e.target.value)}
                        />
                        <p className="text-[11px] text-[#526058] dark:text-[#B4C4BA]">
                          {t('requestAid.payoutAccountHint')}
                        </p>
                        {errors.payoutAccountNumber && (
                          <p className="text-xs text-[#991B1B] dark:text-red-400">
                            {t(errors.payoutAccountNumber)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Final Review Box */}
                    <div className="rounded-xl border border-[#DCE5DF] bg-[#F8FAF9] p-4 text-xs dark:border-[#25382F] dark:bg-[#131E19]">
                      <h3 className="flex items-center gap-1.5 font-semibold text-[#202A25] dark:text-[#F2F6F3]">
                        <CheckCircle2 className="h-4 w-4 text-[#176B45] dark:text-[#48B884]" />
                        {t('requestAid.reviewTitle')}
                      </h3>
                      <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <dt className="text-[#526058] dark:text-[#B4C4BA]">{t('requestAid.fullName')}</dt>
                          <dd className="font-medium text-[#202A25] dark:text-[#F2F6F3]">
                            {applicantFullName}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#526058] dark:text-[#B4C4BA]">
                            {t('requestAid.country')} / {t('requestAid.city')}
                          </dt>
                          <dd className="font-medium text-[#202A25] dark:text-[#F2F6F3]">
                            {locationDisplay}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#526058] dark:text-[#B4C4BA]">{t('requestAid.category')}</dt>
                          <dd className="font-medium text-[#202A25] dark:text-[#F2F6F3]">
                            {t(`categories.${category}`)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#526058] dark:text-[#B4C4BA]">
                            {t('requestAid.requestedAmount')}
                          </dt>
                          <dd className="font-semibold text-[#176B45] dark:text-[#48B884] tabular-nums">
                            {formatDzd(Number(requestedAmountDzd) || 0, locale)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#526058] dark:text-[#B4C4BA]">
                            {t('requestAid.maskedPayout')}
                          </dt>
                          <dd className="font-mono font-medium text-[#202A25] dark:text-[#F2F6F3]" dir="ltr">
                            {payoutMethod.toUpperCase()} {maskAccountNumber(payoutAccountNumber)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="flex items-start gap-2.5 rounded-lg border border-[#D9A441]/45 bg-[#D9A441]/10 p-3.5 text-xs leading-relaxed text-[#6F4B08] dark:border-[#D9A441]/40 dark:bg-[#D9A441]/10 dark:text-[#F4D078]">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{t('requestAid.nonGuaranteeNotice')}</span>
                    </div>
                  </div>
                )}

                {submitError && (
                  <p className="text-sm font-medium text-[#991B1B] dark:text-red-400">
                    {submitError}
                  </p>
                )}

                <div className="flex items-center justify-between gap-3 border-t border-[#DCE5DF] pt-5 dark:border-[#25382F]">
                  {step > 1 ? (
                    <Button type="button" variant="outline" onClick={handlePrev}>
                      <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                      {t('requestAid.prevStep')}
                    </Button>
                  ) : (
                    <span />
                  )}

                  {step < 4 ? (
                    <Button key="wizard-next-btn" type="button" onClick={handleNext}>
                      {t('requestAid.nextStep')}
                      <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                    </Button>
                  ) : (
                    <Button
                      key="wizard-submit-btn"
                      type="submit"
                      size="lg"
                      disabled={submitting || uploadingDoc}
                    >
                      {submitting ? t('requestAid.submitting') : t('requestAid.submit')}
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
