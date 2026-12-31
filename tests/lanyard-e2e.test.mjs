import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { launchBrowserSession, sleep } from "./browserHarness.mjs";

describe("lanyard browser E2E physics", { concurrency: 1 }, () => {
  let session;
  let cdp;
  let baseUrl;

  before(async () => {
    session = await launchBrowserSession({ width: 1440, height: 900 });
    cdp = session.cdp;
    baseUrl = session.baseUrl;
    await cdp.navigate(`${baseUrl}/`);
    await cdp.waitFor(
      `document.querySelector("[data-hero-lanyard]")?.classList.contains("is-3d-ready") && typeof document.querySelector("[data-lanyard-stage]")?.__lanyardState === "function"`
    );
  });

  after(() => {
    session?.close();
  });

  it("renders pure 3D lanyard with no static fallback and drops in with live physics", async () => {
    const hasStaticFallback = await cdp.eval(
      `!!document.querySelector("[data-badge-static], .hero-badge-static")`
    );
    assert.equal(
      hasStaticFallback,
      false,
      "must not render a static badge fallback before 3D physics"
    );

    const first = await cdp.getLanyardState();
    assert.ok(first, "lanyard state should be available");
    assert.equal(first.visible, true);

    await sleep(650);
    const settled = await cdp.getLanyardState();
    const clip = {
      x: Math.max(0, Math.round(settled.screenPos.x - 130)),
      y: Math.max(0, Math.round(settled.screenPos.y - 180)),
      width: 260,
      height: 360,
      scale: 1,
    };
    const shotA = (
      await cdp.send("Page.captureScreenshot", { format: "png", clip })
    ).data;
    await sleep(500);
    const second = await cdp.getLanyardState();
    const shotB = (
      await cdp.send("Page.captureScreenshot", { format: "png", clip })
    ).data;

    assert.ok(
      second.frames > first.frames + 3,
      `animation loop must keep advancing frames (${first.frames} -> ${second.frames})`
    );
    const moved =
      Math.hypot(
        second.position.x - first.position.x,
        second.position.y - first.position.y
      ) + Math.abs(second.twist - first.twist);
    assert.ok(moved > 0.001, `physics body must move on load, delta=${moved}`);
    assert.notEqual(
      shotA,
      shotB,
      "rendered WebGL canvas pixels should change across frames"
    );
    assert.deepEqual(
      cdp.errors,
      [],
      `unexpected browser errors: ${cdp.errors.join("; ")}`
    );
  });

  it("drags with mouse, releases cleanly on mouseup, and swings back with pendulum physics", async () => {
    await sleep(300);
    const before = await cdp.getLanyardState();
    const { x, y } = before.screenPos;

    // Hover over card -> cursor must become grab
    await cdp.mouseMove(x, y);
    await sleep(80);
    const hoverCursor = await cdp.eval("document.body.style.cursor");
    assert.equal(
      hoverCursor,
      "grab",
      "hovering over 3D badge should set grab cursor"
    );

    // Press & drag 220px left
    await cdp.mouseDown(x, y);
    await sleep(60);
    const downState = await cdp.getLanyardState();
    assert.equal(
      downState.grabbed,
      true,
      "mousedown on badge must engage grab"
    );
    assert.equal(await cdp.eval("document.body.style.cursor"), "grabbing");

    for (let step = 1; step <= 6; step++) {
      await cdp.mouseMove(x - step * 36, y + step * 5, 1);
      await sleep(35);
    }
    await sleep(160);
    const dragged = await cdp.getLanyardState();
    assert.ok(
      dragged.position.x < before.position.x - 0.6,
      `dragging left must pull 3D badge left (${before.position.x} -> ${dragged.position.x})`
    );
    assert.ok(
      dragged.screenPos.x < before.screenPos.x - 80,
      `projected screen X should move left (${before.screenPos.x} -> ${dragged.screenPos.x})`
    );

    // Release mouse -> grab MUST disengage and cursor MUST clear
    await cdp.mouseUp(x - 216, y + 30);
    await sleep(80);
    const released = await cdp.getLanyardState();
    assert.equal(
      released.grabbed,
      false,
      "mouseup MUST release grab (never stay stuck)"
    );
    const postReleaseCursor = await cdp.eval("document.body.style.cursor");
    assert.notEqual(
      postReleaseCursor,
      "grabbing",
      "cursor MUST not stay stuck on grabbing after mouseup"
    );

    // Move pointer far away; badge must NOT follow cursor and MUST swing back right
    await cdp.mouseMove(80, 80);
    await sleep(450);
    const swung = await cdp.getLanyardState();
    assert.equal(swung.grabbed, false);
    assert.ok(
      swung.position.x > dragged.position.x + 0.5,
      `badge must swing back toward anchor after release (${dragged.position.x} -> ${swung.position.x})`
    );
    assert.equal(await cdp.eval("document.body.style.cursor"), "");
  });

  it("flips 180 degrees on quick click and flips back on second click", async () => {
    await sleep(500);
    const before = await cdp.getLanyardState();
    const { x, y } = before.screenPos;

    // Quick click on right half of badge
    await cdp.mouseMove(x + 25, y);
    await sleep(40);
    await cdp.mouseDown(x + 25, y);
    await sleep(40);
    await cdp.mouseUp(x + 25, y);
    await sleep(60);

    const flipped = await cdp.getLanyardState();
    assert.equal(
      flipped.grabbed,
      false,
      "quick click must release grab immediately"
    );
    assert.ok(
      Math.abs(Math.abs(flipped.turn) - Math.PI) < 0.01,
      `quick click must set flip target ±π, got turn=${flipped.turn}`
    );
    assert.ok(
      flipped.angularSpeed > 1,
      `quick click must impart spin, got ${flipped.angularSpeed}`
    );

    await sleep(700);
    const midFlip = await cdp.getLanyardState();
    assert.ok(
      Math.abs(midFlip.twist) > 1.5,
      `badge twist should rotate toward flipped side, got twist=${midFlip.twist}`
    );

    // Second quick click flips back to 0
    await cdp.mouseMove(midFlip.screenPos.x, midFlip.screenPos.y);
    await sleep(40);
    await cdp.mouseDown(midFlip.screenPos.x, midFlip.screenPos.y);
    await sleep(40);
    await cdp.mouseUp(midFlip.screenPos.x, midFlip.screenPos.y);
    await sleep(60);

    const unflipped = await cdp.getLanyardState();
    assert.equal(
      unflipped.turn,
      0,
      "second quick click must flip target back to 0"
    );
  });

  it("preserves anchor and physics across opening/closing platform diagram and theme toggles", async () => {
    const before = await cdp.getLanyardState();

    // Expand platform diagram (hides lanyard) then close it
    await cdp.clickSelector("[data-hero-open]");
    await sleep(300);
    await cdp.clickSelector("[data-hero-close]");
    await sleep(500);

    const afterDiagram = await cdp.getLanyardState();
    assert.ok(
      Math.abs(afterDiagram.anchor.x - before.anchor.x) < 0.1,
      `anchor must not drift after hiding/showing diagram (${before.anchor.x} -> ${afterDiagram.anchor.x})`
    );
    assert.ok(
      afterDiagram.screenPos.x > 1000,
      `badge should remain on right margin on desktop, got screenPos.x=${afterDiagram.screenPos.x}`
    );

    // Verify interactive hover still hits card cleanly
    await cdp.mouseMove(afterDiagram.screenPos.x, afterDiagram.screenPos.y);
    await sleep(80);
    assert.equal(
      await cdp.eval("document.body.style.cursor"),
      "grab",
      "badge must remain interactive after closing diagram"
    );

    // Toggle theme and ensure animation keeps running
    const f0 = (await cdp.getLanyardState()).frames;
    await cdp.eval(`document.querySelector("#theme-btn")?.click()`);
    await sleep(500);
    const f1 = (await cdp.getLanyardState()).frames;
    assert.ok(
      f1 > f0 + 3,
      `physics loop must keep running after theme switch (${f0} -> ${f1})`
    );
  });

  it("stays interactive on narrow viewport (< 1200px) and after ClientRouter navigation", async () => {
    // Switch to narrow/mobile-layout viewport (< 1200px)
    await cdp.setViewport(900, 900, false);
    await sleep(500);
    const mobile = await cdp.getLanyardState();
    assert.ok(
      Math.abs(mobile.screenPos.x - 450) < 120,
      `mobile badge should center horizontally near 450px, got ${mobile.screenPos.x}`
    );
    await cdp.mouseMove(mobile.screenPos.x, mobile.screenPos.y);
    await sleep(80);
    assert.equal(
      await cdp.eval("document.body.style.cursor"),
      "grab",
      "badge must be grabbable in mobile layout"
    );

    // Restore desktop viewport and navigate / -> /posts/ -> /
    await cdp.setViewport(1440, 900, false);
    await sleep(300);

    await cdp.eval(
      `document.querySelector('header a[href*="posts"]')?.click()`
    );
    await cdp.waitFor(`location.pathname.includes("/posts")`);
    await sleep(300);
    await cdp.eval(`document.querySelector("header a.site-mark")?.click()`);
    await cdp.waitFor(
      `location.pathname === "/" && document.querySelector("[data-hero-lanyard]")?.classList.contains("is-3d-ready") && typeof document.querySelector("[data-lanyard-stage]")?.__lanyardState === "function"`
    );
    await sleep(400);

    const remounted = await cdp.getLanyardState();
    const f0 = remounted.frames;
    await sleep(600);
    const settled = await cdp.getLanyardState();
    const f1 = settled.frames;
    assert.ok(
      f1 > f0 + 1,
      `remounted lanyard must keep animating (${f0} -> ${f1})`
    );
    await cdp.mouseMove(settled.screenPos.x, settled.screenPos.y);
    await sleep(80);
    assert.equal(
      await cdp.eval("document.body.style.cursor"),
      "grab",
      "remounted lanyard must respond to hover/drag after navigation"
    );
    assert.deepEqual(
      cdp.errors,
      [],
      `unexpected browser errors: ${cdp.errors.join("; ")}`
    );
  });
});
