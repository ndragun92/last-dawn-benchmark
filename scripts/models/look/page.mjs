// The page the pictures are taken of (see look.mjs).
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { levelsOf } from "../lib/levels.mjs";

const [W, H] = [1920, 1080];
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.setScissorTest(true);
renderer.autoClear = false;
document.body.prepend(renderer.domElement);
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

/** Evening: a low warm sun, a cool sky. */
function world(ground = "#7d7a55", reach = 6) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#9db0c4");
  scene.environment = env;
  scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight("#bcd2ff", "#6b5c3c", 0.6));
  const sun = new THREE.DirectionalLight("#ffe2b0", 2.6);
  sun.position.set(-0.5, 0.75, 0.65).multiplyScalar(reach * 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    far: reach * 8,
  });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.01;
  scene.add(sun, sun.target);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: ground, roughness: 1 }),
  );
  floor.receiveShadow = true;
  scene.add(floor);
  return { scene, sun };
}

const cache = new Map();
async function load(name) {
  if (!cache.has(name)) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(`/public/models/units/${name}.glb?${Math.random()}`);
    const mesh = gltf.scene.getObjectByProperty("isMesh", true);
    const g = mesh.geometry;
    const raw = (a) => Array.from(a.array);
    const flat = (a) =>
      Array.from({ length: a.count * 2 }, (_, i) => (i % 2 ? a.getY(i >> 1) : a.getX(i >> 1)));
    const normal = [];
    for (let i = 0; i < g.attributes.normal.count; i++)
      for (const k of ["getX", "getY", "getZ"]) normal.push(g.attributes.normal[k](i) * 127);
    const levels = await levelsOf({
      position: raw(g.attributes.position),
      normal,
      // The sculpted fighters have pictures instead of colours.
      color: g.attributes.color && raw(g.attributes.color),
      uv: g.attributes.uv && flat(g.attributes.uv),
      indices: raw(g.index),
    });
    g.computeBoundingBox();
    cache.set(name, { gltf, levels, size: g.boundingBox });
  }
  return cache.get(name);
}

/** A copy of the model in a pose, at one of its levels. */
function make(it, { level = 0, clip, at = 0 } = {}) {
  const o = clone(it.gltf.scene);
  o.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    m.geometry = m.geometry.clone();
    const l = it.levels[Math.min(level, it.levels.length - 1)];
    m.geometry.setIndex(new THREE.BufferAttribute(l.indices, 1));
  });
  const found = it.gltf.animations.find((a) => a.name === clip);
  if (found) {
    const mixer = new THREE.AnimationMixer(o);
    const action = mixer.clipAction(found);
    action.setLoop(THREE.LoopOnce);
    action.clampWhenFinished = true;
    action.play();
    mixer.setTime(at * found.duration);
  }
  o.updateMatrixWorld(true);
  return o;
}

function draw(scene, camera, x, y, w, h) {
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setViewport(x, H - y - h, w, h);
  renderer.setScissor(x, H - y - h, w, h);
  renderer.clear();
  renderer.render(scene, camera);
}

const eye = (from, to, fov = 30) => {
  const c = new THREE.PerspectiveCamera(fov, 1, 0.05, 5000);
  c.position.set(...from);
  c.lookAt(...to);
  return c;
};

const label = (t) => {
  document.getElementById("t").textContent = t;
};

/** How high and wide it is, for the camera. */
function frameOf(it) {
  const { min, max } = it.size;
  const tall = Math.max(max.y, 1);
  const wide = Math.max(max.x - min.x, max.z - min.z);
  return {
    tall,
    mid: tall * 0.48,
    away: Math.min(Math.max(tall, wide * 0.8), tall * (max.y > 4.7 || wide > 6 ? 2.4 : 1.25)) * 2.15,
  };
}

const SHOWS = {
  async sheet([name]) {
    const it = await load(name);
    const { mid, away } = frameOf(it);
    const { scene } = world("#7d7a55", Math.max(6, away));
    scene.add(make(it, { clip: "Idle" }));
    const views = [
      [0, 0.12],
      [90, 0.12],
      [180, 0.12],
      [35, 0.3],
    ];
    views.forEach(([deg, up], i) => {
      const a = (deg * Math.PI) / 180;
      const k = i === 3 ? 0.86 : 1;
      draw(
        scene,
        eye([Math.sin(a) * away * k, mid + away * up, Math.cos(a) * away * k], [0, mid, 0]),
        i * 480,
        0,
        480,
        1080,
      );
    });
    label(`${name}: front, its left, back, quarter`);
  },
  async levels([name]) {
    const it = await load(name);
    const { mid, away } = frameOf(it);
    it.levels.forEach((l, i) => {
      const { scene } = world("#7d7a55", Math.max(6, away));
      scene.add(make(it, { level: i, clip: "Attack", at: 0.3 }));
      draw(scene, eye([away * 0.62, mid + away * 0.25, away * 0.78], [0, mid, 0]), i * 480, 0, 480, 760);
      // Below: as small as it would be when this level is good enough (its error a pixel and a half).
      const px = l.error ? Math.min((frameOf(it).tall / l.error) * 1.5, 300) : 300;
      const c = eye([away * 6.2, mid + away * 2.5, away * 7.8], [0, mid, 0]);
      const d = c.position.distanceTo(new THREE.Vector3(0, mid, 0));
      c.fov = (Math.atan(((frameOf(it).tall / 2) * 320) / px / d) * 360) / Math.PI;
      draw(scene, c, i * 480, 760, 480, 320);
    });
    label(
      `${name}: ${it.levels.map((l) => `${l.indices.length / 3} triangles, ${l.error.toFixed(3)} m`).join(" | ")}`,
    );
  },
  async clip([name], clip, view = "quarter") {
    const it = await load(name);
    const { mid, away } = frameOf(it);
    const many = 10;
    for (let i = 0; i < many; i++) {
      const { scene } = world("#7d7a55", Math.max(6, away));
      scene.add(make(it, { clip, at: i / (clip === "Die" ? many - 1 : many) }));
      const deg = { quarter: 40, side: 90, front: 0, back: 200, right: -90 }[view];
      const a = (deg * Math.PI) / 180;
      const mounted = name.endsWith("rider");
      const k = (clip === "Die" ? 1.35 : 1.12) * (mounted ? 1.35 : 1);
      // Long things are looked at from no further than the soldier himself needs.
      const o =
        clip === "Die"
          ? (["raider", "pikeman"].includes(name) ? 0.35 : mounted ? 0.1 : -0.5) * (it.size.max.y / 2)
          : 0;
      draw(
        scene,
        eye([Math.sin(a) * away * k, mid + away * 0.22, Math.cos(a) * away * k + o], [0, mid * 0.95, o]),
        (i % 5) * 384,
        i < 5 ? 0 : 540,
        384,
        540,
      );
    }
    label(`${name} ${clip}`);
  },
  /** Units side by side, to compare them. */
  async line(names, clip = "Idle", at = "0") {
    const all = await Promise.all(names.map(load));
    const { scene } = world("#7d7a55", 24);
    let x = 0;
    for (const it of all) {
      const w = Math.max(1.5, (it.size.max.x - it.size.min.x) * 0.8 + 0.5);
      const o = make(it, { clip, at: Number(at) });
      o.position.x = x + w / 2;
      o.updateMatrixWorld(true);
      scene.add(o);
      x += w;
    }
    draw(scene, eye([x * 0.62, 2.6 + x * 0.12, x * 1.12], [x / 2, 1.1, 0], 36), 0, 0, W, H);
    label(names.join(", "));
  },
  /** `crowd:away:level`: two thousand in ranks, each name a block, in a few poses of a clip. */
  async crowd(names, away = "80", level = "auto", clip = "March") {
    const d = Number(away);
    const { scene, sun } = world("#6d6b49", 60);
    sun.position.set(-60, 60, 50);
    const m = new THREE.Matrix4();
    const each = Math.ceil(2000 / names.length);
    const wide = 25;
    let block = 0;
    for (const name of names) {
      const it = await load(name);
      const big = /rider$|brute/.test(name) ? 2 : 1;
      const px = H / (2 * d * Math.tan((20 * Math.PI) / 180));
      let l = 0;
      if (level === "auto")
        it.levels.forEach((v, i) => {
          if (v.error * px < 1.0) l = i;
        });
      else l = Number(level);
      console.log(name, "level", l, (it.levels[l] ?? it.levels.at(-1)).indices.length / 3, "triangles");
      const poses = 16;
      const count = Math.ceil(each / big / big / poses);
      for (let p = 0; p < poses; p++) {
        const o = make(it, { level: l, clip, at: p / poses });
        const src = o.getObjectByProperty("isMesh", true);
        const g = src.geometry.clone();
        const v = new THREE.Vector3();
        const pos = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < g.attributes.position.count; i++) {
          src.getVertexPosition(i, v);
          v.toArray(pos, i * 3);
        }
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        const inst = new THREE.InstancedMesh(g, src.material, count);
        inst.castShadow = inst.receiveShadow = true;
        inst.frustumCulled = false;
        for (let k = 0; k < count; k++) {
          const n = (k * poses + ((p * 7) % poses)) | 0;
          const row = Math.floor(n / Math.floor(wide / big));
          const col = n % Math.floor(wide / big);
          m.makeRotationY(Math.sin(n * 12.9898) * 0.12);
          m.setPosition(
            (block - (names.length - 1) / 2) * 32 +
              (col - wide / big / 2) * 1.15 * big +
              Math.sin(n * 7.1) * 0.12,
            0,
            14 - row * 1.4 * big + Math.sin(n * 3.3) * 0.15,
          );
          inst.setMatrixAt(k, m);
        }
        scene.add(inst);
      }
      block++;
    }
    draw(scene, eye([d * 0.35, d * 0.45, d * 0.82], [0, 0, 0], 40), 0, 0, W, H);
    label(`${names.join(", ")}: ${d} m away, level ${level}`);
  },
};

window.show = async (what, names) => {
  const [kind, ...rest] = what.split(":");
  await SHOWS[kind](names, ...rest);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
};
