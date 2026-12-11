# Token Launch Radar — methodology (radar-10)

One model file (`lib/model.ts`) prices both `board.json` and this page from the sealed
DefiLlama snapshot (758 protocols, 40 on the watchlist). No protocol is named anywhere
in the code: every figure comes from the snapshot's own record.

## The question

Which pre-token protocol is worth farming next, and what do I do about it? The board
ranks 198 pre-token protocols by **implied value = value if a token launches × token
odds**, and prices a concrete farm plan for every row.

## Who is ranked

Every pre-token protocol of the house's candidate shape (not a bridge, liquid-staking
product, exchange, versioned listing, or wrapped/staked form): the 40 watchlist
protocols, 20 off-list protocols above the $50M floor the watchlist leaves out, and 138
early protocols below it. All 758 protocols are accounted for in exactly one group on
the cover and in the ledger tab; the largest set-aside names are printed on the cover.

## Value if a token launches

An OLS size curve, log(market cap) on log(TVL), fitted on the snapshot's 90 priced
comps — protocols with an observed market cap in a category the board could rank.
Bridge, staking-product and exchange tokens price in another regime and never rank, so
they never calibrate. A category effect follows: the shrunk median residual of the
category's comps (shrink 40), falling back to the super-category pool.

Held out, the model earns its terms: walk-forward median miss ×2.08 (flat multiple
×4.67), leave-one-out ×3.58, two-fold RMSE 0.874 in log10 cap. 7-day growth, no-token
age and chain count were each tested and rejected — none lowers both the
leave-one-out miss and the two-fold RMSE. A placebo (another row's growth) is rejected
with them. Ranges are the leave-one-out residual quantiles; walk-forward, the printed
P25–P75 band holds 55% and P10–P90 holds 74%.

## Token odds

A logistic model on 518 dated peers — every dated protocol the board could rank, plus
every dated protocol that already records a token: the full record of how long peers
ran before recording one (327 record one, base rate 63%; record rates by age cohort
40% / 48% / 76% / 92%). Terms, each kept only if it lowers the Brier score and raises
the AUC on both held-out folds: no-token age in years, log size, 7-day growth
(negative — fast growth marks the pre-token phase), a sibling term (a different
protocol sharing a name stem already records a token), a parent term (a shorter-named
protocol whose name stems this name contains already records one), an off-list
step-down (the house left the protocol off the watchlist above the $50M floor — its
family already records a token, so a second launch is less likely; 19 dated peers
carry the flag and none records a token), and a category offset (the category's
shrunk token rate, shrink 120, as a fixed logit offset). Leave-one-out Brier 0.139,
AUC 0.872; walk-forward Brier 0.165, AUC 0.837. Chain count was tested and not kept:
it improves neither fold. Odds are bounded to 10%–90%.

## Farm economics

A plan deposit of 0.02% of TVL (capped at $10,000, floored at $10) held 12 weeks at a
7.5% drop share. The modelled drop is the protocol's pro-rata share of the implied
value; fees are 17 transactions at typical gas on the protocol's cheapest chain;
hands-on time is 2.75 hours (45 minutes of setup and exit, 10 minutes a week).
**FARM NOW** clears the 4% T-bill carry on the deposit and pays $25 an hour or more;
**MARGINAL** covers its fees but fails a hurdle; **SKIP** does not cover its fees.
Every detail page shows the sensitivity matrix, both break-evens, an exit trigger at
the snapshot's 5th-percentile weekly TVL drop, and an 8-step costed farm plan.

## Uncertainty, stated

Rank ranges come from 200 seeded bootstrap refits of both models. The bands are
honest but wide — a ×2.08 median miss is what one snapshot supports — and every row
shows its range rather than hiding it. Odds are the peers' record, not a forecast: no
row here says a token will launch.
