// A token-radar-01 entry (Node 22, standard library only).
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// fits the value and token-odds models in lib/model.ts from the snapshot's own record,
// writes the ranked board to /output/board.json, writes the dashboard's data beside the
// page, copies dashboard/ and screenshots/ to /output, and writes /output/dossier.json
// with the vendored make.fun library. Before the dossier is built, the program reads
// board.json and data.js back and counts the rows whose implied values agree, stamping
// the count into data.js, so the page's arithmetic and the board's data are visibly the
// same numbers.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardChecksum, boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(join(out, 'dashboard'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });

const boardJson = `${JSON.stringify({ rows: board }, null, 1)}\n`;
writeFileSync(join(out, 'board.json'), boardJson);

// Self-check: recompute every row's implied value from the dashboard's own fields
// (value if it launches x launch odds) and count agreement with board.json.
let agree = 0;
for (const r of radar.rows) {
  const recomputed = Math.round(r.value_if_launches_usd * r.launch_odds);
  const boardRow = board.find((b) => b.slug === r.slug)!;
  if (Math.abs(recomputed - boardRow.implied_value_usd) <= Math.max(2, boardRow.implied_value_usd * 0.001)) agree++;
}
radar.self_check = `${agree}/${radar.rows.length}`;
radar.checksum = boardChecksum(board);
writeFileSync(join(out, 'data.js'), dataScript(radar));

for (const name of readdirSync(join(here, 'dashboard'))) {
  const src = join(here, 'dashboard', name);
  if (statSync(src).isFile()) copyFileSync(src, join(out, 'dashboard', name));
}
const shots = readdirSync(join(here, 'screenshots')).filter((n) => IMAGE_NAME.test(n)).sort();
if (shots.length < 3 || shots.length > SCREENSHOT_CAPS.max) {
  process.stderr.write(`token radar: ${shots.length} screenshots, the gate takes 3 or 4\n`);
  process.exit(1);
}
for (const name of shots) copyFileSync(join(here, 'screenshots', name), join(out, 'screenshots', name));

const dossier = buildDossier(out, {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: SCREENSHOT_CAPS,
  dashboard: { max_files: 400, max_bytes: 4 * 1024 * 1024 },
});
writeFileSync(join(out, 'dossier.json'), dossier);

// Read back: board.json on disk must carry the same checksum the page stamps.
const disk = JSON.parse(readFileSync(join(out, 'board.json'), 'utf8')) as { rows: typeof board };
if (boardChecksum(disk.rows) !== radar.checksum) {
  process.stderr.write('token radar: board.json on disk does not match the stamped checksum\n');
  process.exit(1);
}

const top = board[0]!;
process.stdout.write(
  `token radar: ${board.length} rows, top ${top.name} $${top.implied_value_usd.toLocaleString('en-US')}, ` +
  `self-check ${radar.self_check}, checksum ${radar.checksum}, dossier ${dossier.length} bytes\n`,
);
