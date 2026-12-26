// Which plots are customized and how: the published records of their owners, and the draft of the plot being edited,
// which shows instead of its published record. Changes reach the chunk workers as worldgen's custom-plot input,
// debounced, and the chunks that touch a changed plot are rebuilt.
import type { PlotRecord } from '@profile-garden/core';
import { type CustomPlot, type CustomPlots, cellKey } from '@profile-garden/worldgen';
import { toCustomPlot } from './custom.ts';

/** What shows customized plots: the chunks and the map. */
export interface PlotView {
  /** `cells` are the ones that changed since the last call. */
  setCustomPlots(plots: CustomPlots, cells: readonly { cx: number; cz: number }[]): void;
}

interface Entry {
  cx: number;
  cz: number;
  plot: CustomPlot;
}

/** Edits arrive at most this often (ms); a chunk rebuild takes a few ms per chunk in a worker. */
const DEBOUNCE_MS = 100;

export class PlotLayer {
  private readonly published = new Map<number, Entry>();
  private preview: Entry | null = null;
  private readonly changed = new Map<number, { cx: number; cz: number }>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly views: readonly PlotView[];

  public constructor(views: readonly PlotView[]) {
    this.views = views;
  }

  /** Cells of the plots their owners customized. */
  public get cells(): { cx: number; cz: number }[] {
    return [...this.published.values()].map(({ cx, cz }) => ({ cx, cz }));
  }

  /** The published record of a plot, or null when it has none (the generated garden shows). */
  public setPublished(cx: number, cz: number, record: PlotRecord | null): void {
    const k = cellKey(cx, cz);
    if (record) {
      this.published.set(k, { cx, cz, plot: toCustomPlot(record) });
    } else {
      this.published.delete(k);
    }
    this.touch(k, cx, cz);
  }

  /** The draft shown on the plot being edited, or null to show its published record again. */
  public setPreview(cx: number, cz: number, record: PlotRecord | null): void {
    const old = this.preview;
    this.preview = record ? { cx, cz, plot: toCustomPlot(record) } : null;
    if (old && (old.cx !== cx || old.cz !== cz)) {
      this.touch(cellKey(old.cx, old.cz), old.cx, old.cz);
    }
    this.touch(cellKey(cx, cz), cx, cz);
  }

  public dispose(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
  }

  private touch(k: number, cx: number, cz: number): void {
    this.changed.set(k, { cx, cz });
    this.timer ??= setTimeout(() => this.flush(), DEBOUNCE_MS);
  }

  private flush(): void {
    this.timer = null;
    const plots = new Map<number, CustomPlot>();
    for (const [k, e] of this.published) {
      plots.set(k, e.plot);
    }
    if (this.preview) {
      plots.set(cellKey(this.preview.cx, this.preview.cz), this.preview.plot);
    }
    const cells = [...this.changed.values()];
    for (const view of this.views) {
      view.setCustomPlots(plots, cells);
    }
    this.changed.clear();
  }
}
