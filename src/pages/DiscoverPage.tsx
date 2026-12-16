import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Select } from '../components/ui/select';
import { BeneficiaryCaseCard } from '../components/cases/BeneficiaryCaseCard';
import { PledgeDialog } from '../components/cases/PledgeDialog';
import { useI18n } from '../i18n/I18nContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { getDonationCases } from '../services/campaignService';
import { INITIAL_VERIFIED_CASES } from '../data/cases';
import {
  ALGERIA_WILAYAS,
  ALLOWED_CATEGORIES,
  ALLOWED_DONATION_TYPES,
  ALLOWED_URGENCIES,
  SUPPORTED_COUNTRIES,
} from '../lib/validation';
import type {
  CampaignUrgency,
  CaseCategory,
  DonationTypeFilter,
  PublicBeneficiaryCase,
} from '../types/database';
import { cn } from '../lib/utils';

export function DiscoverPage() {
  const { t, locale } = useI18n();
  const { client: supabaseClient } = useSupabase();
  const [cases, setCases] = useState<PublicBeneficiaryCase[]>(INITIAL_VERIFIED_CASES);
  const [categoryFilter, setCategoryFilter] = useState<'all' | CaseCategory>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [wilayaFilter, setWilayaFilter] = useState<string>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<'all' | CampaignUrgency>('all');
  const [donationTypeFilter, setDonationTypeFilter] = useState<'all' | DonationTypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCase, setSelectedCase] = useState<PublicBeneficiaryCase | null>(null);

  // Fetch all active verified cases so donors can filter by category, wilaya, or urgency
  useEffect(() => {
    let active = true;
    getDonationCases(supabaseClient)
      .then((data) => {
        if (active) {
          setCases(data.cases);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [supabaseClient]);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (countryFilter !== 'all' && item.country !== countryFilter) {
        return false;
      }
      if (wilayaFilter !== 'all' && item.wilaya !== wilayaFilter) {
        return false;
      }
      if (urgencyFilter !== 'all' && item.urgency !== urgencyFilter) {
        return false;
      }
      if (
        donationTypeFilter !== 'all' &&
        item.donationType !== donationTypeFilter &&
        item.donationType !== 'both'
      ) {
        return false;
      }
      if (q) {
        const haystack = [
          item.publicCode,
          item.country,
          item.wilaya,
          t(`categories.${item.category}`),
          item.title[locale],
          item.summary[locale],
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    cases,
    categoryFilter,
    countryFilter,
    wilayaFilter,
    urgencyFilter,
    donationTypeFilter,
    searchQuery,
    locale,
    t,
  ]);

  const resetFilters = () => {
    setCategoryFilter('all');
    setCountryFilter('all');
    setWilayaFilter('all');
    setUrgencyFilter('all');
    setDonationTypeFilter('all');
    setSearchQuery('');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#176B45] dark:text-[#48B884] sm:text-4xl">
          {t('discover.title')}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#526058] dark:text-[#B4C4BA]">
          {t('discover.subtitle')}
        </p>
      </div>

      {/* Filter Bar */}
      <div className="mt-8 space-y-4 rounded-2xl border border-[#DCE5DF] bg-white p-5 shadow-xs dark:border-[#25382F] dark:bg-[#131E19]">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute start-3.5 top-3.5 h-4 w-4 text-[#6B7A72]" />
            <Input
              type="search"
              aria-label={t('discover.searchPlaceholder')}
              placeholder={t('discover.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="ps-10"
            />
          </div>

          <Select
            aria-label={t('discover.allCountries')}
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
          >
            <option value="all">{t('discover.allCountries')}</option>
            {SUPPORTED_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {t(`countries.${c}`) || c}
              </option>
            ))}
          </Select>

          <Select
            aria-label={t('discover.allUrgencies')}
            value={urgencyFilter}
            onChange={(e) => setUrgencyFilter(e.target.value as 'all' | CampaignUrgency)}
          >
            <option value="all">{t('discover.allUrgencies')}</option>
            {ALLOWED_URGENCIES.map((u) => (
              <option key={u} value={u}>
                {t(`urgencies.${u}`)}
              </option>
            ))}
          </Select>

          <Select
            aria-label={t('discover.allDonationTypes')}
            value={donationTypeFilter}
            onChange={(e) => setDonationTypeFilter(e.target.value as 'all' | DonationTypeFilter)}
          >
            <option value="all">{t('discover.allDonationTypes')}</option>
            {ALLOWED_DONATION_TYPES.map((dt) => (
              <option key={dt} value={dt}>
                {t(`discover.${dt}`)}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Interactive Category Segmented Filter */}
          <div role="group" aria-label="Category filter" className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              aria-pressed={categoryFilter === 'all'}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                categoryFilter === 'all'
                  ? 'bg-[#176B45] text-white'
                  : 'bg-[#EFF4F1] text-[#202A25] hover:bg-[#E8F5ED] dark:bg-[#192821] dark:text-[#F2F6F3] dark:hover:bg-[#25382F]'
              )}
            >
              {t('discover.allCategories')}
            </button>

            {ALLOWED_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                aria-pressed={categoryFilter === cat}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                  categoryFilter === cat
                    ? 'bg-[#176B45] text-white'
                    : 'bg-[#EFF4F1] text-[#202A25] hover:bg-[#E8F5ED] dark:bg-[#192821] dark:text-[#F2F6F3] dark:hover:bg-[#25382F]'
                )}
              >
                {t(`categories.${cat}`)}
              </button>
            ))}
          </div>

          <div className="w-full sm:w-48">
            <Select
              aria-label={t('discover.allWilayas')}
              value={wilayaFilter}
              onChange={(e) => setWilayaFilter(e.target.value)}
            >
              <option value="all">{t('discover.allWilayas')}</option>
              {ALGERIA_WILAYAS.map((wilaya) => (
                <option key={wilaya} value={wilaya}>
                  {wilaya}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      {/* Results Grid or Empty State */}
      {filteredCases.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-[#DCE5DF] bg-white p-12 text-center dark:border-[#25382F] dark:bg-[#131E19]">
          <h2 className="text-lg font-semibold text-[#202A25] dark:text-[#F2F6F3]">
            {t('discover.emptyTitle')}
          </h2>
          <p className="mt-2 text-sm text-[#526058] dark:text-[#B4C4BA]">
            {t('discover.emptyBody')}
          </p>
          <Button type="button" variant="outline" className="mt-6" onClick={resetFilters}>
            {t('discover.resetFilters')}
          </Button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredCases.map((item) => (
            <BeneficiaryCaseCard
              key={item.id}
              item={item}
              onSelectCase={(c) => setSelectedCase(c)}
            />
          ))}
        </div>
      )}

      <PledgeDialog
        selectedCase={selectedCase}
        onClose={() => setSelectedCase(null)}
        onPledgeSuccess={(updated) => {
          setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        }}
      />
    </div>
  );
}
