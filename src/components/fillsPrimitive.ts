import type { IPrimitivePaneView, ISeriesPrimitive, SeriesAttachedParameter, Time } from "lightweight-charts";
import type { FillMarker } from "@/lib/perps/tradeMarkers.ts";

export const BUY = "#3ddc97";
export const SELL = "#f0616d";
/** The square's side, in pixels, and how far from its middle a pointer still counts as on it. */
const SIZE = 16;
const REACH = SIZE / 2 + 2;
const ICON = "#0b0f10";

interface Placed {
  x: number;
  y: number;
  fill: FillMarker;
}

/**
 * Draws the trader's fills on a candle chart: a square at each, green with a plus for a buy and red with a minus for a sell. The library's own markers cannot hold an icon, so
 * the squares are drawn here. `at` finds a candle's close for a fill whose price was not kept.
 */
export class FillsPrimitive implements ISeriesPrimitive<Time> {
  private param: SeriesAttachedParameter<Time> | null = null;
  private fills: FillMarker[] = [];
  private closes = new Map<number, number>();

  attached(param: SeriesAttachedParameter<Time>): void {
    this.param = param;
  }

  detached(): void {
    this.param = null;
  }

  /** Sets the fills to draw and the close of each candle (by its time in seconds), and draws again. */
  set(fills: FillMarker[], closes: Map<number, number>): void {
    this.fills = fills;
    this.closes = closes;
    this.param?.requestUpdate();
  }

  /** Where each fill is in the pane, in pixels. Those with no place (off the screen's price range or time) are left out. */
  private placed(): Placed[] {
    const p = this.param;
    if (!p) return [];
    const out: Placed[] = [];
    for (const fill of this.fills) {
      const price = fill.price ?? this.closes.get(fill.time);
      if (price === undefined) continue;
      const x = p.chart.timeScale().timeToCoordinate(fill.time as Time);
      const y = p.series.priceToCoordinate(price);
      if (x === null || y === null) continue;
      out.push({ x, y, fill });
    }
    return out;
  }

  /** The fill under the pointer, the latest drawn when several overlap. */
  hit(x: number, y: number): { fill: FillMarker; x: number; y: number } | null {
    const all = this.placed();
    for (let i = all.length - 1; i >= 0; i--) {
      if (Math.abs(all[i].x - x) <= REACH && Math.abs(all[i].y - y) <= REACH) return all[i];
    }
    return null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [
      {
        zOrder: () => "top",
        renderer: () => ({
          draw: (target) =>
            target.useMediaCoordinateSpace(({ context }) => {
              for (const { x, y, fill } of this.placed()) {
                context.fillStyle = fill.side === "buy" ? BUY : SELL;
                context.fillRect(x - SIZE / 2, y - SIZE / 2, SIZE, SIZE);
                // A dark edge, so a square stays clear against candles of its own colour.
                context.strokeStyle = ICON;
                context.lineWidth = 1.5;
                context.strokeRect(x - SIZE / 2, y - SIZE / 2, SIZE, SIZE);
                context.lineWidth = 2;
                context.lineCap = "butt";
                context.beginPath();
                context.moveTo(x - 4, y);
                context.lineTo(x + 4, y);
                if (fill.side === "buy") {
                  context.moveTo(x, y - 4);
                  context.lineTo(x, y + 4);
                }
                context.stroke();
              }
            }),
        }),
      },
    ];
  }
}
