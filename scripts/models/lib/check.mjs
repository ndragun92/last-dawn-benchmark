// Plays the clips as the card would, to measure what pictures don't show well: whether anything goes into the
// ground, whether a loop closes, whether the feet slide.
import { Matrix4, Quaternion, Vector3 } from "three";

/** Where every bone is in frame `f` of a clip, times the place it was bound from. */
function bonesAt(bones, clip, f) {
  const world = new Map();
  return bones.map(({ name, up, at }) => {
    const m = clip.moves.get(name);
    const rest = new Vector3(...at);
    if (up !== null) rest.sub(new Vector3(...bones.find((b) => b.name === up).at));
    const place = m?.place ? new Vector3().fromArray(m.place, f * 3) : rest;
    const turn = m?.turn ? new Quaternion().fromArray(m.turn, f * 4) : new Quaternion();
    const size = m?.size ? new Vector3().fromArray(m.size, f * 3) : new Vector3(1, 1, 1);
    const own = new Matrix4().compose(place, turn, size);
    const all = up === null ? own : world.get(up).clone().multiply(own);
    world.set(name, all);
    return all.clone().multiply(new Matrix4().makeTranslation(-at[0], -at[1], -at[2]));
  });
}

/** Every corner in frame `f`. */
export function posed(mesh, bones, clip, f) {
  const all = bonesAt(bones, clip, f);
  const out = [];
  const [v, sum] = [new Vector3(), new Vector3()];
  for (let i = 0; i < mesh.position.length / 3; i++) {
    sum.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = mesh.weights[i * 4 + k] / 255;
      if (w)
        sum.addScaledVector(v.fromArray(mesh.position, i * 3).applyMatrix4(all[mesh.joints[i * 4 + k]]), w);
    }
    out.push(sum.x, sum.y, sum.z);
  }
  return out;
}

/** What is worth knowing about each clip. */
export function look(mesh, bones, clips) {
  /** The bone a corner follows most. */
  const of = (i) => bones[mesh.joints[i * 4]].name;
  return clips.map((clip) => {
    let low = Infinity;
    let [reach, top] = [0, 0];
    const frames = clip.times.length;
    let last = [];
    let slide = 0;
    let was = null;
    let before = null;
    let where = "";
    for (let f = 0; f < frames; f++) {
      const p = posed(mesh, bones, clip, f);
      for (let i = 0; i < p.length; i += 3) {
        if (p[i + 1] < low - 1e-4) {
          low = p[i + 1];
          where = `${of(i / 3)} at ${(f / (frames - 1)).toFixed(2)}`;
        }
        top = Math.max(top, p[i + 1]);
        reach = Math.max(reach, Math.hypot(p[i], p[i + 1], p[i + 2]));
      }
      // Of a foot that stays on the ground from one frame to the next, some corner goes back as fast as the ground does.
      if (was && clip.speed) {
        const dt = clip.times[f] - clip.times[f - 1];
        const least = {};
        for (let i = 0; i < p.length; i += 3) {
          const foot = of(i / 3);
          if (!/foot|hoof/.test(foot) || p[i + 1] > 0.01 || was[i + 1] > 0.01 || !(before?.[i + 1] < 0.01))
            continue;
          least[foot] = Math.min(
            least[foot] ?? Infinity,
            Math.abs((was[i + 2] - p[i + 2]) / dt - clip.speed),
          );
        }
        slide = Math.max(slide, ...Object.values(least));
      }
      [before, was, last] = [was, p, p];
    }
    const end = Math.max(...last.filter((_, i) => i % 3 === 1));
    return { name: clip.name, where, low, top, reach, end, slide };
  });
}
