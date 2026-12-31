// Adapted from Lanyard (React Bits, MIT + Commons Clause — see src/components/react/lanyard/LICENSE.md).
// Refactored to zero-React TypeScript with tree-shaken Three.js imports, direct HTMLCanvasElement
// texture upload (no PNG dataURL encode/decode), and lower startup/per-frame CPU overhead.

import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  RepeatWrapping,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from "three";
import {
  BEVEL,
  JOINTS,
  RING_RADIUS,
  SAMPLES,
  THICKNESS,
  cardLayout,
  clamp,
  configureSimulation,
  createPhysics,
  createSimulation,
  flipBody,
  mix,
  placeHanging,
  shiftSimulationAnchor,
  stepSimulation,
  type CardLayout,
} from "./lanyardPhysics";

type Finish = "glossy" | "matte" | "holographic" | "metallic";
type Metal = "graphite" | "silver" | "gold";
type Anchor = "left" | "center" | "right";
type Rgb = [number, number, number];
type Point = { clientX: number; clientY: number };

interface PathLike {
  moveTo(x: number, y: number): unknown;
  lineTo(x: number, y: number): unknown;
  bezierCurveTo(
    c1x: number,
    c1y: number,
    c2x: number,
    c2y: number,
    x: number,
    y: number
  ): unknown;
}

export interface LanyardOptions {
  frontCanvas: HTMLCanvasElement;
  backCanvas: HTMLCanvasElement;
  strapCanvas: HTMLCanvasElement;
  strapColor: string;
  cardColor?: string;
  finish?: Finish;
  anchor?: Anchor | number;
  size?: number;
  strapLength?: number;
  strapWidth?: number;
  metal?: Metal;
  breeze?: number;
  intro?: boolean;
  onFirstRender?: () => void;
}

export interface LanyardDebugState {
  frames: number;
  visible: boolean;
  grabbed: boolean;
  hovering: boolean;
  turn: number;
  twist: number;
  calm: number;
  anchor: { x: number; y: number; z: number };
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  angularSpeed: number;
  screenPos: { x: number; y: number };
}

export interface LanyardHandle {
  update(next: Partial<LanyardOptions>): void;
  getState(): LanyardDebugState;
  destroy(): void;
}

interface LanyardStageElement extends HTMLElement {
  __lanyardState?: () => LanyardDebugState;
}

interface FinishLook {
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  foil: number;
  anisotropy: number;
}

interface Press {
  x: number;
  y: number;
  time: number;
  point: Vector3;
}

const ANCHORS: Record<Anchor, number> = {
  left: 0.27,
  center: 0.5,
  right: 0.73,
};
const FOV = 24;
const STRAP_WIDTH = 0.36;
const RING_TUBE = 0.0135;
const EYELET_RADIUS = 0.036;
const CLAMP_BODY = 0.15;

const FINISHES: Record<Finish, FinishLook> = {
  glossy: {
    roughness: 0.42,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    foil: 0,
    anisotropy: 0,
  },
  matte: {
    roughness: 0.85,
    metalness: 0,
    clearcoat: 0,
    clearcoatRoughness: 0.6,
    foil: 0,
    anisotropy: 0,
  },
  holographic: {
    roughness: 0.3,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    foil: 0.3,
    anisotropy: 0,
  },
  metallic: {
    roughness: 0.36,
    metalness: 0.75,
    clearcoat: 0.5,
    clearcoatRoughness: 0.18,
    foil: 0,
    anisotropy: 0.7,
  },
};

const BAND_COLUMNS = [0, 0.07, 0.93, 1];
const BAND_BEND = [-0.95, -0.28, 0.28, 0.95];

const FOIL_VERTEX_HEAD = `
varying vec2 vFoilUv;
varying vec3 vFoilX;
varying vec3 vFoilY;
`;

const FOIL_VERTEX_BODY = `
vFoilUv = uv;
vFoilX = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
vFoilY = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
`;

const FOIL_FRAGMENT_HEAD = `
uniform float foilStrength;
uniform float foilAspect;
uniform vec3 foilKey;
uniform vec3 foilFill;
uniform vec3 foilTop;
varying vec2 vFoilUv;
varying vec3 vFoilX;
varying vec3 vFoilY;

float foilHash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float foilBump(float t, float center, float width) {
  float x = (t - center) / width;
  return max(0.0, 1.0 - x * x);
}

vec3 foilSpectrum(float t) {
  return vec3(
    foilBump(t, 0.82, 0.32) + 0.4 * foilBump(t, 0.02, 0.12),
    foilBump(t, 0.5, 0.26),
    foilBump(t, 0.18, 0.24)
  );
}

vec3 foilGrating(float u, float spacing) {
  vec3 color = vec3(0.0);
  for (int m = 1; m <= 2; m++) {
    float order = float(m);
    float t = (spacing * abs(u) / order - 0.38) / 0.32;
    color += foilSpectrum(t) / order;
  }
  return color;
}
`;

const FOIL_FRAGMENT_BODY = `
if (foilStrength > 0.0) {
  vec3 foilView = normalize(vViewPosition);
  vec3 foilNormal = normalize(normal);
  vec2 foilP = vec2(vFoilUv.x, vFoilUv.y * foilAspect);
  vec2 ray = foilP - vec2(-1.6, 2.6 * foilAspect);
  float angle = atan(ray.y, ray.x);
  vec3 grating = normalize(vFoilX * cos(angle) + vFoilY * sin(angle));
  vec3 rainbow = foilGrating(dot(foilKey + foilView, grating), 1.7);
  rainbow += 0.6 * foilGrating(dot(foilTop + foilView, grating), 1.7);
  rainbow = max(rainbow - 0.35 * min(rainbow.r, min(rainbow.g, rainbow.b)), 0.0);
  float ink = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float foil = foilStrength * (0.08 + 0.92 * smoothstep(0.04, 0.7, ink));
  float facing = clamp(dot(foilNormal, foilView), 0.0, 1.0);
  float tint = clamp(dot(rainbow, vec3(0.4)), 0.0, 1.0);
  outgoingLight = outgoingLight * (1.0 - foil * (0.3 + 0.32 * tint)) + rainbow * 0.62 * (0.4 + 0.6 * facing) * foil;
}
`;

const METALS: Record<Metal, { color: string; roughness: number }> = {
  silver: { color: "#d9dce2", roughness: 0.16 },
  gold: { color: "#e4b965", roughness: 0.2 },
  graphite: { color: "#4d4f55", roughness: 0.28 },
};

const parseColor = (value: string, fallback: Rgb): Rgb => {
  try {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return fallback;
    ctx.fillStyle = "#000000";
    ctx.fillStyle = value;
    const resolved = ctx.fillStyle;
    if (resolved.startsWith("#")) {
      const n = parseInt(resolved.slice(1), 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
    const parts = resolved.match(/[\d.]+/g);
    if (!parts || parts.length < 3) return fallback;
    return [
      Number(parts[0]) / 255,
      Number(parts[1]) / 255,
      Number(parts[2]) / 255,
    ];
  } catch {
    return fallback;
  }
};

const toCss = (rgb: Rgb, alpha = 1) =>
  `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${alpha})`;

const seeded = (start: number) => {
  let state = start >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const traceRoundedRect = (
  path: PathLike,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const k = r * 0.4477;
  path.moveTo(x + r, y);
  path.lineTo(x + width - r, y);
  path.bezierCurveTo(x + width - k, y, x + width, y + k, x + width, y + r);
  path.lineTo(x + width, y + height - r);
  path.bezierCurveTo(
    x + width,
    y + height - k,
    x + width - k,
    y + height,
    x + width - r,
    y + height
  );
  path.lineTo(x + r, y + height);
  path.bezierCurveTo(x + k, y + height, x, y + height - k, x, y + height - r);
  path.lineTo(x, y + r);
  path.bezierCurveTo(x, y + k, x + k, y, x + r, y);
};

const buildCardGeometry = (layout: CardLayout) => {
  const { width, height, radius, slot } = layout;
  const outline = new Shape();
  traceRoundedRect(
    outline,
    -width / 2 + BEVEL,
    -height / 2 + BEVEL,
    width - BEVEL * 2,
    height - BEVEL * 2,
    Math.max(radius - BEVEL, 0.005)
  );
  const hole = new Path();
  traceRoundedRect(
    hole,
    -slot.width / 2 - BEVEL,
    slot.y - slot.height / 2 - BEVEL,
    slot.width + BEVEL * 2,
    slot.height + BEVEL * 2,
    slot.height / 2 + BEVEL
  );
  outline.holes.push(hole);
  const body = new ExtrudeGeometry(outline, {
    depth: THICKNESS,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelSegments: 3,
    curveSegments: 14,
  });
  body.translate(0, 0, -THICKNESS / 2);
  const face = new ShapeGeometry(outline, 14);
  const position = face.getAttribute("position");
  const uv = face.getAttribute("uv");
  for (let i = 0; i < position.count; i++) {
    uv.setXY(
      i,
      (position.getX(i) + width / 2) / width,
      (position.getY(i) + height / 2) / height
    );
  }
  uv.needsUpdate = true;
  return { body, face };
};

const buildClampGeometry = (width: number) => {
  const shape = new Shape();
  const w = width * 1.16;
  traceRoundedRect(
    shape,
    -w / 2 + 0.014,
    -CLAMP_BODY / 2 + 0.014,
    w - 0.028,
    CLAMP_BODY - 0.028,
    0.024
  );
  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geometry.translate(0, 0, -0.01);
  return geometry;
};

const buildBandGeometry = (count: number) => {
  const columns = BAND_COLUMNS.length;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(count * columns * 3), 3)
  );
  geometry.setAttribute(
    "normal",
    new BufferAttribute(new Float32Array(count * columns * 3), 3)
  );
  geometry.setAttribute(
    "uv",
    new BufferAttribute(new Float32Array(count * columns * 2), 2)
  );
  const index: number[] = [];
  for (let i = 0; i < count - 1; i++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = i * columns + c;
      index.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
    }
  }
  geometry.setIndex(index);
  return geometry;
};

const buildEnvironment = (renderer: WebGLRenderer) => {
  const scene = new Scene();
  scene.background = new Color(0.035, 0.035, 0.04);
  const geometry = new PlaneGeometry(1, 1);
  const materials: Material[] = [];
  const panel = (
    intensity: number,
    position: [number, number, number],
    scale: [number, number],
    rotation = 0
  ) => {
    const material = new MeshBasicMaterial({
      color: new Color(intensity, intensity, intensity),
      side: DoubleSide,
    });
    materials.push(material);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(0, 0, 0);
    mesh.rotateZ(rotation);
    scene.add(mesh);
  };
  panel(2.6, [0, 4.5, 8], [9, 4]);
  panel(6, [-5.5, 0.5, 7], [0.9, 14]);
  panel(4, [5, -0.5, 8], [0.6, 14]);
  panel(3.5, [0, -1, 9], [24, 0.35], Math.PI / 3);
  panel(1.4, [0, 6, -6], [12, 4]);
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.04);
  pmrem.dispose();
  geometry.dispose();
  materials.forEach(m => m.dispose());
  return target;
};

const buildGrainTexture = () => {
  const size = 64;
  const random = seeded(7);
  const field = Float32Array.from({ length: size * size }, () => random());
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = field[y * size + ((x - 1 + size) % size)];
      const r = field[y * size + ((x + 1) % size)];
      const u = field[((y - 1 + size) % size) * size + x];
      const d = field[((y + 1) % size) * size + x];
      const nx = (l - r) * 1.4;
      const ny = (u - d) * 1.4;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  texture.repeat.set(5, 7);
  return texture;
};

const buildWeaveTexture = () => {
  const size = 64;
  const threads = 8;
  const random = seeded(19);
  const fiber = Float32Array.from({ length: size * size }, () => random());
  const profile = (f: number) => Math.sqrt(Math.max(0, 1 - 4 * f * f));
  const height = (x: number, y: number) => {
    const px = ((x % size) + size) % size;
    const py = ((y % size) + size) % size;
    const u = (px / size) * threads;
    const v = (py / size) * threads;
    const cu = Math.floor(u);
    const cv = Math.floor(v);
    const fu = u - cu - 0.5;
    const fv = v - cv - 0.5;
    const lift = (cu + cv) % 2 === 0;
    const warp =
      profile(fu) * (0.55 + 0.45 * Math.cos(fv * Math.PI * (lift ? 1 : 0.6)));
    const weft =
      profile(fv) * (0.55 + 0.45 * Math.cos(fu * Math.PI * (lift ? 0.6 : 1)));
    return (
      (lift ? Math.max(warp, weft * 0.7) : Math.max(weft, warp * 0.7)) +
      fiber[py * size + px] * 0.08
    );
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (height(x - 1, y) - height(x + 1, y)) * 1.6;
      const ny = (height(x, y - 1) - height(x, y + 1)) * 1.6;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
};

const paintStrap = (
  target: HTMLCanvasElement,
  source: HTMLCanvasElement,
  color: Rgb
) => {
  const across = 128;
  const along = Math.max(
    64,
    Math.round((source.width / source.height) * across)
  );
  target.width = across;
  target.height = along;
  const ctx = target.getContext("2d");
  if (!ctx) return along / across;
  ctx.fillStyle = toCss(color);
  ctx.fillRect(0, 0, across, along);
  ctx.save();
  ctx.translate(across, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(source, 0, 0, along, across);
  ctx.restore();
  return along / across;
};

export function createLanyard(
  container: HTMLElement,
  initial: LanyardOptions
): LanyardHandle | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "default",
    });
  } catch {
    return null;
  }

  const opts: Required<Omit<LanyardOptions, "onFirstRender">> & {
    onFirstRender?: () => void;
  } = {
    frontCanvas: initial.frontCanvas,
    backCanvas: initial.backCanvas,
    strapCanvas: initial.strapCanvas,
    strapColor: initial.strapColor,
    cardColor: initial.cardColor ?? "#f4f2ee",
    finish: initial.finish ?? "holographic",
    anchor: initial.anchor ?? 0.5,
    size: initial.size ?? 0.5,
    strapLength: initial.strapLength ?? 0.15,
    strapWidth: initial.strapWidth ?? 0.8,
    metal: initial.metal ?? "silver",
    breeze: initial.breeze ?? 0.5,
    intro: initial.intro ?? true,
    onFirstRender: initial.onFirstRender,
  };

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const canvas = renderer.domElement;
  canvas.className = "block w-full h-full";
  canvas.setAttribute("aria-hidden", "true");
  container.appendChild(canvas);

  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const scene = new Scene();
  const environment = buildEnvironment(renderer);
  scene.environment = environment.texture;
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
  const keyLight = new DirectionalLight(0xffffff, 1.6);
  keyLight.position.set(-2.5, 4, 6);
  const fillLight = new DirectionalLight(0xffffff, 0.35);
  fillLight.position.set(3, -1, 4);
  scene.add(keyLight, fillLight);

  const makeTex = (src: HTMLCanvasElement) => {
    const tex = new CanvasTexture(src);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = anisotropy;
    return tex;
  };

  let frontTexture = makeTex(opts.frontCanvas);
  let backTexture = makeTex(opts.backCanvas);
  const strapBuf = document.createElement("canvas");
  let tileRatio = paintStrap(
    strapBuf,
    opts.strapCanvas,
    parseColor(opts.strapColor, [0.07, 0.07, 0.07])
  );
  const strapTexture = makeTex(strapBuf);
  strapTexture.wrapS = ClampToEdgeWrapping;
  strapTexture.wrapT = RepeatWrapping;

  const grain = buildGrainTexture();
  const weave = buildWeaveTexture();
  weave.repeat.set(2, 2 * tileRatio);

  const foilUniforms = {
    foilStrength: { value: 0 },
    foilAspect: { value: 1.4 },
    foilKey: { value: new Vector3() },
    foilFill: { value: new Vector3() },
    foilTop: { value: new Vector3() },
  };
  const injectFoil = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, foilUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${FOIL_VERTEX_HEAD}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>\n${FOIL_VERTEX_BODY}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FOIL_FRAGMENT_HEAD}`)
      .replace(
        "#include <opaque_fragment>",
        `${FOIL_FRAGMENT_BODY}\n#include <opaque_fragment>`
      );
  };

  const frontMaterial = new MeshPhysicalMaterial({
    map: frontTexture,
    normalMap: grain,
    normalScale: new Vector2(0.06, 0.06),
  });
  const backMaterial = new MeshPhysicalMaterial({
    map: backTexture,
    normalMap: grain,
    normalScale: new Vector2(0.06, 0.06),
  });
  frontMaterial.onBeforeCompile = injectFoil;
  backMaterial.onBeforeCompile = injectFoil;

  const edgeMaterial = new MeshPhysicalMaterial();
  const metalMaterial = new MeshStandardMaterial({ metalness: 1 });
  const bandMaterial = new MeshPhysicalMaterial({
    map: strapTexture,
    normalMap: weave,
    normalScale: new Vector2(0.7, 0.7),
    roughness: 0.68,
    sheen: 1,
    sheenRoughness: 0.42,
    sheenColor: new Color(0.32, 0.32, 0.34),
    side: DoubleSide,
  });

  const layout = cardLayout("portrait", 0.3);
  const geometry = buildCardGeometry(layout);
  const cardGroup = new Group();
  const bodyMesh = new Mesh(geometry.body, edgeMaterial);
  const frontMesh = new Mesh(geometry.face, frontMaterial);
  const backMesh = new Mesh(geometry.face.clone(), backMaterial);
  frontMesh.position.z = THICKNESS / 2 + BEVEL + 0.0006;
  backMesh.rotation.y = Math.PI;
  backMesh.position.z = -(THICKNESS / 2 + BEVEL + 0.0006);

  const ring = new Mesh(
    new TorusGeometry(RING_RADIUS, RING_TUBE, 12, 36),
    metalMaterial
  );
  ring.position.set(0, layout.ringY, 0);
  ring.rotation.y = Math.PI / 2 - 0.7;
  cardGroup.add(bodyMesh, frontMesh, backMesh, ring);
  scene.add(cardGroup);

  const strapScale = STRAP_WIDTH * clamp(opts.strapWidth, 0.4, 2);
  const bandGeometry = buildBandGeometry(SAMPLES);
  const band = new Mesh(bandGeometry, bandMaterial);
  band.frustumCulled = false;
  scene.add(band);

  const clampGroup = new Group();
  const clampMesh = new Mesh(buildClampGeometry(strapScale), metalMaterial);
  clampMesh.position.y = EYELET_RADIUS + CLAMP_BODY / 2 - 0.004;
  const eyelet = new Mesh(
    new TorusGeometry(EYELET_RADIUS, 0.0105, 10, 24),
    metalMaterial
  );
  clampGroup.add(clampMesh, eyelet);
  scene.add(clampGroup);

  const finish = FINISHES[opts.finish];
  [frontMaterial, backMaterial].forEach(m => {
    m.roughness = finish.roughness;
    m.metalness = finish.metalness;
    m.clearcoat = finish.clearcoat;
    m.clearcoatRoughness = finish.clearcoatRoughness;
    m.anisotropy = finish.anisotropy;
  });
  foilUniforms.foilStrength.value = finish.foil;
  foilUniforms.foilAspect.value = layout.height / layout.width;
  const card = parseColor(opts.cardColor, [1, 1, 1]);
  edgeMaterial.color.setRGB(
    card[0] * 0.92,
    card[1] * 0.92,
    card[2] * 0.92,
    SRGBColorSpace
  );
  edgeMaterial.roughness = Math.min(finish.roughness, 0.35);
  edgeMaterial.clearcoat = 1;
  edgeMaterial.clearcoatRoughness = 0.08;
  const metalLook = METALS[opts.metal];
  metalMaterial.color.set(metalLook.color);
  metalMaterial.roughness = metalLook.roughness;
  canvas.style.touchAction = "pan-y";

  const sim = createSimulation();
  const controls: Vector3[] = [];
  const mouth = new Vector3();
  const tuck = new Vector3();
  const nextAnchorVec = new Vector3();
  const projVec = new Vector3();
  const fallbackAxis = new Vector3(1, 0, 0);
  const curve = new CatmullRomCurve3(controls, false, "centripetal");
  const view = { width: 1, height: 1 };
  const points = Array.from({ length: SAMPLES }, () => new Vector3());
  const sides = Array.from({ length: SAMPLES }, () => new Vector3());
  const bends = BAND_BEND.map((angle): [number, number] => [
    Math.cos(angle),
    Math.sin(angle),
  ]);
  const work = {
    tangent: new Vector3(),
    toCamera: new Vector3(),
    basis: new Matrix4(),
    up: new Vector3(),
    across: new Vector3(),
    facing: new Vector3(),
    end: new Vector3(),
  };

  let raf = 0;
  let last = performance.now();
  let time = 0;
  let frames = 0;
  let visible = true;
  let alive = true;
  let placed = false;
  let renderedOnce = false;
  let hovering = false;
  let press: Press | null = null;
  let activePointerId: number | null = null;
  const reducedMotion =
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  const frameView = () => {
    const aspect = view.width / view.height;
    let viewHeight = layout.height / clamp(opts.size, 0.15, 0.9);
    const minimumWidth = layout.width / 0.72;
    if (viewHeight * aspect < minimumWidth) viewHeight = minimumWidth / aspect;
    const viewWidth = viewHeight * aspect;
    camera.aspect = aspect;
    camera.position.set(0, 0, viewHeight / 2 / Math.tan((FOV * Math.PI) / 360));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    foilUniforms.foilKey.value
      .set(-2.5, 4, 6)
      .normalize()
      .transformDirection(camera.matrixWorldInverse);
    foilUniforms.foilFill.value
      .set(3, -1, 4)
      .normalize()
      .transformDirection(camera.matrixWorldInverse);
    foilUniforms.foilTop.value
      .set(0.5, 4.5, 8)
      .normalize()
      .transformDirection(camera.matrixWorldInverse);
    const anchorNum =
      typeof opts.anchor === "number" ? opts.anchor : ANCHORS[opts.anchor];
    const anchorX = (anchorNum - 0.5) * viewWidth;
    const anchorY = viewHeight / 2 + 0.2;
    const cardTop =
      viewHeight / 2 -
      viewHeight * mix(0.12, 0.42, clamp(opts.strapLength, 0, 1));
    const hangTop = cardTop + (layout.hangY - layout.height / 2);
    configureSimulation(sim, layout, anchorY - hangTop);
    nextAnchorVec.set(anchorX, anchorY, 0);
    if (!placed) {
      sim.anchor.copy(nextAnchorVec);
      sim.nodes[0].copy(nextAnchorVec);
      sim.previous[0].copy(nextAnchorVec);
      placeHanging(sim, layout, opts.intro);
      placed = true;
    } else {
      shiftSimulationAnchor(sim, nextAnchorVec);
    }
  };

  const updateBand = () => {
    const hang = sim.nodes[JOINTS];
    const reach = EYELET_RADIUS + CLAMP_BODY + 0.05;
    let guide = JOINTS - 1;
    while (guide > 0 && sim.nodes[guide].distanceTo(hang) < reach * 1.1)
      guide--;
    const axis = work.up.subVectors(sim.nodes[guide], hang);
    if (axis.lengthSq() < 1e-8)
      axis.set(0, 1, 0).applyQuaternion(sim.body.quaternion);
    axis.normalize();
    mouth.copy(hang).addScaledVector(axis, reach);
    tuck.copy(hang).addScaledVector(axis, EYELET_RADIUS + CLAMP_BODY * 0.35);
    controls.length = 0;
    for (let i = 0; i <= guide; i++) controls.push(sim.nodes[i]);
    controls.push(mouth, tuck);
    curve.updateArcLengths();
    for (let i = 0; i < SAMPLES; i++)
      curve.getPointAt(i / (SAMPLES - 1), points[i]);
    const length = curve.getLength();
    const held = 1 - mouth.distanceTo(tuck) / Math.max(length, 0.001);
    const position = bandGeometry.getAttribute("position");
    const normal = bandGeometry.getAttribute("normal");
    const uv = bandGeometry.getAttribute("uv");
    const columns = BAND_COLUMNS.length;
    const restLength = sim.rest * JOINTS;
    const repeats = restLength / (strapScale * tileRatio);
    const width =
      strapScale /
      Math.pow(Math.max(1, length / Math.max(restLength, 0.001)), 0.35);
    const { tangent, toCamera, across, facing } = work;
    for (let i = 0; i < SAMPLES; i++) {
      tangent.subVectors(
        points[Math.min(SAMPLES - 1, i + 1)],
        points[Math.max(0, i - 1)]
      );
      if (tangent.lengthSq() < 1e-12) tangent.set(0, -1, 0);
      tangent.normalize();
      toCamera.subVectors(camera.position, points[i]).normalize();
      const side = sides[i].crossVectors(toCamera, tangent);
      if (side.lengthSq() < 1e-10)
        side.copy(i > 0 ? sides[i - 1] : fallbackAxis);
      side.normalize();
      if (i > 0 && side.dot(sides[i - 1]) < 0) side.negate();
      const angle =
        -sim.twist * Math.pow(Math.min(1, i / (SAMPLES - 1) / held), 1.3);
      facing.crossVectors(tangent, side);
      across
        .copy(side)
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(facing, Math.sin(angle));
      facing.crossVectors(tangent, across);
      const p = points[i];
      const v = (1 - i / (SAMPLES - 1)) * repeats;
      for (let c = 0; c < columns; c++) {
        const k = i * columns + c;
        const offset = (BAND_COLUMNS[c] - 0.5) * width;
        const [bendCos, bendSin] = bends[c];
        position.setXYZ(
          k,
          p.x + across.x * offset,
          p.y + across.y * offset,
          p.z + across.z * offset
        );
        normal.setXYZ(
          k,
          facing.x * bendCos + across.x * bendSin,
          facing.y * bendCos + across.y * bendSin,
          facing.z * bendCos + across.z * bendSin
        );
        uv.setXY(k, BAND_COLUMNS[c], v);
      }
    }
    work.end.copy(across);
    position.needsUpdate = true;
    normal.needsUpdate = true;
    uv.needsUpdate = true;

    across
      .copy(work.end)
      .addScaledVector(axis, -work.end.dot(axis))
      .normalize();
    facing.crossVectors(across, axis).normalize();
    work.basis.makeBasis(across, axis, facing);
    clampGroup.quaternion.setFromRotationMatrix(work.basis);
    clampGroup.position.copy(hang);
  };

  const render = () => {
    cardGroup.position.copy(sim.body.position);
    cardGroup.quaternion.copy(sim.body.quaternion);
    updateBand();
    renderer.render(scene, camera);
    frames++;
    if (!renderedOnce) {
      renderedOnce = true;
      opts.onFirstRender?.();
    }
  };

  const physics = createPhysics(opts.breeze, reducedMotion);

  const tick = (now: number) => {
    raf = 0;
    if (!alive) return;
    const dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000));
    last = now;
    time += dt;
    stepSimulation(sim, dt, physics, time);
    const body = sim.body;
    if (
      !Number.isFinite(
        body.position.x + body.position.y + body.position.z + body.quaternion.w
      )
    ) {
      sim.grab = null;
      activePointerId = null;
      placeHanging(sim, layout, false);
    }
    render();
    const resting = sim.calm > 1.2 && !sim.grab && physics.breeze === 0;
    if (visible && !resting) raf = requestAnimationFrame(tick);
  };

  const start = () => {
    if (raf || !visible || !alive) return;
    sim.calm = 0;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const raycaster = new Raycaster();
  const pointer = new Vector2();

  const toPointer = (event: Point) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointer, camera);
    return true;
  };

  const pickCard = () => {
    cardGroup.updateMatrixWorld();
    const hits = raycaster.intersectObjects(
      [bodyMesh, frontMesh, backMesh],
      false
    );
    return hits[0] || null;
  };

  const setCursor = (value: string) => {
    if (document.body.style.cursor !== value)
      document.body.style.cursor = value;
  };

  const reachable = (event: Event) => {
    if (!visible || !container.clientWidth) return false;
    const target = event.target as Element | null;
    return !target?.closest?.(
      "dialog, header, .palette-root, button, a, input, textarea, select, [role='button']"
    );
  };

  const releaseGrab = (event?: PointerEvent) => {
    if (!sim.grab) return;
    sim.grab = null;
    activePointerId = null;
    if (
      press &&
      event?.type === "pointerup" &&
      performance.now() - press.time < 450
    ) {
      flipBody(sim, press.point, camera.position);
    }
    press = null;
    if (event && event.pointerType !== "touch" && toPointer(event)) {
      hovering = reachable(event) && !!pickCard();
    } else {
      hovering = false;
    }
    setCursor(hovering ? "grab" : "");
    start();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button > 0 || !reachable(event) || !toPointer(event)) return;
    const hit = pickCard();
    if (!hit) return;
    event.stopPropagation();
    activePointerId = event.pointerId;
    sim.grab = {
      local: hit.point
        .clone()
        .sub(sim.body.position)
        .applyQuaternion(sim.body.quaternion.clone().invert()),
      rotation: sim.body.quaternion.clone(),
      reach: hit.distance,
      from: hit.point.clone(),
      target: hit.point.clone(),
    };
    press = {
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      point: hit.point.clone(),
    };
    setCursor("grabbing");
    event.preventDefault();
    start();
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!toPointer(event)) return;
    if (sim.grab) {
      if (activePointerId !== null && event.pointerId !== activePointerId)
        return;
      if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
        releaseGrab(event);
        return;
      }
      if (
        press &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6
      ) {
        press = null;
      }
      raycaster.ray.at(sim.grab.reach, sim.grab.target);
      start();
      return;
    }
    if (event.pointerType === "touch") return;
    if (!hovering && !visible) return;
    hovering = reachable(event) && !!pickCard();
    setCursor(hovering ? "grab" : "");
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!sim.grab) return;
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
    releaseGrab(event);
  };

  const onWindowBlur = () => {
    if (sim.grab) releaseGrab();
  };

  const onTouchStart = (event: TouchEvent) => {
    if (
      event.touches.length !== 1 ||
      !reachable(event) ||
      !toPointer(event.touches[0])
    )
      return;
    if (pickCard()) event.preventDefault();
  };

  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp, true);
  window.addEventListener("pointercancel", onPointerUp, true);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("touchstart", onTouchStart, {
    passive: false,
    capture: true,
  });

  const resize = () => {
    if (!container.clientWidth || !container.clientHeight) return;
    view.width = Math.max(1, container.clientWidth);
    view.height = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(view.width, view.height, false);
    frameView();
    render();
    start();
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  const intersectionObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible && sim.grab) releaseGrab();
    if (visible) start();
  });
  intersectionObserver.observe(container);
  const onVisibility = () => {
    if (!document.hidden) start();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const getState = (): LanyardDebugState => {
    const rect = canvas.getBoundingClientRect();
    projVec.copy(sim.body.position).project(camera);
    return {
      frames,
      visible,
      grabbed: sim.grab !== null,
      hovering,
      turn: sim.turn,
      twist: sim.twist,
      calm: sim.calm,
      anchor: { x: sim.anchor.x, y: sim.anchor.y, z: sim.anchor.z },
      position: {
        x: sim.body.position.x,
        y: sim.body.position.y,
        z: sim.body.position.z,
      },
      velocity: {
        x: sim.body.velocity.x,
        y: sim.body.velocity.y,
        z: sim.body.velocity.z,
      },
      angularSpeed: sim.body.angular.length(),
      screenPos: {
        x: rect.left + ((projVec.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - projVec.y) / 2) * rect.height,
      },
    };
  };

  (container as LanyardStageElement).__lanyardState = getState;

  resize();

  return {
    update(next) {
      if (next.anchor !== undefined) {
        opts.anchor = next.anchor;
        if (container.clientWidth > 0 && container.clientHeight > 0) {
          frameView();
        }
      }
      if (next.frontCanvas) {
        frontTexture.dispose();
        frontTexture = makeTex(next.frontCanvas);
        frontMaterial.map = frontTexture;
        frontMaterial.needsUpdate = true;
      }
      if (next.backCanvas) {
        backTexture.dispose();
        backTexture = makeTex(next.backCanvas);
        backMaterial.map = backTexture;
        backMaterial.needsUpdate = true;
      }
      if (next.strapCanvas || next.strapColor) {
        if (next.strapCanvas) opts.strapCanvas = next.strapCanvas;
        if (next.strapColor) opts.strapColor = next.strapColor;
        tileRatio = paintStrap(
          strapBuf,
          opts.strapCanvas,
          parseColor(opts.strapColor, [0.07, 0.07, 0.07])
        );
        weave.repeat.set(2, 2 * tileRatio);
        strapTexture.needsUpdate = true;
      }
      start();
    },
    getState,
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      delete (container as LanyardStageElement).__lanyardState;
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
      window.removeEventListener("blur", onWindowBlur);
      setCursor("");
      window.removeEventListener("touchstart", onTouchStart, true);
      [bodyMesh, frontMesh, backMesh, ring, clampMesh, eyelet, band].forEach(
        mesh => mesh.geometry?.dispose()
      );
      [
        frontMaterial,
        backMaterial,
        edgeMaterial,
        metalMaterial,
        bandMaterial,
      ].forEach(material => material.dispose());
      [frontTexture, backTexture, strapTexture, grain, weave].forEach(texture =>
        texture.dispose()
      );
      environment.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
