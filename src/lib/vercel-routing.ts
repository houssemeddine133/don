import type { PublicBeneficiaryCase } from '../types/database.ts';

/**
 * Normalizes incoming request URLs for Express inside Vercel Serverless Functions.
 * Handles both native rewritten paths (/api/cases/ALG-MED-001) and explicit
 * rewrite query targets (/api/index?__vercel_path=cases/ALG-MED-001&foo=bar).
 */
export function normalizeVercelApiRequestUrl(rawUrl?: string | null): string {
  const input = (rawUrl || '/api').trim();
  const parsed = new URL(input, 'http://localhost');
  const rewrittenPath = parsed.searchParams.get('__vercel_path');

  if (rewrittenPath !== null) {
    parsed.searchParams.delete('__vercel_path');
    const cleanSubPath = rewrittenPath.replace(/^\/+/, '');
    const basePath = cleanSubPath ? `/api/${cleanSubPath}` : '/api';
    const qs = parsed.searchParams.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  }

  if (parsed.pathname === '/api/index') {
    const qs = parsed.searchParams.toString();
    return qs ? `/api?${qs}` : '/api';
  }

  return `${parsed.pathname}${parsed.search}`;
}

/**
 * Merges baseline/local campaigns with live Supabase campaigns so authoritative
 * Supabase totals, statuses, and newly published campaigns always win over stale seeds.
 */
export function mergeCampaignCollections(
  localCases: readonly PublicBeneficiaryCase[],
  supabaseCases: readonly PublicBeneficiaryCase[]
): PublicBeneficiaryCase[] {
  const byCode = new Map<string, PublicBeneficiaryCase>();
  const order: string[] = [];

  for (const item of supabaseCases) {
    const key = (item.publicCode || item.id).trim().toLowerCase();
    if (!key) continue;
    if (!byCode.has(key)) {
      order.push(key);
    }
    byCode.set(key, item);
  }

  for (const item of localCases) {
    const key = (item.publicCode || item.id).trim().toLowerCase();
    if (!key) continue;
    const existing = byCode.get(key);
    if (!existing) {
      order.push(key);
      byCode.set(key, item);
    } else {
      // Preserve any richer local metadata (like local updates) while trusting Supabase amounts/status
      byCode.set(key, {
        ...item,
        ...existing,
        pledgedAmountDzd: Math.max(existing.pledgedAmountDzd, item.pledgedAmountDzd),
        donorsCount: Math.max(existing.donorsCount, item.donorsCount),
        updates: existing.updates && existing.updates.length > 0 ? existing.updates : item.updates,
      });
    }
  }

  return order.map((key) => byCode.get(key)!);
}
