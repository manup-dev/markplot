#!/usr/bin/env node
// Draws every chart in the catalog into docs/gallery and writes docs/gallery.md.
import { writeFileSync } from 'node:fs';
import { render } from '../src/index.js';
import { CHART_TYPES } from '../src/catalog.js';

const dir = new URL('../docs/gallery/', import.meta.url);
let md = '# markplot gallery\n\nEvery picture below is drawn from the text under it. Regenerate with `npm run gallery`.\n';
let html = '<!doctype html><meta charset="utf-8"><body style="margin:16px;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;background:#f3f3f3">';
for (const t of CHART_TYPES) {
  const { svg, diagnostics } = render(t.source, { width: 560 });
  const errors = diagnostics.filter((d) => d.severity !== 'noted');
  if (errors.length) { process.stderr.write(`${t.name}: ${JSON.stringify(errors)}\n`); process.exitCode = 1; }
  writeFileSync(new URL(`${t.name}.svg`, dir), svg);
  const chartText = t.source.includes('data sales') ? t.source.slice(t.source.indexOf('chart "')) : t.source;
  md += `\n## ${t.title}\n\n${t.note}\n\n![${t.title}](gallery/${t.name}.svg)\n\n\`\`\`markplot\n${chartText}\`\`\`\n`;
  html += `<div>${svg}</div>`;
}
md += '\nCharts that read `data=sales` implicitly share one named `data sales` block in the same fence; see `src/catalog.js`.\n';
writeFileSync(new URL('../docs/gallery.md', import.meta.url), md);
if (process.argv[2]) writeFileSync(process.argv[2], html);
