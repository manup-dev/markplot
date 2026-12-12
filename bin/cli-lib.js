// What the command line and the MCP server share: finding markplot fences in a markdown file,
// playground links, and one problem as one line.
import { deflateRawSync } from 'node:zlib';

export const PLAYGROUND_URL = 'https://manup-dev.github.io/markplot/';
export const MAX_SOURCE = 200_000; // characters; the playground refuses a link that unpacks to more

export const isMarkdown = (file) => /\.(md|markdown|mdx)$/i.test(String(file));

/**
 * The markplot fences of a markdown text: [{ body, line }] where line is the file line of the
 * fence's first body line. A fence is three or more backticks or tildes followed by `markplot`;
 * it closes on a line of at least as many of the same character.
 */
export function fences(text) {
  const out = [];
  const lines = String(text).split('\n');
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    const m = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(line);
    if (!open) {
      if (m) open = { mark: m[2][0], size: m[2].length, pad: m[1].length, ours: m[3].trim().split(/\s+/)[0] === 'markplot', start: i + 2, body: [] };
      continue;
    }
    if (m && m[2][0] === open.mark && m[2].length >= open.size && !m[3].trim()) {
      if (open.ours) out.push({ body: open.body.join('\n') + '\n', line: open.start });
      open = null;
      continue;
    }
    // Indentation of the opening fence is removed from each body line, as markdown does.
    let cut = 0;
    while (cut < open.pad && line[cut] === ' ') cut++;
    open.body.push(line.slice(cut));
  }
  if (open && open.ours) out.push({ body: open.body.join('\n') + '\n', line: open.start });
  return out;
}

/** A playground link that carries the text in its fragment (see playground/share.js), or null when too large. */
export function playgroundLink(source) {
  const text = String(source);
  if (text.length > MAX_SOURCE) return null;
  return `${PLAYGROUND_URL}#v1:${deflateRawSync(Buffer.from(text, 'utf8')).toString('base64url')}`;
}

export const problemLine = (d, name, offset = 0) => `${name ? `${name}:` : ''}${d.line + offset}:${d.column || 1} ${d.severity} ${d.code} ${d.message}`;
