#!/usr/bin/env node
// The markplot command line. A file is a markplot block, or a markdown file holding markplot fences.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { render, AI_CONTRACT, CHART_TYPES } from '../src/index.js';
import { fences, isMarkdown, playgroundLink, problemLine } from './cli-lib.js';

const MARKER = '<!-- made by markplot -->\n';
const USAGE = `Usage:
  markplot render <file|-> [--out file.svg] [--theme light|dark|auto] [--palette name] [--width n] [--block n]
  markplot lint <file|->
  markplot link <file|-> [--block n]
  markplot contract
  markplot examples [form]
  markplot mcp [--root folder]

render writes an SVG next to the file (or to --out, or to standard output when reading "-").
lint prints one problem per line and exits 1 if any is an error.
link prints a playground link that draws the block; the text travels in the link.
contract prints the whole language as one text, to give to an AI model.
examples lists the chart forms, or prints the source of one.
mcp runs a Model Context Protocol server on standard input and output.
In a markdown file every \`\`\`markplot fence is checked; render and link take the first, or --block n.
An existing file is replaced only if markplot made it.`;

function fail(msg) { process.stderr.write(`${msg}\n`); process.exit(2); }

const [cmd, ...argv] = process.argv.slice(2);
if (!cmd || cmd === '--help' || cmd === '-h') { process.stdout.write(`${USAGE}\n`); process.exit(cmd ? 0 : 2); }

function options(list, allowed) {
  const opts = {};
  for (let i = 0; i < list.length; i += 2) {
    const k = list[i]; const v = list[i + 1];
    if (v === undefined || !allowed.includes(k)) fail(`Unknown or incomplete option "${k}".`);
    opts[k.slice(2)] = v;
  }
  return opts;
}

if (cmd === 'contract') { process.stdout.write(`${AI_CONTRACT}\n`); process.exit(0); }
if (cmd === 'examples') {
  const t = argv[0] ? CHART_TYPES.find((x) => x.name === argv[0]) : null;
  if (argv[0] && !t) fail(`No example named "${argv[0]}". Run markplot examples for the list.`);
  process.stdout.write(t ? t.source : `${CHART_TYPES.map((x) => `${x.name.padEnd(14)}${x.title}`).join('\n')}\n`);
  process.exit(0);
}
if (cmd === 'mcp') {
  const { serve } = await import('./mcp.js');
  serve({ root: options(argv, ['--root']).root });
} else {
  if (!['render', 'lint', 'link'].includes(cmd)) fail(`Unknown command "${cmd}".\n${USAGE}`);
  const [file, ...rest] = argv;
  if (!file) fail(`${cmd} needs a file, or "-" to read standard input.`);
  const opts = options(rest, cmd === 'render' ? ['--out', '--theme', '--palette', '--width', '--block'] : cmd === 'link' ? ['--block'] : []);

  let text;
  try { text = readFileSync(file === '-' ? 0 : file, 'utf8'); } catch (e) { fail(`Cannot read ${file}: ${e.code || e.message}`); }
  const name = file === '-' ? 'stdin' : file;
  // Blocks to work on: the fences of a markdown file, or the whole text. `line` is where a block's first line sits in the file.
  let blocks = [{ body: text, line: 1 }];
  if (isMarkdown(file)) {
    blocks = fences(text);
    if (!blocks.length) fail(`${file} has no \`\`\`markplot fence.`);
  }
  const pick = () => {
    const n = opts.block === undefined ? 1 : Number(opts.block);
    if (!Number.isInteger(n) || n < 1 || n > blocks.length) fail(`--block is a number from 1 to ${blocks.length}.`);
    return blocks[n - 1];
  };

  if (cmd === 'lint') {
    let errors = 0;
    const lines = [];
    for (const b of blocks) for (const d of render(b.body).diagnostics) { lines.push(problemLine(d, name, b.line - 1)); if (d.severity === 'error') errors++; }
    if (lines.length) process.stdout.write(`${lines.join('\n')}\n`);
    process.exit(errors ? 1 : 0);
  }

  const block = pick();
  if (cmd === 'link') {
    const url = playgroundLink(block.body);
    if (!url) fail('The block is too large for a link.');
    process.stdout.write(`${url}\n`);
    process.exit(0);
  }

  const out = render(block.body, { theme: opts.theme, palette: opts.palette, width: opts.width ? Number(opts.width) : undefined });
  const report = out.diagnostics.map((d) => problemLine(d, name, block.line - 1)).join('\n');
  const errors = out.diagnostics.filter((d) => d.severity === 'error').length;
  if (report) process.stderr.write(`${report}\n`);
  const target = opts.out || (file === '-' ? null : file.replace(/\.[^./\\]*$/, '') + '.svg');
  if (!target) process.stdout.write(out.svg);
  else {
    if (!target.endsWith('.svg')) fail('The output file must end in .svg');
    if (existsSync(target) && !readFileSync(target, 'utf8').startsWith(MARKER)) fail(`${target} exists and was not made by markplot; it was left alone.`);
    writeFileSync(target, MARKER + out.svg);
  }
  process.exit(errors ? 1 : 0);
}
