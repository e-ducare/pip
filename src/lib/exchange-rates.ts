import "server-only";

import { pool } from "./db";
import type { ProjectCurrency } from "./project-validation";

export type ExchangeRatesResult = {
  rateToUsd: number;
  rateToEur: number;
  source: "live" | "cache" | "fallback";
  fetchedAt: string;
};

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// Conservative static fallbacks used only if both live FX API and DB cache are unavailable.
const FALLBACK_RATES: Record<ProjectCurrency, { rateToUsd: number; rateToEur: number }> = {
  USD: { rateToUsd: 1, rateToEur: 0.92 },
  EUR: { rateToUsd: 1.09, rateToEur: 1 },
  TZS: { rateToUsd: 0.00038, rateToEur: 0.00035 },
  VND: { rateToUsd: 0.000039, rateToEur: 0.000036 },
};

async function readCachedRate(
  currency: ProjectCurrency,
): Promise<{ rateToUsd: number; rateToEur: number; fetchedAt: Date } | null> {
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{
      rate_to_usd: string;
      rate_to_eur: string;
      fetched_at: Date | string;
    }>(
      `select rate_to_usd::text as rate_to_usd, rate_to_eur::text as rate_to_eur, fetched_at
       from public.exchange_rates
       where currency = $1`,
      [currency],
    );
    const row = rows[0];
    if (!row) return null;
    const rateToUsd = Number(row.rate_to_usd);
    const rateToEur = Number(row.rate_to_eur);
    if (!Number.isFinite(rateToUsd) || rateToUsd <= 0) return null;
    if (!Number.isFinite(rateToEur) || rateToEur <= 0) return null;
    return { rateToUsd, rateToEur, fetchedAt: new Date(row.fetched_at) };
  } catch {
    return null;
  } finally {
    client.release();
  }
}

async function writeCachedRate(
  currency: ProjectCurrency,
  rateToUsd: number,
  rateToEur: number,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(
      `insert into public.exchange_rates (currency, rate_to_usd, rate_to_eur, fetched_at)
       values ($1, $2, $3, now())
       on conflict (currency) do update
       set rate_to_usd = excluded.rate_to_usd,
           rate_to_eur = excluded.rate_to_eur,
           fetched_at = now()`,
      [currency, rateToUsd, rateToEur],
    );
  } catch {
    // Non-fatal: failing to cache should not block saving the form.
  } finally {
    client.release();
  }
}

async function fetchLiveRate(
  currency: ProjectCurrency,
): Promise<{ rateToUsd: number; rateToEur: number } | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`https://open.er-api.com/v6/latest/${currency}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      result?: string;
      rates?: Record<string, number>;
    };
    if (payload.result !== "success" || !payload.rates) return null;

    const rateToUsd = currency === "USD" ? 1 : payload.rates.USD;
    const rateToEur = currency === "EUR" ? 1 : payload.rates.EUR;
    if (
      typeof rateToUsd !== "number" ||
      !Number.isFinite(rateToUsd) ||
      rateToUsd <= 0 ||
      typeof rateToEur !== "number" ||
      !Number.isFinite(rateToEur) ||
      rateToEur <= 0
    ) {
      return null;
    }

    return { rateToUsd, rateToEur };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches latest USD/EUR exchange rates for the given project currency.
 * Uses the DB cache (24h TTL) unless `forceRefresh` is true (e.g., final Submit).
 */
export async function getExchangeRates(
  currency: ProjectCurrency,
  options: { forceRefresh?: boolean } = {},
): Promise<ExchangeRatesResult> {
  const cached = await readCachedRate(currency);
  if (!options.forceRefresh && cached && Date.now() - cached.fetchedAt.getTime() < CACHE_TTL_MS) {
    return {
      rateToUsd: cached.rateToUsd,
      rateToEur: cached.rateToEur,
      source: "cache",
      fetchedAt: cached.fetchedAt.toISOString(),
    };
  }

  const live = await fetchLiveRate(currency);
  if (live) {
    await writeCachedRate(currency, live.rateToUsd, live.rateToEur);
    return {
      rateToUsd: live.rateToUsd,
      rateToEur: live.rateToEur,
      source: "live",
      fetchedAt: new Date().toISOString(),
    };
  }

  if (cached) {
    return {
      rateToUsd: cached.rateToUsd,
      rateToEur: cached.rateToEur,
      source: "cache",
      fetchedAt: cached.fetchedAt.toISOString(),
    };
  }

  const fallback = FALLBACK_RATES[currency];
  return {
    rateToUsd: fallback.rateToUsd,
    rateToEur: fallback.rateToEur,
    source: "fallback",
    fetchedAt: new Date().toISOString(),
  };
}
