// Types for markplot/runtime, the optional browser layer.
import type { RenderOptions, RenderResult, View } from './index.js';

export interface MountOptions extends Omit<RenderOptions, 'width' | 'view'> {
  /** A number, or 'fit' (the default) to follow the host element's width. */
  width?: number | 'fit';
  /** Each is on unless set to false. `link` moves charts that share an x column together. */
  tooltip?: boolean; zoom?: boolean; legend?: boolean; link?: boolean;
  onRender?: (result: RenderResult) => void;
  onView?: (view: View) => void;
}
export interface Mounted {
  update(source?: string, options?: MountOptions): void;
  view(): View;
  setView(view: View): void;
  reset(): void;
  result(): RenderResult;
  destroy(): void;
}
/** Draws `source` into `host` with tooltips, a drag that zooms along x, zoom and pan buttons and a legend that switches series off. */
export function mount(host: HTMLElement, source: string, options?: MountOptions): Mounted;
