import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render, CHART_TYPES, AI_CONTRACT } from '../../src/index.js';
import { encodeShare, decodeShare, MAX_TEXT } from '../share.js';
import { pinAt, pinReport, entryAt } from '../pin.js';
import { setHeader } from '../headers.js';

const TICKETS = (open) => `chart "Tickets"\n  data\n    channel, status, tickets\n    Email, Open, 120\n    Chat, Open, ${open}\n  bar x=channel y=tickets color=status stack\n`;
const CHAT = 'tickets/bar?channel=Chat&status=Open';

test('a share link round-trips every catalogue chart, and non-ASCII text', async () => {
  for (const t of [...CHART_TYPES.map((c) => c.source), 'chart "Größe 日本語 🎯"\n']) {
    const hash = await encodeShare(t);
    assert.match(hash, /^v1:[A-Za-z0-9_-]+$/);
    assert.equal(await decodeShare('#' + hash), t);
  }
});

test('a damaged, foreign or oversized link is refused, never thrown', async () => {
  for (const bad of ['', '#', '#v2:abc', '#v1:', '#v1:***', '#v1:AAAA', '#section', null, undefined]) assert.equal(await decodeShare(bad), null, String(bad));
  assert.equal(await decodeShare('#' + await encodeShare('x'.repeat(MAX_TEXT + 1))), null);
  assert.equal((await decodeShare('#' + await encodeShare('x'.repeat(MAX_TEXT)))).length, MAX_TEXT);
});

test('a pin follows its mark through a value change, a removed row and a removed chart', () => {
  const pin = pinAt(render(TICKETS(80)).anchors, CHAT);
  assert.ok(pin);
  assert.equal(pinAt(render(TICKETS(80)).anchors, 'tickets/bar?channel=Fax'), null);

  const same = pinReport(pin, render(TICKETS(80)).anchors);
  assert.equal(same.state, 'exact');
  assert.equal(same.line, 5);
  assert.ok(same.box);
  assert.ok(same.fallbacks.length > 1);

  const changed = pinReport(pin, render(TICKETS(95)).anchors);
  assert.equal(changed.state, 'changed');
  assert.match(changed.sentence, /was 80, now 95/);

  const gone = pinReport(pin, render(TICKETS(80).replace('    Chat, Open, 80\n', '')).anchors);
  assert.equal(gone.state, 'orphaned');
  assert.equal(gone.address, 'tickets/bar?status=Open');
  assert.match(gone.sentence, /fell back to “Open”/);
  assert.ok(entryAt(render(TICKETS(80)).anchors, gone.address));

  const none = pinReport(pin, render('chart "Other"\n  data\n    a, b\n    x, 1\n  bar x=a y=b\n').anchors);
  assert.equal(none.state, 'orphaned');
  assert.equal(none.address, null);
  assert.match(none.sentence, /Nothing with this address/);
});

test('the build is self-contained: nothing in dist reaches outside it, and the page keeps its policy', () => {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir });
  const dist = dir + 'dist/';
  const page0 = readFileSync(dist + 'index.html', 'utf8');
  // The modules live in a folder named after their content, so a browser never mixes two builds.
  const v = /src="(v-[0-9a-f]{12})\/app\.js"/.exec(page0)?.[1];
  assert.ok(v, 'the page loads app.js from a versioned folder');
  assert.ok(page0.includes(`href="${v}/app.css"`));
  assert.deepEqual(readdirSync(dist).sort(), ['index.html', 'llms.txt', v].sort());
  for (const f of ['app.js', 'app.css', 'share.js', 'pin.js', 'headers.js', 'src/index.js', 'src/runtime.js']) assert.ok(existsSync(dist + v + '/' + f), f);
  for (const f of readdirSync(dist + v).filter((n) => /\.(js|css)$/.test(n))) assert.doesNotMatch(readFileSync(dist + v + '/' + f, 'utf8'), /['"]\.\.\//, f);
  assert.doesNotMatch(page0, /['"]\.\.\//);
  const page = readFileSync(dist + 'index.html', 'utf8');
  assert.match(page, /Content-Security-Policy" content="default-src 'none'; script-src 'self';/);
  assert.doesNotMatch(page, /github\.com\/REPO/);
  assert.doesNotMatch(page, /<script(?![^>]*src="v-[0-9a-f]{12}\/app\.js")/);
  assert.doesNotMatch(readFileSync(dist + v + '/app.js', 'utf8') + page, /https?:\/\/(?!github\.com\/manup-dev\/markplot|www\.w3\.org\/2000\/svg)/);
});

test('choosing a palette writes one header line, and the default removes it', () => {
  const text = 'chart "T"\n  data\n    a, b\n    x, 1\n  bar x=a y=b\n';
  const sunset = setHeader(text, 'palette', 'sunset');
  assert.equal(sunset, `@palette sunset\n${text}`);
  assert.equal(render(sunset).doc.headers.palette, 'sunset');
  assert.equal(setHeader(setHeader(`@theme dark\n${sunset}`, 'palette', 'berry'), 'palette', 'forest'), `@palette forest\n@theme dark\n${text}`);
  assert.equal(setHeader(sunset, 'palette', ''), text);
});

test('llms.txt carries the whole language and the page offers it', () => {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  const llms = readFileSync(dir + 'dist/llms.txt', 'utf8');
  assert.ok(llms.startsWith('# markplot\n'));
  assert.ok(llms.includes(AI_CONTRACT));
  const page = readFileSync(dir + 'dist/index.html', 'utf8');
  for (const id of ['id="ai"', 'id="theme"', 'id="palette"', 'href="llms.txt"']) assert.ok(page.includes(id), id);
});
