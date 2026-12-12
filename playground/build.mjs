// Builds playground/dist: the page, its modules and a copy of ../src with imports rewritten to stay inside dist.
// Everything but the page and llms.txt goes in a folder named after the content (dist/v-<hash>/), so a browser
// can never mix modules cached from an older build with new ones: a new build is a new set of addresses.
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { AI_CONTRACT } from '../src/contract.js';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), dist = join(here, 'dist');
// Anything that still reaches outside dist: static, side-effect and dynamic imports, HTML attributes, CSS url().
const OUTSIDE = [/from\s*['"]\.\.\//, /import\s*['"]\.\.\//, /import\s*\(\s*['"]\.\.\//, /"\.\.\//, /url\(\s*['"]?\.\.\//];
const PARTS = ['index.html', 'app.js', 'app.css', 'share.js', 'pin.js', 'headers.js'];
const hash = createHash('sha256');
for (const f of PARTS) hash.update(readFileSync(join(here, f)));
for (const f of readdirSync(join(here, '../src')).sort()) if (!f.endsWith('.d.ts')) hash.update(f).update(readFileSync(join(here, '../src', f)));
const version = 'v-' + hash.digest('hex').slice(0, 12), out = join(dist, version);
rmSync(dist, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
cpSync(join(here, '../src'), join(out, 'src'), { recursive: true, filter: (f) => !f.endsWith('.d.ts') });
const pkg = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8'));
const repo = String(pkg.repository?.url ?? '').replace(/^git\+/, '').replace(/\.git$/, '');
for (const f of PARTS) {
  let text = readFileSync(join(here, f), 'utf8').replaceAll("'../src/", "'./src/");
  if (f === 'index.html') text = text.replace('href="app.css"', `href="${version}/app.css"`).replace('src="app.js"', `src="${version}/app.js"`);
  if (f === 'index.html') text = repo ? text.replaceAll('https://github.com/REPO', repo) : text.replace(/\s*· For AI agents[^\n]*\n\s*· <a href="https:\/\/github.com\/REPO">GitHub<\/a>/, '');
  if (OUTSIDE.some((re) => re.test(text))) throw new Error(`${f} still imports outside dist`);
  writeFileSync(join(f === 'index.html' ? dist : out, f), text);
}
// The language as plain text at a well-known address, for tools that read a page instead of running a command.
const home = String(pkg.homepage ?? '');
writeFileSync(join(dist, 'llms.txt'), `# markplot\n\n> Charts as markdown: a fenced text format drawn as static, script-free SVG.${home ? ` Playground: ${home}` : ''}${repo ? ` Source, MCP server and agent files: ${repo}` : ''}\n\n${AI_CONTRACT}\n`);
console.log('playground/dist ready');
