// What can be told of a sound by measuring it. Nobody's ears: it finds what is broken, not what is good.
import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { delimiter, join } from "node:path";

/** ffmpeg by its real path: started through a link it may look for its own files in the wrong place. */
export const FFMPEG = (() => {
  for (const folder of (process.env.PATH ?? "").split(delimiter))
    for (const name of ["ffmpeg.exe", "ffmpeg"])
      try {
        return realpathSync(join(folder, name));
      } catch {
        // Not in this one.
      }
  throw new Error("ffmpeg isn't on this computer's PATH.");
})();

/** Run ffmpeg, give it `input`, and get what it writes out and says. */
export function ffmpeg(args, input) {
  return new Promise((done, fail) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-nostdin", ...args], { windowsHide: true });
    const out = [];
    let said = "";
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => (said += d));
    p.on("error", fail);
    p.on("close", (code) =>
      code ? fail(new Error(said.slice(-900))) : done({ out: Buffer.concat(out), said }),
    );
    p.stdin.on("error", () => {});
    p.stdin.end(input);
  });
}

export const RATE = 48000;
/** Both channels of a file, as numbers. */
export async function samples(file) {
  const { out } = await ffmpeg(["-i", file, "-f", "f32le", "-ac", "2", "-ar", String(RATE), "-"]);
  const all = new Float32Array(out.buffer.slice(out.byteOffset, out.byteOffset + (out.length & ~7)));
  const [left, right] = [new Float32Array(all.length / 2), new Float32Array(all.length / 2)];
  for (let i = 0; i < left.length; i++) {
    left[i] = all[i * 2];
    right[i] = all[i * 2 + 1];
  }
  return [left, right];
}

const db = (power) => 10 * Math.log10(Math.max(power, 1e-12));

/** A filter of the second order over a signal. */
function filtered(x, [b0, b1, b2, a1, a2]) {
  const y = new Float32Array(x.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x[i], y1, v];
    y[i] = v;
  }
  return y;
}
/** How loud each tenth of a second is to an ear (ITU-R BS.1770: its two filters at 48 kHz, 400 ms at a time), in LUFS. */
export function loudness(channels) {
  const heard = channels.map((c) =>
    filtered(
      filtered(
        c,
        [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
      ),
      [1, -2, 1, -1.99004745483398, 0.99007225036621],
    ),
  );
  const [step, size] = [RATE / 10, RATE * 0.4];
  const n = Math.max(1, Math.floor((heard[0].length - size) / step) + 1);
  return Array.from({ length: n }, (_, k) => {
    let sum = 0;
    for (const c of heard) {
      const end = Math.min(c.length, k * step + size);
      for (let i = k * step; i < end; i++) sum += c[i] * c[i];
    }
    return -0.691 + db(sum / size);
  });
}
/** All of it as one number, without its pauses. */
export function integrated(parts) {
  const mean = (all) => db(all.reduce((s, l) => s + 10 ** (l / 10), 0) / Math.max(all.length, 1));
  const heard = parts.filter((l) => l > -70);
  const gate = mean(heard) - 10;
  return mean(heard.filter((l) => l > gate));
}

/** The share of the power, in dB, of the parts of the spectrum between the given frequencies, and its narrowest peak. */
export function bands([left, right], edges = [150, 600, 2000, 6000, 12000]) {
  const N = 4096;
  const power = new Float64Array(N / 2);
  const window = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const hop = Math.max(N / 2, Math.floor(left.length / 160));
  for (let at = 0; at + N <= left.length; at += hop) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (left[at + i] + right[at + i]) * 0.5 * window[i];
    fourier(re, im);
    for (let k = 1; k < N / 2; k++) power[k] += re[k] ** 2 + im[k] ** 2;
  }
  const all = power.reduce((s, v) => s + v, 1e-20);
  const parts = new Array(edges.length + 1).fill(0);
  for (let k = 1; k < N / 2; k++) {
    const f = (k * RATE) / N;
    const b = edges.findIndex((e) => f < e);
    parts[b < 0 ? edges.length : b] += power[k];
  }
  // A whistle: one line far above its neighbours, high enough to hurt.
  let whistle = 0;
  for (let k = Math.round((1500 * N) / RATE); k < N / 2 - 30; k++) {
    if (power[k] < all * 1e-6) continue;
    let near = 0;
    for (let j = 6; j < 26; j++) near += power[k - j] + power[k + j];
    whistle = Math.max(whistle, db(power[k] / (near / 40)));
  }
  return { parts: parts.map((p) => db(p / all)), whistle };
}
function fourier(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const turn = (-2 * Math.PI) / size;
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos(turn * k), Math.sin(turn * k)];
      for (let i = k; i < n; i += size) {
        const j = i + size / 2;
        const [r, m] = [re[j] * c - im[j] * s, re[j] * s + im[j] * c];
        [re[j], im[j], re[i], im[i]] = [re[i] - r, im[i] - m, re[i] + r, im[i] + m];
      }
    }
  }
}

/** All that is judged. */
export function measured(channels) {
  const [left, right] = channels;
  let peak = 0;
  let clipped = 0;
  let offset = 0;
  for (const c of channels)
    for (const v of c) {
      const a = Math.abs(v);
      if (a > peak) peak = a;
      if (a > 0.999) clipped++;
      offset += v;
    }
  const parts = loudness(channels);
  const loudest = Math.max(...parts);
  const { parts: spectrum, whistle } = bands(channels);
  const heard = parts.filter((l) => l > loudest - 30);
  const mean = heard.reduce((s, l) => s + l, 0) / heard.length;
  // When it begins and ends, 40 dB under its loudest moment, in steps of 5 ms.
  const step = RATE / 200;
  const power = [];
  for (let i = 0; i + step <= left.length; i += step) {
    let s = 0;
    for (let k = i; k < i + step; k++) s += left[k] ** 2 + right[k] ** 2;
    power.push(s);
  }
  const most = Math.max(...power);
  const loud = (by) => power.findIndex((p) => p > most * 10 ** (-by / 10)) * 0.005;
  let last = power.length - 1;
  while (last > 0 && power[last] < most * 1e-4) last--;
  return {
    seconds: left.length / RATE,
    lufs: integrated(parts),
    loudest,
    peak: 2 * db(peak),
    clipped: clipped / (left.length * 2),
    offset: Math.abs(offset / (left.length * 2)),
    spectrum,
    whistle,
    /** How much its loudness goes up and down: a bed has to be steady. */
    swing: Math.sqrt(heard.reduce((s, l) => s + (l - mean) ** 2, 0) / heard.length),
    begins: loud(26),
    hits: loud(3),
    ends: last * 0.005,
  };
}
