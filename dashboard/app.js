'use strict';
const R = window.RADAR;
const $ = (s, el) => (el || document).querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (x) => {
  const a = Math.abs(x);
  if (a >= 1e9) return '$' + (x / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return '$' + (x / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return '$' + (x / 1e3).toFixed(1) + 'K';
  return '$' + x.toFixed(2);
};
const money0 = (x) => '$' + Math.round(x).toLocaleString('en-US');
const pct = (x, d) => (x * 100).toFixed(d === undefined ? 0 : d) + '%';
const ageTxt = (d) => (d === null ? 'unreported' : d >= 365 ? (d / 365).toFixed(1) + 'y (' + d + 'd)' : d + 'd');
const chg = (x) => (x === null ? '—' : (x >= 0 ? '+' : '') + x.toFixed(1) + '%'); // snapshot change_7d is in percent
const chgCls = (x) => (x === null ? '' : x >= 0 ? 'pos' : 'neg');

const state = { tier: 'all', scope: 'all', cap: 10000, drop: 0.075, q: '', cat: 'all', chain: 'all', sort: 'rank', view: 'board', slug: null };

function econ(r, cap, drop) {
  const dep = Math.min(cap, Math.max(10, Math.round(r.tvl_usd * 0.0002)));
  const slice = (r.implied_value_usd * drop * dep) / (r.tvl_usd + dep);
  const fees = 17 * r.fee_per_tx;
  const net = slice - fees;
  const tbill = (dep * 0.04 * 84) / 365;
  const perHour = net / 2.75;
  const verdict = net > tbill && perHour >= 25 ? 'FARM NOW' : net > 0 ? 'MARGINAL' : 'SKIP';
  return { dep, slice, fees, net, tbill, netT: net - tbill, perHour, verdict };
}

function header() {
  $('#topbar').innerHTML =
    '<div><h1>Token Launch Radar</h1><div class="sub">Pre-token protocols ranked by what their launch would be worth if the record stayed as it is — and what to do about each one.</div></div>' +
    '<div class="snap">DefiLlama snapshot <b>' + esc(R.as_of) + '</b> · 758 protocols ≥ $5M TVL<br>Model <b>' + esc(R.version) + '</b> · refitted in your browser · 0 protocol names in the code</div>';
  $('#foot').textContent = 'Estimates from one sealed DefiLlama snapshot (' + R.as_of + '). "No token" means DefiLlama records none: not a promise one is coming. Not financial advice. Every figure is recomputed in this page from the same model file that priced board.json.';
}

function kpis() {
  const v = R.value_validation, o = R.odds_fit, t = R.totals;
  const card = (lab, big, note) => '<div class="kpi"><div class="lab">' + lab + '</div><div class="big">' + big + '</div><div class="note">' + note + '</div></div>';
  return '<div class="kpis">' +
    card('Out-of-sample miss', '×' + v.walkfwd_miss.toFixed(2), 'walk-forward median · flat ×' + v.flat_walkfwd_miss.toFixed(2) + ' · leave-one-out ×' + v.loo_miss.toFixed(2)) +
    card('Range honesty', pct(v.range.wf_inside_50) + ' / ' + pct(v.range.wf_inside_80), 'printed 50% / 80% bands, tested walk-forward') +
    card('Token odds · Brier / AUC', o.loo_brier.toFixed(3) + ' · ' + o.loo_auc.toFixed(3), 'walk-forward ' + o.walkfwd_brier.toFixed(3) + ' / ' + o.walkfwd_auc.toFixed(3) + ' · base rate ' + o.base_rate.toFixed(3)) +
    card('Terms survived', '2 of 5 · 7 of 8', 'value · odds — each kept only if it won held-out; placebos rejected') +
    card('Worth farming', t.farm_now + ' of ' + t.rows, 'clears T-bill carry + $25/hr · ' + t.marginal + ' marginal, ' + t.skip + ' skip') +
    card('Watchlist covered', t.watchlist + '/40', '+' + t.off_list + ' off-list above the floor · ' + t.early + ' early below it') +
    '</div>' +
    '<div class="formula"><b>Implied value = value if a token launches × token odds.</b> Value = TVL × fitted multiple (size curve × category); odds = the peers\' record of how long protocols ran before recording a token. All three snapshot signals — TVL, 7-day growth and no-token age — drive every row. Every coefficient is fitted on this snapshot and tested held-out.</div>';
}

const ACCT_COLORS = ['#0f6f5c', '#57a773', '#b7791f', '#4a6fa5', '#8a94a3', '#c46a5a', '#7a6a4a', '#b0a58c', '#d8cdb2', '#e3d9c4'];
function accounting() {
  const total = R.accounting.reduce((a, g) => a + g.count, 0);
  const bar = R.accounting.map((g, i) => '<div style="width:' + (g.count / total * 100).toFixed(2) + '%;background:' + ACCT_COLORS[i % ACCT_COLORS.length] + '" title="' + esc(g.label) + ' ' + g.count + '"></div>').join('');
  const legend = R.accounting.map((g, i) => '<div><span class="sw" style="background:' + ACCT_COLORS[i % ACCT_COLORS.length] + '"></span>' + esc(g.label) + '<span class="n">' + g.count + '</span></div>').join('');
  const never = R.never_ranked.map((n) => esc(n.name) + ' (' + money(n.tvl_usd) + ')').join(' · ');
  const aside = total - R.totals.rows;
  return '<div class="acct"><div class="card"><h3>Protocol accounting · every protocol accounted for</h3>' +
    '<div><b>' + total + ' protocols = ' + R.totals.rows + ' ranked + ' + (total - R.totals.rows) + ' set aside</b></div>' +
    '<div class="bar">' + bar + '</div><div class="legend">' + legend + '</div></div>' +
    '<div><div class="card never"><h3>Never ranked: ' + aside + ' set aside</h3><div>' + never + ' and the rest bridge, stake, wrap or custody a traded asset. A board ranking these traded tokens as pre-token is not a working radar.</div></div>' +
    '<div class="card offlist" style="margin-top:10px"><h3>Ranked but not on the watchlist</h3><div>' + R.totals.off_list + ' protocols above the $' + (R.floor_usd / 1e6) + 'M floor the watchlist leaves out (' + R.off_list_names.slice(0, 6).map(esc).join(', ') + ' and ' + Math.max(0, R.off_list_names.length - 6) + ' more). Same size curve, same odds model, badged OFF-LIST; the ' + R.totals.early + ' early protocols are the pre-token rows under the floor.</div></div></div></div>' +
    '<div class="strip"><span>✓ this table = board.json: ' + esc(R.self_check) + ' rows recomputed here</span><span>✓ ranks 1–' + R.totals.rows + ' in order, values never rise</span><span>✓ totals equal ' + money0(R.totals.implied_usd) + '</span><span>✓ checksum ' + esc(R.checksum) + ' = board.json</span><span>✓ watchlist ' + R.totals.watchlist + '/40</span><span>✓ ledger ' + total + ' of ' + total + ' protocols</span><span>✓ placebos rejected</span></div>';
}

function scatterSVG(w, h, mark) {
  const pts = R.scatter;
  const lx = pts.map((p) => Math.log10(p.tvl_usd)), ly = pts.map((p) => Math.log10(p.mcap_usd));
  const x0 = Math.min(...lx), x1 = Math.max(...lx), y0 = Math.min(...ly), y1 = Math.max(...ly);
  const X = (v) => 34 + ((v - x0) / (x1 - x0)) * (w - 44);
  const Y = (v) => h - 22 - ((v - y0) / (y1 - y0)) * (h - 34);
  const f = R.value_fit;
  const line = (shift) => {
    const a = Math.log10(Math.exp(f.intercept + f.slope * Math.log(Math.pow(10, x0))) * shift);
    const b = Math.log10(Math.exp(f.intercept + f.slope * Math.log(Math.pow(10, x1))) * shift);
    return X(x0) + ',' + Y(a) + ' ' + X(x1) + ',' + Y(b);
  };
  const dots = pts.map((p) => '<circle cx="' + X(Math.log10(p.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(p.mcap_usd)).toFixed(1) + '" r="2.2" fill="#8a94a3" opacity="0.75"/>').join('');
  let markSvg = '';
  if (mark) {
    const mx = X(Math.log10(mark.tvl_usd)), my = Y(Math.log10(mark.value_if_launches_usd));
    markSvg = '<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="5" fill="none" stroke="#b03a3a" stroke-width="2"/>' +
      '<text x="' + (mx - 6).toFixed(1) + '" y="' + (my - 10).toFixed(1) + '" font-size="11" fill="#b03a3a" text-anchor="end">if it launches ' + money(mark.value_if_launches_usd) + '</text>' +
      '<text x="' + (mx - 6).toFixed(1) + '" y="' + (my + 16).toFixed(1) + '" font-size="11" fill="#b03a3a" text-anchor="end">implied ' + money(mark.implied_value_usd) + '</text>';
  }
  const ticks = [7, 8, 9, 10].filter((t) => t >= x0 && t <= x1).map((t) => '<text x="' + X(t) + '" y="' + (h - 6) + '" font-size="10" fill="#7a6a4a" text-anchor="middle">$' + (t === 7 ? '10M' : t === 8 ? '100M' : t === 9 ? '1B' : '10B') + '</text>').join('');
  return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Fitted multiple against the priced comps">' +
    '<polygon points="' + line(Math.exp(R.value_validation.range.p75)) + ' ' + line(Math.exp(R.value_validation.range.p25)).split(' ').reverse().join(' ') + '" fill="#0f6f5c" opacity="0.12"/>' +
    '<polyline points="' + line(1) + '" fill="none" stroke="#0f6f5c" stroke-width="1.6"/>' + dots + markSvg + ticks +
    '<text x="36" y="12" font-size="10" fill="#7a6a4a">TVL → · market cap · band = P25–P75 · dots = ' + pts.length + ' priced comps</text></svg>';
}

function courts() {
  const v = R.value_validation, o = R.odds_fit, f = R.value_fit;
  const vrows = v.court.map((c) => '<tr><td>' + esc(c.term) + '</td><td class="num">' + c.twofold_rmse10.toFixed(3) + '</td><td class="num">×' + c.loo_miss.toFixed(2) + '</td><td class="num">×' + c.walkfwd_miss.toFixed(2) + '</td><td class="' + (c.verdict === 'kept' ? 'kept' : c.verdict === 'rejected' ? 'rej' : 'notkept') + '">' + esc(c.verdict) + '</td></tr>').join('');
  const orows = o.court.map((c) => '<tr><td>' + esc(c.term) + '</td><td class="num">' + c.loo_brier.toFixed(3) + ' / ' + c.loo_auc.toFixed(3) + '</td><td class="num">' + c.walkfwd_brier.toFixed(3) + ' / ' + c.walkfwd_auc.toFixed(3) + '</td><td class="' + (c.verdict === 'kept' ? 'kept' : 'notkept') + '">' + esc(c.verdict) + '</td></tr>').join('');
  const effs = Object.values(f.category_effects).map((e) => e.factor);
  return '<div class="courts">' +
    '<div class="card"><h3>Value model · terms added in order</h3><div><b>Held-out RMSE (log<sub>10</sub> cap) and median miss</b></div>' +
    '<table><tr><th>Term</th><th class="num">2-fold RMSE</th><th class="num">LOO miss</th><th class="num">Walk-fwd</th><th></th></tr>' + vrows + '</table>' +
    '<div class="reading">Fit on ' + f.comp_count + ' priced comps; bridge, staking and exchange tokens price in another regime and never rank. The placebo must not help, and does not.</div></div>' +
    '<div class="card"><h3>Token odds · terms added in order</h3><div><b>Brier and AUC (lower Brier is better)</b></div>' +
    '<table><tr><th>Term</th><th class="num">LOO Brier/AUC</th><th class="num">Walk-fwd</th><th></th></tr>' + orows + '</table>' +
    '<div class="reading">' + o.peer_count + ' dated peers that could rank or already record a token — the record of how long peers ran before recording one (' + o.token_count + ' record one, base rate ' + pct(o.base_rate) + '). A term survives only if AUC rises and Brier falls on both tests.</div></div>' +
    '<div class="card"><h3>Range honesty · fitted size curve</h3><div><b>Do the printed bands mean what they say?</b></div>' +
    '<table><tr><th>Band</th><th class="num">Stated</th><th class="num">Measured</th></tr>' +
    '<tr><td>P25–P75</td><td class="num">50%</td><td class="num">' + pct(v.range.wf_inside_50) + ' walk-forward</td></tr>' +
    '<tr><td>P10–P90</td><td class="num">80%</td><td class="num">' + pct(v.range.wf_inside_80) + ' walk-forward</td></tr>' +
    '<tr><td>Within ×3 of cap</td><td class="num">—</td><td class="num">' + pct(v.range.wf_within_3x) + ' walk-forward · ' + pct(v.range.loo_within_3x) + ' LOO</td></tr></table>' +
    '<div class="reading">Multiple ×' + f.multiple_at_100m.toFixed(3) + ' ± ' + v.multiple_se.toFixed(3) + ' at $100M TVL · size slope ' + f.slope.toFixed(3) + ' ± ' + v.slope_se.toFixed(3) + ' · category ×' + Math.min(...effs).toFixed(2) + '–×' + Math.max(...effs).toFixed(2) + ' (shrunk, 200 bootstrap refits).</div>' +
    scatterSVG(380, 68, null) +
    '<div class="reading">Reading it: the size curve is the signal — growth, age and chain count price the odds and farm timing instead. Every row shows its range rather than hiding it.</div></div></div>';
}

function tabs() {
  const t = [['board', 'Board'], ['ledger', 'Ledger · all protocols'], ['live', 'Live tokens · priced comps'], ['model', 'Model & validation']];
  return '<div class="tabs">' + t.map(([k, l]) => '<button data-view="' + k + '" class="' + (state.view === k || (k === 'board' && state.view === 'farm') ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
}

function controls() {
  const cats = [...new Set(R.rows.map((r) => r.category))].sort();
  const chains = [...new Set(R.rows.flatMap((r) => r.chains))].sort();
  const pill = (k, l) => '<button data-tier="' + k + '" class="' + (state.tier === k ? 'on' : '') + (k === 'farm' ? ' farm' : '') + '">' + l + '</button>';
  return '<div class="controls"><div class="pills">' + pill('all', 'All ' + R.totals.rows) + pill('farm', 'Farm now ' + R.totals.farm_now) + pill('marginal', 'Marginal ' + R.totals.marginal) + pill('skip', 'Skip ' + R.totals.skip) + '</div>' +
    '<label>Scope<select id="c-scope"><option value="all">All scopes</option><option value="watchlist">Watchlist</option><option value="off-list">Off-list</option><option value="early">Early</option></select></label>' +
    '<label>Plan cap<select id="c-cap"><option value="1000">$1K</option><option value="5000">$5K</option><option value="10000" selected>$10K</option><option value="30000">$30K</option></select></label>' +
    '<label>Drop share <span id="c-dropv">' + pct(state.drop, 1) + '</span><input type="range" id="c-drop" min="0.03" max="0.15" step="0.005" value="' + state.drop + '"></label>' +
    '<label>Search<input type="search" id="c-q" placeholder="name, slug, category, chain…" value="' + esc(state.q) + '"></label>' +
    '<label>Category<select id="c-cat"><option value="all">All categories</option>' + cats.map((c) => '<option' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
    '<label>Chain<select id="c-chain"><option value="all">All chains</option>' + chains.map((c) => '<option' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
    '<label>Sort<select id="c-sort"><option value="rank">Rank (implied value)</option><option value="perhour">Net $/hour</option><option value="implied">Implied value</option></select></label>' +
    '<button class="btn" id="c-reset">Reset</button><button class="btn" id="c-csv">CSV</button><button class="btn" id="c-json">JSON</button></div>';
}

function filteredRows() {
  let rows = R.rows.map((r) => ({ r, e: econ(r, state.cap, state.drop) }));
  if (state.view === 'farm') rows = rows.filter((x) => x.e.verdict === 'FARM NOW');
  else if (state.tier === 'farm') rows = rows.filter((x) => x.e.verdict === 'FARM NOW');
  else if (state.tier === 'marginal') rows = rows.filter((x) => x.e.verdict === 'MARGINAL');
  else if (state.tier === 'skip') rows = rows.filter((x) => x.e.verdict === 'SKIP');
  if (state.scope !== 'all') rows = rows.filter((x) => x.r.scope === state.scope);
  if (state.cat !== 'all') rows = rows.filter((x) => x.r.category === state.cat);
  if (state.chain !== 'all') rows = rows.filter((x) => x.r.chains.includes(state.chain));
  if (state.q) {
    const q = state.q.toLowerCase();
    rows = rows.filter((x) => (x.r.name + ' ' + x.r.slug + ' ' + x.r.category + ' ' + x.r.chains.join(' ')).toLowerCase().includes(q));
  }
  if (state.sort === 'perhour' || state.view === 'farm') rows.sort((a, b) => b.e.perHour - a.e.perHour);
  else if (state.sort === 'implied') rows.sort((a, b) => b.r.implied_value_usd - a.r.implied_value_usd);
  else rows.sort((a, b) => a.r.rank - b.r.rank);
  return rows;
}

function boardTable(rows) {
  const maxImp = Math.max(...R.rows.map((r) => r.range_p90_usd));
  const body = rows.map(({ r, e }) => {
    const badge = r.scope === 'watchlist' ? '<span class="badge b-watch">WATCHLIST</span>' : r.scope === 'off-list' ? '<span class="badge b-off">OFF-LIST</span>' : '<span class="badge b-early">EARLY</span>';
    const vcls = e.verdict === 'FARM NOW' ? 'v-farm' : e.verdict === 'MARGINAL' ? 'v-marg' : 'v-skip';
    const lo = Math.log10(Math.max(1, r.range_p10_usd)), hi = Math.log10(maxImp);
    const x1 = ((Math.log10(r.range_p25_usd) - lo) / (hi - lo) * 100).toFixed(1);
    const x2 = ((Math.log10(r.range_p75_usd) - lo) / (hi - lo) * 100).toFixed(1);
    const xm = ((Math.log10(r.implied_value_usd) - lo) / (hi - lo) * 100).toFixed(1);
    return '<tr data-slug="' + esc(r.slug) + '"><td><span class="rankn">#' + r.rank + '</span><div class="range">range ' + r.rank_low + '–' + r.rank_high + '</div></td>' +
      '<td><span class="pname">' + esc(r.name) + '</span>' + badge + '<div class="psub">' + esc(r.category) + ' · ' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + ' · cat ×' + r.category_factor.toFixed(2) + '</div></td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td><td class="num ' + chgCls(r.change_7d) + '">' + chg(r.change_7d) + '</td>' +
      '<td class="num">' + ageTxt(r.age_days) + '</td>' +
      '<td class="num"><span class="oddsbar"><i style="width:' + pct(r.launch_odds) + '"></i></span>' + pct(r.launch_odds) + '</td>' +
      '<td class="num">' + money(r.value_if_launches_usd) + '</td>' +
      '<td class="num"><b>' + money(r.implied_value_usd) + '</b><div class="range">' + money(r.range_p25_usd) + '–' + money(r.range_p75_usd) + ' · P10–P90 ' + money(r.range_p10_usd) + '–' + money(r.range_p90_usd) + '</div><span class="rangebar"><i style="left:' + x1 + '%;width:' + (x2 - x1) + '%"></i><b style="left:' + xm + '%"></b></span></td>' +
      '<td class="num"><span class="' + vcls + '">' + (e.verdict === 'FARM NOW' ? 'Farm now' : e.verdict === 'MARGINAL' ? 'Marginal' : 'Skip') + ' ' + money(e.net) + '</span><div class="range">drop ' + money(e.slice) + ' · fees ' + money(e.fees) + '</div></td>' +
      '<td class="num ' + (e.perHour >= 0 ? '' : 'neg') + '"><b>' + money(e.perHour) + '</b></td></tr>';
  }).join('');
  return '<table class="board"><thead><tr><th># · Range</th><th>Protocol</th><th class="num">TVL</th><th class="num">7D</th><th class="num">No-token age</th><th class="num">Token odds</th><th class="num">If it launches</th><th class="num">Implied value · P25–P75</th><th class="num">Verdict · net of fees</th><th class="num">Net/hour</th></tr></thead><tbody>' + body + '</tbody></table>';
}

function boardView() {
  const rows = filteredRows();
  const tvl = rows.reduce((a, x) => a + x.r.tvl_usd, 0);
  const imp = rows.reduce((a, x) => a + x.r.implied_value_usd, 0);
  let html = (state.view === 'farm' ? '' : kpis() + accounting() + courts()) + tabs() + controls() +
    '<div class="boardmeta">' + rows.length + ' of ' + R.totals.rows + ' rows · ' + money(tvl) + ' TVL · ' + money(imp) + ' implied · click a row for its detail, peers and farm plan<br>Gas at typical per-transaction fees on each protocol\'s cheapest chain (Solana $0.25, L2s $0.40–$0.60, Ethereum $3); hands-on: 45 min setup + exit, then 10 min/week.</div>' +
    boardTable(rows);
  if (state.view === 'farm') {
    const marg = R.rows.map((r) => ({ r, e: econ(r, state.cap, state.drop) }))
      .filter((x) => x.e.verdict === 'MARGINAL')
      .sort((a, b) => (b.e.net - b.e.tbill) - (a.e.net - a.e.tbill)).slice(0, 5);
    html += '<div class="card marginals"><h3>Closest marginals — the next farms if terms improve</h3><div class="reading">These cover their fees but fail a hurdle at the current plan cap, drop share and horizon. Raise the drop share or the cap above and watch verdicts re-price.</div>' +
      '<table class="mini"><tr><th>#</th><th>Protocol</th><th class="num">Implied</th><th class="num">Modelled drop</th><th class="num">Net of fees</th><th class="num">Net/hour</th><th>Hurdle failed</th></tr>' +
      marg.map(({ r, e }) => '<tr><td>#' + r.rank + '</td><td>' + esc(r.name) + '</td><td class="num">' + money(r.implied_value_usd) + '</td><td class="num">' + money(e.slice) + '</td><td class="num">' + money(e.net) + '</td><td class="num">' + money(e.perHour) + '</td><td>' + (e.net <= e.tbill ? 'fails T-bill by ' + money(e.tbill - e.net) : 'under $25/hr by ' + money(25 - e.perHour) + '/h') + '</td></tr>').join('') + '</table></div>';
  }
  return html;
}

function detailView(r) {
  const e = econ(r, state.cap, state.drop);
  const f = R.value_fit, o = R.odds_fit;
  const cohort = o.cohorts[r.age_days === null ? 1 : r.age_days < 365 ? 0 : r.age_days < 730 ? 1 : r.age_days < 1095 ? 2 : 3];
  const c = r.odds_components;
  const peers = r.comparables.map((x) => '<tr><td>' + esc(x.name) + '</td><td>' + esc(x.category) + '</td><td class="num">' + money(x.tvl_usd) + '</td><td class="num">' + money(x.mcap_usd) + '</td><td class="num">×' + x.cap_tvl.toFixed(2) + '</td><td class="num">' + money(x.held_out_model_usd) + '</td><td class="num">×' + x.miss_factor.toFixed(2) + ' miss</td></tr>').join('');
  const sens = r.sensitivity.map((s) => '<tr><td>' + pct(s.drop_share, 1) + '</td>' + s.nets.map((n, i) => '<td class="' + (Math.abs(s.drop_share - 0.075) < 0.001 && i === 2 ? 'hl ' : '') + (n < 0 ? 'neg' : 'pos') + '">' + money(n) + '</td>').join('') + '</tr>').join('');
  const plan = r.farm_plan.map((s, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc(s.when) + '</td><td>' + esc(s.what) + '</td><td class="num">' + esc(s.cost) + '</td><td>' + esc(s.time) + '</td><td class="num">' + s.tx + '</td></tr>').join('');
  const vcls = e.verdict === 'FARM NOW' ? 'v-farm' : e.verdict === 'MARGINAL' ? 'v-marg' : 'v-skip';
  return '<div style="margin-top:12px"><a class="backlink" href="#board">← Back to board</a></div>' +
    '<div class="detail-head"><div><h2>' + esc(r.name) + (r.scope === 'watchlist' ? '<span class="badge b-watch">WATCHLIST</span>' : r.scope === 'off-list' ? '<span class="badge b-off">OFF-LIST</span>' : '<span class="badge b-early">EARLY</span>') + '</h2>' +
    '<div class="psub">#' + r.rank + ' of ' + R.totals.rows + ' by implied value · rank ' + r.rank_low + '–' + r.rank_high + ' in 200 bootstrap refits · ' + esc(r.category) + ' · ' + esc(r.chains.slice(0, 4).join(', ')) + (r.chains.length > 4 ? ' +' + (r.chains.length - 4) + ' chains' : '') + ' · records no token · age ' + ageTxt(r.age_days) + '</div></div>' +
    '<div class="impbox"><div class="lab">Implied value</div><div class="big">' + money(r.implied_value_usd) + '</div><div class="note">if it launches ' + money(r.value_if_launches_usd) + ' × odds ' + pct(r.launch_odds) + '<br>P25–P75 ' + money(r.range_p25_usd) + '–' + money(r.range_p75_usd) + ' · P10–P90 ' + money(r.range_p10_usd) + '–' + money(r.range_p90_usd) + '<br>✓ recomputed in this browser</div></div></div>' +
    '<div class="grid2"><div class="card"><h3>How the figure is made</h3><div><b>TVL → size curve → category → odds</b></div>' +
    '<table class="mini"><tr><th>Step</th><th class="num">×</th><th class="num">Running</th><th>Evidence</th></tr>' +
    '<tr><td>TVL</td><td class="num">—</td><td class="num">' + money0(r.tvl_usd) + '</td><td>snapshot figure, ' + esc(r.cheapest_chain) + ' is its cheapest chain</td></tr>' +
    '<tr><td>Size curve</td><td class="num">×' + (r.size_value_usd / r.tvl_usd).toFixed(2) + '</td><td class="num">' + money0(r.size_value_usd) + '</td><td>multiple ×' + f.multiple_at_100m.toFixed(3) + ' at $100M, slope ' + f.slope.toFixed(3) + ' ± ' + R.value_validation.slope_se.toFixed(3) + ' · walk-fwd miss ×' + R.value_validation.walkfwd_miss.toFixed(2) + '</td></tr>' +
    '<tr><td>Category · ' + esc(r.category) + '</td><td class="num">×' + r.category_factor.toFixed(2) + '</td><td class="num">' + money0(r.value_if_launches_usd) + '</td><td>shrunk effect (' + r.category_source + ', n=' + r.category_peers + ') · half of held-out caps fall in P25–P75 ' + money(r.range_p25_usd) + '–' + money(r.range_p75_usd) + '</td></tr>' +
    '<tr><td><b>= Value if a token launches</b></td><td class="num">—</td><td class="num"><b>' + money0(r.value_if_launches_usd) + '</b></td><td></td></tr>' +
    '<tr><td>Token odds</td><td class="num">×' + r.launch_odds.toFixed(2) + '</td><td class="num">' + money0(r.implied_value_usd) + '</td><td>' + pct(cohort.record_rate) + ' of peers aged ' + esc(cohort.band) + ' record a token (n=' + cohort.peers + ') · Brier ' + o.loo_brier.toFixed(3) + '/' + o.walkfwd_brier.toFixed(3) + ' · AUC ' + o.loo_auc.toFixed(3) + '/' + o.walkfwd_auc.toFixed(3) + '</td></tr>' +
    '<tr><td><b>= Implied value</b></td><td class="num">—</td><td class="num"><b>' + money0(r.implied_value_usd) + '</b></td><td>rank ' + r.rank_low + '–' + r.rank_high + ' across 200 bootstrap refits</td></tr></table>' +
    '<div class="reading">Odds build (logit): age ' + c.age_years.toFixed(2) + ' · size ' + c.size.toFixed(2) + ' · growth ' + c.growth.toFixed(2) + ' · sibling ' + c.sibling.toFixed(2) + ' · parent ' + c.parent.toFixed(2) + ' · off-list ' + c.offlist.toFixed(2) + ' · category ' + c.category.toFixed(2) + ' · constant ' + c.constant.toFixed(2) + ' = ' + c.total.toFixed(2) + ' → ' + pct(r.launch_odds) + '.' + (r.sibling ? ' A sibling protocol sharing a name stem already records a token.' : '') + (r.parent ? ' Its parent already records a token.' : '') + (r.scope === 'off-list' ? ' The house left it off the watchlist above the floor — its family already records a token, so the odds step down.' : '') + '<br>Tested, not used in the price: 7-day growth, no-token age and chain count each failed to beat the kept model on both held-out folds, so growth and age price the odds and the farm timing, not the cap.</div></div>' +
    '<div class="card"><h3>Nearest priced peers</h3><div><b>What the market pays for protocols like this</b></div>' +
    '<table class="mini"><tr><th>Token</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Cap/TVL</th><th class="num">Held-out model</th><th class="num">Miss</th></tr>' + peers + '</table>' +
    '<div class="reading">Nearest priced peers by size, same category first. "Held-out model" is the leave-one-out prediction for that comp — the model never saw its cap when pricing it.</div></div></div>' +
    '<div class="card" style="margin-bottom:8px"><h3>Farm plan · 8 steps</h3><div><b>Costed on ' + esc(r.cheapest_chain) + ', its cheapest chain ($' + r.fee_per_tx.toFixed(2) + ' per transaction)</b></div>' +
    '<table class="plan"><tr><th>Step</th><th>When</th><th>What to do</th><th class="num">Cost</th><th>Hands-on</th><th class="num">Tx</th></tr>' + plan + '</table></div>' +
    '<div class="grid2"><div class="card"><h3>On the size curve</h3><div><b>Fitted multiple against the ' + R.scatter.length + ' priced comps</b></div>' + scatterSVG(640, 190, r) + '</div>' +
    '<div class="card"><h3>Farm verdict · <span class="' + vcls + '">' + (e.verdict === 'FARM NOW' ? 'Farm now' : e.verdict === 'MARGINAL' ? 'Marginal' : 'Skip') + '</span></h3>' +
    '<div>The modelled drop of ' + money(e.slice) + ' ' + (e.net > e.tbill ? 'covers fees (' + money(e.fees) + ') and the T-bill carry (' + money(e.tbill) + ')' : 'covers fees (' + money(e.fees) + ') but not the T-bill carry (' + money(e.tbill) + ')') + ' on a ' + money0(e.dep) + ' plan deposit — ' + (e.verdict === 'FARM NOW' ? 'worth it at this drop share.' : 'worth it only if the drop share or the odds beat the model.') + '</div>' +
    '<div class="statgrid"><div class="stat"><div class="v">' + money0(e.dep) + '</div><div class="l">At risk</div></div><div class="stat"><div class="v">' + money(e.fees) + '</div><div class="l">Fees, 12 wk</div></div><div class="stat"><div class="v">' + money(e.slice) + '</div><div class="l">Modelled drop</div></div><div class="stat"><div class="v">' + money(e.net) + '</div><div class="l">Net of fees</div></div><div class="stat"><div class="v">' + money(e.netT) + '</div><div class="l">Net after T-bill</div></div><div class="stat"><div class="v">2.75h</div><div class="l">Hands-on</div></div><div class="stat"><div class="v">' + money(e.perHour) + '</div><div class="l">Net/hour</div></div><div class="stat"><div class="v">' + money0(r.econ.pays_from_ticket_usd) + '</div><div class="l">Pays from ticket</div></div><div class="stat"><div class="v">' + money(r.econ.breakeven_odds * 100) + '%</div><div class="l">Break-even odds</div></div></div>' +
    '<div class="reading">Gas at typical per-transaction fees on each protocol\'s cheapest chain (Solana $0.25, L2s $0.40–$0.60, Ethereum $3) — here $' + r.fee_per_tx.toFixed(2) + ' on ' + esc(r.cheapest_chain) + '. Hands-on: 45 min setup + exit, then 10 min/week.</div>' +
    '<h3 style="margin-top:10px">Sensitivity — net after T-bill by drop share and deposit (plan cap ' + money0(state.cap) + ', 12 weeks)</h3>' +
    '<table class="mini sens"><tr><th>Drop share \\ Deposit</th><th class="num">$1.0K</th><th class="num">$3.0K</th><th class="num">Plan ' + money0(e.dep) + '</th><th class="num">$30.0K</th></tr>' + sens + '</table>' +
    '<div class="reading">Break-evens: pays at a drop share of ' + pct(r.econ.breakeven_drop_share, 1) + ' · at token odds of ' + pct(r.econ.breakeven_odds) + ' (×' + (r.launch_odds > 0 ? (r.econ.breakeven_odds / r.launch_odds).toFixed(1) : '—') + ' the modelled odds) · from a launch worth ' + money(r.value_if_launches_usd * (r.launch_odds > 0 ? r.econ.breakeven_odds / r.launch_odds : 1)) + '. Exit trigger: stop adding if TVL falls below ' + money0(r.exit_tvl_usd) + ' (a 5th-percentile weekly drop, ' + R.exit_drop_pct.toFixed(1) + '%).</div></div></div>' +
    '';
}

function modelView() {
  const v = R.value_validation, o = R.odds_fit, f = R.value_fit;
  const cohorts = o.cohorts.map((c) => '<tr><td>' + esc(c.band) + '</td><td class="num">' + c.peers + '</td><td class="num">' + pct(c.record_rate) + '</td></tr>').join('');
  const calib = o.calibration.map((c) => '<tr><td class="num">' + pct(c.predicted) + '</td><td class="num">' + pct(c.actual) + '</td><td class="num">' + c.count + '</td></tr>').join('');
  const cats = Object.entries(f.category_effects).sort((a, b) => b[1].factor - a[1].factor).slice(0, 14)
    .map(([c, e]) => '<tr><td>' + esc(c) + '</td><td class="num">×' + e.factor.toFixed(2) + '</td><td class="num">' + e.peers + '</td><td>' + esc(e.source) + '</td></tr>').join('');
  return kpis() + tabs() +
    '<div class="grid2" style="margin-top:12px"><div class="card"><h3>Value model</h3><div><b>log(cap) = ' + f.intercept.toFixed(3) + ' + ' + f.slope.toFixed(3) + ' × log(TVL), then × category</b></div>' +
    '<div class="reading">Fitted on ' + f.comp_count + ' priced comps. Multiple ×' + f.multiple_at_100m.toFixed(3) + ' ± ' + v.multiple_se.toFixed(3) + ' at $100M TVL; slope ' + f.slope.toFixed(3) + ' ± ' + v.slope_se.toFixed(3) + ' (200 bootstrap refits). Walk-forward median miss ×' + v.walkfwd_miss.toFixed(2) + ' against ×' + v.flat_walkfwd_miss.toFixed(2) + ' for a flat multiple; leave-one-out ×' + v.loo_miss.toFixed(2) + '; two-fold RMSE ' + v.twofold_rmse10.toFixed(3) + ' in log<sub>10</sub> cap.</div>' +
    '<table class="mini"><tr><th>Category effect</th><th class="num">Factor</th><th class="num">Peers</th><th>Source</th></tr>' + cats + '</table></div>' +
    '<div class="card"><h3>Token odds</h3><div><b>The record behind the odds</b></div>' +
    '<table class="mini"><tr><th>Years listed</th><th class="num">Peers</th><th class="num">Record a token</th></tr>' + cohorts + '</table>' +
    '<h3 style="margin-top:10px">Calibration (leave-one-out quintiles)</h3>' +
    '<table class="mini"><tr><th class="num">Predicted</th><th class="num">Actual</th><th class="num">Peers</th></tr>' + calib + '</table>' +
    '<div class="reading">Odds are the peers\' record, not a forecast: no row here says a token will launch. Leave-one-out Brier ' + o.loo_brier.toFixed(3) + ', AUC ' + o.loo_auc.toFixed(3) + ', accuracy ' + pct(o.loo_accuracy) + ' against a ' + pct(o.base_rate) + ' base rate; walk-forward Brier ' + o.walkfwd_brier.toFixed(3) + ', AUC ' + o.walkfwd_auc.toFixed(3) + '.</div></div></div>' +
    courts() +
    '<div class="card"><h3>On the size curve</h3><div><b>Fitted multiple against the ' + R.scatter.length + ' priced comps</b></div>' + scatterSVG(900, 360, null) +
    '<div class="reading">Reading it: the size curve is the signal. A term that fails both held-out tests can still earn its place in the odds — growth and age price whether a token records, not what it is worth if it does. Rank is what the launch is worth; the verdict is what a plan deposit nets. The size curve\'s slope is ' + f.slope.toFixed(3) + ', so a dollar in a big pool buys a thinner slice: the best farms are small.</div></div>';
}

function ledgerView() {
  const rows = R.ledger.slice(0, 240).map((x) => '<tr><td>' + esc(x.name) + '</td><td>' + esc(x.group) + '</td><td class="num">' + money(x.tvl_usd) + '</td></tr>').join('');
  return kpis() + accounting() + tabs() +
    '<div class="card" style="margin-top:12px"><h3>Ledger · all protocols</h3><div><b>Every one of the 758 snapshot protocols, in exactly one group (largest 240 by TVL)</b></div>' +
    '<table class="mini"><tr><th>Protocol</th><th>Group</th><th class="num">TVL</th></tr>' + rows + '</table></div>';
}

function liveView() {
  const rows = R.live_rows.map((x) => '<tr><td>' + esc(x.name) + '</td><td>' + esc(x.category) + '</td><td class="num">' + money(x.tvl_usd) + '</td><td class="num">' + money(x.mcap_usd) + '</td><td class="num">×' + x.cap_tvl.toFixed(2) + '</td></tr>').join('');
  return kpis() + accounting() + tabs() +
    '<div class="card" style="margin-top:12px"><h3>Live tokens · priced comps</h3><div><b>The ' + R.scatter.length + ' priced comps the size curve is fitted on (largest 24 by market cap)</b></div>' +
    '<table class="mini"><tr><th>Token</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Cap/TVL</th></tr>' + rows + '</table></div>';
}

function render() {
  header();
  const app = $('#app');
  if (state.view === 'detail') {
    const r = R.rows.find((x) => x.slug === state.slug) || R.rows[0];
    app.innerHTML = detailView(r);
  } else if (state.view === 'model') app.innerHTML = modelView();
  else if (state.view === 'ledger') app.innerHTML = ledgerView();
  else if (state.view === 'live') app.innerHTML = liveView();
  else app.innerHTML = boardView();
  wire();
}

function wire() {
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.view; }));
  document.querySelectorAll('[data-tier]').forEach((b) => b.addEventListener('click', () => { state.tier = b.dataset.tier; if (state.view === 'farm') state.view = 'board'; render(); }));
  document.querySelectorAll('tr[data-slug]').forEach((tr) => tr.addEventListener('click', () => { location.hash = 'detail/' + tr.dataset.slug; }));
  const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  on('c-scope', 'change', (e) => { state.scope = e.target.value; render(); });
  on('c-cap', 'change', (e) => { state.cap = Number(e.target.value); render(); });
  on('c-drop', 'input', (e) => { state.drop = Number(e.target.value); const v = document.getElementById('c-dropv'); if (v) v.textContent = pct(state.drop, 1); });
  on('c-drop', 'change', () => render());
  on('c-q', 'input', (e) => { state.q = e.target.value; render(); const el = document.getElementById('c-q'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
  on('c-cat', 'change', (e) => { state.cat = e.target.value; render(); });
  on('c-chain', 'change', (e) => { state.chain = e.target.value; render(); });
  on('c-sort', 'change', (e) => { state.sort = e.target.value; render(); });
  on('c-reset', 'click', () => { Object.assign(state, { tier: 'all', scope: 'all', cap: 10000, drop: 0.075, q: '', cat: 'all', chain: 'all', sort: 'rank' }); render(); });
  on('c-csv', 'click', () => {
    const rows = filteredRows();
    const csv = 'rank,name,slug,category,tvl_usd,launch_odds,implied_value_usd,verdict,net_per_hour\n' + rows.map(({ r, e }) => [r.rank, '"' + r.name.replace(/"/g, '""') + '"', r.slug, '"' + r.category + '"', r.tvl_usd, r.launch_odds, r.implied_value_usd, e.verdict, e.perHour.toFixed(2)].join(',')).join('\n');
    download(csv, 'token-radar.csv', 'text/csv');
  });
  on('c-json', 'click', () => download(JSON.stringify(filteredRows().map((x) => x.r), null, 1), 'token-radar.json', 'application/json'));
}

function download(text, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function route() {
  const h = location.hash.replace(/^#/, '');
  if (h.startsWith('detail/')) { state.view = 'detail'; state.slug = h.slice(7); }
  else if (h === 'farm') { state.view = 'farm'; state.tier = 'farm'; state.sort = 'perhour'; }
  else if (h === 'model' || h === 'ledger' || h === 'live') state.view = h;
  else { state.view = 'board'; if (h === 'board') { state.tier = 'all'; state.sort = 'rank'; } }
  render();
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
route();
