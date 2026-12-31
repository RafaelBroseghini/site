import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Commit, Volume } from "@/data/pipeline";
import { short } from "../monitor";

type Ctx = {
  id: string;
  t: number;
  volume: Volume;
  commit: Commit;
  /** Scale a steady-state figure to the current volume. */
  n: (v: number) => string;
  go: (id: string) => void;
};

export const Inspect = createContext<Ctx>(null as unknown as Ctx);
export const useCtx = () => useContext(Inspect);

export const speedOf = { steady: 1, high: 1.7, planet: 3 };
export const scaleOf = { steady: 1, high: 8, planet: 250000 };

export function useClock(running: boolean, speed: number) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      setT(v => v + dt * speed);
    }, 80);
    return () => clearInterval(timer);
  }, [running, speed]);
  return t;
}

export const fmt = (v: number) => short(Math.round(v));
export const wave = (t: number, seed = 0) =>
  0.5 + 0.3 * Math.sin(t * 0.9 + seed * 1.7) + 0.2 * Math.sin(t * 2.3 + seed);

/** Which of `count` phases is active, holding briefly on the finished state. */
export function phase(t: number, count: number, each = 1.4) {
  const total = (count + 1.5) * each;
  const at = (t % total) / each;
  return {
    i: Math.min(count, Math.floor(at)),
    f: at % 1,
    round: Math.floor(t / total),
  };
}
export const stateAt = (k: number, i: number) =>
  k < i ? "is-done" : k === i ? "is-now" : "is-next";

export function Card({
  title,
  aside,
  wide,
  children,
}: {
  title: string;
  aside?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`ix-card ${wide ? "is-wide" : ""}`}>
      <header>
        <h4>{title}</h4>
        {aside && <span>{aside}</span>}
      </header>
      {children}
    </section>
  );
}

export function Stats({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="ix-stats">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Bar({
  label,
  value,
  text,
  tone,
}: {
  label: ReactNode;
  value: number;
  text?: ReactNode;
  tone?: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`ix-bar ${tone ?? ""}`}>
      <span>{label}</span>
      <i>
        <b style={{ width: `${v}%` }} />
      </i>
      <span>{text ?? `${Math.round(v)}%`}</span>
    </div>
  );
}

export function Chart({
  seed = 0,
  lines = 1,
}: {
  seed?: number;
  lines?: number;
}) {
  const { t } = useCtx();
  const pts = (l: number) =>
    Array.from({ length: 48 }, (_, i) => {
      const y = 8 + (1 - wave(t * 0.6 + i * 0.22, seed + l * 3)) * 62;
      return `${(i / 47) * 300},${y.toFixed(1)}`;
    }).join(" ");
  return (
    <svg
      className="ix-chart"
      viewBox="0 0 300 80"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polygon points={`0,80 ${pts(0)} 300,80`} />
      {Array.from({ length: lines }, (_, l) => (
        <polyline
          key={l}
          className={l ? `hue-${(seed + l * 2) % 6}` : undefined}
          points={pts(l)}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

export function Flow({ steps, at }: { steps: [string, string][]; at: number }) {
  return (
    <ol className="ix-flow">
      {steps.map(([name, note], k) => (
        <li key={name} className={stateAt(k, at)}>
          <i>{k < at ? "✓" : k + 1}</i>
          <strong>{name}</strong>
          <span>{note}</span>
        </li>
      ))}
    </ol>
  );
}

const token =
  /(\/\/.*|#\s.*|--\s.*)|("[^"]*"|'[^']*'|`[^`]*`)|\b(func|return|const|let|fn|pub|def|class|public|import|from|package|async|await|if|else|for|var|use|using|namespace|record|export|type|interface|impl|struct|final|static|void|new|kind|resource|module|foreach|while|protected|override|private|defer|true|false|null|nil|None|True|Task)\b|\b(\d[\d.]*)\b/g;

function Line({ s }: { s: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of s.matchAll(token)) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const kind = m[1] ? "c" : m[2] ? "s" : m[3] ? "k" : "n";
    out.push(
      <span key={m.index} className={`tk-${kind}`}>
        {m[0]}
      </span>
    );
    last = m.index + m[0].length;
  }
  out.push(s.slice(last));
  return <>{out}</>;
}

export function Code({
  file,
  src,
  mark,
  diff,
  start,
  aside,
}: {
  file: string;
  src: string;
  mark?: number;
  diff?: boolean;
  /** First line number of a diff hunk. */
  start?: number;
  aside?: ReactNode;
}) {
  const lines = src.trimEnd().split("\n");
  let oldNo = start ?? 1;
  let newNo = start ?? 1;
  const number = (l: string, i: number) => {
    if (start == null) return i + 1;
    if (l[0] === "-") return oldNo++;
    if (l[0] !== "+") oldNo++;
    return newNo++;
  };
  return (
    <div className="ix-code">
      <div className="ix-code-head">
        <span>{file}</span>
        {aside && <span className="ix-code-aside">{aside}</span>}
      </div>
      <pre>
        {start != null && (
          <div className="is-hunk">
            <em />
            <code>
              @@ -{lines.every(l => l[0] === "+") ? 0 : start},
              {lines.filter(l => l[0] !== "+").length} +{start},
              {lines.filter(l => l[0] !== "-").length} @@
            </code>
          </div>
        )}
        {lines.map((l, i) => {
          const sign = diff ? l[0] : "";
          return (
            <div
              key={i}
              className={
                sign === "+"
                  ? "is-add"
                  : sign === "-"
                    ? "is-del"
                    : mark === i
                      ? "is-mark"
                      : undefined
              }
            >
              <em>{number(l, i)}</em>
              <code>
                <Line s={l} />
                {"\u200b"}
              </code>
            </div>
          );
        })}
      </pre>
    </div>
  );
}

export type GNode = {
  id: string;
  x: number;
  y: number;
  label: string;
  sub?: string;
  w?: number;
  state?: string;
};

export function Graph({
  nodes,
  links,
  h = 240,
  w = 760,
  label,
}: {
  nodes: GNode[];
  links: [string, string, string?][];
  h?: number;
  w?: number;
  label: string;
}) {
  const { t } = useCtx();
  const by = new Map(nodes.map(n => [n.id, n]));
  return (
    <div className="ix-scroll">
      <svg
        className="ix-graph"
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={label}
      >
        {links.map(([a, b, state], k) => {
          const p = by.get(a)!;
          const q = by.get(b)!;
          const vert = Math.abs(q.x - p.x) < 60;
          const dir = vert ? Math.sign(q.y - p.y) : Math.sign(q.x - p.x);
          const x1 = vert ? p.x : p.x + (dir * (p.w ?? 110)) / 2;
          const y1 = vert ? p.y + dir * 22 : p.y;
          const x2 = vert ? q.x : q.x - (dir * (q.w ?? 110)) / 2;
          const y2 = vert ? q.y - dir * 22 : q.y;
          const cx1 = vert ? x1 : (x1 + x2) / 2;
          const cy1 = vert ? (y1 + y2) / 2 : y1;
          const cx2 = vert ? x2 : (x1 + x2) / 2;
          const cy2 = vert ? (y1 + y2) / 2 : y2;
          const u = (t * 0.7 + k * 0.37) % 1;
          const bz = (s: number, c1: number, c2: number, e: number) =>
            (1 - u) ** 3 * s +
            3 * (1 - u) ** 2 * u * c1 +
            3 * (1 - u) * u * u * c2 +
            u ** 3 * e;
          return (
            <g key={k} className={`ix-link ${state ?? ""}`}>
              <path
                d={`M${x1} ${y1}C${cx1} ${cy1} ${cx2} ${cy2} ${x2} ${y2}`}
              />
              {state !== "is-next" && (
                <circle
                  r="3.5"
                  cx={bz(x1, cx1, cx2, x2)}
                  cy={bz(y1, cy1, cy2, y2)}
                />
              )}
            </g>
          );
        })}
        {nodes.map(n => {
          const bw = n.w ?? 110;
          return (
            <g
              key={n.id}
              className={`ix-box ${n.state ?? ""}`}
              transform={`translate(${n.x} ${n.y})`}
            >
              <rect x={-bw / 2} y={-22} width={bw} height={44} rx={4} />
              <text y={n.sub ? -3 : 4}>{n.label}</text>
              {n.sub && (
                <text className="sub" y={12}>
                  {n.sub}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="ix-tabs">
      {items.map(i => (
        <button
          key={i}
          type="button"
          aria-pressed={i === value}
          onClick={() => onChange(i)}
        >
          {i}
        </button>
      ))}
    </div>
  );
}

export function Rows({ rows }: { rows: [ReactNode, ReactNode, ReactNode?][] }) {
  return (
    <ul className="ix-rows">
      {rows.map(([a, b, c], i) => (
        <li key={i}>
          <span>{a}</span>
          <span>{b}</span>
          {c != null && <span>{c}</span>}
        </li>
      ))}
    </ul>
  );
}

export const Pill = ({
  tone = "ok",
  children,
}: {
  tone?: string;
  children: ReactNode;
}) => <span className={`ix-pill is-${tone}`}>{children}</span>;
