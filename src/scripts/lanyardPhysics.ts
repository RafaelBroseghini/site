import { Quaternion, Vector3 } from "three";

export type Orientation = "portrait" | "landscape";

export interface CardLayout {
  width: number;
  height: number;
  radius: number;
  slot: { width: number; height: number; y: number };
  ringY: number;
  hangY: number;
}

export interface Body {
  position: Vector3;
  previous: Vector3;
  velocity: Vector3;
  quaternion: Quaternion;
  previousQuaternion: Quaternion;
  angular: Vector3;
  mass: number;
  inverseInertia: Vector3;
  hang: Vector3;
}

export interface Grab {
  local: Vector3;
  rotation: Quaternion;
  reach: number;
  from: Vector3;
  target: Vector3;
}

export interface Simulation {
  nodes: Vector3[];
  previous: Vector3[];
  velocities: Vector3[];
  lengths: Float64Array;
  impulses: Float64Array;
  rest: number;
  anchor: Vector3;
  body: Body;
  grab: Grab | null;
  turn: number;
  twist: number;
  twistRaw: number;
  calm: number;
}

export interface Physics {
  gravity: number;
  hold: number;
  stiffness: number;
  spring: number;
  bandDamping: number;
  linearDrag: number;
  angularDrag: number;
  air: number;
  broadside: number;
  spinAir: number;
  nodeDrag: number;
  nodeAir: number;
  twist: number;
  twistDamping: number;
  grip: number;
  gripDamping: number;
  breeze: number;
}

export const CARD_SIZES: Record<Orientation, [number, number]> = {
  portrait: [1.6, 2.25],
  landscape: [2.25, 1.6],
};
export const THICKNESS = 0.018;
export const BEVEL = 0.007;
export const JOINTS = 4;
export const NODE_WEIGHT = 1 / 0.05;
export const MAX_STEP = 1 / 960;
export const ITERATIONS = 2;
export const SAMPLES = 72;
export const RING_RADIUS = 0.095;
export const FLIP_SPIN = 9;
export const INTRO_SWING = 0.16;
export const INTRO_TWIST = 0.35;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const cardLayout = (
  orientation: Orientation,
  cornerRadius: number
): CardLayout => {
  const [width, height] = CARD_SIZES[orientation];
  const radius = mix(
    0.03,
    Math.min(width, height) * 0.2,
    clamp(cornerRadius, 0, 1)
  );
  const slot = { width: 0.34, height: 0.07, y: height / 2 - 0.13 };
  const ringY = height / 2 - 0.055;
  return { width, height, radius, slot, ringY, hangY: ringY + RING_RADIUS };
};

export const createPhysics = (
  breeze = 0.5,
  reducedMotion = false
): Physics => ({
  gravity: 40,
  hold: 40 * mix(2.2, 5.5, 0.5),
  stiffness: 40 * 10 * JOINTS,
  spring: 40 * mix(0.1, 0.4, 0.5) * JOINTS,
  bandDamping: 40 * mix(0.3, 0.08, 0.5) * JOINTS,
  linearDrag: 0.25 * Math.pow(16, 0.5),
  angularDrag: 0.5 * Math.pow(12, 0.5),
  air: 0.15,
  broadside: 0.5,
  spinAir: 0.03,
  nodeDrag: 2,
  nodeAir: 0.2,
  twist: 30,
  twistDamping: 3,
  grip: 40,
  gripDamping: 6,
  breeze: reducedMotion ? 0 : clamp(breeze, 0, 1),
});

export const createSimulation = (): Simulation => {
  const vectors = () => Array.from({ length: JOINTS + 1 }, () => new Vector3());
  return {
    nodes: vectors(),
    previous: vectors(),
    velocities: vectors(),
    lengths: new Float64Array(JOINTS),
    impulses: new Float64Array(JOINTS),
    rest: 1,
    anchor: new Vector3(),
    body: {
      position: new Vector3(),
      previous: new Vector3(),
      velocity: new Vector3(),
      quaternion: new Quaternion(),
      previousQuaternion: new Quaternion(),
      angular: new Vector3(),
      mass: 1,
      inverseInertia: new Vector3(1, 1, 1),
      hang: new Vector3(),
    },
    grab: null,
    turn: 0,
    twist: 0,
    twistRaw: 0,
    calm: 0,
  };
};

const scratch = {
  a: new Vector3(),
  b: new Vector3(),
  c: new Vector3(),
  d: new Vector3(),
  e: new Vector3(),
  f: new Vector3(),
  g: new Vector3(),
  pin: new Vector3(),
  q: new Quaternion(),
  r: new Quaternion(),
};

const applyInverseInertia = (body: Body, vector: Vector3, out: Vector3) => {
  scratch.r.copy(body.quaternion).invert();
  out.copy(vector).applyQuaternion(scratch.r);
  out.set(
    out.x * body.inverseInertia.x,
    out.y * body.inverseInertia.y,
    out.z * body.inverseInertia.z
  );
  return out.applyQuaternion(body.quaternion);
};

const rotateBody = (q: Quaternion, w: Vector3) => {
  const { x: qx, y: qy, z: qz, w: qw } = q;
  q.x += 0.5 * (w.x * qw + w.y * qz - w.z * qy);
  q.y += 0.5 * (w.y * qw + w.z * qx - w.x * qz);
  q.z += 0.5 * (w.z * qw + w.x * qy - w.y * qx);
  q.w += 0.5 * (-w.x * qx - w.y * qy - w.z * qz);
  q.normalize();
};

const bodyWeight = (body: Body, r: Vector3, normal: Vector3) => {
  const rn = scratch.c.crossVectors(r, normal);
  return 1 / body.mass + rn.dot(applyInverseInertia(body, rn, scratch.d));
};

const pushBody = (body: Body, r: Vector3, impulse: Vector3) => {
  body.position.addScaledVector(impulse, 1 / body.mass);
  rotateBody(
    body.quaternion,
    applyInverseInertia(body, scratch.e.crossVectors(r, impulse), scratch.f)
  );
};

const solveSegment = (
  sim: Simulation,
  i: number,
  h: number,
  physics: Physics
) => {
  const { nodes, body } = sim;
  const a = nodes[i];
  const wa = i === 0 ? 0 : NODE_WEIGHT;
  const last = i === JOINTS - 1;
  const r = scratch.g;
  let b = nodes[i + 1];
  if (last) {
    r.copy(body.hang).applyQuaternion(body.quaternion);
    b = scratch.b.copy(body.position).add(r);
  }
  const delta = scratch.a.subVectors(b, a);
  const length = delta.length();
  const stretch = length - sim.rest;
  if (stretch <= 0 || length < 1e-9) return;
  const normal = delta.divideScalar(length);
  const wb = last ? bodyWeight(body, r, normal) : NODE_WEIGHT;
  const rate = (length - sim.lengths[i]) / h;
  const tension =
    physics.hold * Math.tanh((physics.stiffness * stretch) / physics.hold) +
    physics.spring * stretch +
    physics.bandDamping * Math.max(0, rate);
  const room = tension * h * h - sim.impulses[i];
  if (room <= 0) return;
  const lambda = Math.min(stretch / (wa + wb), room);
  sim.impulses[i] += lambda;
  if (wa) a.addScaledVector(normal, lambda * wa);
  if (last) pushBody(body, r, normal.multiplyScalar(-lambda));
  else b.addScaledVector(normal, -lambda * wb);
};

const solvePin = (body: Body, grab: Grab, target: Vector3) => {
  const r = scratch.g.copy(grab.local).applyQuaternion(body.quaternion);
  const delta = scratch.a.copy(target).sub(body.position).sub(r);
  const distance = delta.length();
  if (distance < 1e-9) return;
  const normal = delta.divideScalar(distance);
  const lambda = distance / bodyWeight(body, r, normal);
  pushBody(body, r, normal.multiplyScalar(lambda));
};

export const placeHanging = (
  sim: Simulation,
  layout: CardLayout,
  intro: boolean
) => {
  const { nodes, previous, velocities, body, anchor } = sim;
  const swing = intro ? INTRO_SWING : 0;
  nodes[0].copy(anchor);
  if (intro) {
    // Start tucked at the top edge so the lanyard drops cleanly into view
    // under gravity once loaded, then catches and swings naturally.
    const dropStartY = anchor.y + layout.height * 0.85;
    const swayX = sim.rest * JOINTS * Math.sin(swing);
    for (let i = 1; i <= JOINTS; i++) {
      const t = i / JOINTS;
      nodes[i].set(
        anchor.x + swayX * t,
        mix(anchor.y, dropStartY, t),
        anchor.z
      );
    }
  } else {
    for (let i = 1; i <= JOINTS; i++) {
      nodes[i].copy(nodes[i - 1]);
      nodes[i].y -= sim.rest;
    }
  }
  body.quaternion.identity();
  if (intro) {
    body.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), swing);
    body.quaternion.multiply(
      scratch.q.setFromAxisAngle(new Vector3(0, 1, 0), INTRO_TWIST)
    );
  }
  body.hang.set(0, layout.hangY, 0);
  const offset = scratch.a.copy(body.hang).applyQuaternion(body.quaternion);
  body.position.copy(nodes[JOINTS]).sub(offset);
  body.previous.copy(body.position);
  body.previousQuaternion.copy(body.quaternion);
  body.velocity.set(0, 0, 0);
  body.angular.set(0, 0, 0);
  for (let i = 0; i <= JOINTS; i++) {
    previous[i].copy(nodes[i]);
    velocities[i].set(0, 0, 0);
  }
  sim.lengths.fill(sim.rest);
  sim.turn = 0;
  sim.twist = intro ? INTRO_TWIST : 0;
  sim.twistRaw = sim.twist;
  sim.calm = 0;
};

export const configureSimulation = (
  sim: Simulation,
  layout: CardLayout,
  length: number
) => {
  sim.rest = length / JOINTS;
  const { width, height } = layout;
  const body = sim.body;
  const t = THICKNESS + BEVEL * 2;
  body.mass = 1;
  body.inverseInertia.set(
    12 / (height * height + t * t),
    12 / (width * width + t * t),
    12 / (width * width + height * height)
  );
  body.hang.set(0, layout.hangY, 0);
};

export const shiftSimulationAnchor = (sim: Simulation, nextAnchor: Vector3) => {
  const dx = nextAnchor.x - sim.anchor.x;
  const dy = nextAnchor.y - sim.anchor.y;
  const dz = nextAnchor.z - sim.anchor.z;
  sim.anchor.copy(nextAnchor);
  sim.nodes[0].copy(nextAnchor);
  sim.previous[0].copy(nextAnchor);
  if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-6) return;
  for (let i = 1; i <= JOINTS; i++) {
    sim.nodes[i].x += dx;
    sim.nodes[i].y += dy;
    sim.nodes[i].z += dz;
    sim.previous[i].x += dx;
    sim.previous[i].y += dy;
    sim.previous[i].z += dz;
  }
  sim.body.position.x += dx;
  sim.body.position.y += dy;
  sim.body.position.z += dz;
  sim.body.previous.x += dx;
  sim.body.previous.y += dy;
  sim.body.previous.z += dz;
  if (sim.grab) {
    sim.grab.from.x += dx;
    sim.grab.from.y += dy;
    sim.grab.from.z += dz;
    sim.grab.target.x += dx;
    sim.grab.target.y += dy;
    sim.grab.target.z += dz;
  }
};

export const flipBody = (
  sim: Simulation,
  point: Vector3,
  cameraPosition: Vector3
) => {
  const body = sim.body;
  const up = scratch.a.set(0, 1, 0).applyQuaternion(body.quaternion);
  let direction = sim.turn > 0 ? -1 : 1;
  if (sim.turn === 0) {
    const away = scratch.c.subVectors(point, cameraPosition).normalize();
    direction =
      scratch.b.subVectors(point, body.position).cross(away).dot(up) < 0
        ? -1
        : 1;
  }
  sim.turn = sim.turn === 0 ? Math.PI * direction : 0;
  body.angular.addScaledVector(up, FLIP_SPIN * direction);
};

export const stepSimulation = (
  sim: Simulation,
  dt: number,
  physics: Physics,
  time: number
) => {
  const steps = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6));
  const h = dt / steps;
  const { nodes, previous, velocities, body } = sim;
  const windX =
    physics.breeze *
    (Math.sin(time * 0.53) * 0.7 + Math.sin(time * 1.31 + 1.7) * 0.3) *
    3;
  const windZ = physics.breeze * Math.sin(time * 0.37 + 0.6) * 2;
  const grab = sim.grab;
  const pin = scratch.pin;
  const nodeDrag = Math.exp(-physics.nodeDrag * h);
  const linearDrag = Math.exp(-physics.linearDrag * h);
  const angularDrag = Math.exp(-physics.angularDrag * h);

  for (let s = 0; s < steps; s++) {
    for (let i = 1; i < JOINTS; i++) {
      const v = velocities[i];
      v.y -= physics.gravity * h;
      v.x += windX * h;
      v.z += windZ * h;
      previous[i].copy(nodes[i]);
      nodes[i].addScaledVector(v, h);
    }

    body.previous.copy(body.position);
    body.previousQuaternion.copy(body.quaternion);
    const q = body.quaternion;
    if (grab) {
      const turn = scratch.q
        .copy(grab.rotation)
        .multiply(scratch.r.copy(q).invert());
      if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      const torque = scratch.a
        .set(turn.x, turn.y, turn.z)
        .multiplyScalar(2 * physics.grip);
      torque.addScaledVector(body.angular, -physics.gripDamping);
      body.angular.addScaledVector(
        applyInverseInertia(body, torque, scratch.b),
        h
      );
    }
    const up = scratch.a.set(0, 1, 0).applyQuaternion(q);
    const front = scratch.b.set(-up.x * up.z, -up.y * up.z, 1 - up.z * up.z);
    if (front.lengthSq() > 1e-3) {
      const facing = scratch.d.set(0, 0, 1).applyQuaternion(q);
      const raw = Math.atan2(
        scratch.e.crossVectors(front, facing).dot(up),
        front.dot(facing)
      );
      let turned = raw - sim.twistRaw;
      if (turned > Math.PI) turned -= Math.PI * 2;
      else if (turned < -Math.PI) turned += Math.PI * 2;
      sim.twist += turned;
      sim.twistRaw = raw;
    }
    if (!grab) {
      const spin = body.angular.dot(up);
      body.angular.addScaledVector(
        up,
        (physics.twist * (sim.turn - sim.twist) - physics.twistDamping * spin) *
          h
      );
    }
    body.velocity.y -= physics.gravity * h;
    body.velocity.x += windX * 0.35 * h;
    body.velocity.z += windZ * 0.35 * h;
    body.position.addScaledVector(body.velocity, h);
    rotateBody(body.quaternion, scratch.f.copy(body.angular).multiplyScalar(h));

    sim.impulses.fill(0);
    if (grab) pin.lerpVectors(grab.from, grab.target, (s + 1) / steps);
    for (let iteration = 0; iteration < ITERATIONS; iteration++) {
      for (let i = 0; i < JOINTS; i++) solveSegment(sim, i, h, physics);
      if (grab) solvePin(body, grab, pin);
    }

    for (let i = 1; i < JOINTS; i++) {
      const v = velocities[i]
        .subVectors(nodes[i], previous[i])
        .divideScalar(h)
        .multiplyScalar(nodeDrag);
      v.multiplyScalar(1 / (1 + physics.nodeAir * v.length() * h));
    }
    body.velocity.subVectors(body.position, body.previous).divideScalar(h);
    const dq = scratch.q
      .copy(body.previousQuaternion)
      .invert()
      .premultiply(body.quaternion);
    body.angular
      .set(dq.x, dq.y, dq.z)
      .multiplyScalar((2 / h) * (dq.w < 0 ? -1 : 1));

    const normal = scratch.a.set(0, 0, 1).applyQuaternion(body.quaternion);
    const across = body.velocity.dot(normal);
    const along = scratch.b
      .copy(body.velocity)
      .addScaledVector(normal, -across);
    along.multiplyScalar(1 / (1 + physics.air * along.length() * h));
    body.velocity
      .copy(along)
      .addScaledVector(
        normal,
        across / (1 + physics.broadside * Math.abs(across) * h)
      )
      .multiplyScalar(linearDrag);
    body.angular.multiplyScalar(
      angularDrag / (1 + physics.spinAir * body.angular.length() * h)
    );
    if (body.velocity.lengthSq() > 3600) body.velocity.setLength(60);
    if (body.angular.lengthSq() > 1600) body.angular.setLength(40);

    nodes[JOINTS].copy(body.hang)
      .applyQuaternion(body.quaternion)
      .add(body.position);
    for (let i = 0; i < JOINTS; i++)
      sim.lengths[i] = nodes[i].distanceTo(nodes[i + 1]);
  }

  if (grab) grab.from.copy(grab.target);

  let energy = body.velocity.lengthSq() + body.angular.lengthSq() * 0.3;
  for (let i = 1; i < JOINTS; i++) energy += velocities[i].lengthSq() * 0.05;
  sim.calm = energy < 2e-4 ? sim.calm + dt : 0;
};
