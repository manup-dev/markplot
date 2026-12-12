// Header lines (@theme, @palette) in the chart text. Pure: no DOM.

/** The text with its `@name` header set to `value`, or removed when value is empty. */
export function setHeader(text, name, value) {
  const kept = String(text).split('\n').filter((l) => l.trim().split(/\s+/)[0] !== `@${name}`).join('\n');
  return value ? `@${name} ${value}\n${kept}` : kept;
}
