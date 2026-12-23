// The camera by hand: a drag or the arrow keys look around, W A S D fly, the wheel sets how fast. On a touch screen one finger looks
// around and two move.

import type { Eye } from "./film";
import type { Vec3 } from "./kit/scene";

const KEYS: Record<string, Vec3> = {
  KeyW: [0, 0, 1],
  KeyS: [0, 0, -1],
  KeyA: [-1, 0, 0],
  KeyD: [1, 0, 0],
  KeyE: [0, 1, 0],
  Space: [0, 1, 0],
  KeyQ: [0, -1, 0],
  KeyC: [0, -1, 0],
};
/** Degrees a second to the left and up. */
const TURNS: Record<string, [number, number]> = {
  ArrowLeft: [70, 0],
  ArrowRight: [-70, 0],
  ArrowUp: [0, 45],
  ArrowDown: [0, -45],
};
/** How far from the middle of the field it may go, and how high. */
const REACH = 1500;
const CEILING = 700;

export class Flight {
  /** Whether it is the one that shows the picture. */
  on = false;
  private at: Vec3 = [0, 60, 200];
  private yaw = 0;
  private pitch = 0;
  private speed = 45;
  private readonly v: Vec3 = [0, 0, 0];
  private readonly held = new Set<string>();
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private readonly stop = new AbortController();

  constructor(
    host: HTMLElement,
    private readonly height: (x: number, z: number) => number,
  ) {
    const { signal } = this.stop;
    // A button in focus takes only what presses it.
    const typing = (e: KeyboardEvent) =>
      (e.target as HTMLElement | null)?.closest?.(
        e.code === "Space"
          ? "input, textarea, select, button, [role=dialog]"
          : "input, textarea, select, [role=dialog]",
      );
    addEventListener(
      "keydown",
      (e) => {
        if (!this.on || !(KEYS[e.code] || TURNS[e.code]) || e.ctrlKey || e.metaKey || e.altKey || typing(e))
          return;
        this.held.add(e.code);
        e.preventDefault();
      },
      { signal },
    );
    addEventListener("keyup", (e) => this.held.delete(e.code), { signal });
    addEventListener(
      "blur",
      () => {
        this.held.clear();
        this.fingers.clear();
      },
      { signal },
    );
    host.style.touchAction = "none";
    host.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.on) return;
        host.setPointerCapture(e.pointerId);
        this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      },
      { signal },
    );
    host.addEventListener(
      "pointermove",
      (e) => {
        const f = this.fingers.get(e.pointerId);
        if (!f || !this.on) return;
        const [dx, dy] = [e.clientX - f.x, e.clientY - f.y];
        f.x = e.clientX;
        f.y = e.clientY;
        const by = 90 / Math.max(300, host.clientHeight);
        if (this.fingers.size < 2) {
          this.yaw += dx * by;
          this.pitch = Math.min(Math.max(this.pitch + dy * by, -88), 80);
        } else this.move([-dx * by * 0.5, 0, dy * by], this.speed * 0.06);
      },
      { signal },
    );
    for (const end of ["pointerup", "pointercancel"] as const)
      host.addEventListener(end, (e) => this.fingers.delete(e.pointerId), { signal });
    host.addEventListener(
      "wheel",
      (e) => {
        if (!this.on) return;
        this.speed = Math.min(Math.max(this.speed * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 4), 300);
        e.preventDefault();
      },
      { signal, passive: false },
    );
  }

  /** Go on from where the film was. */
  take({ at, to }: Eye) {
    this.on = true;
    this.at = [...at];
    const [x, y, z] = [to[0] - at[0], to[1] - at[1], to[2] - at[2]];
    this.yaw = (Math.atan2(-x, -z) * 180) / Math.PI;
    this.pitch = (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
    this.v.fill(0);
  }

  private move(by: Vec3, much: number) {
    const [a, p] = [(this.yaw * Math.PI) / 180, (this.pitch * Math.PI) / 180];
    const ahead: Vec3 = [-Math.sin(a) * Math.cos(p), Math.sin(p), -Math.cos(a) * Math.cos(p)];
    const beside: Vec3 = [Math.cos(a), 0, -Math.sin(a)];
    for (let k = 0; k < 3; k++)
      this.at[k] =
        (this.at[k] as number) +
        ((ahead[k] as number) * by[2] + (beside[k] as number) * by[0] + (k === 1 ? by[1] : 0)) * much;
  }

  frame(dt: number): Eye {
    const want: Vec3 = [0, 0, 0];
    for (const k of this.held)
      KEYS[k]?.forEach((v, i) => {
        want[i] = (want[i] as number) + v;
      });
    for (const k of this.held) {
      const [left, up] = TURNS[k] ?? [0, 0];
      this.yaw += left * dt;
      this.pitch = Math.min(Math.max(this.pitch + up * dt, -88), 80);
    }
    const part = 1 - Math.exp(-dt * 7);
    for (let k = 0; k < 3; k++)
      this.v[k] = (this.v[k] as number) + ((want[k] as number) - (this.v[k] as number)) * part;
    this.move(this.v, this.speed * dt);
    const far = Math.hypot(this.at[0], this.at[2]);
    if (far > REACH) {
      this.at[0] *= REACH / far;
      this.at[2] *= REACH / far;
    }
    this.at[1] = Math.min(Math.max(this.at[1], this.height(this.at[0], this.at[2]) + 1.6), CEILING);
    const to: Vec3 = [...this.at];
    const [a, p] = [(this.yaw * Math.PI) / 180, (this.pitch * Math.PI) / 180];
    to[0] -= Math.sin(a) * Math.cos(p);
    to[1] += Math.sin(p);
    to[2] -= Math.cos(a) * Math.cos(p);
    return { at: [...this.at], to, fov: 55 };
  }

  end() {
    this.stop.abort();
  }
}

/** Degrees round x, y and z of a camera that looks from one place to another. */
export function turned({ at, to }: Eye): Vec3 {
  const [x, y, z] = [to[0] - at[0], to[1] - at[1], to[2] - at[2]];
  return [(Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI, (Math.atan2(-x, -z) * 180) / Math.PI, 0];
}
