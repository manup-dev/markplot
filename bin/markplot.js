#!/usr/bin/env node
// markplot render <file|-> [--out file.svg] [--theme light|dark|auto] [--width n]
// markplot lint <file|->
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { render } from '../src/index.js';

const MARKER = '<!-- made by markplot -->\n';
const USAGE = `Usage:
  markplot render <file|-> [--out file.svg] [--theme light|dark|auto] [--width n]
  markplot lint <file|->

render writes an SVG next to the file (or to --out, or to standard output when reading "-").
lint prints one problem per line and exits 1 if any is an error.
An existing file is replaced only if markplot made it.`;

function fail(msg) { process.stderr.write(`${msg}\n`); process.exit(2); }

const [cmd, file, ...rest] = process.argv.slice(2);
if (!cmd || cmd === '--help' || cmd === '-h') { process.stdout.write(`${USAGE}\n`); process.exit(cmd ? 0 : 2); }
if (cmd !== 'render' && cmd !== 'lint') fail(`Unknown command "${cmd}".\n${USAGE}`);
if (!file) fail(`${cmd} needs a file, or "-" to read standard input.`);

const opts = {};
for (let i = 0; i < rest.length; i += 2) {
  const k = rest[i]; const v = rest[i + 1];
  if (v === undefined || !['--out', '--theme', '--width'].includes(k)) fail(`Unknown or incomplete option "${k}".`);
  opts[k.slice(2)] = v;
}

let source;
try { source = readFileSync(file === '-' ? 0 : file, 'utf8'); } catch (e) { fail(`Cannot read ${file}: ${e.code || e.message}`); }

const out = render(source, { theme: opts.theme, width: opts.width ? Number(opts.width) : undefined });
const name = file === '-' ? 'stdin' : file;
const report = out.diagnostics.map((d) => `${name}:${d.line}:${d.column} ${d.severity} ${d.code} ${d.message}`).join('\n');
const errors = out.diagnostics.filter((d) => d.severity === 'error').length;

if (cmd === 'lint') {
  if (report) process.stdout.write(`${report}\n`);
  process.exit(errors ? 1 : 0);
}

if (report) process.stderr.write(`${report}\n`);
const target = opts.out || (file === '-' ? null : file.replace(/\.[^./\\]*$/, '') + '.svg');
if (!target) process.stdout.write(out.svg);
else {
  if (!target.endsWith('.svg')) fail('The output file must end in .svg');
  if (existsSync(target) && !readFileSync(target, 'utf8').startsWith(MARKER)) fail(`${target} exists and was not made by markplot; it was left alone.`);
  writeFileSync(target, MARKER + out.svg);
}
process.exit(errors ? 1 : 0);
