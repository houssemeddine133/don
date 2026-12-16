import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useI18n } from '../i18n/I18nContext';
import { calculateZakat, DEFAULT_NISAB_THRESHOLD_DZD } from '../lib/zakat';
import { formatDzd } from '../lib/utils';

export function CalculatorPage() {
  const { t, locale } = useI18n();
  const [cash, setCash] = useState('1200000');
  const [metals, setMetals] = useState('0');
  const [investments, setInvestments] = useState('0');
  const [inventory, setInventory] = useState('0');
  const [debts, setDebts] = useState('100000');
  const [nisab, setNisab] = useState(String(DEFAULT_NISAB_THRESHOLD_DZD));

  const result = useMemo(
    () =>
      calculateZakat({
        cashAndBankDzd: Number(cash) || 0,
        goldSilverValueDzd: Number(metals) || 0,
        investmentsDzd: Number(investments) || 0,
        businessInventoryDzd: Number(inventory) || 0,
        shortTermDebtsDzd: Number(debts) || 0,
        nisabThresholdDzd: Number(nisab) || DEFAULT_NISAB_THRESHOLD_DZD,
      }),
    [cash, metals, investments, inventory, debts, nisab]
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#176B45] dark:text-[#48B884]">
          {t('calculator.eyebrow')}
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#202A25] dark:text-[#F2F6F3] sm:text-4xl">
          {t('calculator.title')}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
          {t('calculator.subtitle')}
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>{t('calculator.title')}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="zakat-cash">{t('calculator.cash')}</Label>
              <Input
                id="zakat-cash"
                type="number"
                min={0}
                value={cash}
                onChange={(e) => setCash(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="zakat-metals">{t('calculator.metals')}</Label>
              <Input
                id="zakat-metals"
                type="number"
                min={0}
                value={metals}
                onChange={(e) => setMetals(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="zakat-investments">{t('calculator.investments')}</Label>
              <Input
                id="zakat-investments"
                type="number"
                min={0}
                value={investments}
                onChange={(e) => setInvestments(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="zakat-inventory">{t('calculator.inventory')}</Label>
              <Input
                id="zakat-inventory"
                type="number"
                min={0}
                value={inventory}
                onChange={(e) => setInventory(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="zakat-debts">{t('calculator.debts')}</Label>
              <Input
                id="zakat-debts"
                type="number"
                min={0}
                value={debts}
                onChange={(e) => setDebts(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="zakat-nisab">{t('calculator.nisab')}</Label>
              <Input
                id="zakat-nisab"
                type="number"
                min={1}
                value={nisab}
                onChange={(e) => setNisab(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="border-[#176B45] bg-[#124D33] text-white dark:border-[#25382F] dark:bg-[#131E19] lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-white">{t('calculator.summaryTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between border-b border-white/15 pb-3 text-sm">
              <span className="text-[#E8F5ED]">{t('calculator.grossAssets')}</span>
              <span className="font-mono font-medium tabular-nums">
                {formatDzd(result.grossZakatableAssetsDzd, locale)}
              </span>
            </div>

            <div className="flex items-center justify-between border-b border-white/15 pb-3 text-sm">
              <span className="text-[#E8F5ED]">{t('calculator.netAssets')}</span>
              <span className="font-mono font-medium tabular-nums">
                {formatDzd(result.netZakatableAssetsDzd, locale)}
              </span>
            </div>

            <div className="rounded-lg bg-white/10 p-3.5 text-sm">
              {result.isAboveNisab ? (
                <span className="font-medium text-[#F4D078]">{t('calculator.statusAbove')}</span>
              ) : (
                <span className="font-medium text-[#E8F5ED]">{t('calculator.statusBelow')}</span>
              )}
            </div>

            <div className="pt-2">
              <p className="text-xs uppercase tracking-wider text-[#E8F5ED]">
                {t('calculator.zakatDue')}
              </p>
              <p className="mt-1 font-display text-4xl font-semibold text-white tabular-nums">
                {formatDzd(result.zakatDueDzd, locale)}
              </p>
            </div>

            <Button
              asChild
              size="lg"
              className="w-full bg-[#D9A441] text-[#202A25] hover:bg-[#C69334] font-semibold"
            >
              <Link to="/discover">
                {t('calculator.allocateCta')}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
