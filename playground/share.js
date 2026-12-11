// Share links: the text, deflate-raw compressed, in the URL fragment (`#v1:<data>`). No server sees it.
// Works in a browser and in Node 20+ (both have CompressionStream), so it is unit-tested directly.
export const MAX_TEXT = 200_000; // characters a link may unpack to
const MAX_PAYLOAD = 400_000; // characters of fragment we are willing to read

const b64url = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function pipe(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); return null; }
    parts.push(value);
  }
  const out = new Uint8Array(size); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export async function encodeShare(text) {
  return 'v1:' + b64url(await pipe(new TextEncoder().encode(text), new CompressionStream('deflate-raw')));
}

/** The text a fragment carries, or null when it is not a share link, is damaged or is too large. */
export async function decodeShare(hash) {
  const value = String(hash ?? '').replace(/^#/, '');
  if (!value.startsWith('v1:') || value.length > MAX_PAYLOAD) return null;
  const data = value.slice(3);
  if (!/^[A-Za-z0-9_-]+$/.test(data)) return null;
  try {
    const bytes = await pipe(unb64url(data), new DecompressionStream('deflate-raw'), MAX_TEXT * 3);
    if (!bytes) return null;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.length <= MAX_TEXT ? text : null;
  } catch { return null; }
}
