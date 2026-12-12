// What the panel under the chart says about a clicked mark, and about a pinned one after the text changed.
// Pure: no DOM. The page draws what these return.
import { makeAnchor, resolve } from '../src/index.js';

const KIND = { chart: 'Chart', layer: 'Layer', series: 'Series', datum: 'Mark', ref: 'Reference line', note: 'Note' };

/** The entry for an address in a drawn picture's map, or null. */
export const entryAt = (map, address) => map?.entries?.find((e) => e.address === address) ?? null;

/** A fresh pin for the mark at `address`: what a host would store with a comment thread. */
export function pinAt(map, address) {
  const anchor = makeAnchor(map, address);
  return anchor ? { anchor, address } : null;
}

/** One sentence for where a pinned mark is now. */
export function pinSentence(found) {
  const was = found.was ?? {};
  switch (found.state) {
    case 'exact': return 'Still exactly where it was pinned.';
    case 'changed': return was.text && found.now ? `Same mark, new value: was ${was.text}, now ${found.now.text}.` : 'Same mark, new value.';
    case 'moved': return 'Same mark, found under a new address.';
    case 'hidden': return 'Still in the data, but nothing is drawn for it now.';
    default: return found.address
      ? `The mark itself is gone, so the pin fell back to ${found.label ? `“${found.label}”` : 'what held it'}.`
      : 'Nothing with this address is left in the chart.';
  }
}

/** Everything the panel shows for a pin against the current picture. */
export function pinReport(pin, map) {
  const found = resolve(pin.anchor, map);
  const entry = found.address ? entryAt(map, found.address) : null;
  return {
    state: found.state,
    sentence: pinSentence(found),
    pinned: pin.address,
    address: found.address,
    kind: KIND[entry?.kind ?? pin.anchor.snapshot.kind] ?? 'Mark',
    label: found.label || pin.anchor.snapshot.label,
    line: entry?.line ?? null,
    box: found.box,
    point: found.pin,
    fallbacks: pin.anchor.addresses,
  };
}
