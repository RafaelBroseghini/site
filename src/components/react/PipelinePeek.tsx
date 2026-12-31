import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ARGO,
  CI,
  KUBERNETES,
  PEOPLE_ICON,
  type ArtifactKind,
} from "@/data/nodes";
import { Glyph, StrokeIcon, ToolIcon } from "./icons";

const steps: {
  label: string;
  icon?: string;
  status: string;
  glyph: ArtifactKind;
}[] = [
  { label: "Develop", status: "committed", glyph: "commit" },
  { label: "CI", icon: CI, status: "running checks", glyph: "checks" },
  { label: "Deploy", icon: ARGO, status: "deploying to prod", glyph: "sync" },
  { label: "Run", icon: KUBERNETES, status: "rolling out", glyph: "pods" },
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
/** Time is measured in hops: a short stop at each node, then the trip on. */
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

const initial = frame(START);

export default function PipelinePeek() {
  const rootRef = useRef<HTMLSpanElement>(null);
  const [view, setView] = useState(initial);

  useEffect(() => {
    const root = rootRef.current;
    const host = root?.closest("button");
    if (!root || !host) return;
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
      const dt = Math.min(now - last, 100);
      last = now;
      time += (dt / HOP_MS) * (fast ? 1.6 : 1);
      const next = frame(time);
      root.style.setProperty("--lead", String(next.lead.at));
      root.style.setProperty("--other", String(next.other.at));
      const { lead, other } = next;
      const nextKey = [
        lead.round,
        lead.step,
        lead.docked,
        other.round,
        other.step,
        other.docked,
      ].join();
      if (nextKey !== key) {
        key = nextKey;
        setView(next);
      }
      raf = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf);
      if (entry.isIntersecting) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    });
    observer.observe(root);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      host.removeEventListener("pointerenter", enter);
      host.removeEventListener("pointerleave", leave);
    };
  }, []);

  const { lead, other, a, b } = view;
  const newest = other.at < lead.at ? b : a;

  return (
    <span
      ref={rootRef}
      className="peek-flow"
      style={
        {
          "--lead": initial.lead.at,
          "--other": initial.other.at,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <span className="peek-track">
        <span className="peek-rail">
          <span className="peek-trail" />
          <span className="peek-token is-other">
            <Glyph kind={steps[other.step].glyph} />
          </span>
          <span className="peek-token">
            <Glyph kind={steps[lead.step].glyph} />
          </span>
        </span>
        {steps.map((step, i) => {
          const lit = lead.docked === i || other.docked === i;
          return (
            <span
              key={step.label}
              className={lit ? "peek-node is-lit" : "peek-node"}
            >
              <span className="pipe-circle">
                {i === HOPS ? (
                  <StrokeIcon path={PEOPLE_ICON} />
                ) : (
                  <ToolIcon id={step.icon ?? newest.lang} mono />
                )}
              </span>
              <span className="peek-label">{step.label}</span>
            </span>
          );
        })}
      </span>
      <span className="peek-status">
        <Glyph kind={steps[lead.step].glyph} />
        <code>{a.sha}</code>
        <span className="peek-message">{a.message}</span>
        <span>→ {steps[lead.step].status}</span>
      </span>
    </span>
  );
}
