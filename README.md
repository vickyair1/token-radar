# Token Launch Radar

![bounty](https://make.fun/badge/token-radar-01.svg)
![rank](https://make.fun/badge/token-radar-01/vickyair1/token-radar/rank.svg)
![reward](https://make.fun/badge/token-radar-01/vickyair1/token-radar/reward.svg)

Entry for [make.fun's best token launch radar bounty](https://make.fun/bounty/token-radar-01):
a program plus the dashboard it writes, ranking pre-token protocols by expected launch
value — what a launch would be worth if the record stayed as it is, and what to do
about each one.

## What it does

`main.ts` (Node 22, standard library only) reads the sealed DefiLlama snapshot (758
protocols, 40 on the watchlist), fits both models in `lib/model.ts` from the snapshot's
own record, writes a ranked board of 198 pre-token protocols to `board.json`, writes
the dashboard's data beside the page, and builds the judge's dossier with the vendored
make.fun library.

- **Value if a token launches**: an OLS size curve (log market cap on log TVL) fitted
  on the snapshot's 90 priced comps, plus a shrunk category effect. Walk-forward
  median miss ×2.08 against ×4.67 for a flat multiple; growth, age and chain count
  tested and rejected on both held-out folds.
- **Token odds**: a logistic model on 518 dated peers (no-token age in years, size,
  7-day growth, sibling and parent terms, an off-list step-down for protocols the
  house left off the watchlist above the floor, shrunk category offset). Every term
  is kept only if it wins on both held-out folds. Leave-one-out Brier 0.139, AUC
  0.872; walk-forward Brier 0.165, AUC 0.837.
- **Implied value** = value × odds, with P25–P75 / P10–P90 ranges from leave-one-out
  residuals and rank ranges from 200 seeded bootstrap refits.
- **Farm verdicts** price a plan deposit (0.02% of TVL, capped at $10,000) over 12
  weeks at a 7.5% drop share, net of gas on each protocol's cheapest chain, against a
  4% T-bill: FARM NOW clears the carry and pays $25 an hour or more. Every row carries
  an 8-step costed farm plan, break-evens and an exit trigger.

No protocol is named anywhere in the code. The dashboard recomputes every row in the
browser and stamps its self-check and checksum against `board.json`.

## Run

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Then open `out/dashboard/index.html` (it reads `out/data.js`).

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out
- `lib/model.ts` — the models, validation, board, farm plans (the whole method)
- `dashboard/` — static page (no framework, no network) + `MODEL.md` methodology
- `screenshots/` — the four dossier screenshots
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte

## License

MIT — see `LICENSE`.
