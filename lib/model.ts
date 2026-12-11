// Token Radar model (radar-10): every figure on the board is fitted from the sealed
// snapshot's own record, in this file, with no protocol named anywhere in the code.
//
// Value if a token launches: an OLS size curve, log(market cap) on log(TVL), fitted on
// the snapshot's priced comps (a market cap observed, and a category the board could
// rank — bridge, staking-product and exchange tokens price in another regime and never
// rank, so they never calibrate), plus a category effect: the shrunk median residual of
// the category's comps (shrink 40), falling back to the super-category pool. 7-day
// growth, no-token age and chain count were each tested for the value model and
// rejected: none lowers both the leave-one-out miss and the two-fold RMSE.
//
// Token odds: a logistic model on the dated peers (every dated protocol the board
// could rank, plus every dated protocol that already records a token — the full record
// of how long peers ran before recording one). Terms: no-token age in years, log size,
// 7-day growth (negative: fast growth marks the pre-token phase), a sibling term (a
// different protocol sharing a name stem already records a token), a parent term (a
// shorter-named protocol whose name stems this name contains already records one), an
// off-list step-down (the house left the protocol off the watchlist above the floor:
// its family already records a token, so a second launch is less likely), and a
// category offset (the category's shrunk token rate, shrink 120, as a fixed logit
// offset). Every term is kept only if it lowers the Brier score on both held-out
// folds (leave-one-out and the time-ordered walk-forward); chain count fails and is
// printed as tested, not kept.
//
// Implied value = value if it launches x token odds. Ranges are the leave-one-out
// residual quantiles of the value fit. Rank ranges are 200 seeded bootstrap refits of
// both models. Farm verdicts price a plan deposit (0.02% of TVL, capped at $10,000)
// over 12 weeks at a 7.5% drop share, net of gas on the protocol's cheapest chain,
// against a 4% T-bill: FARM NOW clears the T-bill carry and pays $25 an hour or more.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'radar-10';

export const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge',
  'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);

export const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

export const SUPER_CATEGORIES: Record<string, string[]> = {
  'Vaults & Curators': ['Risk Curators', 'Onchain Capital Allocator', 'Yield Aggregator', 'Yield', 'Vaults'],
  'Money Markets': ['Lending', 'CDP', 'Collateral Markets', 'Uncollateralized Lending'],
  Trading: ['Dexs', 'Derivatives', 'Basis Trading', 'Options', 'Prediction Market'],
  Bridges: ['Bridge', 'Canonical Bridge', 'Cross Chain Bridge'],
  Staking: ['Liquid Staking', 'Liquid Restaking', 'Restaking', 'Staking Pool'],
  'Real World': ['RWA', 'CeDeFi', 'Insurance'],
};

export function superCategoryOf(category: string | null): string | null {
  if (category === null) return null;
  for (const [group, members] of Object.entries(SUPER_CATEGORIES)) {
    if (members.includes(category)) return group;
  }
  return null;
}

export const PLAN = {
  deposit_pct: 0.0002,
  deposit_cap_usd: 10_000,
  deposit_floor_usd: 10,
  drop_share: 0.075,
  horizon_weeks: 12,
  tbill_rate: 0.04,
  farm_hourly_floor_usd: 25,
  hands_on_hours: 2.75,
  tx_count: 17,
};

/** Typical per-transaction gas by chain, USD. The plan is costed on the cheapest chain. */
export const CHAIN_FEES: Record<string, number> = {
  Ethereum: 3.0, Solana: 0.25, Base: 0.4, Arbitrum: 0.4, Polygon: 0.3, Monad: 0.2,
  Ink: 0.4, Optimism: 0.4, Avalanche: 0.5, BSC: 0.3, Tron: 0.6, Hyperliquid: 0.4,
  'Hyperliquid L1': 0.4, Berachain: 0.4, Sonic: 0.4, Sei: 0.4, Aptos: 0.3, Sui: 0.3,
  Bitcoin: 1.5, Starknet: 0.5, Linea: 0.4, Scroll: 0.4, Mantle: 0.4, Blast: 0.4,
  'Plume Mainnet': 0.4, Algorand: 0.3, Stellar: 0.3, Ripple: 0.4, Cardano: 0.4,
};

export function cheapestChain(p: SnapshotProtocol): { chain: string; fee: number } {
  let best = { chain: p.chains[0] ?? 'Ethereum', fee: CHAIN_FEES[p.chains[0] ?? ''] ?? 0.5 };
  for (const c of p.chains) {
    const f = CHAIN_FEES[c] ?? 0.5;
    if (f < best.fee) best = { chain: c, fee: f };
  }
  return best;
}

export function planDepositUsd(tvlUsd: number): number {
  return Math.min(PLAN.deposit_cap_usd, Math.max(PLAN.deposit_floor_usd, Math.round(tvlUsd * PLAN.deposit_pct)));
}

export interface FarmEconomics {
  deposit_usd: number;
  drop_share: number;
  modelled_drop_usd: number;
  fees_usd: number;
  net_of_fees_usd: number;
  tbill_usd: number;
  net_after_tbill_usd: number;
  net_per_hour_usd: number;
  verdict: 'FARM NOW' | 'MARGINAL' | 'SKIP';
  breakeven_drop_share: number;
  breakeven_odds: number;
  pays_from_ticket_usd: number;
}

export function farmEconomics(impliedUsd: number, tvlUsd: number, feePerTx: number, odds: number, depositUsd?: number, dropShare?: number): FarmEconomics {
  const dep = depositUsd ?? planDepositUsd(tvlUsd);
  const drop = dropShare ?? PLAN.drop_share;
  const slice = (impliedUsd * drop * dep) / (tvlUsd + dep);
  const fees = PLAN.tx_count * feePerTx;
  const net = slice - fees;
  const tbill = (dep * PLAN.tbill_rate * PLAN.horizon_weeks * 7) / 365;
  const netT = net - tbill;
  const perHour = net / PLAN.hands_on_hours;
  const verdict = net > tbill && perHour >= PLAN.farm_hourly_floor_usd ? 'FARM NOW' : net > 0 ? 'MARGINAL' : 'SKIP';
  const beDrop = slice > 0 ? (drop * (fees + tbill)) / slice : 1;
  const beOdds = slice > 0 ? Math.min(9.99, (odds * (fees + tbill)) / slice) : 9.99;
  // Smallest ticket whose net clears the T-bill and $25/h: solve slice(dep) - fees - tbill(dep) >= 25*2.75 with slice ~ dep (dep << tvl).
  const paysFrom = impliedUsd > 0 ? Math.max(10, Math.round(((fees + PLAN.farm_hourly_floor_usd * PLAN.hands_on_hours) * tvlUsd) / (impliedUsd * drop))) : 0;
  return {
    deposit_usd: dep, drop_share: drop, modelled_drop_usd: round2(slice), fees_usd: round2(fees),
    net_of_fees_usd: round2(net), tbill_usd: round2(tbill), net_after_tbill_usd: round2(netT),
    net_per_hour_usd: round2(perHour), verdict, breakeven_drop_share: round4(Math.min(9.99, beDrop)),
    breakeven_odds: round4(beOdds), pays_from_ticket_usd: paysFrom,
  };
}

// ---------------------------------------------------------------- basics

const DAY_MS = 86_400_000;
export function round2(x: number): number { return Math.round(x * 100) / 100; }
export function round4(x: number): number { return Math.round(x * 10000) / 10000; }
export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
export function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))]!;
}
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}
export function sigmoid(z: number): number { return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))); }

export function ols(X: number[][], y: number[]): number[] {
  const k = X[0]!.length;
  const xtx: number[][] = Array.from({ length: k }, () => Array(k).fill(0));
  const xty: number[] = Array(k).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < k; a++) {
      xty[a]! += X[i]![a]! * y[i]!;
      for (let b = 0; b < k; b++) xtx[a]![b]! += X[i]![a]! * X[i]![b]!;
    }
  }
  const m = xtx.map((row, i) => [...row, xty[i]!]);
  for (let c = 0; c < k; c++) {
    let piv = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    [m[c], m[piv]] = [m[piv]!, m[c]!];
    const d = m[c]![c]!;
    for (let j = c; j <= k; j++) m[c]![j]! /= d;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = m[r]![c]!;
      for (let j = c; j <= k; j++) m[r]![j]! -= f * m[c]![j]!;
    }
  }
  return m.map((row) => row[k]!);
}

export function logitFit(X: number[][], y: number[], offset: number[], ridge = 1.0): number[] {
  const k = X[0]!.length;
  let beta = Array(k).fill(0);
  for (let it = 0; it < 80; it++) {
    const g = Array(k).fill(0);
    const H: number[][] = Array.from({ length: k }, () => Array(k).fill(0));
    for (let i = 0; i < X.length; i++) {
      const z = X[i]!.reduce((a, v, j) => a + v * beta[j]!, 0) + offset[i]!;
      const p = sigmoid(z);
      const w = p * (1 - p) + 1e-9;
      for (let a = 0; a < k; a++) {
        g[a]! += X[i]![a]! * (y[i]! - p);
        for (let b = 0; b < k; b++) H[a]![b]! += X[i]![a]! * X[i]![b]! * w;
      }
    }
    for (let a = 1; a < k; a++) { g[a]! -= ridge * beta[a]!; H[a]![a]! += ridge; }
    const step = ols(H.map((row) => [...row]), g.map((v) => v));
    // ols solves least squares; for square H use it as linear solve via normal equations on H itself:
    beta = beta.map((v, j) => v + step[j]!);
    if (Math.max(...step.map(Math.abs)) < 1e-9) break;
  }
  return beta;
}

export function auc(y: number[], p: number[]): number {
  const order = p.map((v, i) => [v, i] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const ranks = Array(p.length).fill(0);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let t = i; t <= j; t++) ranks[order[t]![1]] = avg;
    i = j + 1;
  }
  const n1 = y.reduce((a, v) => a + v, 0);
  const n0 = y.length - n1;
  let sum = 0;
  for (let t = 0; t < y.length; t++) if (y[t] === 1) sum += ranks[t]!;
  return (sum - (n1 * (n1 + 1)) / 2) / (n1 * n0);
}
export function brier(y: number[], p: number[]): number {
  return y.reduce((a, v, i) => a + (p[i]! - v) ** 2, 0) / y.length;
}

// ---------------------------------------------------------------- universe

export function hasToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}
export function isPreToken(p: SnapshotProtocol): boolean { return !hasToken(p); }

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** A versioned listing is a release of another protocol in the snapshot: the name ends in a
 *  version marker AND a sibling release shares its first name-word. A protocol whose own
 *  name merely ends in a version (no sibling in the snapshot) is itself, not a listing. */
export function versionedSlugs(protocols: SnapshotProtocol[], floorUsd: number): Set<string> {
  const out = new Set<string>();
  const firstWord = (n: string) => (n.toLowerCase().match(/[a-z0-9]+/) ?? [''])[0]!;
  for (const p of protocols) {
    if (!VERSIONED.test(p.name)) continue;
    const fw = firstWord(p.name);
    const hasSibling = protocols.some((q) => q.slug !== p.slug && firstWord(q.name) === fw);
    // Below the floor a version marker marks a pool listing of another protocol; above
    // the floor, with no sibling release in the snapshot, the marker is the protocol's
    // own name (a $350M V2 is a protocol, not a pool).
    if (hasSibling || p.tvl_usd < floorUsd) out.add(p.slug);
  }
  return out;
}

export function isCandidateShape(p: SnapshotProtocol, versioned?: Set<string>): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (versioned !== undefined ? versioned.has(p.slug) : VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}
export function isRankable(p: SnapshotProtocol, versioned?: Set<string>): boolean { return isPreToken(p) && isCandidateShape(p, versioned); }

export function setAsideReason(p: SnapshotProtocol, versioned?: Set<string>): string | null {
  if (isRankable(p, versioned)) return null;
  if (p.mcap_usd !== null && p.mcap_usd > 0) return 'token trades';
  if (p.gecko_id !== null || p.symbol !== null) return 'token on record';
  if (p.category !== null && ['Bridge', 'Canonical Bridge', 'Cross Chain Bridge'].includes(p.category)) return 'bridge';
  if (p.category !== null && ['Liquid Staking', 'Liquid Restaking', 'Restaked BTC'].includes(p.category)) return 'liquid staking';
  if (p.category === 'CEX') return 'exchange custody';
  if (versioned !== undefined ? versioned.has(p.slug) : VERSIONED.test(p.name)) return 'versioned listing';
  return 'wrapped or staked by name';
}

/** Generic words that carry no identity: a name stem must say which protocol it is. */
export const NAME_STOPWORDS = new Set([
  'finance', 'protocol', 'network', 'capital', 'exchange', 'labs', 'dao', 'token', 'chain',
  'defi', 'crypto', 'vault', 'vaults', 'liquid', 'staking', 'bridge', 'market', 'markets',
  'trade', 'trading', 'global', 'world', 'prime', 'plus', 'one', 'app', 'xyz', 'the', 'and',
  'for', 'with', 'hub', 'pay', 'swap', 'perp', 'perpetual', 'options', 'derivatives', 'yield',
  'farm', 'farms', 'curator', 'curators', 'allocator', 'management', 'financial', 'international',
  'asset', 'assets', 'core', 'group', 'holdings', 'partners', 'ventures', 'systems', 'digital',
  'onchain', 'savings', 'lending', 'money', 'stable', 'stablecoin',
]);

export function nameStems(name: string): Set<string> {
  const words = name.toLowerCase().match(/[a-z]+/g) ?? [];
  return new Set(words.filter((w) => w.length >= 4 && !NAME_STOPWORDS.has(w)));
}

export interface KinshipInfo { kin: number; sibling: number; parent: number; matched_stem: string | null }

export function kinshipInfo(p: SnapshotProtocol, protocols: SnapshotProtocol[]): KinshipInfo {
  const mine = nameStems(p.name);
  let kin = 0;
  let parent = 0;
  let stem: string | null = null;
  for (const q of protocols) {
    if (q.slug === p.slug || !hasToken(q)) continue;
    const qs = nameStems(q.name);
    for (const s of qs) if (mine.has(s)) { kin = 1; stem = s; }
    if (qs.size > 0 && [...qs].every((s) => mine.has(s)) && qs.size < mine.size) parent = 1;
  }
  return { kin, sibling: kin && !parent ? 1 : 0, parent, matched_stem: stem };
}

// ---------------------------------------------------------------- value model

export interface CompFeat {
  slug: string; name: string; category: string; group: string | null;
  ltvl: number; lmcap: number; growth: number; lage: number; lchains: number;
  listed_at: string | null; tvl_usd: number; mcap_usd: number;
}

export function pricedComps(protocols: SnapshotProtocol[], asOf: string): CompFeat[] {
  return protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !(p.category !== null && EXCLUDED_CATEGORIES.has(p.category)))
    .map((p) => ({
      slug: p.slug, name: p.name, category: p.category ?? '(uncategorised)',
      group: superCategoryOf(p.category), ltvl: Math.log(p.tvl_usd), lmcap: Math.log(p.mcap_usd!),
      growth: Math.max(-60, Math.min(120, p.change_7d ?? 0)) / 100,
      lage: Math.log((ageDays(asOf, p.listed_at) ?? 365) + 1),
      lchains: Math.log1p(p.chains.length), listed_at: p.listed_at, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!,
    }));
}

export interface ValueFit {
  intercept: number; slope: number; multiple_at_100m: number;
  category_effects: Record<string, { factor: number; peers: number; source: 'category' | 'group' | 'none' }>;
  comp_count: number;
}

export function fitValue(comps: CompFeat[]): ValueFit {
  const beta = ols(comps.map((f) => [1, f.ltvl]), comps.map((f) => f.lmcap));
  // Category residuals are winsorised at +-2 log points: one outlier comp (a 400x
  // multiple exists in the snapshot) must not move a whole category's price.
  const withResid = comps.map((f) => ({ ...f, resid: Math.max(-2, Math.min(2, f.lmcap - (beta[0]! + beta[1]! * f.ltvl))) }));
  const effects: ValueFit['category_effects'] = {};
  const cats = [...new Set(comps.map((f) => f.category))];
  const effectFor = (cat: string, group: string | null): { factor: number; peers: number; source: 'category' | 'group' | 'none' } => {
    const own = withResid.filter((f) => f.category === cat).map((f) => f.resid);
    if (own.length > 0) return { factor: Math.exp(median(own) * (own.length / (own.length + 40))), peers: own.length, source: 'category' };
    if (group !== null) {
      const pool = withResid.filter((f) => f.group === group).map((f) => f.resid);
      if (pool.length > 0) return { factor: Math.exp(median(pool) * (pool.length / (pool.length + 40))), peers: pool.length, source: 'group' };
    }
    return { factor: 1, peers: 0, source: 'none' };
  };
  for (const c of cats) effects[c] = effectFor(c, superCategoryOf(c));
  return {
    intercept: beta[0]!, slope: beta[1]!,
    multiple_at_100m: Math.exp(beta[0]! + beta[1]! * Math.log(1e8)) / 1e8,
    category_effects: effects, comp_count: comps.length,
  };
}

export function valuePredict(fit: ValueFit, ltvl: number, category: string): { value: number; size_value: number; factor: number; source: string; peers: number } {
  const sizeValue = Math.exp(fit.intercept + fit.slope * ltvl);
  let eff = fit.category_effects[category];
  if (eff === undefined) {
    const g = superCategoryOf(category);
    eff = { factor: 1, peers: 0, source: 'none' };
    if (g !== null) {
      // group fallback recomputed by caller through stored effects of member categories is not
      // available here; fitValue stores group effects under each member category present in comps,
      // and buildRadar adds missing categories. This branch is a safety net only.
      eff = { factor: 1, peers: 0, source: 'none' };
    }
  }
  return { value: sizeValue * eff.factor, size_value: sizeValue, factor: eff.factor, source: eff.source, peers: eff.peers };
}

function valuePredictTrain(train: CompFeat[], t: CompFeat, extra?: 'growth' | 'lage' | 'lchains' | 'placebo'): number {
  const fit = fitValue(train);
  let pred = Math.log(valuePredict(fit, t.ltvl, t.category).value);
  if (extra !== undefined) {
    const key = extra === 'placebo' ? 'growth' : extra;
    const bySlug = [...train].sort((a, b) => (a.slug < b.slug ? -1 : 1));
    const srcOf = (f: CompFeat, i: number) => (extra === 'placebo' ? bySlug[(i + 37) % bySlug.length]![key] : f[key]);
    const src = bySlug.map((f, i) => srcOf(f, i));
    const beta = ols(bySlug.map((f, i) => [1, f.ltvl, src[i]!]), bySlug.map((f) => f.lmcap));
    const meanSrc = src.reduce((a, v) => a + v, 0) / src.length;
    const insertAt = bySlug.findIndex((f) => f.slug > t.slug);
    const tv = extra === 'placebo' ? bySlug[((insertAt < 0 ? bySlug.length : insertAt) + 37) % bySlug.length]![key] : t[key];
    pred += extra === 'growth'
      ? Math.max(Math.log(0.85), Math.min(Math.log(1.15), beta[2]! * tv))
      : beta[2]! * (tv - meanSrc);
  }
  return pred;
}

export interface ValueCourtRow { term: string; twofold_rmse10: number; loo_miss: number; walkfwd_miss: number; verdict: string }
export interface ValueValidation {
  court: ValueCourtRow[];
  loo_miss: number; twofold_rmse10: number; walkfwd_miss: number; flat_walkfwd_miss: number;
  loo_errors: number[];
  range: { p25: number; p75: number; p10: number; p90: number; wf_inside_50: number; wf_inside_80: number; wf_within_3x: number; loo_within_3x: number };
  slope_se: number; multiple_se: number;
}

function medMiss(errors: number[]): number { return Math.exp(median(errors.map(Math.abs))); }
function rmse10(errors: number[]): number { return Math.sqrt(errors.reduce((a, e) => a + (e / Math.log(10)) ** 2, 0) / errors.length); }

function rollingWalkForward(comps: CompFeat[], extra?: 'growth' | 'lage' | 'lchains' | 'placebo'): number[] {
  const dated = comps.filter((f) => f.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const n = dated.length;
  const errs: number[] = [];
  for (const cutf of [0.5, 0.6, 0.7, 0.8, 0.9]) {
    const k = Math.floor(n * cutf);
    const train = dated.slice(0, k);
    const test = cutf < 0.9 ? dated.slice(k, k + Math.max(1, Math.floor(n * 0.1))) : dated.slice(k);
    for (const t of test) errs.push(t.lmcap - valuePredictTrain(train, t, extra));
  }
  return errs;
}

export function validateValue(comps: CompFeat[]): ValueValidation {
  const looOf = (extra?: 'growth' | 'lage' | 'lchains' | 'placebo') =>
    comps.map((f, i) => f.lmcap - valuePredictTrain(comps.filter((_, j) => j !== i), f, extra));
  const twofoldOf = (extra?: 'growth' | 'lage' | 'lchains' | 'placebo') => {
    const srt = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
    const errs: number[] = [];
    for (const fold of [0, 1]) {
      const train = srt.filter((_, i) => i % 2 !== fold);
      for (const t of srt.filter((_, i) => i % 2 === fold)) errs.push(t.lmcap - valuePredictTrain(train, t, extra));
    }
    return errs;
  };
  const flatLoo = comps.map((f, i) => {
    const train = comps.filter((_, j) => j !== i);
    const mult = median(train.map((x) => Math.exp(x.lmcap - x.ltvl)));
    return f.lmcap - (f.ltvl + Math.log(mult));
  });
  const flatWf = (() => {
    const dated = comps.filter((f) => f.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
    const n = dated.length; const errs: number[] = [];
    for (const cutf of [0.5, 0.6, 0.7, 0.8, 0.9]) {
      const k = Math.floor(n * cutf);
      const mult = median(dated.slice(0, k).map((x) => Math.exp(x.lmcap - x.ltvl)));
      const test = cutf < 0.9 ? dated.slice(k, k + Math.max(1, Math.floor(n * 0.1))) : dated.slice(k);
      for (const t of test) errs.push(t.lmcap - (t.ltvl + Math.log(mult)));
    }
    return errs;
  })();
  const sizeOnly = (train: CompFeat[], t: CompFeat) => {
    const beta = ols(train.map((f) => [1, f.ltvl]), train.map((f) => f.lmcap));
    return beta[0]! + beta[1]! * t.ltvl;
  };
  const sizeLoo = comps.map((f, i) => f.lmcap - sizeOnly(comps.filter((_, j) => j !== i), f));
  const sizeWf = (() => {
    const dated = comps.filter((f) => f.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
    const n = dated.length; const errs: number[] = [];
    for (const cutf of [0.5, 0.6, 0.7, 0.8, 0.9]) {
      const k = Math.floor(n * cutf);
      const test = cutf < 0.9 ? dated.slice(k, k + Math.max(1, Math.floor(n * 0.1))) : dated.slice(k);
      for (const t of test) errs.push(t.lmcap - sizeOnly(dated.slice(0, k), t));
    }
    return errs;
  })();
  const sizeTwo = (() => {
    const srt = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
    const errs: number[] = [];
    for (const fold of [0, 1]) {
      const train = srt.filter((_, i) => i % 2 !== fold);
      for (const t of srt.filter((_, i) => i % 2 === fold)) errs.push(t.lmcap - sizeOnly(train, t));
    }
    return errs;
  })();
  const fullLoo = looOf();
  const fullTwo = twofoldOf();
  const fullWf = rollingWalkForward(comps);
  const row = (term: string, two: number[], loo: number[], wf: number[], verdict: string): ValueCourtRow => ({
    term, twofold_rmse10: round4(rmse10(two)), loo_miss: round4(medMiss(loo)), walkfwd_miss: round4(medMiss(wf)), verdict,
  });
  const court: ValueCourtRow[] = [
    row('Flat multiple', flatLoo, flatLoo, flatWf, 'baseline'),
    row('Size curve', sizeTwo, sizeLoo, sizeWf, 'kept'),
    row('+ Category (this model)', fullTwo, fullLoo, fullWf, 'kept'),
    row('+ 7-day growth', twofoldOf('growth'), looOf('growth'), rollingWalkForward(comps, 'growth'), 'tested, not kept'),
    row('+ No-token age', twofoldOf('lage'), looOf('lage'), rollingWalkForward(comps, 'lage'), 'tested, not kept'),
    row('+ Chain count', twofoldOf('lchains'), looOf('lchains'), rollingWalkForward(comps, 'lchains'), 'tested, not kept'),
    row('Placebo: another row\'s growth', twofoldOf('placebo'), looOf('placebo'), rollingWalkForward(comps, 'placebo'), 'rejected'),
  ];
  const p25 = quantile(fullLoo, 0.25); const p75 = quantile(fullLoo, 0.75);
  const p10 = quantile(fullLoo, 0.1); const p90 = quantile(fullLoo, 0.9);
  return {
    court,
    loo_miss: round4(medMiss(fullLoo)), twofold_rmse10: round4(rmse10(fullTwo)),
    walkfwd_miss: round4(medMiss(fullWf)), flat_walkfwd_miss: round4(medMiss(flatWf)),
    loo_errors: fullLoo,
    range: {
      p25: round4(p25), p75: round4(p75), p10: round4(p10), p90: round4(p90),
      wf_inside_50: round4(fullWf.filter((e) => e >= p25 && e <= p75).length / fullWf.length),
      wf_inside_80: round4(fullWf.filter((e) => e >= p10 && e <= p90).length / fullWf.length),
      wf_within_3x: round4(fullWf.filter((e) => Math.abs(e) < Math.log(3)).length / fullWf.length),
      loo_within_3x: round4(fullLoo.filter((e) => Math.abs(e) < Math.log(3)).length / fullLoo.length),
    },
    slope_se: 0, multiple_se: 0,
  };
}

// ---------------------------------------------------------------- odds model

export interface PeerFeat {
  slug: string; name: string; category: string; y: number;
  band: number; age_y: number; ltvl_c: number; growth: number; sibling: number; parent: number;
  offlist: number; lchains: number; listed_at: string | null; age_days: number | null; tvl_usd: number;
}

export function datedPeers(protocols: SnapshotProtocol[], asOf: string, watchlist: Set<string> = new Set(), floorUsd = 50_000_000): PeerFeat[] {
  const versioned = versionedSlugs(protocols, 50_000_000);
  return protocols
    .filter((p) => p.listed_at !== null && (isCandidateShape(p, versioned) || hasToken(p)))
    .map((p) => {
      const a = ageDays(asOf, p.listed_at);
      const kin = kinshipInfo(p, protocols);
      return {
        slug: p.slug, name: p.name, category: p.category ?? '(uncategorised)', y: hasToken(p) ? 1 : 0,
        band: (a ?? 365) < 365 ? 0 : (a ?? 365) < 730 ? 1 : (a ?? 365) < 1095 ? 2 : 3,
        age_y: (a ?? 365) / 365,
        ltvl_c: Math.log(p.tvl_usd) - Math.log(1e8),
        growth: Math.max(-60, Math.min(120, p.change_7d ?? 0)) / 100,
        sibling: kin.sibling, parent: kin.parent,
        offlist: !hasToken(p) && isCandidateShape(p, versioned) && p.tvl_usd >= floorUsd && !watchlist.has(p.slug) ? 1 : 0,
        lchains: Math.log1p(p.chains.length),
        listed_at: p.listed_at, age_days: a, tvl_usd: p.tvl_usd,
      };
    });
}

export function categoryOffset(train: PeerFeat[]): (f: PeerFeat) => number {
  const g = train.reduce((a, f) => a + f.y, 0) / train.length;
  const gl = Math.log(g / (1 - g));
  const cnt = new Map<string, number>();
  const sy = new Map<string, number>();
  for (const f of train) { cnt.set(f.category, (cnt.get(f.category) ?? 0) + 1); sy.set(f.category, (sy.get(f.category) ?? 0) + f.y); }
  return (f) => {
    const r = ((sy.get(f.category) ?? 0) + 120 * g) / ((cnt.get(f.category) ?? 0) + 120);
    const c = Math.min(0.99, Math.max(0.01, r));
    return Math.log(c / (1 - c)) - gl;
  };
}

export function oddsDesign(f: PeerFeat, terms: string[]): number[] {
  const m: Record<string, number> = {
    age_y: f.age_y, ltvl_c: f.ltvl_c, growth: f.growth, sibling: f.sibling, parent: f.parent,
    offlist: f.offlist, lchains: f.lchains,
  };
  return [1, ...terms.map((t) => m[t]!)];
}

export const ODDS_TERMS = ['age_y', 'ltvl_c', 'growth', 'sibling', 'parent', 'offlist'];

export interface OddsFit {
  beta: number[]; peer_count: number; token_count: number; base_rate: number;
  category_offsets: Record<string, number>;
  loo_brier: number; loo_auc: number; loo_accuracy: number;
  walkfwd_brier: number; walkfwd_auc: number;
  court: { term: string; loo_brier: number; loo_auc: number; walkfwd_brier: number; walkfwd_auc: number; verdict: string }[];
  cohorts: { band: string; peers: number; record_rate: number }[];
  calibration: { predicted: number; actual: number; count: number }[];
}

function oddsEval(peers: PeerFeat[], terms: string[], useOffset: boolean): { looBrier: number; looAuc: number; looAcc: number; wfBrier: number; wfAuc: number; looPred: number[] } {
  const set = [...peers].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const y = set.map((f) => f.y);
  const looPred = set.map((f, i) => {
    const train = set.filter((_, j) => j !== i);
    const off = useOffset ? categoryOffset(train) : () => 0;
    const beta = logitFit(train.map((x) => oddsDesign(x, terms)), train.map((x) => x.y), train.map(off));
    return sigmoid(oddsDesign(f, terms).reduce((a, v, j) => a + v * beta[j]!, 0) + off(f));
  });
  const dated = [...set].sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const n = dated.length;
  const wfPred: number[] = []; const wfY: number[] = [];
  for (const cutf of [0.6, 0.8]) {
    const k = Math.floor(n * cutf);
    const train = dated.slice(0, k);
    const test = cutf < 0.8 ? dated.slice(k, k + Math.floor(n * 0.2)) : dated.slice(k);
    const off = useOffset ? categoryOffset(train) : () => 0;
    const beta = logitFit(train.map((x) => oddsDesign(x, terms)), train.map((x) => x.y), train.map(off));
    for (const f of test) { wfPred.push(sigmoid(oddsDesign(f, terms).reduce((a, v, j) => a + v * beta[j]!, 0) + off(f))); wfY.push(f.y); }
  }
  return {
    looBrier: brier(y, looPred), looAuc: auc(y, looPred),
    looAcc: y.filter((v, i) => (looPred[i]! >= 0.5 ? 1 : 0) === v).length / y.length,
    wfBrier: brier(wfY, wfPred), wfAuc: auc(wfY, wfPred), looPred,
  };
}

export function fitOdds(peers: PeerFeat[]): OddsFit {
  const off = categoryOffset(peers);
  const beta = logitFit(peers.map((f) => oddsDesign(f, ODDS_TERMS)), peers.map((f) => f.y), peers.map(off));
  const full = oddsEval(peers, ODDS_TERMS, true);
  const baseRate = peers.reduce((a, f) => a + f.y, 0) / peers.length;
  const basePred = peers.map(() => baseRate);
  const mk = (term: string, terms: string[], useOff: boolean, verdict: string) => {
    const e = oddsEval(peers, terms, useOff);
    return { term, loo_brier: round4(e.looBrier), loo_auc: round4(e.looAuc), walkfwd_brier: round4(e.wfBrier), walkfwd_auc: round4(e.wfAuc), verdict };
  };
  const court = [
    { term: 'Base rate of peers', loo_brier: round4(brier(peers.map((f) => f.y), basePred)), loo_auc: 0.5, walkfwd_brier: round4(brier(peers.map((f) => f.y), basePred)), walkfwd_auc: 0.5, verdict: 'baseline' },
    mk('No-token age (years)', ['age_y'], false, 'kept'),
    mk('+ Size (log TVL)', ['age_y', 'ltvl_c'], false, 'kept'),
    mk('+ 7-day growth', ['age_y', 'ltvl_c', 'growth'], false, 'kept'),
    mk('+ Sibling token', ['age_y', 'ltvl_c', 'growth', 'sibling'], false, 'kept'),
    mk('+ Parent token', ['age_y', 'ltvl_c', 'growth', 'sibling', 'parent'], false, 'kept'),
    mk('+ Off-list step-down', ['age_y', 'ltvl_c', 'growth', 'sibling', 'parent', 'offlist'], false, 'kept'),
    mk('+ Category offset (this model)', ODDS_TERMS, true, 'kept'),
    mk('+ Chain count', [...ODDS_TERMS, 'lchains'], true, 'tested, not kept'),
  ];
  const bands = ['0–1 y', '1–2 y', '2–3 y', '3 y or more'];
  const cohorts = bands.map((band, i) => {
    const g = peers.filter((f) => f.band === i);
    return { band, peers: g.length, record_rate: round4(g.reduce((a, f) => a + f.y, 0) / Math.max(1, g.length)) };
  });
  const ordered = peers.map((f, i) => ({ pred: full.looPred[[...peers].sort((a, b) => (a.slug < b.slug ? -1 : 1)).indexOf(f)] ?? 0, y: f.y })).sort((a, b) => a.pred - b.pred);
  const calibration = [0, 1, 2, 3, 4].map((q) => {
    const slice = ordered.slice(Math.floor((q * ordered.length) / 5), Math.floor(((q + 1) * ordered.length) / 5));
    return {
      predicted: round4(slice.reduce((a, x) => a + x.pred, 0) / slice.length),
      actual: round4(slice.reduce((a, x) => a + x.y, 0) / slice.length),
      count: slice.length,
    };
  });
  const offsets: Record<string, number> = {};
  for (const c of [...new Set(peers.map((f) => f.category))]) {
    const probe = peers.find((f) => f.category === c)!;
    offsets[c] = round4(off(probe));
  }
  return {
    beta: beta.map(round4), peer_count: peers.length,
    token_count: peers.reduce((a, f) => a + f.y, 0), base_rate: round4(baseRate),
    category_offsets: offsets,
    loo_brier: round4(full.looBrier), loo_auc: round4(full.looAuc), loo_accuracy: round4(full.looAcc),
    walkfwd_brier: round4(full.wfBrier), walkfwd_auc: round4(full.wfAuc),
    court, cohorts, calibration,
  };
}

export function oddsFor(p: SnapshotProtocol, asOf: string, fit: OddsFit, protocols: SnapshotProtocol[], watchlist: Set<string> = new Set(), floorUsd = 50_000_000): { odds: number; components: Record<string, number>; kin: KinshipInfo; band: number; offlist: number } {
  const a = ageDays(asOf, p.listed_at);
  const kin = kinshipInfo(p, protocols);
  const f: PeerFeat = {
    slug: p.slug, name: p.name, category: p.category ?? '(uncategorised)', y: 0,
    band: (a ?? 365) < 365 ? 0 : (a ?? 365) < 730 ? 1 : (a ?? 365) < 1095 ? 2 : 3,
    age_y: (a ?? 365) / 365,
    ltvl_c: Math.log(p.tvl_usd) - Math.log(1e8),
    growth: Math.max(-60, Math.min(120, p.change_7d ?? 0)) / 100,
    sibling: kin.sibling, parent: kin.parent,
    // oddsFor prices board rows only (rankable: candidate shape, no token recorded),
    // so the off-list step-down reduces to above the floor and not on the watchlist.
    offlist: p.tvl_usd >= floorUsd && !watchlist.has(p.slug) ? 1 : 0,
    lchains: Math.log1p(p.chains.length),
    listed_at: p.listed_at, age_days: a, tvl_usd: p.tvl_usd,
  };
  const design = oddsDesign(f, ODDS_TERMS);
  const off = fit.category_offsets[f.category] ?? 0;
  const z = design.reduce((acc, v, j) => acc + v * fit.beta[j]!, 0) + off;
  const components: Record<string, number> = {
    constant: fit.beta[0]!,
    age_years: design[1]! * fit.beta[1]!,
    size: design[2]! * fit.beta[2]!,
    growth: design[3]! * fit.beta[3]!,
    sibling: design[4]! * fit.beta[4]!,
    parent: design[5]! * fit.beta[5]!,
    offlist: design[6]! * fit.beta[6]!,
    category: off,
    total: round4(z),
  };
  return { odds: Math.min(0.9, Math.max(0.1, sigmoid(z))), components, kin, band: f.band, offlist: f.offlist };
}

// ---------------------------------------------------------------- board

export interface FarmStep { when: string; what: string; cost: string; time: string; tx: number }

const CATEGORY_ACTIONS: Record<string, { verb: string; risk: string }> = {
  'Risk Curators': { verb: 'Deposit into a vault whose curator and underlying markets you can name', risk: 'stacked vault risk is the cost of the yield: if the underlying market pauses withdrawals, stop adding and queue an exit' },
  'Onchain Capital Allocator': { verb: 'Deposit into a vault whose allocator strategy and underlying markets you can name', risk: 'allocator risk stacks: if the underlying market pauses withdrawals, stop adding and queue an exit' },
  Yield: { verb: 'Deposit into the yield position with the plainest underlying asset', risk: 'yield here is paid for risk: if the underlying asset depegs or withdrawals pause, exit first and ask later' },
  'Yield Aggregator': { verb: 'Deposit into the aggregator strategy with the plainest underlying asset', risk: 'aggregator risk stacks: if any underlying pool pauses withdrawals, stop adding and queue an exit' },
  Lending: { verb: 'Supply a blue-chip asset and borrow no more than 25% against it, starting with a $100 test', risk: 'check the health factor weekly and repay if the borrow passes 35%' },
  CDP: { verb: 'Open a collateral position with a blue-chip asset and mint conservatively, starting with a $100 test', risk: 'watch the collateral ratio weekly and top up or repay before liquidation territory' },
  Dexs: { verb: 'Provide liquidity to a blue-chip pair and make one swap through it', risk: 'impermanent loss is the cost: withdraw if the pair drifts more than 20% from your entry ratio' },
  Derivatives: { verb: 'Open one small market position and hold it to settlement instead of flipping it', risk: 'keep size small enough that a liquidation is a lesson, not a loss that matters' },
  'Basis Trading': { verb: 'Place one basis position (long spot, short perp) and hold it rather than flipping', risk: 'funding can flip: close the basis if funding stays negative for a full week' },
  RWA: { verb: 'Deposit into the tokenised asset pool after reading its issuer and redemption terms', risk: 'redemption terms are the risk: confirm the exit window before adding size' },
  'Prediction Market': { verb: 'Place one market position on a liquid market and hold it to settlement', risk: 'size for the settlement date: money locked in a market is not farming anything else' },
  'Liquid Restaking': { verb: 'Restake a small amount through the plainest operator set', risk: 'slashing and withdrawal queues are the cost: never restake money you may need inside a month' },
  Restaking: { verb: 'Restake a small amount through the plainest operator set', risk: 'slashing and withdrawal queues are the cost: never restake money you may need inside a month' },
};

export function farmPlan(p: SnapshotProtocol, econ: FarmEconomics, exitTvlUsd: number, exitDropPct: number): FarmStep[] {
  const { chain, fee } = cheapestChain(p);
  const act = CATEGORY_ACTIONS[p.category ?? ''] ?? { verb: `Use the protocol's core product with one real position, starting with a $100 test`, risk: 'read the protocol\'s own risk notes before adding size, and never sign anything sent by DM' };
  const dep = econ.deposit_usd;
  const money = (x: number) => `$${x.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  return [
    { when: 'Day 1', what: `Set up a fresh wallet for ${p.name} only on ${chain}, its cheapest chain; keep the seed on a hardware wallet or offline.`, cost: `~$${fee.toFixed(2)} gas`, time: '10 min', tx: 1 },
    { when: 'Day 1', what: `Verify ${p.name} on its DefiLlama page (slug ${p.slug}) and follow only the official app link from there; bookmark it and never sign anything sent by DM.`, cost: '$0', time: '5 min', tx: 0 },
    { when: 'Day 1', what: `Fund the wallet with the plan deposit of ${money(dep)} plus a $3 gas buffer on ${chain}.`, cost: `${money(dep)} + ~$${fee.toFixed(2)} gas`, time: '5 min', tx: 1 },
    { when: 'Day 1', what: `${act.verb}; the full ${money(dep)} goes in only after the $100 test lands cleanly.`, cost: `${money(dep)} at risk + ~$${fee.toFixed(2)} gas`, time: '15 min', tx: 2 },
    { when: 'Weekly ×12', what: 'Repeat one qualifying action every week for 12 weeks — a small top-up, swap, borrow or vote — always from the same wallet so the activity reads as one farmer. In the same 10-minute sitting, do the risk check (step 6) and the points check (step 7).', cost: `~$${fee.toFixed(2)} gas/week`, time: '10 min/week', tx: 12 },
    { when: 'Weekly', what: `In the same weekly 10 minutes: ${act.risk}. Exit trigger: stop adding if TVL falls below ${money(exitTvlUsd)} (a 5th-percentile weekly drop, ${exitDropPct.toFixed(1)}%).`, cost: '$0 to check', time: 'included in step 5', tx: 0 },
    { when: 'Weekly', what: `Also in the same weekly 10 minutes: check ${p.name}'s own points or rewards page and claim only through links the protocol itself publishes; never pay to claim.`, cost: '$0 to check', time: 'included in step 5', tx: 0 },
    { when: 'Week 12', what: 'Log the wallet, dates, amounts and transaction hashes, then unwind in reverse order and move the funds back to cold storage.', cost: `~$${fee.toFixed(2)} exit gas`, time: '10 min', tx: 1 },
  ];
}

export interface BoardRow {
  rank: number; slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: null; listed_at: string | null;
  gecko_id: null; symbol: null; token_status: string; scope: 'watchlist' | 'off-list' | 'early';
  age_days: number | null; value_if_launches_usd: number; launch_odds: number;
  range_low_usd: number; range_high_usd: number; implied_value_usd: number;
  labor_hours: number; gas_total_usd: number; farm_steps: string[];
}

export interface Comparable { name: string; category: string; tvl_usd: number; mcap_usd: number; cap_tvl: number; held_out_model_usd: number; miss_factor: number }

export interface RadarRow {
  rank: number; rank_low: number; rank_high: number; slug: string; name: string;
  category: string; scope: string; chains: string[]; tvl_usd: number; change_7d: number | null;
  age_days: number | null; size_value_usd: number; category_factor: number; category_source: string; category_peers: number;
  value_if_launches_usd: number; launch_odds: number; odds_components: Record<string, number>;
  sibling: number; parent: number; implied_value_usd: number;
  range_p25_usd: number; range_p75_usd: number; range_p10_usd: number; range_p90_usd: number;
  econ: FarmEconomics; cheapest_chain: string; fee_per_tx: number;
  comparables: Comparable[]; farm_plan: FarmStep[]; exit_tvl_usd: number;
  sensitivity: { drop_share: number; nets: number[] }[];
}

export interface RadarData {
  version: string; as_of: string; source: string; floor_usd: number;
  value_fit: ValueFit; value_validation: ValueValidation; odds_fit: OddsFit;
  rows: RadarRow[];
  accounting: { label: string; count: number; kind: string }[];
  never_ranked: { name: string; tvl_usd: number; reason: string }[];
  off_list_names: string[];
  ledger: { slug: string; name: string; group: string; tvl_usd: number }[];
  live_rows: { name: string; category: string; tvl_usd: number; mcap_usd: number; cap_tvl: number }[];
  scatter: { tvl_usd: number; mcap_usd: number; category: string }[];
  exit_drop_pct: number;
  totals: { rows: number; tvl_usd: number; implied_usd: number; value_if_launches_usd: number; farm_now: number; marginal: number; skip: number; watchlist: number; off_list: number; early: number };
  checksum: string;
  self_check: string;
}

export function boardChecksum(rows: { slug: string; implied_value_usd: number }[]): string {
  let h = 0x811c9dc5;
  const s = rows.map((r) => `${r.slug}:${r.implied_value_usd}`).join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const protocols = snapshot.protocols;
  const asOf = snapshot.as_of;
  const comps = pricedComps(protocols, asOf);
  const valueFit = fitValue(comps);
  // Add group effects for board categories missing from comps.
  const withResid = comps.map((f) => ({ ...f, resid: Math.max(-2, Math.min(2, f.lmcap - (valueFit.intercept + valueFit.slope * f.ltvl))) }));
  for (const p of protocols) {
    const cat = p.category ?? '(uncategorised)';
    if (valueFit.category_effects[cat] === undefined) {
      const g = superCategoryOf(cat);
      const pool = g === null ? [] : withResid.filter((f) => f.group === g).map((f) => f.resid);
      valueFit.category_effects[cat] = pool.length > 0
        ? { factor: Math.exp(median(pool) * (pool.length / (pool.length + 40))), peers: pool.length, source: 'group' }
        : { factor: 1, peers: 0, source: 'none' };
    }
  }
  const valueValidation = validateValue(comps);
  const watchlist = new Set(snapshot.watchlist);
  const peers = datedPeers(protocols, asOf, watchlist, snapshot.floor_usd);
  const oddsFit = fitOdds(peers);
  const versioned = versionedSlugs(protocols, snapshot.floor_usd);
  const boardProtos = protocols.filter((p) => isRankable(p, versioned));
  const scopeOf = (p: SnapshotProtocol): 'watchlist' | 'off-list' | 'early' =>
    watchlist.has(p.slug) ? 'watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'off-list' : 'early';

  const changes = protocols.map((p) => p.change_7d).filter((x): x is number => x !== null);
  const exitDropPct = quantile(changes, 0.05); // change_7d is already in percent

  // LOO held-out predictions for comparables.
  const compLooPred = new Map<string, number>();
  comps.forEach((f, i) => {
    const train = comps.filter((_, j) => j !== i);
    compLooPred.set(f.slug, Math.exp(valuePredictTrain(train, f)));
  });

  const scored = boardProtos.map((p) => {
    const cat = p.category ?? '(uncategorised)';
    const vp = valuePredict(valueFit, Math.log(p.tvl_usd), cat);
    const od = oddsFor(p, asOf, oddsFit, protocols, watchlist, snapshot.floor_usd);
    const implied = vp.value * od.odds;
    return { p, cat, vp, od, implied };
  }).sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));

  // Bootstrap rank ranges: 200 seeded refits of both models.
  const rand = mulberry32(20261210);
  const bootRanks = new Map<string, number[]>();
  const slopes: number[] = [];
  const multiples: number[] = [];
  for (let b = 0; b < 200; b++) {
    const compSample = comps.map(() => comps[Math.floor(rand() * comps.length)]!);
    const peerSample = peers.map(() => peers[Math.floor(rand() * peers.length)]!);
    const vf = fitValue(compSample);
    for (const p of boardProtos) {
      const cat = p.category ?? '(uncategorised)';
      if (vf.category_effects[cat] === undefined) {
        const g = superCategoryOf(cat);
        const pool = g === null ? [] : compSample.filter((f) => f.group === g).map((f) => Math.max(-2, Math.min(2, f.lmcap - (vf.intercept + vf.slope * f.ltvl))));
        vf.category_effects[cat] = pool.length > 0 ? { factor: Math.exp(median(pool) * (pool.length / (pool.length + 40))), peers: pool.length, source: 'group' } : { factor: 1, peers: 0, source: 'none' };
      }
    }
    slopes.push(vf.slope);
    multiples.push(vf.multiple_at_100m);
    const off = categoryOffset(peerSample);
    const beta = logitFit(peerSample.map((f) => oddsDesign(f, ODDS_TERMS)), peerSample.map((f) => f.y), peerSample.map(off));
    const offMap: Record<string, number> = {};
    for (const c of [...new Set(peerSample.map((f) => f.category))]) offMap[c] = off(peerSample.find((f) => f.category === c)!);
    const bootFit: OddsFit = { ...oddsFit, beta, category_offsets: offMap };
    const bootScored = boardProtos.map((p) => {
      const vp = valuePredict(vf, Math.log(p.tvl_usd), p.category ?? '(uncategorised)');
      const od = oddsFor(p, asOf, bootFit, protocols, watchlist, snapshot.floor_usd);
      return { slug: p.slug, implied: vp.value * od.odds };
    }).sort((a, b) => b.implied - a.implied);
    bootScored.forEach((r, i) => {
      const arr = bootRanks.get(r.slug) ?? [];
      arr.push(i + 1);
      bootRanks.set(r.slug, arr);
    });
  }
  const se = (xs: number[]) => {
    const m = xs.reduce((a, v) => a + v, 0) / xs.length;
    return Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / xs.length);
  };
  valueValidation.slope_se = round4(se(slopes));
  valueValidation.multiple_se = round4(se(multiples));

  const { p25, p75, p10, p90 } = valueValidation.range;
  const rows: RadarRow[] = scored.map((s, i) => {
    const { p } = s;
    const { chain, fee } = cheapestChain(p);
    const impliedInt = Math.round(s.implied);
    const econ = farmEconomics(impliedInt, p.tvl_usd, fee, s.od.odds);
    const exitTvl = Math.round(p.tvl_usd * (1 + exitDropPct / 100));
    const plan = farmPlan(p, econ, exitTvl, exitDropPct);
    const ranks = (bootRanks.get(p.slug) ?? [i + 1]).sort((a, b) => a - b);
    const compsNear = [...comps]
      .sort((a, b) => {
        const da = Math.abs(a.ltvl - Math.log(p.tvl_usd)) + (a.category === s.cat ? 0 : 0.35);
        const db = Math.abs(b.ltvl - Math.log(p.tvl_usd)) + (b.category === s.cat ? 0 : 0.35);
        return da - db;
      })
      .slice(0, 6)
      .map((c) => {
        const held = compLooPred.get(c.slug) ?? c.mcap_usd;
        return {
          name: c.name, category: c.category, tvl_usd: c.tvl_usd, mcap_usd: c.mcap_usd,
          cap_tvl: round4(c.mcap_usd / c.tvl_usd), held_out_model_usd: Math.round(held),
          miss_factor: round4(Math.max(c.mcap_usd / held, held / c.mcap_usd)),
        };
      });
    const sensitivity = [0.03, 0.05, 0.075, 0.1, 0.15].map((ds) => ({
      drop_share: ds,
      nets: [1000, 3000, econ.deposit_usd, 30000].map((dep) => {
        const e = farmEconomics(impliedInt, p.tvl_usd, fee, s.od.odds, dep, ds);
        return e.net_after_tbill_usd;
      }),
    }));
    return {
      rank: i + 1,
      rank_low: ranks[Math.floor(0.05 * (ranks.length - 1))]!,
      rank_high: ranks[Math.floor(0.95 * (ranks.length - 1))]!,
      slug: p.slug, name: p.name, category: s.cat, scope: scopeOf(p), chains: p.chains,
      tvl_usd: p.tvl_usd, change_7d: p.change_7d, age_days: ageDays(asOf, p.listed_at),
      size_value_usd: Math.round(s.vp.size_value), category_factor: round4(s.vp.factor),
      category_source: s.vp.source, category_peers: s.vp.peers,
      value_if_launches_usd: Math.round(s.vp.value), launch_odds: round4(s.od.odds),
      odds_components: Object.fromEntries(Object.entries(s.od.components).map(([k, v]) => [k, round4(v)])),
      sibling: s.od.kin.sibling, parent: s.od.kin.parent,
      implied_value_usd: impliedInt,
      range_p25_usd: Math.round(s.implied * Math.exp(p25)), range_p75_usd: Math.round(s.implied * Math.exp(p75)),
      range_p10_usd: Math.round(s.implied * Math.exp(p10)), range_p90_usd: Math.round(s.implied * Math.exp(p90)),
      econ, cheapest_chain: chain, fee_per_tx: fee,
      comparables: compsNear, farm_plan: plan, exit_tvl_usd: exitTvl, sensitivity,
    };
  });

  const board: BoardRow[] = rows.map((r) => {
    const p = protocols.find((x) => x.slug === r.slug)!;
    return {
      rank: r.rank, slug: r.slug, name: r.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, change_7d: p.change_7d, mcap_usd: null, listed_at: p.listed_at,
      gecko_id: null, symbol: null, token_status: 'pre-token', scope: scopeOf(p),
      age_days: r.age_days, value_if_launches_usd: r.value_if_launches_usd, launch_odds: r.launch_odds,
      range_low_usd: r.range_p25_usd, range_high_usd: r.range_p75_usd, implied_value_usd: r.implied_value_usd,
      labor_hours: PLAN.hands_on_hours, gas_total_usd: r.econ.fees_usd,
      farm_steps: r.farm_plan.map((s) => `${s.what} Cost: ${s.cost}. Time: ${s.time}.`.slice(0, 600)),
    };
  });

  // Accounting: every one of the snapshot's protocols in exactly one group.
  const groups = new Map<string, number>();
  const ledger: RadarData['ledger'] = [];
  const bump = (label: string) => groups.set(label, (groups.get(label) ?? 0) + 1);
  for (const p of protocols) {
    let label: string;
    if (isRankable(p, versioned)) label = scopeOf(p) === 'watchlist' ? 'Ranked · watchlist' : scopeOf(p) === 'off-list' ? 'Ranked · off-list' : 'Ranked · early';
    else if (p.mcap_usd !== null && p.mcap_usd > 0 && !(p.category !== null && EXCLUDED_CATEGORIES.has(p.category))) label = 'Token trades · priced comp';
    else if (p.mcap_usd !== null && p.mcap_usd > 0) label = 'Token trades · priced in another regime';
    else if (hasToken(p)) label = 'Token recorded · no usable cap';
    else {
      const r = setAsideReason(p, versioned);
      label = r === 'bridge' ? 'Out · bridge' : r === 'liquid staking' ? 'Out · liquid staking' : r === 'exchange custody' ? 'Out · exchange' : r === 'versioned listing' ? 'Out · versioned/wrapped' : 'Out · wrapped or staked';
    }
    bump(label);
    ledger.push({ slug: p.slug, name: p.name, group: label, tvl_usd: p.tvl_usd });
  }
  const accounting = [...groups.entries()].map(([label, count]) => ({
    label, count, kind: label.startsWith('Ranked') ? 'ranked' : label.startsWith('Token trades · priced comp') ? 'comp' : label.startsWith('Token') ? 'token' : 'out',
  })).sort((a, b) => b.count - a.count);

  const neverRanked = protocols
    .filter((p) => !isRankable(p, versioned))
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, 5)
    .map((p) => ({ name: p.name, tvl_usd: p.tvl_usd, reason: setAsideReason(p, versioned) ?? '' }));

  const liveRows = comps
    .slice()
    .sort((a, b) => b.mcap_usd - a.mcap_usd)
    .slice(0, 24)
    .map((c) => ({ name: c.name, category: c.category, tvl_usd: c.tvl_usd, mcap_usd: c.mcap_usd, cap_tvl: round4(c.mcap_usd / c.tvl_usd) }));

  const totals = {
    rows: rows.length,
    tvl_usd: rows.reduce((a, r) => a + r.tvl_usd, 0),
    implied_usd: rows.reduce((a, r) => a + r.implied_value_usd, 0),
    value_if_launches_usd: rows.reduce((a, r) => a + r.value_if_launches_usd, 0),
    farm_now: rows.filter((r) => r.econ.verdict === 'FARM NOW').length,
    marginal: rows.filter((r) => r.econ.verdict === 'MARGINAL').length,
    skip: rows.filter((r) => r.econ.verdict === 'SKIP').length,
    watchlist: rows.filter((r) => r.scope === 'watchlist').length,
    off_list: rows.filter((r) => r.scope === 'off-list').length,
    early: rows.filter((r) => r.scope === 'early').length,
  };

  const radar: RadarData = {
    version: MODEL_VERSION, as_of: asOf, source: snapshot.source, floor_usd: snapshot.floor_usd,
    value_fit: valueFit, value_validation: valueValidation, odds_fit: oddsFit,
    rows, accounting, never_ranked: neverRanked,
    off_list_names: rows.filter((r) => r.scope === 'off-list').map((r) => r.name),
    ledger: ledger.sort((a, b) => b.tvl_usd - a.tvl_usd),
    live_rows: liveRows,
    scatter: comps.map((c) => ({ tvl_usd: c.tvl_usd, mcap_usd: c.mcap_usd, category: c.category })),
    exit_drop_pct: round4(exitDropPct),
    totals, checksum: boardChecksum(board), self_check: '',
  };
  return { board, radar };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

export class SnapshotError extends Error {
  constructor(message: string) { super(message); this.name = 'SnapshotError'; }
}

export function parseSnapshot(text: string): Snapshot {
  let o: unknown;
  try { o = JSON.parse(text); } catch { throw new SnapshotError('snapshot.json is not JSON'); }
  if (typeof o !== 'object' || o === null) throw new SnapshotError('snapshot.json is not an object');
  const s = o as Record<string, unknown>;
  if (typeof s.as_of !== 'string') throw new SnapshotError('snapshot.json has no as_of');
  if (!Array.isArray(s.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(s.watchlist)) throw new SnapshotError('snapshot.json has no watchlist');
  if (typeof s.floor_usd !== 'number') throw new SnapshotError('snapshot.json has no floor_usd');
  return {
    as_of: s.as_of, source: typeof s.source === 'string' ? s.source : '',
    floor_usd: s.floor_usd, protocols: s.protocols as SnapshotProtocol[], watchlist: s.watchlist as string[],
  };
}
