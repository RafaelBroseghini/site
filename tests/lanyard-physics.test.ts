import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Vector3 } from "three";
import {
  FLIP_SPIN,
  INTRO_SWING,
  INTRO_TWIST,
  JOINTS,
  MAX_STEP,
  SAMPLES,
  cardLayout,
  configureSimulation,
  createPhysics,
  createSimulation,
  flipBody,
  placeHanging,
  shiftSimulationAnchor,
  stepSimulation,
} from "../src/scripts/lanyardPhysics.ts";

function setupSim(opts?: {
  intro?: boolean;
  breeze?: number;
  anchorX?: number;
}) {
  const layout = cardLayout("portrait", 0.3);
  const sim = createSimulation();
  const physics = createPhysics(opts?.breeze ?? 0.5, false);
  sim.anchor.set(opts?.anchorX ?? 2.2, 2.45, 0);
  configureSimulation(sim, layout, 1.45);
  placeHanging(sim, layout, opts?.intro ?? true);
  return { layout, sim, physics };
}

function advance(
  sim: ReturnType<typeof createSimulation>,
  physics: ReturnType<typeof createPhysics>,
  seconds: number,
  dt = 1 / 60,
  startTime = 0
) {
  const frames = Math.round(seconds / dt);
  let t = startTime;
  for (let i = 0; i < frames; i++) {
    t += dt;
    stepSimulation(sim, dt, physics, t);
  }
  return t;
}

describe("lanyard physics invariants", () => {
  it("preserves high-fidelity solver parameters", () => {
    assert.ok(
      MAX_STEP <= 1 / 960,
      `MAX_STEP must be <= 1/960, got ${MAX_STEP}`
    );
    assert.ok(SAMPLES >= 64, `SAMPLES must be >= 64, got ${SAMPLES}`);
    assert.ok(JOINTS >= 4, `JOINTS must be >= 4, got ${JOINTS}`);
    assert.ok(INTRO_SWING > 0.05, "INTRO_SWING must displace badge on mount");
    assert.ok(INTRO_TWIST > 0.1, "INTRO_TWIST must twist badge on mount");
    assert.ok(FLIP_SPIN >= 6, "FLIP_SPIN must give crisp flip impulse");

    const active = createPhysics(0.5, false);
    assert.ok(active.gravity > 0);
    assert.ok(active.breeze > 0);

    const reduced = createPhysics(0.5, true);
    assert.equal(reduced.breeze, 0);
  });

  it("drops from the top on intro and catches cleanly with pendulum swing", () => {
    const { sim: restSim } = setupSim({ intro: false, breeze: 0 });
    const restY = restSim.body.position.y;

    const { sim, physics } = setupSim({ intro: true, breeze: 0 });
    const startY = sim.body.position.y;
    const startDx = sim.body.position.x - sim.anchor.x;
    assert.ok(
      startY > restY + 1.5,
      `intro should start tucked above rest (startY=${startY}, restY=${restY})`
    );
    assert.ok(
      startDx > 0.15,
      `expected initial positive swing displacement, got ${startDx}`
    );
    assert.ok(sim.twist > 0.2, `expected initial twist, got ${sim.twist}`);

    let minVy = 0;
    let minDx = startDx;
    let maxSpeed = 0;
    let minTwist = sim.twist;
    for (let i = 0; i < 180; i++) {
      stepSimulation(sim, 1 / 60, physics, (i + 1) / 60);
      minVy = Math.min(minVy, sim.body.velocity.y);
      minDx = Math.min(minDx, sim.body.position.x - sim.anchor.x);
      maxSpeed = Math.max(maxSpeed, sim.body.velocity.length());
      minTwist = Math.min(minTwist, sim.twist);
    }

    assert.ok(
      minVy < -2,
      `lanyard should fall downward under gravity during drop, got minVy=${minVy}`
    );
    assert.ok(
      Math.abs(sim.body.position.y - restY) < 0.45,
      `after drop and catch, badge should settle near restY=${restY}, got ${sim.body.position.y}`
    );
    assert.ok(
      maxSpeed > 0.5,
      `badge should build real swing velocity, got ${maxSpeed}`
    );
    assert.ok(
      minDx < 0,
      `pendulum should swing past center to negative side, got minDx=${minDx}`
    );
    assert.ok(
      minTwist < 0.05,
      `restoring torque should unwind initial twist, got minTwist=${minTwist}`
    );
  });

  it("suspends badge stably under gravity without falling or exploding", () => {
    const { sim, physics } = setupSim({ intro: false, breeze: 0 });
    const expectedHangDist = sim.rest * JOINTS;

    advance(sim, physics, 3.0);

    const hangPoint = sim.body.hang
      .clone()
      .applyQuaternion(sim.body.quaternion)
      .add(sim.body.position);
    const dist = hangPoint.distanceTo(sim.anchor);

    assert.ok(Number.isFinite(dist), "hang distance must stay finite");
    assert.ok(
      dist > expectedHangDist * 0.85 && dist < expectedHangDist * 1.35,
      `strap distance ${dist} drifted outside expected range around ${expectedHangDist}`
    );
    assert.ok(
      Math.abs(sim.body.position.x - sim.anchor.x) < 0.05,
      "unperturbed badge should hang vertically below anchor"
    );
    assert.ok(
      Math.abs(sim.body.quaternion.length() - 1) < 1e-4,
      "body quaternion must stay unit length"
    );
  });

  it("keeps gentle ambient motion alive when breeze is enabled", () => {
    const { sim, physics } = setupSim({ intro: false, breeze: 0.5 });
    let t = advance(sim, physics, 1.0);
    const xs: number[] = [];
    for (let i = 0; i < 120; i++) {
      t += 1 / 60;
      stepSimulation(sim, 1 / 60, physics, t);
      xs.push(sim.body.position.x);
    }
    const span = Math.max(...xs) - Math.min(...xs);
    assert.ok(
      span > 0.005,
      `ambient breeze should keep subtle motion alive, got span=${span}`
    );
    assert.ok(
      span < 1.5,
      `ambient breeze motion should stay gentle, got span=${span}`
    );
  });

  it("follows grab target during drag and swings back under gravity on release", () => {
    const { sim, physics } = setupSim({ intro: false, breeze: 0 });
    let t = advance(sim, physics, 0.5);
    const restX = sim.body.position.x;

    // Grab near card center and drag 2.2 units to the left
    const grabPoint = sim.body.position.clone();
    sim.grab = {
      local: new Vector3(0, 0, 0),
      rotation: sim.body.quaternion.clone(),
      reach: 8,
      from: grabPoint.clone(),
      target: grabPoint.clone().add(new Vector3(-2.2, 0.4, 0)),
    };

    t = advance(sim, physics, 0.35, 1 / 60, t);
    const draggedX = sim.body.position.x;
    assert.ok(
      draggedX < restX - 1.2,
      `grabbing should pull badge left: rest=${restX}, dragged=${draggedX}`
    );

    // Release grab and verify pendulum return motion
    sim.grab = null;
    let peakRightVelocity = 0;
    let maxReturnedX = draggedX;
    for (let i = 0; i < 90; i++) {
      t += 1 / 60;
      stepSimulation(sim, 1 / 60, physics, t);
      peakRightVelocity = Math.max(peakRightVelocity, sim.body.velocity.x);
      maxReturnedX = Math.max(maxReturnedX, sim.body.position.x);
    }

    assert.ok(
      peakRightVelocity > 1.5,
      `releasing pulled badge should accelerate back right, got peakVx=${peakRightVelocity}`
    );
    assert.ok(
      maxReturnedX > restX - 0.1,
      `released badge should swing back to/past anchor: rest=${restX}, maxX=${maxReturnedX}`
    );
  });

  it("flips 180 degrees on flipBody and flips back to 0 on second call", () => {
    const { sim, physics } = setupSim({ intro: false, breeze: 0 });
    const cameraPos = new Vector3(0, 0, 10);
    let t = advance(sim, physics, 0.4);

    // Click right side of card
    const hitPoint = sim.body.position.clone().add(new Vector3(0.4, 0, 0.02));
    flipBody(sim, hitPoint, cameraPos);

    assert.ok(
      Math.abs(Math.abs(sim.turn) - Math.PI) < 1e-6,
      `first flip should target ±π, got ${sim.turn}`
    );
    assert.ok(
      sim.body.angular.length() >= FLIP_SPIN * 0.9,
      "flip should impart spin angular velocity"
    );

    t = advance(sim, physics, 1.5, 1 / 60, t);
    assert.ok(
      Math.abs(sim.twist - sim.turn) < 0.35,
      `badge should rotate near target turn=${sim.turn}, got twist=${sim.twist}`
    );

    // Second click flips back to front (turn = 0)
    flipBody(sim, hitPoint, cameraPos);
    assert.equal(sim.turn, 0, "second flip should target 0");

    advance(sim, physics, 1.8, 1 / 60, t);
    assert.ok(
      Math.abs(sim.twist) < 0.35,
      `second flip should settle near 0, got twist=${sim.twist}`
    );
  });

  it("shifts anchor smoothly on resize without stretching strap or zeroing velocity", () => {
    const { sim, physics } = setupSim({ intro: true, breeze: 0 });
    advance(sim, physics, 0.15);

    const beforeOffsetX = sim.body.position.x - sim.anchor.x;
    const beforeVelX = sim.body.velocity.x;
    const beforeSpan = sim.nodes[JOINTS].distanceTo(sim.anchor);

    shiftSimulationAnchor(sim, new Vector3(0, sim.anchor.y, 0));

    const afterOffsetX = sim.body.position.x - sim.anchor.x;
    const afterSpan = sim.nodes[JOINTS].distanceTo(sim.anchor);

    assert.ok(Math.abs(afterOffsetX - beforeOffsetX) < 1e-6);
    assert.ok(Math.abs(afterSpan - beforeSpan) < 1e-6);
    assert.equal(sim.body.velocity.x, beforeVelX);
  });

  it("remains finite and unit-normalized under extreme dt and violent drags", () => {
    const { sim, physics } = setupSim({ intro: true, breeze: 1 });
    sim.grab = {
      local: new Vector3(0.6, -0.8, 0),
      rotation: sim.body.quaternion.clone(),
      reach: 8,
      from: sim.body.position.clone(),
      target: sim.body.position.clone().add(new Vector3(-12, 8, 4)),
    };

    let t = advance(sim, physics, 0.5, 1 / 30);
    sim.grab.target.set(14, -9, -3);
    t = advance(sim, physics, 0.5, 1 / 30, t);
    sim.grab = null;
    advance(sim, physics, 2.0, 1 / 30, t);

    assert.ok(Number.isFinite(sim.body.position.length()));
    assert.ok(Number.isFinite(sim.body.velocity.length()));
    assert.ok(Number.isFinite(sim.body.angular.length()));
    assert.ok(Math.abs(sim.body.quaternion.length() - 1) < 1e-3);
    for (const node of sim.nodes) {
      assert.ok(Number.isFinite(node.x + node.y + node.z));
    }
  });
});
