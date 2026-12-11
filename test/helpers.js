// Shared by several test files. Not a test file itself.
export const EXAMPLE = `chart "Support tickets by channel" flip #tickets
  data
    channel, status, tickets
    Email, Open, 120
    Email, Closed, 340
    Chat, Open, 80
    Chat, Closed, 410
  bar x=channel y=tickets color=status stack
`;

const ALLOWED_TAGS = new Set(['svg', 'g', 'rect', 'path', 'line', 'circle', 'text', 'tspan', 'title', 'desc', 'style']);
const ALLOWED_ATTRS = new Set(['xmlns', 'viewBox', 'width', 'height', 'role', 'class', 'transform', 'x', 'y', 'rx', 'd', 'cx', 'cy', 'r',
  'x1', 'y1', 'x2', 'y2', 'fill', 'opacity', 'stroke-width', 'stroke-dasharray', 'stroke-linejoin', 'stroke-linecap',
  'font-size', 'font-weight', 'text-anchor', 'data-mp', 'stroke', 'style', 'font-family']);

// A strict scan: every tag and attribute in the output must be on the list.
export function audit(svg) {
  const problems = [];
  const style = svg.match(/<style>([\s\S]*?)<\/style>/);
  if (style && /url\(|@import|expression|javascript:|<|\\/i.test(style[1])) problems.push('style content');
  const body = svg.replace(/<style>[\s\S]*?<\/style>/, '<style></style>');
  for (const m of body.matchAll(/<\/?([^\s>/]*)([^>]*)>/g)) {
    if (!ALLOWED_TAGS.has(m[1])) problems.push(`tag ${m[1]}`);
    const rest = m[2].replace(/\/$/, '');
    const seen = rest.replace(/([\w:-]+)="[^"]*"/g, (_, name) => { if (!ALLOWED_ATTRS.has(name)) problems.push(`attr ${name}`); return ''; });
    if (seen.trim()) problems.push(`loose text in tag: ${seen.trim().slice(0, 30)}`);
  }
  // An inline style may only set fill or stroke to one of the library's own variables with a hex fallback.
  for (const m of body.matchAll(/ style="([^"]*)"/g)) if (!/^((fill|stroke):var\(--mp-[a-z0-9]+,#[0-9a-f]{6}\);?)+$/.test(m[1])) problems.push(`style ${m[1]}`);
  for (const m of body.matchAll(/ (?:fill|stroke)="([^"]*)"/g)) if (!/^(none|#[0-9a-f]{6})$/.test(m[1])) problems.push(`colour ${m[1]}`);
  const tagsOnly = body.replace(/>[^<]*</g, '><'); // text between tags is escaped and inert
  if (/\son\w+=|href|javascript:|url\(|<script|<foreignObject|<image|<use|<a[\s>]|<!ENTITY|<!DOCTYPE|<\?/i.test(tagsOnly)) problems.push('forbidden pattern');
  if (/<(?!\/?(svg|g|rect|path|line|circle|text|tspan|title|desc|style)[\s>/])/.test(body)) problems.push('stray <');
  return problems;
}

