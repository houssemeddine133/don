import { useState } from 'react';
import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import { Button } from '../ui/button';
import { useI18n } from '../../i18n/I18nContext';

interface ShareButtonsProps {
  campaignId: string;
  title: string;
  compact?: boolean;
}

export function ShareButtons({ campaignId, title, compact = false }: ShareButtonsProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/campaigns/${campaignId}`
      : `/campaigns/${campaignId}`;

  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(`${t('brand')} — ${title}`);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodedText}%20${encodedUrl}`;
  const facebookHref = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
  const xHref = `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`;

  if (compact) {
    return (
      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${t('campaignDetail.shareWhatsApp')}: ${title}`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#DCE5DF] bg-white text-[#176B45] transition-colors hover:bg-[#E8F5ED] dark:border-[#25382F] dark:bg-[#131E19] dark:text-[#48B884] dark:hover:bg-[#1A2821] shrink-0"
      >
        <MessageCircle className="h-4 w-4" />
      </a>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild size="sm" className="bg-[#15803D] text-white hover:bg-[#166534]">
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
          <MessageCircle className="h-4 w-4" />
          {t('campaignDetail.shareWhatsApp')}
        </a>
      </Button>

      <Button asChild size="sm" variant="outline">
        <a href={facebookHref} target="_blank" rel="noopener noreferrer">
          <Share2 className="h-4 w-4" />
          {t('campaignDetail.shareFacebook')}
        </a>
      </Button>

      <Button asChild size="sm" variant="outline">
        <a href={xHref} target="_blank" rel="noopener noreferrer">
          {t('campaignDetail.shareX')}
        </a>
      </Button>

      <Button type="button" size="sm" variant="secondary" onClick={handleCopy}>
        {copied ? <Check className="h-4 w-4 text-[#176B45] dark:text-[#48B884]" /> : <Copy className="h-4 w-4" />}
        {copied ? t('campaignDetail.copied') : t('campaignDetail.copyLink')}
      </Button>
    </div>
  );
}
