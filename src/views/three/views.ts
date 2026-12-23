// What culling has to know of each view: the camera's, and those of the sun's cascades.

import { type Matrix4, type PerspectiveCamera, Vector4 } from "three/webgpu";
import { VIEW_FLOATS } from "./cull";
import { Store, VIEWS } from "./gpu";
import { CASCADES, type Shadows } from "./shadows";

export class Views {
  readonly store = Store.of("vec4", (VIEWS * VIEW_FLOATS) / 4);
  /** Pixels a metre covers a metre away. */
  focal = 1;

  update(camera: PerspectiveCamera, height: number, shadows: Shadows) {
    const f = this.store.attribute.array as Float32Array;
    this.focal = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const { x, y, z } = camera.position;
    this.put(0, camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse), true);
    // A plainer shape may be half a pixel off, and a whole texel of a shadow.
    f.set([x, y, z, this.focal, 1, 0.5], 24);
    for (let k = 0; k < CASCADES; k++) {
      const c = shadows.cameras[k] as (typeof shadows.cameras)[number];
      this.put(k + 1, c.projectionMatrix.clone().multiply(c.matrixWorldInverse), false);
      f.set([0, 0, 0, shadows.scale[k] as number, Number(shadows.due[k]), 1], (k + 1) * VIEW_FLOATS + 24);
    }
    this.store.send();
  }

  private put(view: number, m: Matrix4, near: boolean) {
    const e = m.elements;
    const row = (k: number) => new Vector4(e[k], e[k + 4], e[k + 8], e[k + 12]);
    const [x, y, z, w] = [row(0), row(1), row(2), row(3)] as [Vector4, Vector4, Vector4, Vector4];
    const planes = [
      w.clone().add(x),
      w.clone().sub(x),
      w.clone().add(y),
      w.clone().sub(y),
      z.clone(),
      // What stands between the sun and a cascade casts a shadow into it however far away it is.
      near ? w.clone().sub(z) : new Vector4(0, 0, 0, 1),
    ];
    planes.forEach((p, i) => {
      if (near || i < 5) p.divideScalar(Math.hypot(p.x, p.y, p.z));
      p.toArray(this.store.attribute.array as Float32Array, view * VIEW_FLOATS + i * 4);
    });
  }

  /** Whether a view is drawn in this frame. */
  on(view: number): boolean {
    return this.store.attribute.array[view * VIEW_FLOATS + 28] === 1;
  }

  /** Whether a view has any of a ball. */
  sees(view: number, x: number, y: number, z: number, r: number): boolean {
    const f = this.store.attribute.array as Float32Array;
    for (let p = view * VIEW_FLOATS, end = p + 24; p < end; p += 4)
      if (
        (f[p] as number) * x + (f[p + 1] as number) * y + (f[p + 2] as number) * z + (f[p + 3] as number) <
        -r
      )
        return false;
    return true;
  }
}
