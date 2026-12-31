import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { launchBrowserSession, sleep } from "./browserHarness.mjs";

async function waitForPlatformRendered(cdp) {
  return cdp.waitFor(
    `(() => {
      const body = document.querySelector("[data-hero-body]");
      if (!body || body.hidden) return null;
      const pipe = body.querySelector(".pipe");
      const nodes = body.querySelectorAll(".pipe-node").length;
      const rect = pipe?.getBoundingClientRect();
      if (!pipe || nodes < 20 || !rect || rect.height < 250) return null;
      return {
        nodes,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        hasPolicy: !!body.querySelector(".pipe-node.is-policy"),
        text: body.innerText,
      };
    })()`,
    10000
  );
}

describe("platform architecture browser E2E", { concurrency: 1 }, () => {
  let session;
  let cdp;
  let baseUrl;

  before(async () => {
    session = await launchBrowserSession({ width: 1440, height: 900 });
    cdp = session.cdp;
    baseUrl = session.baseUrl;
  });

  after(() => {
    session?.close();
  });

  it("opens and renders the platform immediately even on an early click right after load", async () => {
    await cdp.navigate(`${baseUrl}/`);
    // Click as soon as the open button exists in the DOM (no waiting for deferred scripts)
    await cdp.waitFor(`!!document.querySelector("[data-hero-open]")`);
    await cdp.clickSelector("[data-hero-open]");

    const rendered = await waitForPlatformRendered(cdp);
    assert.ok(
      rendered.nodes >= 25,
      `expected >= 25 diagram nodes, got ${rendered.nodes}`
    );
    assert.equal(
      rendered.hasPolicy,
      true,
      "Policy & Security gate node must render"
    );

    const uiState = await cdp.eval(`(() => ({
      skillsHidden: document.querySelector("[data-hero-skills]")?.hidden,
      openHidden: document.querySelector("[data-hero-open]")?.hidden,
      closeHidden: document.querySelector("[data-hero-close]")?.hidden,
      lanyardDisplay: getComputedStyle(document.querySelector("[data-hero-lanyard]")).display,
      expanded: document.querySelector("[data-hero-grid]")?.classList.contains("is-expanded"),
    }))()`);

    assert.equal(
      uiState.skillsHidden,
      true,
      "skills row must collapse when platform opens"
    );
    assert.equal(uiState.openHidden, true, "open button must hide when open");
    assert.equal(
      uiState.closeHidden,
      false,
      "close button must show when open"
    );
    assert.equal(
      uiState.lanyardDisplay,
      "none",
      "lanyard must hide when platform is expanded"
    );
    assert.equal(uiState.expanded, true);

    // Platform-agnostic & UI copy guardrails
    assert.doesNotMatch(rendered.text, /\bAzure\b/i);
    assert.doesNotMatch(rendered.text, /GitHub Actions/i);
    assert.doesNotMatch(rendered.text, /Reference stack/i);
    assert.match(rendered.text, /Policy & Security/);
    assert.deepEqual(
      cdp.errors,
      [],
      `unexpected browser errors: ${cdp.errors.join("; ")}`
    );
  });

  it("closes cleanly and reopens on subsequent clicks", async () => {
    await cdp.clickSelector("[data-hero-close]");
    await sleep(150);

    const closedState = await cdp.eval(`(() => ({
      bodyHidden: document.querySelector("[data-hero-body]")?.hidden,
      skillsHidden: document.querySelector("[data-hero-skills]")?.hidden,
      openHidden: document.querySelector("[data-hero-open]")?.hidden,
      closeHidden: document.querySelector("[data-hero-close]")?.hidden,
      lanyardDisplay: getComputedStyle(document.querySelector("[data-hero-lanyard]")).display,
    }))()`);

    assert.equal(closedState.bodyHidden, true);
    assert.equal(closedState.skillsHidden, false);
    assert.equal(closedState.openHidden, false);
    assert.equal(closedState.closeHidden, true);
    assert.notEqual(closedState.lanyardDisplay, "none");

    // Reopen
    await cdp.clickSelector("[data-hero-open]");
    const reopened = await waitForPlatformRendered(cdp);
    assert.ok(reopened.nodes >= 25);
  });

  it("opens from a skill chip, focuses the matching node, and opens the Policy inspector", async () => {
    await cdp.clickSelector("[data-hero-close]");
    await sleep(150);

    await cdp.clickSelector('[data-hero-skill="policy"]');
    await waitForPlatformRendered(cdp);

    // Skill chip focus must highlight/pin the Policy & Security gate node
    const pinned = await cdp.waitFor(
      `document.querySelector(".pipe-node.is-policy")?.classList.contains("is-pinned")`,
      5000
    );
    assert.equal(pinned, true, "Security & Policy chip must focus Policy gate");

    // Click the Policy & Security node to open its inspector modal
    await cdp.clickSelector(".pipe-node.is-policy");
    const inspectorText = await cdp.waitFor(
      `(() => {
        const panel = document.querySelector("dialog.ix-modal");
        const txt = panel?.innerText ?? "";
        return txt.includes("Kyverno") ? txt : null;
      })()`,
      8000
    );
    assert.match(inspectorText, /Kyverno/);
    assert.match(inspectorText, /Cosign/);

    // Close modal via its Close button, then verify "Push a commit" works without errors
    await cdp.clickSelector('dialog.ix-modal button[aria-label="Close"]');
    await cdp.waitFor(`!document.querySelector("dialog.ix-modal")`, 5000);
    await cdp.clickSelector(".pipe-push");
    await sleep(200);
    assert.deepEqual(
      cdp.errors,
      [],
      `unexpected browser errors: ${cdp.errors.join("; ")}`
    );
  });

  it("opens cleanly via real mouse click right after dragging and releasing the lanyard", async () => {
    await cdp.navigate(`${baseUrl}/`);
    await cdp.waitFor(
      `document.querySelector("[data-hero-lanyard]")?.classList.contains("is-3d-ready") && typeof document.querySelector("[data-lanyard-stage]")?.__lanyardState === "function"`
    );
    await sleep(650);

    // Drag lanyard left toward hero controls and release
    const st = await cdp.getLanyardState();
    await cdp.mouseMove(st.screenPos.x, st.screenPos.y);
    await cdp.mouseDown(st.screenPos.x, st.screenPos.y);
    await cdp.mouseMove(st.screenPos.x - 220, st.screenPos.y + 20, 1);
    await sleep(100);
    await cdp.mouseUp(st.screenPos.x - 220, st.screenPos.y + 20);
    await sleep(150);

    // Immediately click the platform open button
    await cdp.clickSelector("[data-hero-open]");
    const rendered = await waitForPlatformRendered(cdp);
    assert.ok(rendered.nodes >= 25);
    assert.deepEqual(cdp.errors, []);
  });

  it("renders after ClientRouter navigation from /posts/ to / and after round-trip / -> /posts/ -> /", async () => {
    // Round-trip: platform currently open on / -> go to /posts/ -> return to / -> open
    await cdp.clickSelector('header a[href*="posts"]');
    await cdp.waitFor(`location.pathname.includes("/posts")`);
    await sleep(300);

    await cdp.clickSelector("header a.site-mark");
    await cdp.waitFor(
      `location.pathname === "/" && !!document.querySelector("[data-hero-open]")`
    );
    // Let view transition finish before real mouse hit-testing
    await sleep(500);
    await cdp.clickSelector("[data-hero-open]");
    const afterRoundTrip = await waitForPlatformRendered(cdp);
    assert.ok(afterRoundTrip.nodes >= 25);

    // Cold load on /posts/ -> navigate to / -> click open
    await cdp.navigate(`${baseUrl}/posts/`);
    await cdp.waitFor(
      `location.pathname.includes("/posts") && !!document.querySelector("header a.site-mark")`
    );
    await sleep(300);
    await cdp.clickSelector("header a.site-mark");
    await cdp.waitFor(
      `location.pathname === "/" && !!document.querySelector("[data-hero-open]")`
    );
    await sleep(500);
    await cdp.clickSelector("[data-hero-open]");
    const afterColdPosts = await waitForPlatformRendered(cdp);
    assert.ok(afterColdPosts.nodes >= 25);
    assert.deepEqual(cdp.errors, []);
  });

  it("opens and renders vertical layout cleanly on mobile viewport (390x844)", async () => {
    await cdp.setViewport(390, 844, true);
    await cdp.navigate(`${baseUrl}/`);
    await cdp.waitFor(`!!document.querySelector("[data-hero-open]")`);
    await cdp.clickSelector("[data-hero-open]");

    const mobile = await waitForPlatformRendered(cdp);
    assert.ok(mobile.nodes >= 20);
    assert.ok(mobile.width > 280 && mobile.width <= 390);
    assert.deepEqual(cdp.errors, []);
  });
});

describe("platform architecture in live astro dev", { concurrency: 1 }, () => {
  let session;
  let cdp;
  let baseUrl;

  before(async () => {
    session = await launchBrowserSession({
      width: 1440,
      height: 900,
      mode: "dev",
    });
    cdp = session.cdp;
    baseUrl = session.baseUrl;
  });

  after(() => {
    session?.close();
  });

  it("opens on button click, via skill chip, and after ClientRouter navigation in astro dev", async () => {
    await cdp.navigate(`${baseUrl}/`);
    await cdp.waitFor(
      `document.readyState === "complete" && !!document.querySelector("[data-hero-open]")`
    );
    await cdp.clickSelector("[data-hero-open]");

    const devRendered = await waitForPlatformRendered(cdp);
    assert.ok(devRendered.nodes >= 25);
    assert.equal(devRendered.hasPolicy, true);

    await cdp.clickSelector("[data-hero-close]");
    await sleep(150);
    await cdp.clickSelector('[data-hero-skill="policy"]');
    await waitForPlatformRendered(cdp);

    await cdp.clickSelector('header a[href*="posts"]');
    await cdp.waitFor(`location.pathname.includes("/posts")`);
    await cdp.clickSelector("header a.site-mark");
    await cdp.waitFor(
      `location.pathname === "/" && !!document.querySelector("[data-hero-open]")`
    );
    await cdp.clickSelector("[data-hero-open]");
    const afterNav = await waitForPlatformRendered(cdp);
    assert.ok(afterNav.nodes >= 25);
    assert.deepEqual(cdp.errors, []);
  });
});
