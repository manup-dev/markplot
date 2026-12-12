// Types for the public surface of markplot. The library itself is plain JavaScript.

export type Severity = 'error' | 'warn' | 'noted';
export interface Diagnostic { line: number; column: number; code: string; severity: Severity; message: string }
export type Theme = 'light' | 'dark' | 'auto' | 'host';
/** The order of the eight series colours. Every order keeps neighbouring colours apart for colour-vision deficiencies. */
export type Palette = 'default' | 'sunset' | 'lagoon' | 'forest' | 'berry' | 'iris';
/** `theme` and `palette` given here win over the text's `@theme` and `@palette` lines. */
export interface RenderOptions { theme?: Theme; palette?: Palette; width?: number; view?: View }
/**
 * What a reader is looking at for now, per chart id: a stretch of x (category names, or numbers; dates are UTC
 * milliseconds) and the series switched off. It never changes the text. Unknown ids, places and names are ignored.
 */
export type View = Record<string, { x?: [string | number, string | number]; hide?: string[] }>;

export type Box = [x: number, y: number, width: number, height: number];
export type Point = [x: number, y: number];
/** `ref` is a reference line; `note` is a trend line or a callout. */
export type EntryKind = 'chart' | 'layer' | 'series' | 'datum' | 'ref' | 'note';

/** One addressable thing in a drawn picture. `hidden`: in the data, but nothing is drawn for it. */
export interface AnchorEntry {
  address: string;
  kind: EntryKind;
  parent: string | null;
  box: Box | null;
  pin: Point | null;
  label: string;
  /** 1-based line in the source the entry came from. */
  line: number;
  value?: number;
  text?: string;
  hidden?: true;
  /** For a mark on a chart with axes: its place on x (a category name, a number, or a date as UTC milliseconds). */
  x?: string | number;
  /** The address ends in a count (`~=3`) because the row has no naming column. */
  ordinal?: true;
}
/** A plot with axes: where it is in the picture and how x runs across it, so a pointer position can be read as data. */
export interface Frame {
  chart: string; box: Box; flip: boolean; zoomed: boolean;
  /** 'x': marks are read in groups that share an x. 'point': each mark on its own (a scatter). */
  hover: 'x' | 'point';
  /** `from` and `to` are positions along the category axis, in the picture's units. A histogram ('bins') does not zoom. */
  x: { field: string | null; kind: 'band' | 'time' | 'linear' | 'bins'; keys?: string[]; domain?: [number, number]; grain?: string | null; from: number; to: number };
}
export interface LegendEntry { chart: string; name: string; hidden: boolean; box: Box }
export interface AnchorMap { anchors: 1; source: string; entries: AnchorEntry[]; frames: Frame[]; legend: LegendEntry[] }

/** What a host stores with a comment thread. */
export interface Anchor {
  anchors: 1;
  /** From precise to coarse: mark, series, layer, chart. */
  addresses: string[];
  snapshot: { label: string; value: number | null; text: string; kind: EntryKind };
}
export type ResolveState = 'exact' | 'changed' | 'moved' | 'hidden' | 'orphaned';
export interface Resolved {
  state: ResolveState;
  address: string | null;
  box: Box | null;
  pin: Point | null;
  label: string;
  was?: { value?: number | null; text?: string; label?: string; kind?: EntryKind } | null;
  now?: { value: number; text: string };
  /** For a range address: the marks it covers. */
  marks?: string[];
}

export interface ChartTable { columns: string[]; rows: string[][]; more: number }
export interface ChartText { id: string; title: string; description: string; table: ChartTable | null }
export interface RenderResult { svg: string; diagnostics: Diagnostic[]; doc: unknown; anchors: AnchorMap; charts: ChartText[] }
export function render(source: string, opts?: RenderOptions): RenderResult;
export function lint(source: string): Diagnostic[];

/** What is under a point of the picture: a title and one row per mark, plus the line or box that shows the shared x. */
export interface Hover {
  title: string;
  rows: { address: string; paint: (string | null)[]; name: string; text: string; value?: number; pin: Point; box: Box }[];
  more: number; frame: Frame | null;
  guide: [x1: number, y1: number, x2: number, y2: number] | null; slot: Box | null;
}
export function hoverAt(map: AnchorMap, x: number, y: number): Hover | null;
export function frameAt(map: AnchorMap, x: number, y: number): Frame | null;
export function legendAt(map: AnchorMap, x: number, y: number): LegendEntry | null;
/** The stretch of x a drag between two positions along the category axis covers, or null when it is too small. */
export function brushRange(frame: Frame, a: number, b: number): [string | number, string | number] | null;
export function brushSummary(map: AnchorMap, frame: Frame, a: number, b: number): { count: number; sum: number; mean: number; min: number; max: number; from: string; to: string } | null;
/** The next x for a zoom or pan step; null means "show everything". `full` is the frame drawn with no view. */
export function nextRange(full: Frame, range: [string | number, string | number] | null, action: 'in' | 'out' | 'left' | 'right'): [string | number, string | number] | null;
export function linkedCharts(map: AnchorMap, chart: string): string[];
/** A stretch of x made on `source`, in the terms of `target` on the same column (dates as time, or as names). */
export function rangeFor(target: Frame, source: Frame, range: [string | number, string | number] | null): [string | number, string | number] | null;
export function withRange(view: View, charts: string[], range: [string | number, string | number] | null): View;
export function withToggle(view: View, map: AnchorMap, name: string): View;

export function makeAnchor(map: AnchorMap, address: string): Anchor | null;
export function anchorAt(map: AnchorMap, x: number, y: number, opts?: { tolerance?: number; level?: 'mark' | 'series' | 'layer' }): Anchor | null;
export function resolve(anchor: Anchor | null | undefined, map: AnchorMap | null | undefined): Resolved;
export function parseAddress(address: string): { chart: string; layer: string | null; query: string; keys: Record<string, string>; bad?: true };
export function encodeKey(key: Record<string, string>): string;

export interface FigureOptions extends RenderOptions { blockIndex?: number; data?: boolean; dataLabel?: string }
export function renderFigure(body: string, opts?: FigureOptions): { html: string; anchors: AnchorMap; diagnostics: Diagnostic[]; charts: ChartText[] };
export function markplotPlugin(md: unknown, opts?: { defer?: (env: object, html: string) => string; theme?: Theme; width?: number; data?: boolean; dataLabel?: string }): void;
export function isMarkplotLang(lang: string): boolean;
export function fenceLang(info: string | null | undefined): string;
export const MAX_BLOCKS_PER_DOC: number;
export const MARKPLOT_CSS: string;
export const MARKPLOT_DARK_VARS: string;

export function parse(source: string): { doc: { headers: Record<string, string>; datasets: Record<string, unknown>; charts: Array<{ title: string; id: string; idExplicit: boolean; line: number }> }; diagnostics: Diagnostic[] };
export function esc(text: unknown): string;
export const MARKS: string[];
export const CHANNELS: string[];
export const STATS: string[];
export const SUGAR: Record<string, { mark: string }>;
export const LIMITS: Readonly<Record<string, number>>;
/** Each palette as the hue slot (0 blue, 1 orange, 2 aqua, 3 yellow, 4 magenta, 5 green, 6 violet, 7 red) drawn for series 0 to 7. */
export const PALETTES: Readonly<Record<Palette, readonly number[]>>;
/** The whole language as one text, to give to an AI model before it writes a block. */
export const AI_CONTRACT: string;
/** The example block inside AI_CONTRACT. */
export const CONTRACT_EXAMPLE: string;
export const SHAPES: string[];
export const NOTES: string[];
export const DELTAS: string[];
export const THEMES: Readonly<Record<'light' | 'dark', Readonly<Record<string, string>>>>;
export const CHART_TYPES: Array<{ name: string; title: string; note: string; source: string }>;
