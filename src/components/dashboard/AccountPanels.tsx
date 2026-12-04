import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Check, UserCog } from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select } from '../ui/select';
import { Textarea } from '../ui/textarea';
import { useI18n } from '../../i18n/I18nContext';
import { useAuth } from '../../contexts/AuthContext';
import { ALGERIA_WILAYAS, SUPPORTED_COUNTRIES } from '../../lib/validation';
import type { Locale, NotificationRecord } from '../../types/database';

export function NotificationsPanel({
  notifications,
  onMarkRead,
}: {
  notifications: NotificationRecord[];
  onMarkRead: (id: string) => void;
}) {
  const { t } = useI18n();

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Bell className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
          {t('dashboards.notificationsTitle')}
        </CardTitle>
        <span className="font-mono text-xs text-[#57534E] dark:text-stone-400 tabular-nums">
          {notifications.filter((n) => !n.isRead).length}
        </span>
      </CardHeader>
      <CardContent>
        {notifications.length === 0 ? (
          <p className="text-sm text-[#57534E] dark:text-stone-400">
            {t('dashboards.noNotifications')}
          </p>
        ) : (
          <ul className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
            {notifications.slice(0, 8).map((n) => (
              <li
                key={n.id}
                className={`py-3 first:pt-0 last:pb-0 ${n.isRead ? 'opacity-70' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                      {n.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#57534E] dark:text-stone-400">
                      {n.body}
                    </p>
                  </div>
                  {!n.isRead && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() => onMarkRead(n.id)}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t('dashboards.markRead')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function ProfileEditorCard() {
  const { t } = useI18n();
  const { user, updateProfile } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [country, setCountry] = useState(user?.country || 'Algeria');
  const [wilaya, setWilaya] = useState(user?.wilaya || 'Algiers');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [preferredLocale, setPreferredLocale] = useState<Locale>(user?.preferredLocale || 'ar');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setCountry(user.country || 'Algeria');
      setWilaya(user.wilaya || 'Algiers');
      setPhone(user.phone || '');
      setBio(user.bio || '');
      setPreferredLocale(user.preferredLocale || 'ar');
    }
  }, [user]);

  if (!user) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    setError(null);
    const res = await updateProfile({
      fullName,
      country,
      wilaya,
      phone: phone.trim(),
      bio: bio.trim(),
      preferredLocale,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Unable to save profile.');
      return;
    }
    setStatus(t('dashboards.profileSaved'));
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <UserCog className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
          {t('dashboards.profileTitle')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prof-name">{t('auth.fullName')}</Label>
              <Input
                id="prof-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prof-phone">{t('dashboards.phone')}</Label>
              <Input
                id="prof-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+213 550 00 00 00"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prof-country">{t('auth.country')}</Label>
              <Select
                id="prof-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              >
                {SUPPORTED_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`countries.${c}`) || c}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prof-wilaya">{t('auth.wilaya')}</Label>
              {country === 'Algeria' ? (
                <Select
                  id="prof-wilaya"
                  value={wilaya}
                  onChange={(e) => setWilaya(e.target.value)}
                >
                  {ALGERIA_WILAYAS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  id="prof-wilaya"
                  value={wilaya}
                  onChange={(e) => setWilaya(e.target.value)}
                />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prof-bio">{t('dashboards.bio')}</Label>
            <Textarea
              id="prof-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>

          {status && (
            <p className="text-xs font-medium text-[#065F46] dark:text-emerald-400">{status}</p>
          )}
          {error && <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">{error}</p>}

          <Button type="submit" size="sm" disabled={saving}>
            {t('dashboards.saveProfile')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
