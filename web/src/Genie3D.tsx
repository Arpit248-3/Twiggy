// Genie in 3D: the same djinn as GenieCharacter.tsx, modelled in code and drawn with WebGL (three.js).
// No model, texture or font files and no network requests: every shape is built here.
//
// This file pulls in three.js, so import it lazily (GenieStage does, with React.lazy) to keep it in
// its own chunk. It is meant for the big character only; small icons keep the SVG.
//
// Props match GenieCharacter, plus `getLevel` for a per-frame microphone level that needs no
// React re-render. The SVG is shown until the first 3D frame is drawn, and stays for good when
// WebGL2 is missing, the context cannot be created or the context is lost: never an empty box.
//
// Looks: dormant = slumped low over the lamp, eyes shut, grey-violet; listening_wake = arms
// crossed, calm float, indigo; awake = leaning in with a hand to the ear, teal, reacting to the
// voice; thinking = looking up with a hand to the chin, tail swirling, amber; speaking = facing
// you, mouth and hands moving, coral; shield = eyes shut, palm raised, grey.
//
// The loop stops when the tab is hidden, the canvas is off screen or the component unmounts.
// With reduced motion (system setting or <html data-motion="off">) one still frame is drawn per
// state. Everything created on the GPU is disposed on unmount.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry,
  DirectionalLight, Group, HemisphereLight, LatheGeometry, Material, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, NeutralToneMapping, OctahedronGeometry, PerspectiveCamera, PMREMGenerator, Scene,
  SphereGeometry, SplineCurve, Sprite, SpriteMaterial, SRGBColorSpace, Texture, TorusGeometry, Vector2, Vector3,
  WebGLRenderer, type WebGLRenderTarget,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GenieCharacter, type GenieCharacterState } from "./GenieCharacter";
import { useT } from "./i18n";

export interface Genie3DProps {
  state: GenieCharacterState;
  /** 0..1. Awake: body and glow follow it. Speaking: blended into the mouth. */
  level?: number;
  /** Per-frame level reader (0..1) used while awake; wins over `level`. */
  getLevel?: (() => number) | null;
  /** Width and height in px (a parent's CSS may override the box). */
  size?: number;
  /** Accessible name. Pass "" when a parent already names it. */
  title?: string;
}

const DEFAULT_TITLE: Record<GenieCharacterState, string> = {
  dormant: "Genie, asleep in the lamp",
  listening_wake: "Genie, waiting to hear its name",
  awake: "Genie, listening",
  thinking: "Genie, thinking",
  speaking: "Genie, speaking",
  shield: "Genie, microphone paused",
};

const CSS = `
.g3d{position:relative;display:block;flex:none;width:var(--g3d-size,220px);aspect-ratio:1;line-height:0}
.g3d>canvas{position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity .35s}
.g3d[data-g3d="ready"]>canvas{opacity:1}
.g3d>svg{position:absolute;inset:0;width:100%;height:100%}
html[data-motion="off"] .g3d>canvas{transition:none}
@media (prefers-reduced-motion:reduce){.g3d>canvas{transition:none}}
`;

// ───────── looks ─────────

interface Look {
  skin: number;
  cloth: number;
  glow: number;
}
const LOOKS: Record<GenieCharacterState, Look> = {
  dormant: { skin: 0x6f6a92, cloth: 0x453f6b, glow: 0x9a90d6 },
  listening_wake: { skin: 0x4253dc, cloth: 0x242a86, glow: 0x8c9bff },
  awake: { skin: 0x06a59f, cloth: 0x085a78, glow: 0x66f2e6 },
  thinking: { skin: 0xf0a202, cloth: 0x96480c, glow: 0xffd76a },
  speaking: { skin: 0xee3f70, cloth: 0x981a60, glow: 0xff9d7c },
  shield: { skin: 0x82848e, cloth: 0x50535d, glow: 0xb4b8c2 },
};

// Every number that differs between states. Each one is eased towards the current state's value.
interface Pose {
  px: number; py: number; pz: number; // body position (the waist)
  rx: number; ry: number; rz: number; // body lean
  sc: number;
  hx: number; hy: number; hz: number; // head: nod, turn, tilt
  lid: number; // 0 shut .. 1 open (above 1 = wide)
  eye: number; // eye size
  lookX: number; lookY: number; // pupils
  browY: number; browTilt: number; browSkew: number;
  smileW: number; smileH: number;
  rx_: number; ry_: number; rz_: number; // right hand target (screen right), body space
  lx_: number; ly_: number; lz_: number; // left hand target
  bob: number; bobHz: number;
  swirl: number; // tail helix
  spark: number; sparkSpd: number;
  aura: number;
  emis: number; // skin glow
  ear: number; jewel: number;
  talk: number; listen: number; // weights for the speaking and listening motion
}

const BASE: Pose = {
  px: 0.15, py: 1.8, pz: 0, rx: 0, ry: 0, rz: 0, sc: 1,
  hx: 0, hy: 0, hz: 0,
  lid: 0.86, eye: 1, lookX: 0, lookY: 0, browY: 0, browTilt: 0, browSkew: 0,
  smileW: 1, smileH: 1,
  rx_: -0.12, ry_: 0.5, rz_: 0.5, lx_: 0.14, ly_: 0.62, lz_: 0.53,
  bob: 0.05, bobHz: 0.28, swirl: 0.035, spark: 0.45, sparkSpd: 0.25, aura: 0.3,
  emis: 0.1, ear: 0, jewel: 0.5, talk: 0, listen: 0,
};

const POSES: Record<GenieCharacterState, Pose> = {
  listening_wake: BASE,
  dormant: {
    ...BASE, px: -0.1, py: 1.32, pz: 0.12, rx: 0.2, rz: 0.16, sc: 0.76,
    hx: 0.26, hz: 0.26, lid: 0, eye: 0.96, browY: -0.02, browTilt: -0.12, smileW: 0.55, smileH: 0.45,
    ry_: 0.42, ly_: 0.52,
    bob: 0.022, bobHz: 0.16, swirl: 0.02, spark: 0.1, sparkSpd: 0.08, aura: 0.1, emis: 0.03, jewel: 0.12,
  },
  awake: {
    ...BASE, py: 1.84, pz: 0.3, rx: 0.17, ry: -0.08, hx: -0.05, hy: -0.08, hz: -0.13,
    lid: 1.12, eye: 1.13, browY: 0.05, browTilt: 0.1, smileW: 0.9, smileH: 1.15,
    rx_: 0.72, ry_: 1.56, rz_: 0.14, lx_: -0.5, ly_: 0.1, lz_: 0.26,
    bob: 0.04, bobHz: 0.36, swirl: 0.03, spark: 0.7, sparkSpd: 0.35, aura: 0.42, emis: 0.16, ear: 0.9, jewel: 1.1,
    listen: 1,
  },
  thinking: {
    ...BASE, py: 1.82, ry: 0.18, rz: -0.03, hx: -0.2, hy: 0.34, hz: 0.1,
    lid: 0.9, lookX: 0.035, lookY: 0.04, browY: 0.035, browTilt: 0.06, browSkew: 0.22, smileW: 0.5, smileH: 0.5,
    rx_: 0.13, ry_: 1.14, rz_: 0.52, lx_: 0.2, ly_: 0.5, lz_: 0.5,
    bob: 0.035, bobHz: 0.2, swirl: 0.15, spark: 1, sparkSpd: 0.9, aura: 0.4, emis: 0.17, jewel: 0.9,
  },
  speaking: {
    ...BASE, py: 1.84, pz: 0.14, rx: 0.05, lid: 0.95, browY: 0.03, browTilt: 0.08, smileW: 0.95, smileH: 1,
    rx_: 0.82, ry_: 0.74, rz_: 0.52, lx_: -0.82, ly_: 0.74, lz_: 0.52,
    bob: 0.04, bobHz: 0.42, swirl: 0.05, spark: 0.75, sparkSpd: 0.45, aura: 0.44, emis: 0.17, jewel: 0.9,
    talk: 1,
  },
  shield: {
    ...BASE, py: 1.72, hx: 0.1, lid: 0, browY: -0.035, browTilt: -0.14, smileW: 0.75, smileH: 0.1,
    rx_: 0.66, ry_: 1.3, rz_: 0.7,
    bob: 0.012, bobHz: 0.16, swirl: 0.012, spark: 0.06, sparkSpd: 0.05, aura: 0.14, emis: 0.02, jewel: 0.1,
  },
};
const POSE_KEYS = Object.keys(BASE) as (keyof Pose)[];

// ───────── small geometry helpers ─────────

type CurveFn = (u: number, out: Vector3) => void;

interface Tube {
  geometry: BufferGeometry;
  update(curve: CurveFn, radius: (u: number) => number): void;
}

/** A tube with a radius that varies along its length and vertices that can be moved every frame. */
function makeTube(segs: number, sides: number, flatten: number, alpha?: (u: number) => number): Tube {
  const ring = sides + 1;
  const count = (segs + 1) * ring;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const index: number[] = [];
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * ring + j;
      const b = a + ring;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new BufferGeometry();
  const posAttr = new BufferAttribute(pos, 3);
  const norAttr = new BufferAttribute(nor, 3);
  geometry.setAttribute("position", posAttr);
  geometry.setAttribute("normal", norAttr);
  geometry.setIndex(index);
  if (alpha) {
    const col = new Float32Array(count * 4);
    for (let i = 0; i <= segs; i++) {
      for (let j = 0; j < ring; j++) {
        const k = (i * ring + j) * 4;
        col[k] = col[k + 1] = col[k + 2] = 1;
        col[k + 3] = alpha(i / segs);
      }
    }
    geometry.setAttribute("color", new BufferAttribute(col, 4));
  }
  const p = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const T = new Vector3();
  const N = new Vector3();
  const B = new Vector3();
  const Z = new Vector3(0, 0, 1);
  const cos: number[] = [];
  const sin: number[] = [];
  for (let j = 0; j < ring; j++) {
    cos.push(Math.cos((j / sides) * Math.PI * 2));
    sin.push(Math.sin((j / sides) * Math.PI * 2));
  }
  const update = (curve: CurveFn, radius: (u: number) => number) => {
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      curve(u, p);
      curve(Math.max(0, u - 0.01), a);
      curve(Math.min(1, u + 0.01), b);
      T.subVectors(b, a).normalize();
      // The curves here run mostly in the XY plane, so Z is never parallel to the tangent.
      N.crossVectors(Z, T).normalize();
      B.crossVectors(T, N);
      const r = radius(u);
      for (let j = 0; j < ring; j++) {
        const k = (i * ring + j) * 3;
        const nx = N.x * cos[j] + B.x * sin[j];
        const ny = N.y * cos[j] + B.y * sin[j];
        const nz = N.z * cos[j] + B.z * sin[j];
        pos[k] = p.x + (N.x * cos[j] + B.x * sin[j] * flatten) * r;
        pos[k + 1] = p.y + (N.y * cos[j] + B.y * sin[j] * flatten) * r;
        pos[k + 2] = p.z + (N.z * cos[j] + B.z * sin[j] * flatten) * r;
        nor[k] = nx;
        nor[k + 1] = ny;
        nor[k + 2] = nz;
      }
    }
    posAttr.needsUpdate = true;
    norAttr.needsUpdate = true;
  };
  return { geometry, update };
}

function bezier(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, u: number, out: Vector3) {
  const v = 1 - u;
  const a = v * v * v;
  const b = 3 * v * v * u;
  const c = 3 * v * u * u;
  const d = u * u * u;
  out.set(
    a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    a * p0.z + b * p1.z + c * p2.z + d * p3.z,
  );
}

function lathe(points: [number, number][], smooth: number, radial: number): LatheGeometry {
  const curve = new SplineCurve(points.map(([x, y]) => new Vector2(x, y)));
  const pts = curve.getPoints(smooth).map((v) => new Vector2(Math.max(0, v.x), v.y));
  return new LatheGeometry(pts, radial);
}

function glowTexture(star: boolean): CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    if (star) {
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.18, "rgba(255,255,255,.85)");
      g.addColorStop(0.45, "rgba(255,255,255,.22)");
      g.addColorStop(1, "rgba(255,255,255,0)");
    } else {
      g.addColorStop(0, "rgba(255,255,255,.75)");
      g.addColorStop(0.4, "rgba(255,255,255,.32)");
      g.addColorStop(0.75, "rgba(255,255,255,.08)");
      g.addColorStop(1, "rgba(255,255,255,0)");
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const smooth = (u: number) => u * u * (3 - 2 * u);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

// ───────── the scene ─────────

interface Live {
  state: GenieCharacterState;
  level: number | undefined;
  getLevel: (() => number) | null | undefined;
}

interface Engine {
  /** Draw frames continuously (true) or only on demand (false). */
  setRunning(on: boolean): void;
  /** Jump to the current state's pose and draw one frame. */
  still(): void;
  resize(width: number, height: number): void;
  ready: Promise<void>;
  dispose(): void;
}

const ARM_UPPER = 0.47;
const ARM_FORE = 0.45;
const UP = new Vector3(0, 1, 0);

function createGenie(canvas: HTMLCanvasElement, live: { current: Live }): Engine {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "default" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(thing: T): T => {
    disposables.push(thing);
    return thing;
  };

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 1, 40);
  camera.position.set(0.12, 2.1, 9.45);
  camera.lookAt(0.12, 2.1, 0);

  // Soft studio light: a small generated room for reflections, sky/ground fill, a warm key and a
  // rim light in the state's glow colour.
  let envTarget: WebGLRenderTarget | null = null;
  try {
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.42;
    room.traverse((node) => {
      const mesh = node as Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as Material | Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else if (material) material.dispose();
    });
    pmrem.dispose();
  } catch {
    envTarget = null; // lights alone still give a usable picture
  }
  scene.add(new HemisphereLight(0xf2ecff, 0x3a3050, 0.85));
  const key = new DirectionalLight(0xfff1de, 2.1);
  key.position.set(3, 5, 7);
  scene.add(key);
  const rim = new DirectionalLight(0xffffff, 2.2);
  rim.position.set(-4, 3.5, -5);
  scene.add(rim);

  // materials
  const soft = { color: 0xffffff, roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.5, specularIntensity: 0.55 };
  const skinMat = keep(new MeshPhysicalMaterial(soft));
  const earMat = keep(new MeshPhysicalMaterial(soft));
  const tailMat = keep(new MeshPhysicalMaterial({ ...soft, transparent: true, vertexColors: true }));
  const clothMat = keep(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 }));
  const darkMat = keep(new MeshStandardMaterial({ color: 0x24122e, roughness: 0.55 }));
  const pupilMat = keep(new MeshStandardMaterial({ color: 0x1a1024, roughness: 0.25 }));
  const whiteMat = keep(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.22 }));
  const mouthMat = keep(new MeshStandardMaterial({ color: 0x4a1024, roughness: 0.6 }));
  const goldMat = keep(new MeshStandardMaterial({ color: 0xf4bd4f, metalness: 1, roughness: 0.26 }));
  const brassMat = keep(new MeshStandardMaterial({ color: 0xdba640, metalness: 1, roughness: 0.3 }));
  const jewelMat = keep(new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 1, flatShading: true }));

  const mesh = (geometry: BufferGeometry, material: Material, parent: Group | Scene, x = 0, y = 0, z = 0) => {
    const m = new Mesh(keep(geometry), material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // ── lamp ──
  const LAMP_S = 0.8;
  const lamp = new Group();
  lamp.position.set(0.15, 0, 0);
  lamp.scale.set(LAMP_S, LAMP_S, LAMP_S * 0.86);
  scene.add(lamp);
  mesh(lathe([
    [0, 0], [0.38, 0], [0.44, 0.035], [0.36, 0.09], [0.2, 0.14], [0.15, 0.22], [0.24, 0.3], [0.55, 0.37],
    [0.82, 0.49], [0.92, 0.63], [0.85, 0.77], [0.62, 0.88], [0.38, 0.95], [0.3, 1], [0.2, 1.06], [0.08, 1.11], [0, 1.12],
  ], 56, 40), brassMat, lamp);
  mesh(new SphereGeometry(0.075, 16, 12), goldMat, lamp, 0, 1.17, 0);
  const band = mesh(new TorusGeometry(0.925, 0.022, 8, 48), goldMat, lamp, 0, 0.63, 0);
  band.rotation.x = Math.PI / 2;
  const spout = makeTube(18, 14, 1);
  const spoutCurve: CurveFn = (u, out) => {
    const v = 1 - u;
    out.set(v * v * -0.7 + 2 * v * u * -1.28 + u * u * -1.6, v * v * 0.56 + 2 * v * u * 0.5 + u * u * 0.98, 0);
  };
  spout.update(spoutCurve, (u) => 0.21 - 0.12 * u);
  spout.geometry.computeBoundingSphere();
  mesh(spout.geometry, brassMat, lamp);
  const spoutRim = mesh(new TorusGeometry(0.09, 0.02, 8, 20), goldMat, lamp, -1.6, 0.98, 0);
  spoutRim.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(-0.56, 0.83, 0).normalize());
  const handle = makeTube(20, 10, 1);
  const h0 = new Vector3(0.8, 0.8, 0);
  const h1 = new Vector3(1.62, 1.02, 0);
  const h2 = new Vector3(1.6, 0.24, 0);
  const h3 = new Vector3(0.78, 0.42, 0);
  handle.update((u, out) => bezier(h0, h1, h2, h3, u, out), () => 0.055);
  handle.geometry.computeBoundingSphere();
  mesh(handle.geometry, goldMat, lamp);

  // ── smoke tail: from the spout up into the waist, rebuilt every frame ──
  const tail = makeTube(30, 14, 0.8, (u) => 0.22 + 0.78 * smooth(clamp01(u / 0.4)));
  const tailMesh = mesh(tail.geometry, tailMat, scene);
  tailMesh.frustumCulled = false;
  const tip = new Vector3(0.15 - 1.6 * LAMP_S, 0.98 * LAMP_S, 0);
  const tipOut = new Vector3().copy(tip).add(new Vector3(-0.4, 0.58, 0));
  const tailIn = new Vector3();
  const tailEnd = new Vector3();

  // ── body ──
  const body = new Group();
  scene.add(body);
  const trunk = new Group();
  trunk.scale.set(1, 1, 0.74);
  body.add(trunk);
  mesh(lathe([
    [0, -0.3], [0.2, -0.27], [0.33, -0.12], [0.37, 0.05], [0.4, 0.25], [0.48, 0.52], [0.55, 0.76],
    [0.5, 0.94], [0.32, 1.04], [0.17, 1.1], [0.14, 1.2], [0.13, 1.26],
  ], 40, 32), skinMat, trunk);
  const belt = mesh(new TorusGeometry(0.385, 0.06, 10, 36), goldMat, trunk, 0, 0.05, 0);
  belt.rotation.x = Math.PI / 2;
  const necklace = mesh(new TorusGeometry(0.3, 0.028, 8, 32), goldMat, trunk, 0, 0.99, 0.08);
  necklace.rotation.x = Math.PI / 2 + 0.42;
  mesh(new OctahedronGeometry(0.06), jewelMat, body, 0, 0.87, 0.34);

  // arms: shoulders are fixed, hands are targets, elbows are solved
  const shoulders = [new Vector3(0.5, 0.87, 0.02), new Vector3(-0.5, 0.87, 0.02)];
  const poles = [new Vector3(0.85, -0.55, 0.25), new Vector3(-0.85, -0.55, 0.25)];
  const upperGeo = new CapsuleGeometry(0.115, ARM_UPPER, 6, 14);
  const foreGeo = new CapsuleGeometry(0.1, ARM_FORE, 6, 14);
  const handGeo = new SphereGeometry(0.135, 18, 14);
  const cuffGeo = new CylinderGeometry(0.112, 0.112, 0.085, 18);
  const thumbGeo = new SphereGeometry(0.05, 10, 8);
  const arms = shoulders.map((s, i) => {
    mesh(new SphereGeometry(0.14, 16, 12), skinMat, body, s.x, s.y, s.z);
    const upper = mesh(upperGeo, skinMat, body);
    const fore = mesh(foreGeo, skinMat, body);
    const hand = mesh(handGeo, skinMat, body);
    hand.scale.set(1, 1.18, 0.72);
    const thumb = new Mesh(thumbGeo, skinMat);
    thumb.position.set(i === 0 ? -0.11 : 0.11, -0.02, 0.03);
    thumb.scale.set(1, 1.5, 1.2);
    hand.add(thumb);
    const cuff = mesh(cuffGeo, goldMat, body);
    return { upper, fore, hand, cuff };
  });
  disposables.push(upperGeo, foreGeo, handGeo, cuffGeo, thumbGeo);

  // head
  const head = new Group();
  head.position.set(0, 1.64, 0.02);
  body.add(head);
  const skull = mesh(new SphereGeometry(0.5, 36, 28), skinMat, head);
  skull.scale.set(1, 1.04, 0.96);
  mesh(new SphereGeometry(0.058, 12, 10), skinMat, head, 0, -0.05, 0.49);
  const beard = mesh(new ConeGeometry(0.13, 0.36, 16), darkMat, head, 0, -0.56, 0.27);
  beard.rotation.x = Math.PI + 0.3;
  for (const side of [1, -1]) {
    const ear = mesh(new SphereGeometry(0.14, 14, 12), earMat, head, side * 0.49, 0.02, 0);
    ear.scale.set(0.5, 1.05, 0.8);
    ear.rotation.z = side * -0.2;
    const ring = mesh(new TorusGeometry(0.075, 0.017, 8, 20), goldMat, head, side * 0.52, -0.2, 0.02);
    ring.rotation.y = Math.PI / 2 - side * 0.5;
  }
  // turban: a soft dome, two crossing wraps, a top knot and the jewel in its gold setting
  const dome = mesh(new SphereGeometry(0.56, 32, 20), clothMat, head, 0, 0.3, -0.01);
  dome.scale.set(1.05, 0.66, 1.03);
  for (const tilt of [0.3, -0.3]) {
    const wrap = mesh(new TorusGeometry(0.47, 0.115, 10, 36), clothMat, head, 0, 0.3, 0);
    wrap.rotation.set(Math.PI / 2, tilt, 0);
    wrap.scale.set(1.04, 1, 1);
  }
  mesh(new SphereGeometry(0.15, 16, 12), clothMat, head, 0, 0.72, 0);
  const setting = mesh(new TorusGeometry(0.105, 0.022, 8, 20), goldMat, head, 0, 0.34, 0.585);
  setting.scale.set(1, 1.25, 1);
  const jewel = mesh(new OctahedronGeometry(0.095), jewelMat, head, 0, 0.34, 0.595);
  jewel.scale.set(1, 1.25, 0.62);
  // eyes
  const eyeGeo = keep(new SphereGeometry(0.12, 22, 16));
  const lidGeo = keep(new SphereGeometry(0.14, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2));
  const pupilGeo = keep(new SphereGeometry(0.056, 16, 12));
  const glintGeo = keep(new SphereGeometry(0.018, 8, 6));
  const browGeo = keep(new CapsuleGeometry(0.024, 0.14, 4, 8));
  // A dark line along the lid's front edge: an upper lash while open, a closed-eye curve when shut.
  const lashGeo = keep(new TorusGeometry(0.141, 0.013, 6, 20, Math.PI));
  const eyes = [1, -1].map((side) => {
    const root = new Group();
    root.position.set(side * 0.19, 0.06, 0.395);
    head.add(root);
    const squash = new Group();
    squash.scale.set(1, 1.16, 0.62);
    root.add(squash);
    squash.add(new Mesh(eyeGeo, whiteMat));
    const lid = new Mesh(lidGeo, skinMat);
    squash.add(lid);
    const lash = new Mesh(lashGeo, darkMat);
    lash.rotation.x = Math.PI / 2;
    lid.add(lash);
    const pupil = new Mesh(pupilGeo, pupilMat);
    pupil.scale.set(1, 1.12, 0.36);
    root.add(pupil);
    const glint = new Mesh(glintGeo, whiteMat);
    glint.position.set(0.02, 0.026, 0.9);
    glint.scale.set(1, 1, 1 / 0.36);
    pupil.add(glint);
    const brow = new Mesh(browGeo, darkMat);
    head.add(brow);
    return { root, lid, pupil, brow, side };
  });
  // mouth: a smile that flattens or shrinks with the state, and an opening used for speech
  const smileArc = Math.PI * 0.72;
  const smile = mesh(new TorusGeometry(0.13, 0.019, 8, 22, smileArc), darkMat, head, 0, -0.14, 0.452);
  smile.rotation.z = Math.PI + (Math.PI - smileArc) / 2;
  const mouth = mesh(new SphereGeometry(1, 18, 12), mouthMat, head, 0, -0.245, 0.448);

  // ── glow and sparkles ──
  const softTex = keep(glowTexture(false));
  const starTex = keep(glowTexture(true));
  const auraMat = keep(new SpriteMaterial({ map: softTex, transparent: true, depthWrite: false, opacity: 0.3 }));
  const aura = new Sprite(auraMat);
  aura.position.set(0.15, 2.5, -1.6);
  aura.renderOrder = -1;
  scene.add(aura);
  const sparks = Array.from({ length: 14 }, (_, i) => {
    const material = keep(new SpriteMaterial({ map: starTex as Texture, transparent: true, depthWrite: false, opacity: 0 }));
    const sprite = new Sprite(material);
    scene.add(sprite);
    const f = (n: number) => {
      const x = Math.sin((i + 1) * n) * 43758.5453;
      return x - Math.floor(x);
    };
    return {
      sprite, material,
      radius: 1.05 + f(12.9898) * 0.75,
      height: 0.9 + f(78.233) * 2.9,
      phase: f(39.425) * Math.PI * 2,
      speed: 0.6 + f(93.989) * 0.8,
      size: 0.1 + f(51.17) * 0.14,
    };
  });

  // ── animation state ──
  const pose: Pose = { ...POSES[live.current.state] };
  const skin = new Color(LOOKS[live.current.state].skin);
  const cloth = new Color(LOOKS[live.current.state].cloth);
  const glow = new Color(LOOKS[live.current.state].glow);
  const target = new Color();
  const white = new Color(0xffffff);
  const tmpColor = new Color();
  let time = 0;
  let last = 0;
  let frame = 0;
  let running = false;
  let disposed = false;
  let level = 0;
  let mouthOpen = 0;
  let blinkAt = 2;
  let sylStart = 0;
  let sylDur = 0.18;
  let sylAmp = 0.8;
  let pauseUntil = 0;
  let spin = 0;

  // Speech has no measurable level in the browser, so the mouth follows made-up syllables:
  // openings at an uneven 4 to 7 per second, each a different size, with short pauses.
  const syllable = (t: number): number => {
    if (t < pauseUntil) return 0;
    let phase = (t - sylStart) / sylDur;
    if (phase >= 1) {
      sylStart = t;
      if (Math.random() < 0.17) {
        pauseUntil = t + 0.11 + Math.random() * 0.26;
        sylStart = pauseUntil;
      }
      sylDur = 1 / (4 + Math.random() * 3);
      sylAmp = 0.42 + Math.random() * 0.58;
      if (t < pauseUntil) return 0;
      phase = 0;
    }
    return Math.pow(Math.sin(Math.PI * phase), 0.7) * sylAmp;
  };

  const v1 = new Vector3();
  const v2 = new Vector3();
  const elbow = new Vector3();
  const wrist = new Vector3();
  const handAt = new Vector3();
  const place = (m: Mesh, from: Vector3, to: Vector3) => {
    m.position.addVectors(from, to).multiplyScalar(0.5);
    v2.subVectors(to, from).normalize();
    m.quaternion.setFromUnitVectors(UP, v2);
  };
  const solveArm = (i: number, hand: Vector3) => {
    const s = shoulders[i];
    const arm = arms[i];
    v1.subVectors(hand, s);
    const d = v1.length() || 1;
    v1.divideScalar(d);
    const reach = Math.min(Math.max(d, Math.abs(ARM_UPPER - ARM_FORE) + 0.02), ARM_UPPER + ARM_FORE - 0.004);
    const along = (ARM_UPPER * ARM_UPPER - ARM_FORE * ARM_FORE + reach * reach) / (2 * reach);
    const out = Math.sqrt(Math.max(0, ARM_UPPER * ARM_UPPER - along * along));
    v2.copy(poles[i]).addScaledVector(v1, -poles[i].dot(v1)).normalize();
    elbow.copy(s).addScaledVector(v1, along).addScaledVector(v2, out);
    wrist.copy(s).addScaledVector(v1, reach);
    place(arm.upper, s, elbow);
    place(arm.fore, elbow, wrist);
    v2.subVectors(wrist, elbow).normalize();
    arm.hand.position.copy(wrist).addScaledVector(v2, 0.07);
    arm.hand.quaternion.copy(arm.fore.quaternion);
    arm.cuff.position.copy(wrist).addScaledVector(v2, -0.09);
    arm.cuff.quaternion.copy(arm.fore.quaternion);
  };

  const tailCurve: CurveFn = (u, out) => {
    bezier(tip, tipOut, tailIn, tailEnd, u, out);
    const w = Math.sin(Math.PI * u) * pose.swirl;
    const a = u * 7.5 - time * 1.7;
    out.x += Math.sin(a) * w;
    out.z += Math.cos(a) * w * 0.9;
    out.y += Math.sin(a * 0.5 + 1) * w * 0.3;
  };
  const tailRadius = (u: number) => 0.06 + 0.31 * Math.pow(smooth(clamp01((u - 0.03) / 0.9)), 1.15) * pose.sc;

  const update = (dt: number, snap: boolean) => {
    const state = live.current.state;
    const want = POSES[state];
    const look = LOOKS[state];
    const k = snap ? 1 : 1 - Math.exp(-dt / 0.13); // about 400 ms to settle
    for (const key of POSE_KEYS) pose[key] += (want[key] - pose[key]) * k;
    skin.lerp(target.setHex(look.skin), k);
    cloth.lerp(target.setHex(look.cloth), k);
    glow.lerp(target.setHex(look.glow), k);

    // voice level (listening) and mouth (speaking)
    let heard = 0;
    if (!snap && pose.listen > 0.05) {
      const reader = live.current.getLevel;
      try {
        heard = reader ? reader() : live.current.level ?? 0;
      } catch {
        heard = 0;
      }
      heard = Number.isFinite(heard) ? clamp01(heard) : 0;
    }
    level = snap ? 0 : level + (heard - level) * (1 - Math.exp(-dt / (heard > level ? 0.05 : 0.16)));
    const lv = level * pose.listen;
    let open = 0;
    if (state === "speaking") {
      const given = live.current.level;
      const spoken = snap ? 0.55 : syllable(time);
      open = typeof given === "number" && Number.isFinite(given) ? clamp01(spoken * 0.45 + clamp01(given) * 0.9) : spoken;
    }
    mouthOpen = snap ? open : mouthOpen + (open - mouthOpen) * (1 - Math.exp(-dt / 0.035));
    const talk = pose.talk;

    // body
    const bob = snap ? 0 : Math.sin(time * pose.bobHz * Math.PI * 2) * pose.bob;
    const sway = snap ? 0 : Math.sin(time * 0.6) * 0.03;
    const sc = pose.sc * (1 + lv * 0.05 + Math.sin(time * pose.bobHz * Math.PI * 2 + 1) * (snap ? 0 : 0.008));
    body.position.set(pose.px + sway * 0.6, pose.py + bob + lv * 0.05, pose.pz);
    body.rotation.set(pose.rx + lv * 0.05, pose.ry + sway, pose.rz + sway * 0.4);
    body.scale.setScalar(sc);
    const nod = snap ? 0 : (Math.sin(time * 5.3) * 0.035 + mouthOpen * 0.06 - 0.02) * talk;
    head.rotation.set(
      pose.hx + nod + (snap ? 0 : Math.sin(time * 0.9) * 0.015),
      pose.hy + (snap ? 0 : Math.sin(time * 0.47) * 0.04 * (1 - talk * 0.5)),
      pose.hz + (snap ? 0 : Math.sin(time * 2.1) * 0.03 * talk),
    );

    // eyes
    let lidOpen = pose.lid;
    if (!snap && pose.lid > 0.3) {
      if (time > blinkAt + 0.16) blinkAt = time + 2.4 + Math.random() * 3.2;
      if (time > blinkAt) lidOpen *= Math.abs(1 - ((time - blinkAt) / 0.16) * 2);
    }
    const lidAngle = 1.28 - lidOpen * 2.5;
    for (const e of eyes) {
      e.root.scale.setScalar(pose.eye);
      e.lid.rotation.x = lidAngle;
      e.pupil.visible = lidOpen > 0.16;
      e.pupil.position.set(pose.lookX, pose.lookY + 0.004, 0.064);
      const skew = e.side > 0 ? pose.browSkew : -pose.browSkew * 0.4;
      e.brow.position.set(e.side * 0.19, 0.27 + pose.browY + skew * 0.16 + mouthOpen * 0.012 * talk, 0.43);
      e.brow.rotation.set(0, e.side * 0.35, Math.PI / 2 - e.side * (0.12 + pose.browTilt) + skew * 0.3);
    }

    // mouth
    const gap = mouthOpen * talk;
    smile.visible = gap < 0.1;
    smile.scale.set(pose.smileW, pose.smileH, 1);
    smile.position.y = -0.14 - (1 - pose.smileH) * 0.1;
    mouth.visible = gap >= 0.1;
    mouth.scale.set(0.115 - gap * 0.02, 0.02 + gap * 0.095, 0.04);

    // arms
    const gesture = snap ? 0 : talk;
    handAt.set(
      pose.rx_ + Math.sin(time * 2.3) * 0.07 * gesture,
      pose.ry_ + (Math.sin(time * 3.1 + 0.5) * 0.07 + mouthOpen * 0.05) * gesture + lv * 0.03,
      pose.rz_ + Math.sin(time * 1.7) * 0.05 * gesture,
    );
    solveArm(0, handAt);
    handAt.set(
      pose.lx_ - Math.sin(time * 2.0 + 1.3) * 0.07 * gesture,
      pose.ly_ + (Math.sin(time * 2.7 + 2.1) * 0.07 + mouthOpen * 0.04) * gesture,
      pose.lz_ + Math.sin(time * 1.5 + 0.7) * 0.05 * gesture,
    );
    solveArm(1, handAt);

    // tail: ends at the waist, arriving along the body's own "down"
    body.updateMatrix();
    tailEnd.set(0, -0.12, 0).applyMatrix4(body.matrix);
    tailIn.set(-0.34, -0.72, 0).applyMatrix4(body.matrix);
    if (!snap) {
      tailIn.x += Math.sin(time * 0.8) * 0.07;
      tailIn.z += Math.cos(time * 0.65) * 0.06;
      tipOut.z = Math.sin(time * 0.5) * 0.05;
    }
    tail.update(tailCurve, tailRadius);

    // colours and glow
    const pulse = snap ? 0 : Math.sin(time * 2.2) * 0.5 + 0.5;
    skinMat.color.copy(skin);
    skinMat.emissive.copy(skin).multiplyScalar(pose.emis + lv * 0.18);
    tailMat.color.copy(skin).lerp(white, 0.12);
    tailMat.emissive.copy(skin).multiplyScalar(pose.emis + 0.06 + lv * 0.18);
    earMat.color.copy(skin);
    earMat.emissive.copy(glow).multiplyScalar(pose.ear * (0.35 + lv * 0.9 + pulse * 0.12));
    clothMat.color.copy(cloth);
    darkMat.color.copy(cloth).multiplyScalar(0.3);
    jewelMat.color.copy(glow);
    jewelMat.emissive.copy(glow).multiplyScalar(pose.jewel * (0.55 + pulse * 0.25 + lv * 0.9));
    rim.color.copy(glow);
    auraMat.color.copy(glow);
    auraMat.opacity = clamp01(pose.aura + lv * 0.35 + mouthOpen * talk * 0.1 + pulse * 0.04);
    const auraSize = 5.2 * (0.86 + pose.sc * 0.14) * (1 + lv * 0.22 + mouthOpen * talk * 0.05);
    aura.scale.set(auraSize, auraSize, 1);
    aura.position.set(pose.px, pose.py + 0.75 * pose.sc, -1.6);

    // sparkles drift around the figure; faster while thinking
    spin += dt * pose.sparkSpd;
    tmpColor.copy(glow).lerp(white, 0.45);
    for (const s of sparks) {
      const a = s.phase + spin * s.speed * 2;
      const twinkle = snap ? 0.75 : 0.55 + 0.45 * Math.sin(time * (1.6 + s.speed) + s.phase * 3);
      s.sprite.position.set(
        pose.px + Math.cos(a) * s.radius,
        s.height + Math.sin(time * 0.5 + s.phase) * (snap ? 0 : 0.12),
        Math.sin(a) * s.radius * 0.55,
      );
      const size = s.size * (0.7 + twinkle * 0.6);
      s.sprite.scale.set(size, size, 1);
      s.material.color.copy(tmpColor);
      s.material.opacity = clamp01(pose.spark * twinkle);
    }
  };

  const draw = () => {
    if (!disposed) renderer.render(scene, camera);
  };
  const tick = (now: number) => {
    if (!running || disposed) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt;
    update(dt, false);
    draw();
  };

  update(0, true);
  const ready: Promise<void> = (async () => {
    try {
      await renderer.compileAsync(scene, camera);
    } catch {
      // compiled on the first draw instead
    }
    draw();
  })();

  return {
    ready,
    setRunning(on) {
      if (disposed || on === running) return;
      running = on;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (on) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    },
    still() {
      if (disposed) return;
      update(0, true);
      draw();
    },
    resize(width, height) {
      if (disposed || width < 2 || height < 2) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!running) draw();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      running = false;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      for (const thing of disposables) thing.dispose();
      tail.geometry.dispose();
      if (envTarget) envTarget.dispose();
      scene.environment = null;
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

function motionOff(): boolean {
  if (document.documentElement.dataset.motion === "off") return true;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// ───────── the component ─────────

export function Genie3D({ state, level, getLevel, size = 220, title }: Genie3DProps) {
  const t = useT();
  const hostRef = useRef<HTMLSpanElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const stillRef = useRef(false);
  const live = useRef<Live>({ state, level, getLevel });
  live.current = { state, level, getLevel };
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // The canvas is made here, not in JSX, so a second mount (React StrictMode) gets a fresh
    // WebGL context instead of the one the first mount released.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    let engine: Engine;
    try {
      engine = createGenie(canvas, live);
    } catch {
      setPhase("failed");
      return;
    }
    engineRef.current = engine;
    host.prepend(canvas);
    setPhase("loading");

    let gone = false;
    let onScreen = true;
    const sync = () => {
      if (gone) return;
      stillRef.current = motionOff();
      const run = !stillRef.current && !document.hidden && onScreen;
      engine.setRunning(run);
      if (stillRef.current) engine.still();
    };
    const fit = () => {
      const box = host.getBoundingClientRect();
      engine.resize(Math.round(box.width), Math.round(box.height));
    };
    const shutDown = () => {
      if (gone) return;
      gone = true;
      canvas.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", sync);
      media?.removeEventListener("change", sync);
      watcher.disconnect();
      sizer?.disconnect();
      seen?.disconnect();
      engine.dispose();
      canvas.remove();
      if (engineRef.current === engine) engineRef.current = null;
    };
    const lost = (event: Event) => {
      event.preventDefault();
      shutDown();
      setPhase("failed");
    };
    canvas.addEventListener("webglcontextlost", lost);
    document.addEventListener("visibilitychange", sync);
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    media?.addEventListener("change", sync);
    const watcher = new MutationObserver(sync);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    const sizer = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    sizer?.observe(host);
    const seen = typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
          sync();
        })
      : null;
    seen?.observe(host);

    fit();
    void engine.ready.then(() => {
      if (gone) return;
      setPhase("ready");
      sync();
    });
    return shutDown;
  }, []);

  // With motion off nothing redraws on its own: draw the new state's still frame.
  useEffect(() => {
    if (stillRef.current) engineRef.current?.still();
  }, [state]);

  const label = title ?? t("stage.char." + state, DEFAULT_TITLE[state]);
  const named = label !== "" && phase === "ready" ? ({ role: "img", "aria-label": label } as const) : {};
  return (
    <>
      <style href="twiggy-genie-3d" precedence="medium">{CSS}</style>
      <span
        ref={hostRef}
        className="g3d"
        data-g3d={phase}
        data-genie-state={state}
        style={{ "--g3d-size": size + "px" } as CSSProperties}
        {...named}
      >
        {phase !== "ready" && <GenieCharacter state={state} level={level} size={size} title={title} />}
      </span>
    </>
  );
}

export default Genie3D;
