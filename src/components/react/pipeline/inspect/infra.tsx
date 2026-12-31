import { useState, type ReactNode } from "react";
import { clusters, clusterForUsers, resources } from "@/data/pipeline";
import { StrokeIcon } from "../../icons";
import {
  Bar,
  Card,
  Chart,
  Code,
  Flow,
  Graph,
  Pill,
  Rows,
  Stats,
  Tabs,
  phase,
  stateAt,
  useCtx,
  wave,
  type GNode,
} from "./kit";

export function TerraformView() {
  const { t, n } = useCtx();
  const steps: [string, string][] = [
    ["init", "Fetch providers"],
    ["validate", "Check syntax"],
    ["plan", "Compute the diff"],
    ["apply", "Walk the graph"],
  ];
  const p = phase(t, 4, 2);
  const g: [string, string, string, number, number, number][] = [
    ["proj", "cloud_project", "+ create", 80, 120, 0],
    ["net", "cloud_network", "~ update", 270, 60, 1],
    ["id", "workload_identity", "+ create", 270, 180, 1],
    ["sub", "cloud_subnet", "+ create", 470, 60, 2],
    ["role", "role_binding", "+ create", 470, 180, 2],
    ["vm", "compute_instance", "-/+ replace", 670, 120, 3],
  ];
  const lvl = Object.fromEntries(g.map(x => [x[0], x[5]]));
  const e: [string, string][] = [
    ["proj", "net"],
    ["proj", "id"],
    ["net", "sub"],
    ["id", "role"],
    ["sub", "vm"],
    ["role", "vm"],
  ];
  const applied = Math.floor((p.i + p.f) * 1.1);
  return (
    <>
      <Stats
        items={[
          ["Workspaces", n(36)],
          ["Managed resources", n(2400)],
          ["Runs / day", n(60)],
          ["State", "Remote, locked"],
        ]}
      />
      <Card title="Terraform run" wide>
        <Flow steps={steps} at={p.i} />
      </Card>
      <Card
        title="Dependency graph"
        aside="Independent resources apply in parallel"
        wide
      >
        <Graph
          label="Terraform dependency graph"
          nodes={g.map(([id, label, sub, x, y, l]) => ({
            id,
            x,
            y,
            label,
            sub,
            w: 140,
            state: stateAt(l, applied),
          }))}
          links={e.map(([a, b]) => [a, b, stateAt(lvl[b], applied)])}
        />
      </Card>
      <Card
        title="Plan output"
        aside={
          <>
            <b className="ix-add">+5</b> <b className="ix-mod">~1</b>{" "}
            <b className="ix-del">−1</b>
          </>
        }
      >
        <Code
          diff
          file="main.tfplan"
          src={`+resource "cloud_project" "core" {
+  name   = "proj-shared"
+  region = "us-east"
+}
 resource "cloud_network" "core" {
-  cidr_block = "10.0.0.0/20"
+  cidr_block = "10.0.0.0/16"
 }`}
        />
      </Card>
      <Card title="State and drift">
        <Rows
          rows={[
            ["Backend", <code key="a">tfstate/core.tfstate</code>],
            [
              "Lock",
              <Pill key="b" tone={p.i >= 2 && p.i < 4 ? "warn" : "ok"}>
                {p.i >= 2 && p.i < 4 ? "Held" : "Free"}
              </Pill>,
            ],
            ["Serial", <code key="c">{412 + p.round}</code>],
            ["Drift detected", <Pill key="d">None</Pill>],
          ]}
        />
        <Bar label="Coverage as code" value={94} />
      </Card>
    </>
  );
}

export function CloudApiView() {
  const { t, n } = useCtx();
  const steps: [string, string][] = [
    ["OIDC", "Federated sign-in"],
    ["RBAC", "Authorize action"],
    ["Policy", "Enforce guardrails"],
    ["Control plane", "Orchestrate"],
    ["Provider", "Create resource"],
  ];
  const p = phase(t, 5, 1.6);
  const scopes = [
    ["Organization", "Identity directory"],
    ["Folder", "platform"],
    ["Account", "acct-shared-prod"],
    ["Project", "proj-shared"],
  ];
  const depth = Math.floor(t / 1.4) % 5;
  const nest = (i: number): ReactNode =>
    i === scopes.length ? (
      <div className="ix-chips">
        {["vm-bastion", "net-core", "id-gateway"].map(r => (
          <Pill key={r} tone="hue">
            {r}
          </Pill>
        ))}
      </div>
    ) : (
      <div className={`ix-nest ${depth === i ? "is-now" : ""}`}>
        <span>
          <strong>{scopes[i][0]}</strong> {scopes[i][1]}
        </span>
        {nest(i + 1)}
      </div>
    );
  return (
    <>
      <Stats
        items={[
          ["Accounts", n(14)],
          ["Regions", "4"],
          ["API calls / min", n(1200)],
          ["Policy compliance", "99.2%"],
        ]}
      />
      <Card title="Path of a deployment request" wide>
        <Flow steps={steps} at={p.i} />
      </Card>
      <Card title="Resource hierarchy" aside="Access inherits downward">
        {nest(0)}
      </Card>
      <Card title="Resource providers">
        <div className="ix-col">
          {["Compute", "Network", "Storage", "Secrets", "IAM"].map((k, i) => (
            <Bar
              key={k}
              label={<code>{k}</code>}
              value={20 + wave(t * 0.6, i) * 70}
            />
          ))}
        </div>
        <small className="ix-sub">Quota used</small>
        <Rows
          rows={[
            ["us-east", <Pill key="1">Primary</Pill>],
            [
              "us-west",
              <Pill key="2" tone="idle">
                Paired
              </Pill>,
            ],
            [
              "eu-west",
              <Pill key="3" tone="idle">
                Active
              </Pill>,
            ],
          ]}
        />
      </Card>
    </>
  );
}

export function CloudView({ initial }: { initial?: string | null }) {
  const { t, n, go } = useCtx();
  const [sel, setSel] = useState(initial ?? "db");
  const r = resources.find(x => x.id === sel) ?? resources[0];
  const shown = resources.slice(0, 3);
  if (!shown.includes(r)) shown.push(r);
  const gap = 240 / shown.length;
  const nodes: GNode[] = [
    {
      id: "k8s",
      x: 120,
      y: 130,
      label: "Clusters",
      sub: "dev · staging · prod",
      w: 150,
    },
    ...shown.map(({ id, name, usage }, i) => ({
      id,
      x: 600,
      y: 10 + gap * (i + 0.5),
      w: 230,
      label: name,
      sub: usage,
      state: id === sel ? "is-now" : "",
    })),
  ];
  return (
    <>
      <Stats
        items={[
          ["Resources", n(640)],
          ["Monthly spend", `$${n(18400)}`],
          ["Queries / s", n(5200)],
          ["Messages / s", n(1800)],
        ]}
      />
      <Card title="What the clusters depend on" wide>
        <Graph
          label="Clusters connected to cloud resources"
          h={260}
          nodes={nodes}
          links={shown.map(({ id }): [string, string, string] => [
            "k8s",
            id,
            id === sel ? "is-now" : "",
          ])}
        />
        <div className="ix-chips">
          {clusters.map(c => (
            <button
              key={c.id}
              type="button"
              className="ix-btn"
              onClick={() => go(c.id)}
            >
              Open {c.name} cluster
            </button>
          ))}
        </div>
      </Card>
      <Card title="Inventory" wide>
        <div className="ix-tiles is-pick">
          {resources.map(x => (
            <button
              key={x.id}
              type="button"
              aria-pressed={x.id === sel}
              onClick={() => setSel(x.id)}
            >
              <StrokeIcon path={x.icon} />
              {x.name}
            </button>
          ))}
        </div>
        <div className="ix-nodes">
          {r.inventory.map(([name, meta], i) => (
            <div key={name}>
              <header>
                <code>{name}</code>
                <Pill>Running</Pill>
              </header>
              <span className="ix-note">{meta}</span>
              <Bar
                label={
                  r.id === "queue"
                    ? "Backlog"
                    : r.id === "cache"
                      ? "Memory"
                      : "Load"
                }
                value={15 + wave(t * 0.7, i + sel.length) * 65}
              />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

export function UsersView({ onBurst }: { onBurst: (id: string) => void }) {
  const { id, t, n, volume, go } = useCtx();
  const c = clusterForUsers(id)!;
  const env = clusters.indexOf(c);
  const j = c.journey;
  const [sent, setSent] = useState(-10);
  const [region, setRegion] = useState("Americas");
  const boost = Math.max(0, 1 - (t - sent) / 4);
  const tick = Math.floor(t * 1.5);
  const ri = ["Americas", "Europe", "Asia"].indexOf(region);
  return (
    <>
      <Stats
        items={[
          ["Active now", n(c.activeUsers * (1 + boost * 0.5))],
          ["Requests", c.rate[volume]],
          ["p95 latency", `${Math.round(140 + wave(t) * 60 + boost * 80)} ms`],
          ["Satisfaction", "4.6 / 5"],
        ]}
      />
      <Card title="User journey" wide>
        <div className="ix-funnel">
          {j.steps.map((s, i) => {
            const v = i ? [100, 72, 48, 31][i] + wave(t * 0.5, i) * 4 : 100;
            return (
              <div
                key={s}
                style={{
                  height: `${Math.min(100, v)}%`,
                }}
              >
                <strong>{Math.round(Math.min(100, v))}%</strong>
                <span>{s}</span>
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="Traffic">
        <Tabs
          items={["Americas", "Europe", "Asia"]}
          value={region}
          onChange={setRegion}
        />
        <Chart seed={ri + env * 2} lines={2} />
        <div className="ix-col">
          {j.mix.map(([k, v]) => (
            <Bar key={k} label={k} value={v} />
          ))}
        </div>
      </Card>
      <Card title="Live requests">
        <Rows
          rows={[0, 1, 2, 3, 4].map(i => {
            const k = tick - i + 10;
            const slow = k % 7 === 0;
            return [
              <code key="a">{j.actions[k % 4]}</code>,
              `${60 + ((k * 37) % 140) + (slow ? 600 : 0)} ms`,
              <Pill key="p" tone={slow ? "warn" : "ok"}>
                {slow ? "429" : "200"}
              </Pill>,
            ];
          })}
        />
        <div className="ix-chips">
          <button
            type="button"
            className="ix-btn is-primary"
            onClick={() => {
              setSent(t);
              onBurst(c.id);
            }}
          >
            Send traffic burst
          </button>
          <button
            type="button"
            className="ix-btn"
            onClick={() => go(c.internet)}
          >
            Follow over the internet
          </button>
        </div>
      </Card>
    </>
  );
}
