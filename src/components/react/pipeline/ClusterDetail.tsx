import { useState } from "react";
import { clusters, type Volume } from "@/data/pipeline";
import {
  MAX_REPLICAS,
  isFailing,
  type ClusterSim,
  type ClusterView,
  type LivePod,
  type Workload,
} from "./cluster";
import { short } from "./monitor";
import { AlertBanner, CloseButton, NodeIcon, type AlertInfo } from "./ui";

type Props = {
  view: ClusterView;
  volume: Volume;
  alert?: AlertInfo;
  act: (fn: (sim: ClusterSim) => void) => void;
  onSwitch: (id: string) => void;
  onClose: () => void;
  onTrace: (sha: string) => void;
};

const tone = (p: LivePod) =>
  p.status === "Running"
    ? "is-ready"
    : p.status === "Unhealthy"
      ? "is-warn"
      : isFailing(p.status)
        ? "is-crit"
        : p.status === "Terminating"
          ? "is-leaving"
          : "is-starting";

function age(s: number) {
  if (s < 60) return `${Math.max(0, Math.floor(s))}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

const ready = (pods: LivePod[]) => pods.filter(p => p.status === "Running");
const health = (ws: Workload[]) =>
  ws.some(w => w.pods.some(p => isFailing(p.status)))
    ? "is-crit"
    : ws.some(w => w.rollout)
      ? "is-starting"
      : "is-ready";

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className="cv-meter">
      <span>{label}</span>
      <i>
        <b
          className={value > 90 ? "is-crit" : value > 75 ? "is-warn" : ""}
          style={{ width: `${value}%` }}
        />
      </i>
      <span>{Math.round(value)}%</span>
    </div>
  );
}

export default function ClusterDetail({
  view,
  volume,
  alert,
  act,
  onSwitch,
  onClose,
  onTrace,
}: Props) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [podId, setPodId] = useState<number | null>(null);
  const cluster = clusters.find(c => c.id === view.id) ?? clusters[0];

  const namespaces = [...new Set(view.workloads.map(w => w.namespace))].map(
    name => ({
      name,
      items: view.workloads.filter(w => w.namespace === name),
    })
  );
  const current = namespaces.find(n => n.name === chosen) ?? namespaces[0];
  const all = view.workloads.flatMap(w => w.pods);
  const desired = view.workloads.reduce((n, w) => n + w.replicas, 0);
  const up = ready(all).length;
  const failing = all.filter(p => isFailing(p.status)).length;
  const rolling = view.workloads.filter(w => w.rollout).length;
  const planet = volume === "planet";
  const k = planet ? cluster.scale.pods / desired : 1;
  const count = (n: number) => short(Math.round(n * k));
  const avg = (key: "cpu" | "mem") =>
    Math.min(
      99,
      all.reduce((n, p) => n + p[key], 0) / all.length + (planet ? 40 : 0)
    );

  const owner = current.items.find(w => w.pods.some(p => p.id === podId));
  const inspected = owner?.pods.find(p => p.id === podId);

  const open = (name: string) => {
    setChosen(name);
    setPodId(null);
  };

  const group = (title: string, addon: boolean) => (
    <div className="cv-group">
      <h4>{title}</h4>
      <ul>
        {namespaces
          .filter(n => !!n.items[0].role === addon)
          .map(n => (
            <li key={n.name}>
              <button
                type="button"
                className={`cv-ns hue-${n.items[0].hue}`}
                aria-pressed={n === current}
                onClick={() => open(n.name)}
              >
                <span className={health(n.items)}>{n.name}</span>
                <small>
                  {count(n.items.reduce((s, w) => s + w.replicas, 0))}
                </small>
              </button>
            </li>
          ))}
      </ul>
    </div>
  );

  return (
    <section
      className={`cv${alert ? ` alert-${alert.level}` : ""}`}
      aria-label={`${cluster.name} cluster details`}
    >
      <header className="cv-head">
        <h3>
          <NodeIcon id={view.id} />
          {cluster.name} cluster
        </h3>
        <div className="pipe-volume" role="group" aria-label="Cluster">
          {clusters.map(c => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === view.id}
              onClick={() => onSwitch(c.id)}
            >
              {c.name}
            </button>
          ))}
        </div>
        <span className={`cv-health ${failing ? "is-crit" : "is-ready"}`}>
          {failing ? `${count(failing)} failing` : "Healthy"}
        </span>
        <CloseButton
          className="cv-close"
          label="Close cluster"
          title="Back to the diagram"
          onClick={onClose}
        />
      </header>

      {alert && <AlertBanner alert={alert} />}

      <dl className="cv-stats">
        <div>
          <dt>Nodes</dt>
          <dd>{short(planet ? cluster.scale.nodes : view.nodes)}</dd>
        </div>
        <div>
          <dt>Pods ready</dt>
          <dd>
            {count(Math.min(up, desired))}
            <small> / {count(desired)}</small>
          </dd>
        </div>
        <div>
          <dt>Rolling out</dt>
          <dd>{count(rolling)}</dd>
        </div>
        <div>
          <dt>Restarts</dt>
          <dd>{count(view.restarts)}</dd>
        </div>
        <div>
          <dt>Traffic</dt>
          <dd>{cluster.rate[volume]}</dd>
        </div>
        <div className="cv-meters">
          <dt className="sr-only">Utilization</dt>
          <dd>
            <Meter label="CPU" value={avg("cpu")} />
            <Meter label="Mem" value={avg("mem")} />
          </dd>
        </div>
      </dl>

      <div className="cv-body">
        <nav className="cv-side" aria-label="Namespaces">
          {group("Namespaces", false)}
          {group("Cluster addons", true)}
        </nav>

        <div className="cv-main">
          <h4>
            <code>{current.name}</code>
            <span>
              {current.items.length}{" "}
              {current.items[0].role ? "addon" : "deployment"}
              {current.items.length === 1 ? "" : "s"}
            </span>
          </h4>
          <ul className="cv-workloads">
            {current.items.map(w => {
              const state = health([w]);
              const r = w.rollout;
              return (
                <li
                  key={w.name}
                  className={`cv-workload hue-${w.hue} ${state}`}
                >
                  <div className="cv-workload-head">
                    <strong>{w.name}</strong>
                    <code>{w.version}</code>
                    <span className={`cv-state ${state}`}>
                      {r
                        ? `${r.kind === "restart" ? "Rolling restart" : "Rolling out"} ${r.done}/${r.total}`
                        : state === "is-crit"
                          ? "Degraded"
                          : `${count(ready(w.pods).length)}/${count(w.replicas)} ready`}
                    </span>
                  </div>
                  {w.role && <p className="cv-role">{w.role}</p>}
                  <div className="cv-pods">
                    {w.pods.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        className={`cv-pod ${tone(p)}`}
                        aria-pressed={p.id === podId}
                        aria-label={`${p.name}, ${p.status}`}
                        title={`${p.name}: ${p.status}`}
                        onClick={() => setPodId(p.id === podId ? null : p.id)}
                      >
                        {p.status === "Running" ? p.name.slice(-4) : p.status}
                      </button>
                    ))}
                  </div>
                  {r && (
                    <div className="cv-progress">
                      <b style={{ width: `${(r.done / r.total) * 100}%` }} />
                    </div>
                  )}
                  <div className="cv-actions">
                    <button
                      type="button"
                      disabled={!!r}
                      onClick={() => act(s => s.restart(w.name))}
                    >
                      Rolling restart
                    </button>
                    <button
                      type="button"
                      className="is-danger"
                      disabled={!ready(w.pods).length}
                      onClick={() => act(s => s.fail(w.name))}
                    >
                      Cause failure
                    </button>
                    {w.sha && (
                      <button
                        type="button"
                        onClick={() => w.sha && onTrace(w.sha)}
                      >
                        Trace commit
                      </button>
                    )}
                    <span className="cv-scale">
                      <button
                        type="button"
                        aria-label={`Scale ${w.name} down`}
                        disabled={!!r || w.replicas <= 1}
                        onClick={() => act(s => s.scale(w.name, -1))}
                      >
                        −
                      </button>
                      <span>{count(w.replicas)}</span>
                      <button
                        type="button"
                        aria-label={`Scale ${w.name} up`}
                        disabled={!!r || w.replicas >= MAX_REPLICAS}
                        onClick={() => act(s => s.scale(w.name, 1))}
                      >
                        +
                      </button>
                    </span>
                  </div>
                  {owner === w && inspected && (
                    <div className="cv-inspect">
                      <code>{inspected.name}</code>
                      <dl>
                        <div>
                          <dt>Status</dt>
                          <dd className={`cv-state ${tone(inspected)}`}>
                            {inspected.status}
                          </dd>
                        </div>
                        <div>
                          <dt>Node</dt>
                          <dd>{inspected.node}</dd>
                        </div>
                        <div>
                          <dt>Version</dt>
                          <dd>{inspected.version}</dd>
                        </div>
                        <div>
                          <dt>Restarts</dt>
                          <dd>{inspected.restarts}</dd>
                        </div>
                        <div>
                          <dt>Age</dt>
                          <dd>{age(view.now - inspected.born)}</dd>
                        </div>
                      </dl>
                      <Meter label="CPU" value={inspected.cpu} />
                      <Meter label="Mem" value={inspected.mem} />
                      <div className="cv-actions">
                        <button
                          type="button"
                          className="is-danger"
                          disabled={!!r || inspected.status === "Terminating"}
                          onClick={() => act(s => s.kill(w.name, inspected.id))}
                        >
                          Delete pod
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="cv-events">
          <h4>Events</h4>
          <ol>
            {view.events.slice(0, 12).map(e => (
              <li key={e.id}>
                <button
                  type="button"
                  className={`cv-event is-${e.level}`}
                  onClick={() => {
                    const w = view.workloads.find(x => x.name === e.target);
                    if (w) open(w.namespace);
                  }}
                >
                  <span>
                    <strong>{e.reason}</strong>
                    <small>{age(view.now - e.at)}</small>
                  </span>
                  <code>{e.target}</code>
                  <span>{e.text}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
