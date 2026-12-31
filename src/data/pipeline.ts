import {
  ADDONS,
  ARGO,
  CI,
  CLOUD,
  CLOUD_API,
  GITOPS,
  LLMS,
  POLICY,
  REGISTRY,
  SOURCE,
  TERRAFORM,
  nodes,
  type ArtifactKind,
} from "./nodes";

export type Artifact = {
  kind: ArtifactKind;
  label: string;
  name: string;
};

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };

export type Volume = "steady" | "high" | "planet";

export type Layout = {
  width: number;
  height: number;
  vertical: boolean;
  nodes: Record<string, Point>;
  labels: Record<string, "below" | "above" | "left" | "right">;
  groups: { name: string; x: number; y: number; span: number }[];
  /** Cluster cards. Each cluster's entry in `nodes` is where deliveries land. */
  clusters: Record<string, Box>;
  /** Where telemetry leaves the diagram for the monitoring panel. */
  telemetry: Point[];
};

export const INFRA_TEAM = "team-infra";
export const PROD = "cluster-prod";

export const isTeam = (id: string) => id.startsWith("team-");
const isUsers = (id: string) => id.startsWith("users-");
export const isFeed = (id: string) => id === SOURCE || id === CI;
export const isInternet = (id: string | null) => !!id?.startsWith("internet-");
/** True for the end states where a change finally lands. */
export const isSink = (id: string) => id.startsWith("cluster-") || id === CLOUD;

type Cluster = {
  id: string;
  name: string;
  pools: number;
  replicas: number;
  users: string;
  internet: string;
  audience: string;
  every: number;
  rate: Record<Volume, string>;
  scale: { pods: number; nodes: number };
  access: string;
  activeUsers: number;
  connections: number;
  journey: { steps: string[]; actions: string[]; mix: [string, number][] };
};

export const clusters: Cluster[] = [
  {
    id: "cluster-dev",
    name: "dev",
    pools: 2,
    replicas: 1,
    users: "users-dev",
    internet: "internet-dev",
    audience: "Engineers",
    every: 1.4,
    rate: { steady: "12 req/s", high: "40 req/s", planet: "9M req/s" },
    scale: { pods: 48000, nodes: 1200 },
    access: "Trying out changes in dev",
    activeUsers: 40,
    connections: 60,
    journey: {
      steps: ["Open preview", "Sign in", "Try feature", "Report bug"],
      actions: [
        "GET /preview/signup",
        "POST /api/flags",
        "GET /debug/trace",
        "POST /api/feedback",
      ],
      mix: [
        ["Desktop", 78],
        ["Mobile", 14],
        ["CLI", 8],
      ],
    },
  },
  {
    id: "cluster-stg",
    name: "staging",
    pools: 2,
    replicas: 2,
    users: "users-stg",
    internet: "internet-stg",
    audience: "Testers",
    every: 0.8,
    rate: { steady: "80 req/s", high: "300 req/s", planet: "75M req/s" },
    scale: { pods: 310000, nodes: 7400 },
    access: "Checking releases in staging",
    activeUsers: 120,
    connections: 240,
    journey: {
      steps: ["Load build", "Run scenario", "Check data", "Sign off"],
      actions: [
        "POST /api/orders",
        "GET /api/invoices",
        "PUT /api/profile",
        "GET /api/reports",
      ],
      mix: [
        ["Automated", 64],
        ["Desktop", 24],
        ["Mobile", 12],
      ],
    },
  },
  {
    id: PROD,
    name: "prod",
    pools: 3,
    replicas: 3,
    users: "users-prod",
    internet: "internet-prod",
    audience: "Customers",
    every: 0.3,
    rate: { steady: "2.4k req/s", high: "9k req/s", planet: "6.2B req/s" },
    scale: { pods: 14000000, nodes: 260000 },
    access: "Using the live applications in prod",
    activeUsers: 18000,
    connections: 42000,
    journey: {
      steps: ["Land", "Browse", "Add to cart", "Checkout"],
      actions: [
        "GET /",
        "GET /api/catalog",
        "POST /api/cart",
        "POST /api/checkout",
      ],
      mix: [
        ["Mobile", 58],
        ["Desktop", 34],
        ["API", 8],
      ],
    },
  },
];

export const clusterForUsers = (id: string | null) =>
  clusters.find(c => c.users === id || c.internet === id);

export type Message =
  | "generate handler tests"
  | "fix token refresh"
  | "retry failed payouts"
  | "add refund approval"
  | "add approval signal"
  | "add rollback step"
  | "shorten sign-up form"
  | "add feature flag"
  | "add welcome email step"
  | "scaffold reward workflow"
  | "speed up key rotation"
  | "add retry budget"
  | "batch event writes"
  | "tune alert thresholds"
  | "round invoice totals"
  | "cache tenant lookups"
  | "add invoice export"
  | "batch nightly settlements"
  | "sync directory groups"
  | "record admin actions"
  | "backfill usage metrics"
  | "add forecast model"
  | "add read replica"
  | "extend backup retention"
  | "scale up session cache"
  | "set cache eviction policy"
  | "add dead-letter queue"
  | "add queue partitions"
  | "add build runner VM"
  | "resize bastion host"
  | "add API DNS record"
  | "lower DNS TTL"
  | "create project group"
  | "add on-call group"
  | "add managed identity"
  | "federate CI identity"
  | "assign reader role"
  | "scope deployer role"
  | "widen subnet"
  | "add private endpoint"
  | "rotate cluster issuer"
  | "upgrade cert-manager chart"
  | "raise ingress replica count"
  | "enable HTTP/3 on traefik"
  | "sync new zone with external-dns"
  | "pin external-dns chart"
  | "extend metrics retention"
  | "add scrape config"
  | "add latency dashboard"
  | "upgrade grafana chart"
  | "require resource limits"
  | "block privileged pods"
  | "shorten secret refresh"
  | "add cluster secret store";

type Change = [service: string, message: Message];

type Resource = {
  id: string;
  name: string;
  label: string;
  icon: string;
  usage: string;
  inventory: [name: string, meta: string][];
  changes: Change[];
};

export const resources: Resource[] = [
  {
    id: "db",
    name: "Database",
    label: "Database",
    icon: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
    usage: "Services read and write records",
    inventory: [
      ["pg-orders", "PostgreSQL 16 · primary"],
      ["pg-orders-replica", "PostgreSQL 16 · replica"],
      ["pg-users", "PostgreSQL 16 · primary"],
    ],
    changes: [
      ["pg-orders", "add read replica"],
      ["pg-users", "extend backup retention"],
    ],
  },
  {
    id: "cache",
    name: "Cache",
    label: "Cache",
    icon: "M13 2L4 14h7l-1 8 9-12h-7z",
    usage: "Services look up hot keys",
    inventory: [
      ["redis-sessions", "Redis · 13 GB"],
      ["redis-catalog", "Redis · 6 GB"],
      ["redis-limits", "Redis · 3 GB"],
    ],
    changes: [
      ["redis-sessions", "scale up session cache"],
      ["redis-catalog", "set cache eviction policy"],
    ],
  },
  {
    id: "queue",
    name: "Queues",
    label: "Queue",
    icon: "M3 6h4v12H3zM10 6h4v12h-4zM17 12h4M19 9.5l2.5 2.5-2.5 2.5",
    usage: "Services publish and consume messages",
    inventory: [
      ["q-payouts", "Message queue · dead-letter on"],
      ["q-events", "Event stream · 16 partitions"],
      ["q-emails", "Message queue"],
    ],
    changes: [
      ["q-payouts", "add dead-letter queue"],
      ["q-events", "add queue partitions"],
    ],
  },
  {
    id: "vms",
    name: "VMs",
    label: "VM",
    icon: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
    usage: "Runners and bastion hosts",
    inventory: [
      ["vm-build-02", "8 vCPU · 32 GB"],
      ["vm-bastion", "2 vCPU · 8 GB"],
      ["vm-etl-01", "16 vCPU · 64 GB"],
    ],
    changes: [
      ["vm-build-02", "add build runner VM"],
      ["vm-bastion", "resize bastion host"],
    ],
  },
  {
    id: "dns",
    name: "DNS",
    label: "DNS record",
    icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
    usage: "Resolves service hostnames",
    inventory: [
      ["api.example.com", "A · 300s"],
      ["internal.zone", "Private zone"],
      ["www.example.com", "CNAME · 3600s"],
    ],
    changes: [
      ["api.example.com", "add API DNS record"],
      ["internal.zone", "lower DNS TTL"],
    ],
  },
  {
    id: "groups",
    name: "Groups",
    label: "Group",
    icon: "M3 6h7l2 2h9v11H3z",
    usage: "Organizes the resources",
    inventory: [
      ["proj-shared", "us-east · 48 items"],
      ["proj-data", "us-west · 31 items"],
      ["grp-oncall", "12 members"],
    ],
    changes: [
      ["proj-shared", "create project group"],
      ["grp-oncall", "add on-call group"],
    ],
  },
  {
    id: "iam",
    name: "IAM",
    label: "Identity",
    icon: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 4-6 8-6s8 2 8 6",
    usage: "Gives workloads an identity",
    inventory: [
      ["id-gateway", "Managed identity"],
      ["id-ci-runner", "Federated OIDC"],
      ["id-backup", "Managed identity"],
    ],
    changes: [
      ["id-gateway", "add managed identity"],
      ["id-ci-runner", "federate CI identity"],
    ],
  },
  {
    id: "roles",
    name: "Roles",
    label: "Role",
    icon: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4",
    usage: "Grants workloads access",
    inventory: [
      ["role-reader", "Read only"],
      ["role-deployer", "Contributor, scoped"],
      ["role-secrets", "Secrets vault reader"],
    ],
    changes: [
      ["role-reader", "assign reader role"],
      ["role-deployer", "scope deployer role"],
    ],
  },
  {
    id: "network",
    name: "Network",
    label: "Network",
    icon: "M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4",
    usage: "Carries cluster traffic",
    inventory: [
      ["net-core", "10.0.0.0/16"],
      ["subnet-app", "10.0.1.0/24"],
      ["pe-storage", "Private endpoint"],
    ],
    changes: [
      ["net-core", "widen subnet"],
      ["pe-storage", "add private endpoint"],
    ],
  },
];

type Addon = {
  name: string;
  namespace: string;
  chart: string;
  role: string;
  messages: Message[];
};

export const addons: Addon[] = [
  {
    name: "cert-manager",
    namespace: "cert-manager",
    chart: "1.16",
    role: "Issues and renews TLS certificates",
    messages: ["rotate cluster issuer", "upgrade cert-manager chart"],
  },
  {
    name: "traefik",
    namespace: "ingress",
    chart: "34.2",
    role: "Routes outside traffic to services",
    messages: ["raise ingress replica count", "enable HTTP/3 on traefik"],
  },
  {
    name: "external-dns",
    namespace: "ingress",
    chart: "1.15",
    role: "Publishes DNS records for ingresses",
    messages: ["sync new zone with external-dns", "pin external-dns chart"],
  },
  {
    name: "prometheus",
    namespace: "monitoring",
    chart: "68.1",
    role: "Scrapes metrics from every workload",
    messages: ["extend metrics retention", "add scrape config"],
  },
  {
    name: "grafana",
    namespace: "monitoring",
    chart: "8.8",
    role: "Dashboards for cluster health",
    messages: ["add latency dashboard", "upgrade grafana chart"],
  },
  {
    name: "kyverno",
    namespace: "policy",
    chart: "3.3",
    role: "Enforces admission policies",
    messages: ["require resource limits", "block privileged pods"],
  },
  {
    name: "external-secrets",
    namespace: "policy",
    chart: "0.14",
    role: "Syncs secrets from the vault",
    messages: ["shorten secret refresh", "add cluster secret store"],
  },
];

type Team = {
  id: string;
  name: string;
  role: string;
  prefix: string;
  devs: string[];
  size: number;
  cycle: string;
  backlog: string[];
  doing: string[];
  kpi: string;
  focus: [string, number][];
};

export const teams: Team[] = [
  {
    id: "team-growth",
    name: "Growth",
    role: "Builds onboarding and sign-up",
    prefix: "GRO",
    devs: ["maya-k", "tomas-r", "ines-v"],
    size: 6,
    cycle: "1.8 days",
    backlog: ["Social sign-in", "Pricing experiment"],
    doing: ["Onboarding checklist"],
    kpi: "Activation",
    focus: [
      ["Features", 55],
      ["Experiments", 30],
      ["Maintenance", 15],
    ],
  },
  {
    id: "team-identity",
    name: "Identity",
    role: "Builds login and access services",
    prefix: "IDN",
    devs: ["omar-s", "lena-b", "kenji-t"],
    size: 7,
    cycle: "2.6 days",
    backlog: ["Passkey login", "Session revocation"],
    doing: ["SCIM provisioning"],
    kpi: "Login success",
    focus: [
      ["Security", 45],
      ["Features", 35],
      ["Maintenance", 20],
    ],
  },
  {
    id: "team-payments",
    name: "Payments",
    role: "Builds checkout and billing",
    prefix: "PAY",
    devs: ["priya-n", "lucas-m", "ada-o"],
    size: 9,
    cycle: "3.1 days",
    backlog: ["Multi-currency", "Dunning emails"],
    doing: ["Idempotent charges"],
    kpi: "Payment success",
    focus: [
      ["Reliability", 40],
      ["Features", 40],
      ["Compliance", 20],
    ],
  },
  {
    id: "team-data",
    name: "Data",
    role: "Builds reporting and forecasting",
    prefix: "DAT",
    devs: ["wei-c", "sofia-d", "noah-e"],
    size: 5,
    cycle: "2.4 days",
    backlog: ["Churn model", "Data contracts"],
    doing: ["Streaming ingest"],
    kpi: "Freshness SLO",
    focus: [
      ["Pipelines", 50],
      ["Models", 30],
      ["Quality", 20],
    ],
  },
  {
    id: "team-platform",
    name: "Platform",
    role: "Builds shared infrastructure and tooling",
    prefix: "PLT",
    devs: ["jonas-h", "amara-i", "diego-f"],
    size: 6,
    cycle: "2.0 days",
    backlog: ["Golden path templates", "Second region"],
    doing: ["Self-serve databases"],
    kpi: "Platform uptime",
    focus: [
      ["Automation", 50],
      ["Cost", 25],
      ["Reliability", 25],
    ],
  },
  {
    id: INFRA_TEAM,
    name: "Infra",
    role: "Manages cluster addons through Argo CD",
    prefix: "OPS",
    devs: ["hana-y", "felix-w", "zara-q"],
    size: 5,
    cycle: "2.2 days",
    backlog: ["Service mesh", "Policy as code"],
    doing: ["Kubernetes upgrade"],
    kpi: "Cluster uptime",
    focus: [
      ["Upgrades", 40],
      ["Addons", 35],
      ["Operations", 25],
    ],
  },
];

type Language = {
  file: string;
  build: string;
  runtime: string;
  lint: string;
  test: string;
  buildCmd: string;
  runner: string;
  testFile: (dir: string, base: string) => string;
  testBody: (name: string, n: number) => string;
};

const pascal = (s: string) =>
  s.replace(/(^|[\s-])(\w)/g, (_, __, c: string) => c.toUpperCase());

export const languages: Record<string, Language> = {
  typescript: {
    file: "index.ts",
    build: "dist/bundle.js",
    runtime: "Node 22",
    lint: "npm run lint",
    test: "npm test -- --coverage",
    buildCmd: "npm run build",
    runner: "ubuntu-24.04",
    testFile: (d, b) => `${d}/${b}.test.ts`,
    testBody: (n, k) =>
      `+describe("${n}", () => {\n+  it("handles ${k} scenarios", async () => {\n+    await expect(runScenarios(${k})).resolves.toBe(true);\n+  });\n+});`,
  },
  go: {
    file: "main.go",
    build: "bin/app",
    runtime: "Go 1.24",
    lint: "golangci-lint run ./...",
    test: "go test -race ./...",
    buildCmd: "go build -o bin/ ./cmd/server",
    runner: "ubuntu-24.04",
    testFile: (d, b) => `${d}/${b.replace(/_test$/, "")}_cases_test.go`,
    testBody: (n, k) =>
      `+func Test${pascal(n)}(t *testing.T) {\n+    for i := range ${k} {\n+        require.NoError(t, scenario(i))\n+    }\n+}`,
  },
  rust: {
    file: "main.rs",
    build: "target/release",
    runtime: "Rust 1.86",
    lint: "cargo clippy -- -D warnings",
    test: "cargo nextest run",
    buildCmd: "cargo build --release",
    runner: "ubuntu-24.04-8core",
    testFile: (_, b) => `tests/${b}.rs`,
    testBody: (n, k) =>
      `+#[test]\n+fn ${n.replace(/\s/g, "_")}() {\n+    for i in 0..${k} {\n+        assert!(scenario(i).is_ok());\n+    }\n+}`,
  },
  java: {
    file: "App.java",
    build: "app.jar",
    runtime: "JDK 21",
    lint: "./gradlew spotlessCheck",
    test: "./gradlew test",
    buildCmd: "./gradlew bootJar",
    runner: "ubuntu-24.04-4core",
    testFile: (d, b) => `${d.replace("/main/", "/test/")}/${b}Test.java`,
    testBody: (n, k) =>
      `+@RepeatedTest(${k})\n+void check${pascal(n)}(RepetitionInfo info) {\n+    assertDoesNotThrow(() -> scenario(info.getCurrentRepetition()));\n+}`,
  },
  csharp: {
    file: "Program.cs",
    build: "app.dll",
    runtime: ".NET 9",
    lint: "dotnet format --verify-no-changes",
    test: "dotnet test --collect:XPlat",
    buildCmd: "dotnet publish -c Release",
    runner: "windows-2025",
    testFile: (d, b) => `${d}.Tests/${b}Tests.cs`,
    testBody: (n, k) =>
      `+[Fact]\n+public async Task ${pascal(n)}()\n+{\n+    var result = await Scenario.RunAsync(${k});\n+    Assert.True(result.Ok);\n+}`,
  },
  python: {
    file: "app.py",
    build: "app.whl",
    runtime: "Python 3.12",
    lint: "ruff check .",
    test: "pytest -q",
    buildCmd: "python -m build --wheel",
    runner: "ubuntu-24.04",
    testFile: (_, b) => `tests/test_${b}.py`,
    testBody: (n, k) =>
      `+@pytest.mark.parametrize("i", range(${k}))\n+def test_${n.replace(/\s/g, "_")}(i):\n+    assert scenario(i)`,
  },
};

const langs = Object.keys(languages);
const spread = (ids: string[], at: (i: number) => Point) =>
  Object.fromEntries(ids.map((id, i) => [id, at(i)]));
const teamIds = teams.map(t => t.id);

const front = (card: (i: number) => Box, netX: number, usersX: number) => ({
  nodes: Object.fromEntries(
    clusters.flatMap((c, i) => {
      const b = card(i);
      const y = b.y + b.h / 2;
      return [
        [c.id, { x: b.x, y }],
        [c.internet, { x: netX, y }],
        [c.users, { x: usersX, y }],
      ];
    })
  ),
  cards: Object.fromEntries(clusters.map((c, i) => [c.id, card(i)])),
});

const desktopFront = front(
  i => ({ x: 954, y: 66 + i * 194, w: 160, h: 136 }),
  1154,
  1208
);
const MOBILE_TOP = 1230;
const MOBILE_ROW = 128;
const mobileFront = front(
  i => ({ x: 38, y: MOBILE_TOP + i * MOBILE_ROW, w: 180, h: 116 }),
  263,
  326
);

export const desktopLayout: Layout = {
  width: 1240,
  height: 666,
  vertical: false,
  nodes: {
    ...spread(teamIds, i => ({ x: 38, y: 84 + i * 90 })),
    [LLMS]: { x: 122, y: 309 },
    ...spread(langs, i => ({ x: 212, y: 84 + i * 90 })),
    [SOURCE]: { x: 304, y: 224 },
    [ADDONS]: { x: 408, y: 112 },
    [CI]: { x: 408, y: 224 },
    [POLICY]: { x: 514, y: 224 },
    [GITOPS]: { x: 676, y: 224 },
    [ARGO]: { x: 800, y: 224 },
    [REGISTRY]: { x: 676, y: 326 },
    [TERRAFORM]: { x: 646, y: 424 },
    [CLOUD_API]: { x: 770, y: 424 },
    [CLOUD]: { x: 770, y: 482 },
    ...desktopFront.nodes,
  },
  labels: {
    [LLMS]: "above",
    [SOURCE]: "above",
    [ADDONS]: "above",
    [CI]: "above",
    [POLICY]: "below",
    [GITOPS]: "above",
    [ARGO]: "above",
    [REGISTRY]: "above",
    [TERRAFORM]: "above",
    [CLOUD_API]: "above",
  },
  groups: [
    { name: "Develop", x: 174, y: 22, span: 308 },
    { name: "Build", x: 408, y: 22, span: 116 },
    { name: "Deliver & Infra", x: 716, y: 22, span: 312 },
    { name: "Run", x: 1034, y: 22, span: 168 },
    { name: "Users", x: 1182, y: 22, span: 96 },
  ],
  clusters: {
    [CLOUD]: { x: 556, y: 482, w: 314, h: 156 },
    ...desktopFront.cards,
  },
  telemetry: [
    { x: 713, y: 638 },
    { x: 1034, y: 590 },
  ],
};

export const mobileLayout: Layout = {
  width: 360,
  height: MOBILE_TOP + 3 * MOBILE_ROW + 6,
  vertical: true,
  nodes: {
    ...spread(teamIds, i => ({ x: 30 + i * 60, y: 46 })),
    [LLMS]: { x: 180, y: 150 },
    ...spread(langs, i => ({ x: 30 + i * 60, y: 262 })),
    [SOURCE]: { x: 180, y: 384 },
    [ADDONS]: { x: 46, y: 458 },
    [CI]: { x: 160, y: 520 },
    [POLICY]: { x: 160, y: 630 },
    [REGISTRY]: { x: 252, y: 720 },
    [GITOPS]: { x: 160, y: 745 },
    [ARGO]: { x: 160, y: 860 },
    [TERRAFORM]: { x: 328, y: 860 },
    [CLOUD_API]: { x: 328, y: 955 },
    [CLOUD]: { x: 328, y: 1030 },
    ...mobileFront.nodes,
  },
  labels: {
    ...Object.fromEntries(teamIds.map(id => [id, "above" as const])),
    [LLMS]: "right",
    [SOURCE]: "right",
    [CI]: "left",
    [ADDONS]: "right",
    [POLICY]: "left",
    [GITOPS]: "left",
    [ARGO]: "left",
    [TERRAFORM]: "left",
    [CLOUD_API]: "left",
  },
  groups: [],
  clusters: {
    [CLOUD]: { x: 40, y: 1030, w: 320, h: 164 },
    ...mobileFront.cards,
  },
  telemetry: [{ x: 128, y: MOBILE_TOP + 2 * MOBILE_ROW + 116 }],
};

function edgeKey(from: string, to: string) {
  return `${from}>${to}`;
}

const pt = (x: number, y: number): Point => ({ x, y });

/** A straight run as cubic control points, so all segments share one form. */
function line(a: Point, b: Point): Point[] {
  const at = (t: number) => pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  return [at(1 / 3), at(2 / 3), b];
}

function route90(points: Point[], r = 12): Point[] {
  const out = [points[0]];
  let at = points[0];
  const toward = (a: Point, b: Point, d: number) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const k = Math.min(d, len / 2) / len;
    return pt(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
  };
  for (let i = 1; i < points.length - 1; i++) {
    const c = points[i];
    const enter = toward(c, points[i - 1], r);
    const leave = toward(c, points[i + 1], r);
    out.push(...line(at, enter), c, c, leave);
    at = leave;
  }
  out.push(...line(at, points[points.length - 1]));
  return out;
}

function deliveryCurve(layout: Layout, a: Point, b: Point): Point[] {
  if (layout.vertical) {
    const rail = 8;
    const top = layout.clusters[CLOUD].y;
    const bend = pt(rail, top + 6);
    const turn = pt(rail, b.y - 20);
    return [
      a,
      pt(a.x, top),
      pt(rail, top - 34),
      bend,
      ...line(bend, turn),
      pt(rail, b.y),
      pt(rail + 6, b.y),
      b,
    ];
  }
  const end = pt(b.x, b.y - 24);
  return route90([a, pt(894, a.y), pt(894, end.y), end], 12);
}

function pullCurve(layout: Layout, a: Point, b: Point): Point[] {
  if (layout.vertical) {
    const rail = 8;
    const y = layout.nodes[ARGO].y - 54;
    return route90(
      [a, pt(312, a.y), pt(312, y), pt(rail, y), pt(rail, b.y), b],
      12
    );
  }
  const end = pt(b.x, b.y + 4);
  return route90([a, pt(912, a.y), pt(912, end.y), end], 12);
}

function linkCurve(layout: Layout, to: string): Point[] {
  const cloud = layout.clusters[CLOUD];
  const card = layout.clusters[to];
  const y = card.y + card.h - (layout.vertical ? 26 : 24);
  if (layout.vertical) {
    const rail = 24;
    const from = cloud.y + cloud.h - 24;
    return route90(
      [pt(cloud.x, from), pt(rail, from), pt(rail, y), pt(card.x, y)],
      8
    );
  }
  const rail = 930;
  const from = cloud.y + cloud.h / 2;
  return route90(
    [pt(cloud.x + cloud.w, from), pt(rail, from), pt(rail, y), pt(card.x, y)],
    12
  );
}

export const lanes = ["in", "out"];

function trafficCurve(layout: Layout, from: string, lane: string): Point[] {
  const c = clusterForUsers(from)!;
  const u = layout.nodes[c.users];
  const card = layout.clusters[c.id];
  const off = lane === "out" ? 7 : -7;
  const s = pt(u.x, u.y + off);
  return [s, ...line(s, pt(card.x + card.w, u.y + off))];
}

/** Chained cubic bezier points: a start point, then three per segment. */
function edgeCurve(layout: Layout, from: string, to: string) {
  const a = layout.nodes[from];
  const b = layout.nodes[to];
  const key = edgeKey(from, to);
  if (isUsers(from)) return trafficCurve(layout, from, to);
  if (from === CLOUD) return linkCurve(layout, to);
  if (from === REGISTRY) return pullCurve(layout, a, b);
  if (isSink(to) && to !== CLOUD) return deliveryCurve(layout, a, b);
  if (!layout.vertical) {
    if (isTeam(from) && to === LLMS)
      return route90([a, pt(80, a.y), pt(80, b.y), b], 10);
    if (from === LLMS && languages[to])
      return route90([a, pt(166, a.y), pt(166, b.y), b], 10);
    if (languages[from] && to === SOURCE)
      return route90([a, pt(262, a.y), pt(262, b.y), b], 10);
    // Infrastructure and addon changes skip the language column cleanly below it.
    if (key === edgeKey(LLMS, SOURCE))
      return route90([a, pt(a.x, 616), pt(b.x, 616), b], 14);
    if (key === edgeKey(SOURCE, ADDONS))
      return route90([a, pt(348, a.y), pt(348, b.y), b], 12);
    if (key === edgeKey(ADDONS, POLICY))
      return route90([a, pt(462, a.y), pt(462, b.y), b], 12);
    if (key === edgeKey(POLICY, REGISTRY))
      return route90([a, pt(564, a.y), pt(564, b.y), b], 12);
    if (key === edgeKey(POLICY, TERRAFORM))
      return route90([a, pt(564, a.y), pt(564, b.y), b], 12);
    if (a.x === b.x || a.y === b.y) return [a, ...line(a, b)];
    const mid = (b.x - a.x) / 2;
    return [a, pt(a.x + mid, a.y), pt(b.x - mid, b.y), b];
  }
  if (key === edgeKey(LLMS, SOURCE)) {
    const gap = pt(180, 262);
    return [
      a,
      pt(a.x, 210),
      pt(gap.x, 200),
      gap,
      pt(gap.x, 330),
      pt(b.x, 320),
      b,
    ];
  }
  if (key === edgeKey(POLICY, TERRAFORM))
    return route90([a, pt(b.x, a.y), b], 24);
  if (key === edgeKey(POLICY, REGISTRY))
    return route90([a, pt(b.x, a.y), b], 18);
  if (key === edgeKey(SOURCE, ADDONS)) return route90([a, pt(b.x, a.y), b], 18);
  if (key === edgeKey(ADDONS, POLICY)) return route90([a, pt(a.x, b.y), b], 18);
  const mid = (b.y - a.y) / 2;
  return [a, pt(a.x, a.y + mid), pt(b.x, b.y - mid), b];
}

function curvePath(curve: Point[]) {
  let d = `M${curve[0].x} ${curve[0].y}`;
  for (let i = 1; i < curve.length; i += 3) {
    const [b, c, e] = curve.slice(i, i + 3);
    d += `C${b.x} ${b.y} ${c.x} ${c.y} ${e.x} ${e.y}`;
  }
  return d;
}

function cubicAt(curve: Point[], i: number, t: number): Point {
  const [a, b, c, d] = [curve[i], curve[i + 1], curve[i + 2], curve[i + 3]];
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return pt(
    w0 * a.x + w1 * b.x + w2 * c.x + w3 * d.x,
    w0 * a.y + w1 * b.y + w2 * c.y + w3 * d.y
  );
}

export type Track = { d: string; length: number; samples: Point[] };

const tracks = new Map<Layout, Map<string, Track>>();

/** Evenly spaced samples along an edge, so tokens keep a steady pace. */
export function trackFor(layout: Layout, from: string, to: string): Track {
  let cache = tracks.get(layout);
  if (!cache) {
    cache = new Map();
    tracks.set(layout, cache);
  }
  const key = edgeKey(from, to);
  const hit = cache.get(key);
  if (hit) return hit;

  const curve = edgeCurve(layout, from, to);
  const raw: Point[] = [curve[0]];
  const dist = [0];
  for (let i = 0; i + 3 < curve.length; i += 3) {
    for (let s = 1; s <= 32; s++) {
      const p = cubicAt(curve, i, s / 32);
      const q = raw[raw.length - 1];
      dist.push(dist[dist.length - 1] + Math.hypot(p.x - q.x, p.y - q.y));
      raw.push(p);
    }
  }
  const length = dist[dist.length - 1];
  const n = Math.max(24, Math.ceil(length / 6));
  const samples: Point[] = [];
  let j = 1;
  for (let s = 0; s <= n; s++) {
    const target = (s / n) * length;
    while (j < raw.length - 1 && dist[j] < target) j++;
    const span = dist[j] - dist[j - 1] || 1;
    const f = Math.min(1, Math.max(0, (target - dist[j - 1]) / span));
    samples.push(
      pt(
        raw[j - 1].x + (raw[j].x - raw[j - 1].x) * f,
        raw[j - 1].y + (raw[j].y - raw[j - 1].y) * f
      )
    );
  }
  const track = { d: curvePath(curve), length, samples };
  cache.set(key, track);
  return track;
}

export function pointOn({ samples }: Track, t: number): Point {
  const f = Math.min(1, Math.max(0, t)) * (samples.length - 1);
  const i = Math.min(samples.length - 2, Math.floor(f));
  const a = samples[i];
  const b = samples[i + 1];
  return pt(a.x + (b.x - a.x) * (f - i), a.y + (b.y - a.y) * (f - i));
}

type Kind = "app" | "infra" | "addon";

export type Route = {
  team: string;
  lang: string | null;
  kind: Kind;
  via: string;
  path: string[];
  targets: string[][];
  changes: Change[];
};

const DEV_ONLY = ["cluster-dev"];
const TO_STG = ["cluster-dev", "cluster-stg"];
const TO_PROD = clusters.map(c => c.id);

function route(
  team: string,
  lang: string,
  targets: string[][],
  changes: Change[]
): Route {
  const id = `team-${team}`;
  return {
    team: id,
    lang,
    kind: "app",
    via: lang,
    path: [id, LLMS, lang, SOURCE, CI, POLICY, REGISTRY, GITOPS, ARGO],
    targets,
    changes,
  };
}

const infraRoute: Route = {
  team: "team-platform",
  lang: null,
  kind: "infra",
  via: TERRAFORM,
  path: ["team-platform", LLMS, SOURCE, CI, POLICY, TERRAFORM, CLOUD_API],
  targets: [[CLOUD]],
  changes: [0, 1].flatMap(i => resources.map(r => r.changes[i])),
};

const addonRoute: Route = {
  team: INFRA_TEAM,
  lang: null,
  kind: "addon",
  via: ADDONS,
  path: [INFRA_TEAM, LLMS, SOURCE, ADDONS, POLICY, GITOPS, ARGO],
  targets: [TO_PROD],
  changes: [0, 1].flatMap(i =>
    addons.map((a): Change => [a.name, a.messages[i]])
  ),
};

const schedule: Route[] = [
  addonRoute,
  route(
    "identity",
    "go",
    [TO_PROD, TO_STG],
    [
      ["auth", "generate handler tests"],
      ["sso", "fix token refresh"],
    ]
  ),
  route(
    "payments",
    "java",
    [TO_PROD],
    [
      ["ledger", "round invoice totals"],
      ["billing-api", "cache tenant lookups"],
    ]
  ),
  infraRoute,
  route(
    "growth",
    "typescript",
    [TO_PROD, DEV_ONLY],
    [
      ["signup", "shorten sign-up form"],
      ["experiments", "add feature flag"],
    ]
  ),
  addonRoute,
  route(
    "data",
    "python",
    [TO_STG, TO_PROD],
    [
      ["cost-report", "backfill usage metrics"],
      ["forecast", "add forecast model"],
    ]
  ),
  route(
    "payments",
    "csharp",
    [TO_PROD, TO_STG],
    [
      ["invoicing", "add invoice export"],
      ["settlement", "batch nightly settlements"],
    ]
  ),
  route(
    "identity",
    "rust",
    [TO_PROD],
    [
      ["token-vault", "speed up key rotation"],
      ["gateway", "add retry budget"],
    ]
  ),
  route(
    "payments",
    "go",
    [TO_PROD, TO_STG],
    [
      ["payouts", "retry failed payouts"],
      ["refunds", "add refund approval"],
    ]
  ),
  infraRoute,
  route(
    "growth",
    "typescript",
    [TO_PROD, TO_STG],
    [
      ["onboarding", "add welcome email step"],
      ["referrals", "scaffold reward workflow"],
    ]
  ),
  addonRoute,
  route(
    "data",
    "rust",
    [TO_PROD, DEV_ONLY],
    [
      ["ingest", "batch event writes"],
      ["anomaly", "tune alert thresholds"],
    ]
  ),
  route(
    "identity",
    "csharp",
    [TO_PROD, DEV_ONLY],
    [
      ["directory", "sync directory groups"],
      ["audit-log", "record admin actions"],
    ]
  ),
  route(
    "platform",
    "go",
    [TO_PROD],
    [
      ["release-bot", "add approval signal"],
      ["provisioner", "add rollback step"],
    ]
  ),
  infraRoute,
];

export const routes = [...new Set(schedule)];

export const touches = (c: Pick<Commit, "path" | "targets">, id: string) =>
  c.path.includes(id) || c.targets.includes(id);

/**
 * Edges a change travels. The registry sits in the path for ordering, but
 * images branch off Policy & Security once verified and go to the clusters.
 */
export function routeEdges(path: string[], targets: string[]) {
  const main = path.filter(n => n !== REGISTRY);
  const last = main[main.length - 1];
  const images = path.includes(REGISTRY)
    ? [edgeKey(POLICY, REGISTRY), ...targets.map(to => edgeKey(REGISTRY, to))]
    : [];
  return [
    ...main.slice(1).map((to, i) => edgeKey(main[i], to)),
    ...targets.map(to => edgeKey(last, to)),
    ...images,
  ];
}

export const edges = Array.from(
  new Set(routes.flatMap(r => routeEdges(r.path, r.targets.flat())))
).map(key => {
  const [from, to] = key.split(">");
  return { key, from, to };
});

export const clusterName = (id: string) =>
  id === CLOUD ? "Cloud infra" : (clusters.find(c => c.id === id)?.name ?? id);

export const nameOf = (id: string) =>
  nodes[id]?.name ??
  teams.find(t => t.id === id)?.name ??
  (isInternet(id) ? "Internet" : clusterForUsers(id)?.audience) ??
  clusterName(id);

export const roleOf = (id: string) =>
  nodes[id]?.role ?? teams.find(t => t.id === id)?.role ?? "";

export type Commit = {
  sha: string;
  service: string;
  message: Message;
  kind: Kind;
  lang: string | null;
  hue: number;
  path: string[];
  targets: string[];
  resource?: { label: string; name: string };
  artifacts: Artifact[];
};

function artifactFor(node: string, c: Omit<Commit, "artifacts">): Artifact {
  const { sha, service } = c;
  if (isTeam(node))
    return {
      kind: "code",
      label: teams.find(t => t.id === node)?.name ?? "Team",
      name: `feat/${service}`,
    };
  if (languages[node])
    return {
      kind: "code",
      label: "Source",
      name: `${service}/${languages[node].file}`,
    };
  switch (node) {
    case LLMS:
      return { kind: "patch", label: "Draft", name: `${service}.diff` };
    case CI:
      return c.lang
        ? {
            kind: c.lang === "python" ? "wheel" : "binary",
            label: "Build",
            name: languages[c.lang].build.replace("app", service),
          }
        : { kind: "checks", label: "Checks", name: "passed" };
    case ADDONS:
      return {
        kind: "addon",
        label: "Addon",
        name: `${service} ${addons.find(a => a.name === service)?.chart}`,
      };
    case REGISTRY:
      return { kind: "image", label: "Image", name: `${service}:${sha}` };
    case POLICY:
      return { kind: "policy", label: "Policy", name: "verified" };
    case GITOPS:
      return { kind: "config", label: "Config", name: `apps/${service}` };
    case ARGO:
      if (c.kind === "addon")
        return { kind: "sync", label: "Sync", name: `addons/${service}` };
      return { kind: "sync", label: "Release", name: `app/${service}` };
    case TERRAFORM:
      return { kind: "plan", label: "Plan", name: `${service}.tfplan` };
    case CLOUD_API:
      return {
        kind: "infra",
        label: c.resource?.label ?? "Resources",
        name: c.resource?.name ?? service,
      };
    default:
      return { kind: "commit", label: "Commit", name: sha };
  }
}

function pickOne<T>(items: T[], n: number) {
  return items[n % items.length];
}

export const randomHex = () =>
  Array.from({ length: 7 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join("");

export const randomItem = <T>(items: T[]) =>
  items[Math.floor(Math.random() * items.length)];

/** `nth` counts the commits already made on the chosen route. */
export function makeCommit(
  index: number,
  team?: string,
  nth: (route: Route) => number = () => 0
): Commit {
  const pool = team ? schedule.filter(r => r.team === team) : schedule;
  const route = pickOne(pool, index);
  const n = nth(route);
  const [subject, message] = pickOne(route.changes, n);
  const res =
    route.kind === "infra"
      ? resources.find(r => r.changes.some(([s]) => s === subject))
      : undefined;
  const base = {
    sha: randomHex(),
    service: res?.id ?? subject,
    message,
    resource: res && { label: res.label, name: subject },
    kind: route.kind,
    lang: route.lang,
    hue: teamIds.indexOf(route.team),
    path: route.path,
    targets: pickOne(route.targets, n),
  };
  return {
    ...base,
    artifacts: route.path.map(node => artifactFor(node, base)),
  };
}

export const alertRules: {
  target: string;
  text: string;
  level: "warn" | "crit";
}[] = [
  { target: PROD, text: "High latency in prod", level: "crit" },
  { target: CI, text: "CI queue backing up", level: "warn" },
  { target: CLOUD, text: "VM CPU above 90%", level: "warn" },
  { target: "cluster-stg", text: "Pod restarts in staging", level: "warn" },
  { target: LLMS, text: "LLM rate limit reached", level: "warn" },
  { target: REGISTRY, text: "Slow image pulls", level: "warn" },
  { target: POLICY, text: "Unsigned image blocked by policy", level: "warn" },
  {
    target: PROD,
    text: "Error budget burning in prod",
    level: "crit",
  },
  { target: ARGO, text: "Release out of sync", level: "warn" },
  { target: CLOUD, text: "DNS resolution errors", level: "crit" },
  { target: "cluster-dev", text: "Dev cluster near capacity", level: "warn" },
  { target: CLOUD, text: "Queue backlog growing", level: "warn" },
  { target: CLOUD, text: "Database replica lag", level: "warn" },
];
