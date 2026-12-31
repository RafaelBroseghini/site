import { useState, type ReactNode } from "react";
import { addons, clusterName, clusters, routes } from "@/data/pipeline";
import {
  Card,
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
} from "./kit";

const shiftHex = (sha: string, by = 0x3a5c71d, times = 1) =>
  ((parseInt(sha, 16) * times + by) % 0xfffffff).toString(16).padStart(7, "0");

export function AddonsView() {
  const { t, n, commit } = useCtx();
  const [name, setName] = useState(
    addons.some(a => a.name === commit.service)
      ? commit.service
      : addons[0].name
  );
  const a = addons.find(x => x.name === name)!;
  const steps: [string, string][] = [
    ["Pin chart", `${a.name} ${a.chart}`],
    ["Values", "Per-environment overrides"],
    ["Render", "helm template"],
    ["Sync", "Argo CD applies"],
  ];
  const p = phase(t, 4);
  return (
    <>
      <Stats
        items={[
          ["Managed addons", n(addons.length)],
          ["Clusters", n(3)],
          ["Images built", "0"],
          ["Source", "Helm charts"],
        ]}
      />
      <Card title="How an addon reaches the cluster" wide>
        <Flow steps={steps} at={p.i} />
      </Card>
      <Card title="Catalog">
        <ul className="ix-list">
          {addons.map(x => (
            <li key={x.name}>
              <button
                type="button"
                aria-pressed={x.name === name}
                onClick={() => setName(x.name)}
              >
                <strong>{x.name}</strong>
                <span>{x.role}</span>
                <code>v{x.chart}</code>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <div className="ix-col is-loose">
        <Card title="Application spec">
          <Code
            file={`addons/${a.name}.yaml`}
            mark={Math.floor(t) % 9}
            src={`kind: Application
metadata:
  name: ${a.name}
spec:
  source:
    chart: ${a.name}
    targetRevision: "${a.chart}.*"
  destination:
    namespace: ${a.namespace}`}
          />
        </Card>
        <Card title="Rendered objects">
          <div className="ix-chips">
            {[
              "Deployment",
              "Service",
              "ConfigMap",
              "ServiceAccount",
              "ClusterRole",
              "CRDs",
            ].map((k, i) => (
              <Pill
                key={k}
                tone={p.i > 2 || (p.i === 2 && p.f * 6 > i) ? "hue" : "idle"}
              >
                {k}
              </Pill>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}

export function RegistryView() {
  const { t, n, commit } = useCtx();
  const shown = (t / 1.3) % 7;
  const layers: [string, number, boolean][] = [
    ["Base OS", 28, true],
    ["Runtime", 46, true],
    ["Dependencies", 62, true],
    ["Application", 14, false],
    ["Config", 2, false],
  ];
  const turn = Math.floor(t / 3);
  return (
    <>
      <Stats
        items={[
          ["Repositories", n(180)],
          ["Stored", `${n(420)} GB`],
          ["Pulls / min", n(900)],
          ["Deduplicated", "73%"],
        ]}
      />
      <Card
        title="Image layers"
        aside={
          <code>
            {commit.service}:{commit.sha}
          </code>
        }
      >
        <div className="ix-layers">
          {layers.map(([name, mb, shared], i) => (
            <div
              key={name}
              className={`${shared ? "is-shared" : ""} ${i < shown ? "is-in" : ""}`}
            >
              <strong>{name}</strong>
              <span>{shared ? "cached" : "new"}</span>
              <code>{mb} MB</code>
            </div>
          ))}
        </div>
        <p className="ix-note">
          Layers are content-addressed, so only the changed ones are uploaded or
          pulled.
        </p>
      </Card>
      <Card title="Tags and promotion">
        <Rows
          rows={[0, 1, 2, 3, 4].map(i => [
            <code key="t">{shiftHex(commit.sha, i * 0x3a5c71d)}</code>,
            ["just now", "3h ago", "1d ago", "2d ago", "6d ago"][i],
            <Pill key="p" tone={i === 0 ? "hue" : i < 3 ? "ok" : "idle"}>
              {["dev", "staging", "prod", "archived", "expiring"][i]}
            </Pill>,
          ])}
        />
        <Rows
          rows={[
            ["Signature", <Pill key="s">Verified</Pill>],
            ["Critical CVEs", "0"],
          ]}
        />
      </Card>
      <Card title="Distribution" wide>
        <Graph
          label="Registry replication"
          h={200}
          nodes={[
            { id: "ci", x: 80, y: 100, label: "CI push", sub: "new layers" },
            {
              id: "r",
              x: 300,
              y: 100,
              label: "Registry",
              sub: "manifest + blobs",
              w: 130,
              state: "is-now",
            },
            ...["us-east", "eu-west", "ap-south"].map((r, i) => ({
              id: r,
              x: 620,
              y: 35 + i * 65,
              label: r,
              sub: "clusters pull here",
              w: 140,
              state: turn % 3 === i ? "is-now" : "",
            })),
          ]}
          links={[
            ["ci", "r"],
            ["r", "us-east"],
            ["r", "eu-west"],
            ["r", "ap-south"],
          ]}
        />
      </Card>
    </>
  );
}

export function ArgoView() {
  const { t, n, commit } = useCtx();
  const steps: [string, string][] = [
    ["Watch", "Poll Git for changes"],
    ["Compare", "Desired vs live state"],
    ["Sync", "Apply the difference"],
    ["Assess", "Check health"],
  ];
  const p = phase(t, 4, 1.8);
  const angle = ((p.i + (p.i < 4 ? p.f : 0)) / 4) * Math.PI * 2 - Math.PI / 2;
  const synced = p.i >= 3;
  const promo = phase(t, 3, 2.4).i;
  const apps = routes
    .flatMap(r => r.changes.slice(0, 1).map(c => c[0]))
    .slice(0, 6);
  return (
    <>
      <Stats
        items={[
          ["Applications", n(240)],
          ["Synced", "98%"],
          ["Syncs / hour", n(35)],
          ["Reconcile every", "3 min"],
        ]}
      />
      <Card title="Reconciliation loop">
        <svg
          className="ix-graph is-small"
          viewBox="0 0 320 240"
          role="img"
          aria-label="Argo CD reconciliation loop"
        >
          <ellipse className="ix-ring" cx="160" cy="120" rx="110" ry="92" />
          <circle
            className="ix-dot"
            r="8"
            cx={160 + 110 * Math.cos(angle)}
            cy={120 + 92 * Math.sin(angle)}
          />
          {steps.map(([s], i) => {
            const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
            return (
              <g
                key={s}
                className={`ix-box ${stateAt(i, p.i)}`}
                transform={`translate(${160 + 110 * Math.cos(a)} ${120 + 92 * Math.sin(a)})`}
              >
                <rect x="-40" y="-15" width="80" height="30" rx="4" />
                <text y="4">{s}</text>
              </g>
            );
          })}
          <text
            className={`ix-center ${synced ? "is-ok" : "is-warn"}`}
            x="160"
            y="124"
          >
            {synced ? "Synced" : p.i === 2 ? "Syncing" : "OutOfSync"}
          </text>
        </svg>
        <p className="ix-note is-center">{steps[Math.min(3, p.i)][1]}</p>
      </Card>
      <Card
        title="Desired vs live"
        aside={
          <Pill tone={synced ? "ok" : "warn"}>
            {synced ? "In sync" : "Drift"}
          </Pill>
        }
      >
        <Code
          diff
          file={`apps/${commit.service}`}
          src={
            synced
              ? ` image: ${commit.service}:${commit.sha}\n replicas: 3\n memory: "512Mi"\n health: Healthy`
              : `-image: ${commit.service}:9a1c0de\n+image: ${commit.service}:${commit.sha}\n-replicas: 2\n+replicas: 3`
          }
        />
        <Rows
          rows={[
            ["Auto-sync", <Pill key="a">On</Pill>],
            ["Self-heal", <Pill key="b">On</Pill>],
            ["Prune", <Pill key="c">On</Pill>],
          ]}
        />
      </Card>
      <Card title="Progressive promotion" wide>
        <Graph
          label="Promotion across environments"
          h={90}
          nodes={[
            {
              id: "g",
              x: 70,
              y: 45,
              label: "Git",
              sub: commit.sha,
              state: "is-done",
            },
            ...clusters.map(({ name: e }, i) => ({
              id: e,
              x: 270 + i * 205,
              y: 45,
              label: e,
              sub: ["smoke tests", "integration gate", "canary 10%"][i],
              w: 130,
              state: stateAt(i, promo),
            })),
          ]}
          links={[
            ["g", "dev", stateAt(0, promo)],
            ["dev", "staging", stateAt(1, promo)],
            ["staging", "prod", stateAt(2, promo)],
          ]}
        />
      </Card>
      <Card title="Applications" wide>
        <div className="ix-tiles">
          {apps.map((a, i) => {
            const busy = Math.floor(t / 2) % apps.length === i;
            return (
              <div key={a} className={busy ? "is-now" : ""}>
                <code>{a}</code>
                <Pill tone={busy ? "hue" : "ok"}>
                  {busy ? "Progressing" : "Healthy"}
                </Pill>
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}

export function PolicyView() {
  const { t, n, commit } = useCtx();
  const rules = [
    {
      name: "disallow-privileged",
      engine: "Kyverno",
      domain: "Pod security",
      mode: "Enforce",
      file: "policies/pod-security/disallow-privileged.yaml",
      src: `apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: disallow-privileged
spec:
  validationFailureAction: Enforce
  rules:
    - name: check-security-context
      validate:
        message: "Privileged containers are disallowed."
        pattern:
          spec:
            containers:
              - =(securityContext):
                  =(privileged): "false"`,
    },
    {
      name: "verify-image-signature",
      engine: "Cosign + Kyverno",
      domain: "Supply chain",
      mode: "Enforce",
      file: "policies/supply-chain/verify-images.yaml",
      src: `apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: verify-image-signature
spec:
  validationFailureAction: Enforce
  rules:
    - name: check-cosign-attestation
      verifyImages:
        - imageReferences: ["registry/${commit.service}:*"]
          attestors:
            - entries:
                - keyless:
                    issuer: "https://oidc.ci.internal"`,
    },
    {
      name: "require-resource-limits",
      engine: "Kyverno",
      domain: "Reliability",
      mode: "Enforce",
      file: "policies/workloads/require-limits.yaml",
      src: `apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: require-resource-limits
spec:
  validationFailureAction: Enforce
  rules:
    - name: require-memory-limit
      validate:
        pattern:
          spec:
            containers:
              - resources:
                  limits:
                    memory: "?*"`,
    },
    {
      name: "enforce-iac-guardrails",
      engine: "OPA / Conftest",
      domain: "Infrastructure",
      mode: "Enforce",
      file: "policies/iac/cloud-guardrails.rego",
      src: `package main

deny[msg] {
  r := input.resource_changes[_]
  r.type == "cloud_network"
  r.change.after.public_ingress == true
  msg := sprintf("%s must not expose public ingress", [r.address])
}`,
    },
    {
      name: "sync-vault-secrets",
      engine: "External Secrets",
      domain: "Secrets",
      mode: "Active",
      file: `policies/secrets/${commit.service}-secret.yaml`,
      src: `apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: ${commit.service}-creds
spec:
  refreshInterval: 15m
  secretStoreRef:
    name: vault-shared
    kind: ClusterSecretStore
  target:
    creationPolicy: Owner`,
    },
    {
      name: "auto-rotate-tls",
      engine: "cert-manager",
      domain: "Transport",
      mode: "Active",
      file: "policies/tls/cluster-issuer.yaml",
      src: `apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: ${commit.service}-tls
spec:
  duration: 2160h
  renewBefore: 360h
  issuerRef:
    name: letsencrypt-prod
    kind: ClusterIssuer`,
    },
  ];
  const [selected, setSelected] = useState(rules[0].name);
  const active = rules.find(r => r.name === selected) ?? rules[0];
  const steps: [string, string][] = [
    ["Verify", "Cosign image signature"],
    ["Scan", "SBOM, CVEs & IaC plan"],
    ["Admit", "Kyverno & OPA rules"],
    ["Bind", "External Secrets & TLS"],
  ];
  const p = phase(t, 4, 1.5);
  return (
    <>
      <Stats
        items={[
          ["Policies enforced", n(42)],
          ["Signed images", "100%"],
          ["Admission p95", "18 ms"],
          ["Blocked / week", n(14)],
        ]}
      />
      <Card title="Security & admission gate" wide>
        <Flow steps={steps} at={p.i} />
      </Card>
      <Card title="Active controls">
        <ul className="ix-list">
          {rules.map(r => (
            <li key={r.name}>
              <button
                type="button"
                aria-pressed={r.name === selected}
                onClick={() => setSelected(r.name)}
              >
                <strong>{r.name}</strong>
                <span>
                  {r.engine} · {r.domain}
                </span>
                <code>{r.mode}</code>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <div className="ix-col is-loose">
        <Card title="Policy manifest">
          <Code file={active.file} mark={Math.floor(t) % 10} src={active.src} />
        </Card>
        <Card title="Gate status">
          <Rows
            rows={[
              ["Admission mode", <Pill key="m">Enforce</Pill>],
              ["Unsigned deploys", <Pill key="u">Blocked</Pill>],
              ["Secret injection", <Pill key="s">External Secrets</Pill>],
              ["Certificate rotation", <Pill key="t">Automated</Pill>],
            ]}
          />
        </Card>
      </div>
    </>
  );
}

export function GitOpsView() {
  const { t, n, commit } = useCtx();
  const envs = commit.targets.map(clusterName);
  const [env, setEnv] = useState(envs[0]);
  const steps: [string, string][] = [
    ["Bump tag", "CI opens a change"],
    ["Validate", "Render and lint manifests"],
    ["Merge", "Record desired state"],
    ["Sync", "Argo CD picks it up"],
  ];
  const p = phase(t, 4, 1.6);
  const old = shiftHex(commit.sha);
  const replicas = (id: string) =>
    (clusters.find(c => c.name === id)?.replicas ?? 1) * 2;
  const others = routes
    .filter(r => r.lang && !r.changes.some(c => c[0] === commit.service))
    .slice(0, 4)
    .map(r => r.changes[0][0]);
  return (
    <>
      <Stats
        items={[
          ["Repository", "acme/deploy"],
          ["Applications", n(240)],
          ["Environments", "3"],
          ["Updates / day", n(110)],
        ]}
      />
      <Card title="How a release is recorded" wide>
        <Flow steps={steps} at={p.i} />
      </Card>
      <Card title="Desired state">
        <Tabs items={envs} value={env} onChange={setEnv} />
        <Code
          diff
          file={`apps/${commit.service}/${env}/values.yaml`}
          src={` image:
   repository: registry/${commit.service}
-  tag: "${old}"
+  tag: "${commit.sha}"
 replicas: ${replicas(env)}
 resources:
   requests:
     cpu: 250m
     memory: 512Mi`}
        />
        <p className="ix-note">
          Git holds the tag. The cluster pulls the image itself from the
          registry.
        </p>
      </Card>
      <Card title="Recent history">
        <Rows
          rows={[
            [
              <code key="c">
                {commit.service} → {commit.sha}
              </code>,
              "ci-bot",
              <Pill key="p" tone={p.i < 2 ? "warn" : "ok"}>
                {p.i < 2 ? "Open" : "Merged"}
              </Pill>,
            ],
            ...others.map((o, i): [ReactNode, ReactNode, ReactNode] => [
              <code key="c">
                {o} → {shiftHex(old, 0, i + 3)}
              </code>,
              i === 2 ? "jonas-h" : "ci-bot",
              <Pill key="p" tone="idle">
                {(i + 1) * 7}m ago
              </Pill>,
            ]),
          ]}
        />
      </Card>
      <Card title="Repository layout" wide>
        <Graph
          label="GitOps repository layout"
          h={210}
          nodes={[
            { id: "r", x: 80, y: 105, label: "apps/", sub: "acme/deploy" },
            {
              id: "a",
              x: 290,
              y: 105,
              label: `${commit.service}/`,
              w: 130,
              state: "is-now",
            },
            ...clusters.map((c, i) => ({
              id: c.id,
              x: 560,
              y: 40 + i * 65,
              w: 170,
              label: `${c.name}/values.yaml`,
              sub: commit.targets.includes(c.id) ? commit.sha : "unchanged",
              state: commit.targets.includes(c.id)
                ? stateAt(i, p.i)
                : "is-next",
            })),
          ]}
          links={[
            ["r", "a"],
            ...clusters.map((c, i): [string, string, string] => [
              "a",
              c.id,
              commit.targets.includes(c.id) ? stateAt(i, p.i) : "is-next",
            ]),
          ]}
        />
      </Card>
    </>
  );
}
