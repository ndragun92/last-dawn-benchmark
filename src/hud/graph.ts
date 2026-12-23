// A line of the last frames on a canvas. The canvas learns its size from the browser when it changes, so drawing never
// asks the page to lay itself out.

export interface Look {
  color: string;
  /** Times beside the graph with a line across for each, and the value under the pointer. */
  axis?: boolean;
  /** A thin line at 60 frames a second. */
  sixty?: boolean;
  unit?: (v: number) => string;
  /** Until the ring is full, what there is fills the width. */
  stretch?: boolean;
  /** The least the top of the graph stands for. */
  least?: number;
  name: string;
}

/** Tops a graph may have, in milliseconds: few of them, so that the line doesn't jump about. */
const TOPS = [2, 5, 10, 20, 40, 80, 160, 320, 640, 1280, 5000];
const SIXTY = 1000 / 60;
/** Radius of the dot on the newest value. */
const DOT = 2.5;

export class Graph {
  private readonly pen: CanvasRenderingContext2D | null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private fill: CanvasGradient | null = null;
  private top = 0;
  private calm = 0;
  private pointer: number | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly look: Look,
  ) {
    this.pen = canvas.getContext("2d");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", look.name);
    new ResizeObserver(([e]) => {
      if (!e) return;
      this.dpr = devicePixelRatio || 1;
      this.width = Math.round(e.contentRect.width * this.dpr);
      this.height = Math.round(e.contentRect.height * this.dpr);
    }).observe(canvas);
    if (look.axis) {
      canvas.addEventListener("pointermove", (e) => {
        this.pointer = e.offsetX * this.dpr;
      });
      canvas.addEventListener("pointerleave", () => {
        this.pointer = null;
      });
    }
  }

  paint(color: string) {
    if (color === this.look.color) return;
    this.look.color = color;
    this.fill = null;
  }

  /** `values` is a ring whose newest is at `newest`. What isn't a time above 0 has not been filled yet. */
  draw(values: Float32Array, newest: number, ceiling?: number) {
    const { pen, width: w, height: h, dpr, look } = this;
    let n = values.length;
    const ring = n;
    if (!pen || !w || !h || n < 2) return;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.fill = null;
    }
    let most = 0;
    for (let i = 0; i < n; i++) {
      const v = values[i] as number;
      if (v > most) most = v;
    }
    if (look.stretch) {
      let filled = 0;
      for (let i = 0; i < n; i++) if ((values[i] as number) > 0) filled++;
      n = Math.max(1, filled);
    }
    const top = ceiling ?? this.topFor(Math.max(most, look.least ?? 0));
    pen.clearRect(0, 0, w, h);
    const line = 1.5 * dpr;
    const y = (v: number) => h - line - Math.min(1, v / top) * (h - 2 * line);
    // The newest value has a dot, which needs a little room at the end; the times of the axis stand before the graph.
    const right = w - DOT * dpr;
    let left = 0;
    if (look.axis) {
      pen.font = getFont(this.canvas);
      left = Math.ceil(pen.measureText(`${Math.max(160, top)} ms`).width + 8 * dpr);
      this.axis(pen, top, y, left, (values[newest] as number) > SIXTY);
    } else if (look.sixty && top > SIXTY) {
      this.rule(pen, y(SIXTY), 0, "rgba(255,255,255,.3)", true);
      if (h > 40 * dpr) {
        pen.font = getFont(this.canvas);
        pen.fillStyle = "#b9c3d1";
        pen.textAlign = "right";
        // On the side of the line where the graph isn't, if there is room.
        const under = (values[newest] as number) > SIXTY || y(SIXTY) < 18 * dpr;
        pen.textBaseline = under ? "top" : "bottom";
        pen.fillText("60 FPS", w, y(SIXTY) + (under ? 5 : -3) * dpr);
      }
    }

    // One column of pixels shows its slowest frame, so no spike is lost.
    const step = Math.max(1, Math.floor(n / (right - left)));
    const dx = (right - left) / Math.max(1, n - 1);
    const oldest = newest + 1 + ring - n;
    pen.beginPath();
    let first = -1;
    let last = 0;
    for (let i = 0; i < n; i += step) {
      let v = 0;
      for (let j = i; j < i + step && j < n; j++) {
        const x = values[(oldest + j) % ring] as number;
        if (x > v) v = x;
      }
      if (!(v > 0)) continue;
      last = left + i * dx;
      if (first < 0) {
        first = last;
        pen.moveTo(last, y(v));
      } else pen.lineTo(last, y(v));
    }
    if (first < 0) return;
    if (n === 1) {
      last = right;
      pen.lineTo(right, y(values[newest] as number));
    }
    pen.strokeStyle = look.color;
    pen.lineWidth = line;
    pen.lineJoin = "round";
    pen.stroke();
    pen.lineTo(last, h);
    pen.lineTo(first, h);
    pen.closePath();
    if (!this.fill) {
      this.fill = pen.createLinearGradient(0, 0, 0, h);
      this.fill.addColorStop(0, `${look.color}59`);
      this.fill.addColorStop(1, `${look.color}05`);
    }
    pen.fillStyle = this.fill;
    pen.fill();
    pen.fillStyle = look.color;
    pen.beginPath();
    pen.arc(last, y(values[newest] as number), DOT * dpr, 0, 7);
    pen.fill();
    if (look.axis && this.pointer !== null) this.point(pen, values, newest, left, dx, y);
  }

  /** The top grows at once and shrinks only after a while. */
  private topFor(most: number): number {
    const fits = TOPS.find((t) => t >= most * 1.1) ?? most;
    if (fits >= this.top) this.calm = 0;
    if (fits > this.top || (fits < this.top && ++this.calm > 20)) {
      this.top = fits;
      this.calm = 0;
    }
    return this.top;
  }

  private rule(pen: CanvasRenderingContext2D, at: number, left: number, color: string, dashed = false) {
    const w = Math.max(1, Math.round(this.dpr));
    const y = Math.round(at) + (w % 2) / 2;
    pen.beginPath();
    pen.moveTo(left, y);
    pen.lineTo(this.width, y);
    pen.lineWidth = w;
    pen.strokeStyle = color;
    if (dashed) pen.setLineDash([3 * this.dpr, 4 * this.dpr]);
    pen.stroke();
    pen.setLineDash([]);
  }

  private axis(
    pen: CanvasRenderingContext2D,
    top: number,
    y: (v: number) => number,
    left: number,
    above: boolean,
  ) {
    const beside = left - 8 * this.dpr;
    const gap = 3 * this.dpr;
    for (const [v, line] of [
      [0, "bottom"],
      [top / 2, "middle"],
      [top, "top"],
    ] as const) {
      const at = v === top ? 0 : v === 0 ? this.height - Math.max(1, Math.round(this.dpr)) : y(v);
      this.rule(pen, at, left, "rgba(255,255,255,.1)");
      pen.fillStyle = "#9aa5b5";
      pen.textAlign = "right";
      pen.textBaseline = line;
      pen.fillText(v ? `${v} ms` : "0", beside, v === 0 ? this.height : at);
    }
    if (this.look.sixty && top > SIXTY) {
      this.rule(pen, y(SIXTY), left, "rgba(255,255,255,.34)", true);
      if (this.width - left > 160 * this.dpr) {
        pen.fillStyle = "#c6cedb";
        pen.textAlign = "right";
        pen.textBaseline = above ? "top" : "bottom";
        pen.fillText("60 frames a second", this.width, y(SIXTY) + (above ? gap * 1.5 : -gap));
      }
    }
  }

  private point(
    pen: CanvasRenderingContext2D,
    values: Float32Array,
    newest: number,
    left: number,
    dx: number,
    y: (v: number) => number,
  ) {
    const n = values.length;
    const i = Math.max(0, Math.min(n - 1, Math.round(((this.pointer ?? 0) - left) / dx)));
    const v = values[(newest + 1 + i) % n] as number;
    if (!(v > 0)) return;
    const x = left + i * dx;
    pen.strokeStyle = "rgba(255,255,255,.4)";
    pen.lineWidth = Math.max(1, Math.round(this.dpr));
    pen.beginPath();
    pen.moveTo(x, 0);
    pen.lineTo(x, this.height);
    pen.stroke();
    pen.fillStyle = "#fff";
    pen.beginPath();
    pen.arc(x, y(v), 4 * this.dpr, 0, 7);
    pen.fill();
    pen.textBaseline = "middle";
    const right = x > (left + this.width) / 2;
    pen.textAlign = right ? "right" : "left";
    const words = (this.look.unit ?? String)(v);
    const away = 8 * this.dpr;
    const wide = pen.measureText(words).width + away;
    const high = 22 * this.dpr;
    pen.fillStyle = "#1b2330";
    pen.beginPath();
    pen.roundRect(right ? x - wide - away * 1.5 : x + away / 2, 0, wide + away, high, 4 * this.dpr);
    pen.fill();
    pen.fillStyle = "#fff";
    pen.fillText(words, right ? x - away * 1.5 : x + away * 1.5, high / 2 + this.dpr);
  }
}

let font = "";
let fontAt = 0;
/** The page's small text, for the canvas. Read again only when the screen or the window changed. */
function getFont(canvas: HTMLCanvasElement): string {
  const key = innerWidth * devicePixelRatio + innerHeight / 1e4;
  if (!font || key !== fontAt) {
    fontAt = key;
    const s = getComputedStyle(canvas);
    font = `500 ${Number.parseFloat(s.fontSize) * devicePixelRatio}px ${s.fontFamily}`;
  }
  return font;
}
