import { useState } from "react";
import { nodes } from "@/data/nodes";
import { ToolIcon } from "../icons";
import type { LogLevel, LogLine, MonitorState, Trace } from "./monitor";

function Spark({ series }: { series: number[] }) {
  const lo = Math.min(...series) - 0.05;
  const hi = Math.max(...series) + 0.05;
  const pts = series
    .map(
      (v, i) =>
        `${((i / (series.length - 1)) * 100).toFixed(1)},${(28 - ((v - lo) / (hi - lo)) * 26).toFixed(1)}`
    )
    .join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,30 ${pts} 100,30`} />
      <polyline points={pts} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const tabs = ["Metrics", "Logs", "Traces"] as const;
type Tab = (typeof tabs)[number];
const levels: ("all" | LogLevel)[] = ["all", "info", "warn", "error"];

function Logs({
  logs,
  traces,
  onTrace,
}: {
  logs: LogLine[];
  traces: Trace[];
  onTrace: (t: Trace) => void;
}) {
  const [level, setLevel] = useState<"all" | LogLevel>("all");
  const [held, setHeld] = useState<LogLine[] | null>(null);
  const shown = (held ?? logs).filter(
    l => level === "all" || l.level === level
  );
  return (
    <div className="pipe-obs">
      <div className="pipe-obs-bar">
        {levels.map(l => (
          <button
            key={l}
            type="button"
            aria-pressed={level === l}
            onClick={() => setLevel(l)}
          >
            {l}
          </button>
        ))}
        <button
          type="button"
          className="pipe-link"
          onClick={() => setHeld(held ? null : logs)}
        >
          {held ? "Resume" : "Hold"}
        </button>
      </div>
      <ol className="pipe-logs" aria-label="Logs">
        {shown.length === 0 && (
          <li className="pipe-alerts-empty">No {level} logs right now</li>
        )}
        {shown.map(l => {
          const trace = l.trace
            ? traces.find(t => t.id === l.trace)
            : undefined;
          return (
            <li key={l.id} className={`is-${l.level}`}>
              <time>{l.time}</time>
              <b>{l.level}</b>
              <span className="pipe-log-src">
                {l.env}/{l.service}
              </span>
              <span className="pipe-log-text">{l.text}</span>
              {trace && (
                <button
                  type="button"
                  onClick={() => onTrace(trace)}
                  aria-label={`Open trace ${trace.id}`}
                >
                  {trace.id}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Traces({
  traces,
  chosen,
  onChoose,
}: {
  traces: Trace[];
  chosen: Trace | null;
  onChoose: (t: Trace | null) => void;
}) {
  if (chosen) {
    const slowest = Math.max(...chosen.spans.slice(1).map(s => s.ms));
    return (
      <div className="pipe-obs">
        <div className="pipe-obs-bar">
          <button type="button" onClick={() => onChoose(null)}>
            ← Traces
          </button>
          <strong>{chosen.op}</strong>
          <span>
            {chosen.env} · {chosen.id} · {chosen.ms} ms
          </span>
        </div>
        <ol className="pipe-spans" aria-label="Spans">
          {chosen.spans.map((s, i) => (
            <li
              key={i}
              className={
                s.error
                  ? "is-error"
                  : s.depth && s.ms === slowest && s.ms > 250
                    ? "is-slow"
                    : ""
              }
            >
              <span
                style={{ paddingLeft: `${s.depth * 0.8}rem` }}
                title={`${s.service} ${s.op}`}
              >
                <b>{s.service}</b> {s.op}
              </span>
              <i>
                <b
                  style={{
                    left: `${(s.start / chosen.ms) * 100}%`,
                    width: `${(s.ms / chosen.ms) * 100}%`,
                  }}
                />
              </i>
              <span>{s.ms} ms</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }
  const max = Math.max(...traces.map(t => t.ms));
  return (
    <div className="pipe-obs">
      <ol className="pipe-traces" aria-label="Traces">
        {traces.map(t => (
          <li key={t.id}>
            <button
              type="button"
              className={t.error ? "is-error" : t.ms > 300 ? "is-slow" : ""}
              onClick={() => onChoose(t)}
            >
              <span>
                <b>{t.op}</b> {t.env}/{t.service}
              </span>
              <i>
                <b style={{ width: `${(t.ms / max) * 100}%` }} />
              </i>
              <span>{t.ms} ms</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

type Props = {
  state: MonitorState;
  focused?: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  onRaise: () => void;
};

export default function MonitorPanel({
  state,
  focused = false,
  onHover,
  onSelect,
  onRaise,
}: Props) {
  const firing = state.alerts.filter(a => a.firing).length;
  const [tab, setTab] = useState<Tab>("Metrics");
  const [trace, setTrace] = useState<Trace | null>(null);
  return (
    <section
      className={focused ? "pipe-monitor is-focused" : "pipe-monitor"}
      aria-label="Monitoring and alerting"
    >
      <div className="pipe-monitor-head">
        <strong>Monitoring &amp; alerting</strong>
        {["prometheus", "grafana"].map(id => (
          <span key={id} className="pipe-monitor-tool">
            <ToolIcon id={id} />
            {nodes[id].name}
          </span>
        ))}
        <span className={`pipe-health ${firing ? "is-firing" : ""}`}>
          {firing ? `${firing} firing` : "All healthy"}
        </span>
        <button type="button" className="pipe-link" onClick={onRaise}>
          Trigger alert
        </button>
      </div>
      <div className="pipe-monitor-body">
        <div className="pipe-signals">
          <div className="pipe-signals-tabs" role="group" aria-label="Signal">
            {tabs.map(t => (
              <button
                key={t}
                type="button"
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "Logs" && (
            <Logs
              logs={state.logs}
              traces={state.traces}
              onTrace={t => {
                setTrace(t);
                setTab("Traces");
              }}
            />
          )}
          {tab === "Traces" && (
            <Traces traces={state.traces} chosen={trace} onChoose={setTrace} />
          )}
          {tab === "Metrics" && (
            <dl className="pipe-metrics">
              {state.metrics.map(m => (
                <div key={m.id} className={`pipe-metric metric-${m.id}`}>
                  <dt>{m.label}</dt>
                  <dd>{m.value}</dd>
                  <Spark series={m.series} />
                </div>
              ))}
            </dl>
          )}
        </div>
        <ul className="pipe-alerts" aria-label="Alerts">
          {state.alerts.length === 0 && (
            <li className="pipe-alerts-empty">No alerts across the platform</li>
          )}
          {state.alerts.map(a => (
            <li key={a.id}>
              <button
                type="button"
                className={`pipe-alert is-${a.firing ? a.level : "ok"}`}
                onMouseEnter={() => onHover(a.target)}
                onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(a.target)}
                onBlur={() => onHover(null)}
                onClick={() => onSelect(a.target)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d={
                      a.firing
                        ? "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"
                        : "M5 12.5l4.5 4.5L19 7.5"
                    }
                  />
                </svg>
                <span>{a.text}</span>
                <em>
                  {a.firing
                    ? a.level === "crit"
                      ? "Critical"
                      : "Warning"
                    : "Resolved"}
                </em>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
