// Types for the public surface of markplot. The library itself is plain JavaScript.

export type Severity = 'error' | 'warn' | 'noted';
export interface Diagnostic { line: number; column: number; code: string; severity: Severity; message: string }
export type Theme = 'light' | 'dark' | 'auto' | 'host';
/** The order of the eight series colours. Every order keeps neighbouring colours apart for colour-vision deficiencies. */
export type Palette = 'default' | 'sunset' | 'lagoon' | 'forest' | 'berry' | 'iris';
/** `theme` and `palette` given here win over the text's `@theme` and `@palette` lines. */
export interface RenderOptions { theme?: Theme; palette?: Palette; width?: number }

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
  /** The address ends in a count (`~=3`) because the row has no naming column. */
  ordinal?: true;
}
export interface AnchorMap { anchors: 1; source: string; entries: AnchorEntry[] }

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
