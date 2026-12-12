// Colour tokens. Marks and text name a token; only the SVG writer turns a token into a colour.
// Series order is fixed and never cycled: the order is what keeps neighbours apart for
// colour-vision deficiencies, so a ninth series is an error, not a ninth colour.
export const THEMES = Object.freeze({
  light: Object.freeze({
    plate: '#ffffff', ink: '#191919', muted: '#666666', grid: '#e7e7e7', axis: '#c2c2c2',
    s0: '#257de0', s1: '#f47230', s2: '#00b894', s3: '#f2a600', s4: '#ee7fac', s5: '#008a17', s6: '#6a4ce2', s7: '#ec4647',
  }),
  dark: Object.freeze({
    plate: '#191919', ink: '#efefef', muted: '#9c9c9c', grid: '#303030', axis: '#474747',
    s0: '#338ced', s1: '#e76624', s2: '#00a888', s3: '#d28e05', s4: '#e24d8b', s5: '#0aac23', s6: '#9887ef', s7: '#eb6263',
  }),
});
// A palette is the same eight hues in another order, so a chart can open on a different colour.
// Each order here passes the same checks as the default in both light and dark: neighbours stay
// apart for colour-vision deficiencies, and the first three slots stay apart in every pairing.
// Hue slots: 0 blue, 1 orange, 2 aqua, 3 yellow, 4 magenta, 5 green, 6 violet, 7 red.
export const PALETTES = Object.freeze({
  default: Object.freeze([0, 1, 2, 3, 4, 5, 6, 7]),
  sunset: Object.freeze([1, 6, 2, 3, 4, 5, 0, 7]),
  lagoon: Object.freeze([2, 1, 6, 5, 4, 3, 0, 7]),
  forest: Object.freeze([5, 6, 4, 3, 2, 1, 0, 7]),
  berry: Object.freeze([4, 5, 6, 3, 2, 1, 0, 7]),
  iris: Object.freeze([6, 1, 2, 3, 4, 5, 0, 7]),
});
export const PALETTE_NAMES = Object.freeze(Object.keys(PALETTES));
export const TOKENS = Object.freeze(Object.keys(THEMES.light));
export const SERIES_COUNT = 8;
