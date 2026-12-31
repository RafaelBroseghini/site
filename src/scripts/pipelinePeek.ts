import {
  peekGlyphs,
  peekLangPaths,
  type PeekGlyphKind,
} from "@/data/peekIcons";

const steps: {
  label: string;
  status: string;
  glyph: PeekGlyphKind;
}[] = [
  { label: "Develop", status: "committed", glyph: "commit" },
  { label: "CI", status: "running checks", glyph: "checks" },
  { label: "Deploy", status: "deploying to prod", glyph: "sync" },
  { label: "Run", status: "rolling out", glyph: "pods" },
  { label: "Users", status: "live for customers", glyph: "pods" },
];

const commits = [
  { sha: "3f9a1c2", message: "fix token refresh", lang: "go" },
  { sha: "b72e04d", message: "add feature flag", lang: "typescript" },
  { sha: "9c1d6fa", message: "add forecast model", lang: "python" },
  { sha: "e48b7a3", message: "add retry budget", lang: "rust" },
  { sha: "51a0c9e", message: "cache tenant lookups", lang: "java" },
  { sha: "d06f3b8", message: "batch nightly settlements", lang: "csharp" },
];

const HOPS = steps.length - 1;
const CYCLE = HOPS + 0.6;
const STOP = 0.35;
const HOP_MS = 1300;
const START = 1.7;

function locate(time: number) {
  const t = time % CYCLE;
  const hop = Math.min(Math.floor(t), HOPS);
  const trip = hop === HOPS ? 0 : Math.max(0, (t - hop - STOP) / (1 - STOP));
  const eased = trip * trip * (3 - 2 * trip);
  return {
    round: Math.floor(time / CYCLE),
    at: (hop + eased) / HOPS,
    step: trip > 0.5 ? hop + 1 : hop,
    docked: trip === 0 ? hop : -1,
  };
}

const commitAt = (n: number) => commits[n % commits.length];

function frame(time: number) {
  const lead = locate(time);
  const other = locate(time + CYCLE / 2);
  return {
    lead,
    other,
    a: commitAt(lead.round * 2),
    b: commitAt(other.round * 2 + 1),
  };
}

export function initPipelinePeeks(): void {
  document.querySelectorAll<HTMLElement>("[data-peek-flow]").forEach(root => {
    if (root.dataset.peekReady === "1") return;
    root.dataset.peekReady = "1";

    const host = root.closest("button");
    if (!host) return;

    const leadGlyphPath =
      root.querySelector<SVGPathElement>("[data-lead-glyph]");
    const otherGlyphPath =
      root.querySelector<SVGPathElement>("[data-other-glyph]");
    const statusGlyphPath = root.querySelector<SVGPathElement>(
      "[data-status-glyph]"
    );
    const devIconPath = root.querySelector<SVGPathElement>("[data-dev-icon]");
    const statusSha = root.querySelector<HTMLElement>("[data-status-sha]");
    const statusMsg = root.querySelector<HTMLElement>("[data-status-msg]");
    const statusText = root.querySelector<HTMLElement>("[data-status-text]");
    const nodeEls = Array.from(
      root.querySelectorAll<HTMLElement>("[data-peek-node]")
    );

    let time = START;
    let fast = false;
    let last = 0;
    let raf = 0;
    let key = "";

    const enter = (e: PointerEvent) => {
      fast = e.pointerType === "mouse";
    };
    const leave = () => {
      fast = false;
    };
    host.addEventListener("pointerenter", enter);
    host.addEventListener("pointerleave", leave);

    const tick = (now: number) => {
      if (!root.isConnected) return;
      const dt = Math.min(now - last, 100);
      last = now;
      time += (dt / HOP_MS) * (fast ? 1.6 : 1);
      const next = frame(time);
      root.style.setProperty("--lead", String(next.lead.at));
      root.style.setProperty("--other", String(next.other.at));

      const { lead, other, a, b } = next;
      const nextKey = `${lead.round},${lead.step},${lead.docked},${other.round},${other.step},${other.docked}`;
      if (nextKey !== key) {
        key = nextKey;
        const leadStep = steps[lead.step];
        const otherStep = steps[other.step];
        const newest = other.at < lead.at ? b : a;

        if (leadGlyphPath)
          leadGlyphPath.setAttribute("d", peekGlyphs[leadStep.glyph]);
        if (otherGlyphPath)
          otherGlyphPath.setAttribute("d", peekGlyphs[otherStep.glyph]);
        if (statusGlyphPath)
          statusGlyphPath.setAttribute("d", peekGlyphs[leadStep.glyph]);
        if (devIconPath)
          devIconPath.setAttribute("d", peekLangPaths[newest.lang]);
        if (statusSha) statusSha.textContent = a.sha;
        if (statusMsg) statusMsg.textContent = a.message;
        if (statusText) statusText.textContent = `→ ${leadStep.status}`;

        nodeEls.forEach((el, i) => {
          el.classList.toggle(
            "is-lit",
            lead.docked === i || other.docked === i
          );
        });
      }
      raf = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf);
      if (entry.isIntersecting && !host.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    });
    observer.observe(root);

    const stop = () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      host.removeEventListener("pointerenter", enter);
      host.removeEventListener("pointerleave", leave);
    };
    document.addEventListener("astro:before-swap", stop, { once: true });
  });
}
