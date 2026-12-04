import { useEffect, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronDown, MailCheck, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { useI18n } from '../i18n/I18nContext';

const FAQ_ITEMS = {
  ar: [
    {
      q: 'كيف يتم التحقق من الحملات وطلبات المساعدة؟',
      a: 'يمر كل ملف بمرحلتين: فحص آلي مبدئي لاكتمال البيانات والوثائق، ثم مراجعة يدوية من الإدارة قبل نشر الحملة بشارة التوثيق.',
    },
    {
      q: 'هل يمكنني التبرع بصفة مجهول الهوية؟',
      a: 'نعم، عند التبرع لأي حملة يمكنك تفعيل خيار التبرع المجهول ليُخفى اسمك عن القوائم العامة وعن منظم الحملة مع احتفاظك بالإيصال في حسابك.',
    },
    {
      q: 'كيف تعمل بوابات الدفع في الجزائر (CIB والذهبية)؟',
      a: 'المنصة مهيأة بمعمارية دفع تدعم بطاقة CIB والبطاقة الذهبية والبطاقات الدولية، وعند غياب مفاتيح التاجر الرسمية يتم تسجيل التعهد بإيصال موثق دون أي محاكاة وهمية.',
    },
    {
      q: 'هل تُنشر معلومات المستفيدين الخاصة؟',
      a: 'لا مطلقاً. تُفصل أرقام الهواتف والعناوين والوثائق الشخصية في مخزن خاص ولا يطلع عليها سوى فريق التحقق المخول.',
    },
  ],
  fr: [
    {
      q: 'Comment les campagnes et demandes sont-elles vérifiées ?',
      a: 'Chaque dossier passe un contrôle automatique préliminaire suivi d’une vérification manuelle des pièces justificatives par un administrateur.',
    },
    {
      q: 'Puis-je effectuer un don anonyme ?',
      a: 'Oui, cochez « Faire un don anonyme » dans le formulaire de don. Votre identité reste masquée publiquement tout en conservant votre reçu personnel.',
    },
    {
      q: 'Comment fonctionnent les paiements CIB et Edahabia ?',
      a: 'La plateforme intègre l’architecture SATIM CIB, Algérie Poste Edahabia et cartes internationales, sans jamais simuler de faux paiement lorsque les clés marchandes sont absentes.',
    },
    {
      q: 'Les coordonnées des bénéficiaires sont-elles publiques ?',
      a: 'Jamais. Les contacts personnels et justificatifs privés sont isolés dans un stockage protégé accessible uniquement aux vérificateurs.',
    },
  ],
  en: [
    {
      q: 'How are campaigns and assistance requests verified?',
      a: 'Every submission undergoes automated preliminary integrity checks followed by manual administrator inspection of private supporting documents before publishing.',
    },
    {
      q: 'Can I donate anonymously?',
      a: 'Yes. Select "Donate anonymously" during checkout to hide your name from public campaign pages and organizer lists while keeping your official receipt.',
    },
    {
      q: 'How do CIB, Edahabia, and international cards work?',
      a: 'Our payment layer is architected for SATIM CIB, Algérie Poste Edahabia, and international cards. When merchant credentials are not configured, donations are safely recorded as verified pledge intents.',
    },
    {
      q: 'Are beneficiary personal details ever published?',
      a: 'Never. Private contact details and identity documents remain separated from public listings and protected by strict role access controls.',
    },
  ],
};

export function ContactFaqPage() {
  const { t, locale } = useI18n();
  const location = useLocation();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const pathMap: Record<string, string> = {
      '/faq': 'faq-section',
      '/privacy': 'privacy-section',
      '/terms': 'terms-section',
      '/guidelines': 'guidelines-section',
    };
    const targetId = pathMap[location.pathname];
    if (targetId) {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.pathname]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setTicketId(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, subject, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to send message.');
        return;
      }
      setTicketId(data.ticket.id);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch {
      setError('Network error sending message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wide text-[#A16207] dark:text-amber-400">
          {t('contactFaq.eyebrow')}
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#065F46] dark:text-emerald-400 sm:text-4xl">
          {t('contactFaq.title')}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#57534E] dark:text-stone-400">
          {t('contactFaq.subtitle')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Contact Support Form */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-lg">{t('contactFaq.contactTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="sup-name">{t('contactFaq.name')}</Label>
                <Input
                  id="sup-name"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sup-email">{t('contactFaq.email')}</Label>
                <Input
                  id="sup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sup-subject">{t('contactFaq.subject')}</Label>
                <Input
                  id="sup-subject"
                  required
                  minLength={3}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sup-message">{t('contactFaq.message')}</Label>
                <Textarea
                  id="sup-message"
                  required
                  minLength={10}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              {ticketId && (
                <div className="flex items-center gap-2 rounded-lg border border-[#065F46]/30 bg-[#ECFDF5] p-3 text-xs font-medium text-[#065F46] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <MailCheck className="h-4 w-4 shrink-0" />
                  <span>
                    {t('contactFaq.sendSuccess')} <strong className="font-mono">{ticketId}</strong>
                  </span>
                </div>
              )}

              {error && (
                <p className="text-xs font-medium text-[#991B1B] dark:text-red-400">{error}</p>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {t('contactFaq.sendBtn')}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* FAQ Accordion */}
        <Card id="faq-section" className="scroll-mt-24 lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-lg">{t('contactFaq.faqTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[#E2DDD3] dark:divide-stone-800">
            {FAQ_ITEMS[locale].map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-3.5 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-start text-sm font-semibold text-[#1C1917] dark:text-stone-100 cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-[#065F46] dark:text-emerald-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2 text-sm leading-relaxed text-[#57534E] dark:text-stone-400">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Legal & Policy Sections */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <Card id="privacy-section" className="scroll-mt-24">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
              {t('contactFaq.privacyTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-[#57534E] dark:text-stone-400">
            All personal contact details, national references, and uploaded verification documents are
            stored in access-restricted private tables and folders. Public campaign pages expose only
            anonymized reference codes, wilaya regions, and verified summaries.
          </CardContent>
        </Card>

        <Card id="terms-section" className="scroll-mt-24">
          <CardHeader>
            <CardTitle className="text-base">{t('contactFaq.termsTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-[#57534E] dark:text-stone-400">
            Campaign organizers must obtain administrator verification prior to launching public
            fundraisers. Misrepresentation or falsified supporting records leads to immediate account
            suspension and audit review.
          </CardContent>
        </Card>

        <Card id="guidelines-section" className="scroll-mt-24">
          <CardHeader>
            <CardTitle className="text-base">{t('contactFaq.guidelinesTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-[#57534E] dark:text-stone-400">
            Zakat allocations are strictly directed to eligible categories without administrative
            deductions. Every contribution issues a numbered receipt and updates live platform
            transparency metrics.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
