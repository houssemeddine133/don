import { useState, type FormEvent } from 'react';
import { CheckCircle2, Lock, MessageSquareHeart, Star } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Select } from '../components/ui/select';
import { Textarea } from '../components/ui/textarea';
import { useI18n } from '../i18n/I18nContext';
import { useSupabase } from '../contexts/SupabaseContext';
import {
  fetchWithTimeout,
  parseJsonSafely,
  shouldFallbackToDirectSupabase,
} from '../lib/auth-client';
import {
  ALLOWED_FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX_LENGTH,
  FEEDBACK_NAME_MAX_LENGTH,
  validateFeedbackInput,
  type ValidationErrors,
} from '../lib/validation';
import type { FeedbackCategory } from '../types/database';

interface SubmittedSummary {
  id: string;
  rating: number;
  category: FeedbackCategory;
  createdAt: string;
}

export function FeedbackPage() {
  const { t } = useI18n();
  const { client: supabaseClient } = useSupabase();

  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<FeedbackCategory>('suggestion');
  const [message, setMessage] = useState('');

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<SubmittedSummary | null>(null);

  const displayedRating = hoverRating ?? rating;

  const submitDirectSupabaseFeedback = async (): Promise<SubmittedSummary | null> => {
    if (!supabaseClient) return null;
    const recordId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const createdAt = new Date().toISOString();
    const { error } = await supabaseClient.from('feedback').insert({
      id: recordId,
      name: name.trim() || null,
      rating,
      category,
      message: message.trim(),
      status: 'pending',
      created_at: createdAt,
    });
    if (error) return null;
    return {
      id: recordId,
      rating,
      category,
      createdAt,
    };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);

    const validationErrors = validateFeedbackInput({
      name: name.trim() || null,
      rating,
      category,
      message,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const res = await fetchWithTimeout('/api/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          name: name.trim() || null,
          rating,
          category,
          message: message.trim(),
        }),
      });
      const parsed = await parseJsonSafely<{
        feedback?: { id?: string; rating?: number; category?: FeedbackCategory; createdAt?: string };
        errors?: ValidationErrors;
        error?: string;
      }>(res);
      const data = parsed.data;

      if (shouldFallbackToDirectSupabase(res, parsed)) {
        const fallbackSummary = await submitDirectSupabaseFeedback();
        if (fallbackSummary) {
          setSubmitted(fallbackSummary);
          setName('');
          setMessage('');
          setRating(5);
          setCategory('suggestion');
          return;
        }
      }

      if (!res.ok || parsed.nonJsonError || !data?.feedback) {
        if (data?.errors && typeof data.errors === 'object') {
          setErrors(data.errors);
        }
        setServerError(data?.error || parsed.nonJsonError || t('feedback.errorGeneric'));
        return;
      }

      setSubmitted({
        id: String(data?.feedback?.id || ''),
        rating: Number(data?.feedback?.rating || rating),
        category: data?.feedback?.category || category,
        createdAt: String(data?.feedback?.createdAt || new Date().toISOString()),
      });
      setName('');
      setMessage('');
      setRating(5);
      setCategory('suggestion');
    } catch {
      const fallbackSummary = await submitDirectSupabaseFeedback();
      if (fallbackSummary) {
        setSubmitted(fallbackSummary);
        setName('');
        setMessage('');
        setRating(5);
        setCategory('suggestion');
        return;
      }
      setServerError(t('feedback.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wide text-[#A16207] dark:text-amber-400">
          {t('feedback.eyebrow')}
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400 sm:text-4xl">
          {t('feedback.title')}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#57534E] dark:text-stone-400">
          {t('feedback.subtitle')}
        </p>
      </div>

      {submitted ? (
        <Card data-testid="feedback-success-card" className="border-[#065F46]/30 dark:border-emerald-800/70">
          <CardContent className="space-y-5 p-6 sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-semibold text-[#065F46] dark:text-emerald-300">
                  {t('feedback.successTitle')}
                </h2>
                <p className="text-sm leading-relaxed text-[#57534E] dark:text-stone-300">
                  {t('feedback.successBody')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#E2DDD3] bg-[#F7F4EE]/80 px-4 py-3 text-xs dark:border-stone-800 dark:bg-stone-900/70">
              <div className="flex items-center gap-1" aria-label={`${submitted.rating} / 5`}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`h-4 w-4 ${
                      star <= submitted.rating
                        ? 'fill-[#A16207] text-[#A16207] dark:fill-amber-400 dark:text-amber-400'
                        : 'text-[#D6CFC3] dark:text-stone-700'
                    }`}
                  />
                ))}
              </div>
              <span className="font-semibold text-[#065F46] dark:text-emerald-300">
                {t(`feedback.categories.${submitted.category}`)}
              </span>
              {submitted.id && (
                <span className="font-mono text-[#57534E] dark:text-stone-400">
                  {t('feedback.successRef')} {submitted.id.slice(0, 8).toUpperCase()}
                </span>
              )}
            </div>

            <div>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubmitted(null)}
                data-testid="feedback-submit-another"
              >
                {t('feedback.submitAnother')}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageSquareHeart className="h-5 w-5 text-[#065F46] dark:text-emerald-400" />
              {t('feedback.title')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              {/* 1-5 Star Rating */}
              <div className="space-y-2">
                <Label>{t('feedback.ratingLabel')}</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <div
                    role="radiogroup"
                    aria-label={t('feedback.ratingLabel')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DDD3] bg-[#F7F4EE] p-1.5 dark:border-stone-800 dark:bg-stone-900"
                    onMouseLeave={() => setHoverRating(null)}
                  >
                    {[1, 2, 3, 4, 5].map((value) => {
                      const active = value <= displayedRating;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={rating === value}
                          aria-label={`${value} / 5`}
                          data-testid={`feedback-star-${value}`}
                          onClick={() => setRating(value)}
                          onMouseEnter={() => setHoverRating(value)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#065F46] cursor-pointer"
                        >
                          <Star
                            className={`h-6 w-6 transition-colors ${
                              active
                                ? 'fill-[#A16207] text-[#A16207] dark:fill-amber-400 dark:text-amber-400'
                                : 'text-[#A8A29E] dark:text-stone-600'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-sm font-semibold text-[#065F46] dark:text-emerald-400 tabular-nums">
                    {t('feedback.ratingSelected')} {rating} / 5
                  </span>
                </div>
                {errors.rating && (
                  <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">
                    {t(errors.rating)}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                {/* Optional Name */}
                <div className="space-y-1.5">
                  <Label htmlFor="feedback-name">{t('feedback.nameLabel')}</Label>
                  <Input
                    id="feedback-name"
                    data-testid="feedback-name-input"
                    maxLength={FEEDBACK_NAME_MAX_LENGTH}
                    placeholder={t('feedback.namePlaceholder')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  {errors.name && (
                    <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">
                      {t(errors.name)}
                    </p>
                  )}
                </div>

                {/* Category Selector */}
                <div className="space-y-1.5">
                  <Label htmlFor="feedback-category">{t('feedback.categoryLabel')}</Label>
                  <Select
                    id="feedback-category"
                    data-testid="feedback-category-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
                  >
                    {ALLOWED_FEEDBACK_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {t(`feedback.categories.${cat}`)}
                      </option>
                    ))}
                  </Select>
                  {errors.category && (
                    <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">
                      {t(errors.category)}
                    </p>
                  )}
                </div>
              </div>

              {/* Comment / Message */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="feedback-message">{t('feedback.messageLabel')}</Label>
                  <span className="text-xs text-[#57534E] dark:text-stone-400 tabular-nums">
                    {message.trim().length} / {FEEDBACK_MESSAGE_MAX_LENGTH}
                  </span>
                </div>
                <Textarea
                  id="feedback-message"
                  data-testid="feedback-message-input"
                  required
                  maxLength={FEEDBACK_MESSAGE_MAX_LENGTH}
                  placeholder={t('feedback.messagePlaceholder')}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (errors.message) {
                      setErrors((prev) => {
                        const next = { ...prev };
                        delete next.message;
                        return next;
                      });
                    }
                  }}
                />
                {errors.message && (
                  <p
                    data-testid="feedback-message-error"
                    className="text-xs font-medium text-[#991B1B] dark:text-red-400"
                  >
                    {t(errors.message)}
                  </p>
                )}
              </div>

              {/* Privacy Assurance */}
              <div className="flex items-start gap-2.5 rounded-xl border border-[#E2DDD3] bg-[#EDE8DF]/50 p-3.5 text-xs leading-relaxed text-[#57534E] dark:border-stone-800 dark:bg-stone-900/70 dark:text-stone-400">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#065F46] dark:text-emerald-400" />
                <span>{t('feedback.privacyNote')}</span>
              </div>

              {serverError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-[#991B1B] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  {serverError}
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full sm:w-auto"
                disabled={submitting}
                data-testid="feedback-submit-btn"
              >
                {submitting ? t('feedback.submitting') : t('feedback.submitBtn')}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
