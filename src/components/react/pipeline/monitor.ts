import {
  alertRules,
  clusterName,
  clusters,
  randomHex,
  randomItem as pick,
  type Volume,
} from "@/data/pipeline";

const SAMPLES = 32;

export type Alert = (typeof alertRules)[number] & {
  id: number;
  ttl: number;
  firing: boolean;
};

type Metric = {
  id: string;
  label: string;
  value: string;
  series: number[];
};

export type LogLevel = "info" | "warn" | "error";
export type LogLine = {
  id: number;
  time: string;
  level: LogLevel;
  env: string;
  service: string;
  text: string;
  trace?: string;
};
type Span = {
  service: string;
  op: string;
  depth: number;
  start: number;
  ms: number;
  error?: boolean;
};
export type Trace = {
  id: string;
  env: string;
  service: string;
  op: string;
  ms: number;
  error: boolean;
  spans: Span[];
};

export type MonitorState = {
  metrics: Metric[];
  alerts: Alert[];
  logs: LogLine[];
  traces: Trace[];
};

const LOGS = 40;
const TRACES = 16;

const flows: {
  service: string;
  op: string;
  calls: [string, string][];
  ok: string;
}[] = [
  {
    service: "billing-api",
    op: "POST /checkout",
    calls: [
      ["auth", "verify token"],
      ["redis-sessions", "GET session"],
      ["pg-orders", "INSERT order"],
      ["q-events", "publish order.created"],
    ],
    ok: "order accepted",
  },
  {
    service: "auth",
    op: "POST /login",
    calls: [
      ["redis-sessions", "GET session"],
      ["pg-users", "SELECT user"],
      ["token-vault", "sign token"],
    ],
    ok: "login succeeded",
  },
  {
    service: "payouts",
    op: "POST /payouts",
    calls: [
      ["auth", "verify token"],
      ["ledger", "reserve funds"],
      ["pg-orders", "UPDATE balance"],
      ["q-payouts", "enqueue payout"],
    ],
    ok: "payout queued",
  },
  {
    service: "signup",
    op: "POST /signup",
    calls: [
      ["redis-limits", "INCR rate"],
      ["auth", "create account"],
      ["pg-users", "INSERT user"],
      ["q-emails", "enqueue welcome"],
    ],
    ok: "account created",
  },
  {
    service: "cost-report",
    op: "GET /reports",
    calls: [
      ["redis-catalog", "GET report"],
      ["pg-orders", "SELECT usage"],
    ],
    ok: "report served",
  },
  {
    service: "invoicing",
    op: "GET /invoices",
    calls: [
      ["auth", "verify token"],
      ["pg-orders", "SELECT invoices"],
      ["redis-catalog", "SET invoices"],
    ],
    ok: "invoices listed",
  },
];
const envs = ["prod", "prod", "prod", "staging", "dev"];
const between = (a: number, b: number) =>
  Math.round(a + Math.random() * (b - a));
const clock = () => new Date().toTimeString().slice(0, 8);

const profile: Record<
  Volume,
  {
    sample: number;
    alertEvery: number;
    ttl: number;
    base: number[];
  }
> = {
  steady: { sample: 0.8, alertEvery: 9, ttl: 6, base: [2400, 84, 0.12, 6] },
  high: { sample: 0.4, alertEvery: 3.5, ttl: 4, base: [9300, 132, 0.6, 240] },
  planet: {
    sample: 0.12,
    alertEvery: 0.5,
    ttl: 1.4,
    base: [6.3e9, 410, 4.2, 8.4e6],
  },
};

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
export const short = (n: number) => compact.format(n);

const defs = [
  { id: "rps", label: "Requests", fmt: (v: number) => `${short(v)}/s` },
  {
    id: "latency",
    label: "p99 latency",
    fmt: (v: number) => `${Math.round(v)} ms`,
  },
  { id: "errors", label: "Errors", fmt: (v: number) => `${v.toFixed(2)}%` },
  {
    id: "deploys",
    label: "Deploys",
    fmt: (v: number) => `${short(Math.round(v))}/min`,
  },
];

export class Monitor {
  private series = defs.map(() =>
    Array.from({ length: SAMPLES }, (_, i) => 1 + Math.sin(i / 3) * 0.08)
  );
  private alerts: Alert[] = [];
  private sinceSample = 0;
  private untilAlert = 3;
  private rule = 0;
  private id = 0;
  private volume: Volume = "steady";
  private logs: LogLine[] = [];
  private traces: Trace[] = [];
  private logId = 0;
  private sinceLog = 0;

  constructor() {
    for (let i = 0; i < 10; i++) this.observe(i === 6);
  }

  log(line: Omit<LogLine, "id" | "time">) {
    this.logs = [
      { ...line, id: this.logId++, time: clock() },
      ...this.logs,
    ].slice(0, LOGS);
  }

  /** Record one request as a trace plus the log lines it produced. */
  private observe(stress: boolean) {
    const f = pick(flows);
    const env = pick(envs);
    const id = randomHex();
    const error = Math.random() < (stress ? 0.4 : 0.08);
    const slow = !error && Math.random() < (stress ? 0.5 : 0.15);
    const culprit = between(0, f.calls.length - 1);
    const spans: Span[] = [];
    let at = between(2, 8);
    f.calls.forEach(([service, op], i) => {
      if (error && i > culprit) return;
      let ms = service.startsWith("redis") ? between(1, 5) : between(8, 45);
      const bad = i === culprit && (error || slow);
      if (bad) ms = between(300, 900);
      spans.push({ service, op, depth: 1, start: at, ms, error: bad && error });
      if (
        op === "verify token" ||
        op === "reserve funds" ||
        op === "create account"
      )
        spans.push({
          service: "pg-users",
          op: "SELECT 1 row",
          depth: 2,
          start: at + Math.round(ms * 0.3),
          ms: Math.max(1, Math.round(ms * 0.5)),
        });
      at += ms + between(1, 6);
    });
    const ms = at + between(2, 8);
    spans.unshift({
      service: f.service,
      op: f.op,
      depth: 0,
      start: 0,
      ms,
      error,
    });
    this.traces = [
      { id, env, service: f.service, op: f.op, ms, error, spans },
      ...this.traces,
    ].slice(0, TRACES);
    const [dep, op] = f.calls[culprit];
    const base = { env, service: f.service, trace: id };
    if (error)
      this.log({
        ...base,
        level: "error",
        text: `${f.op} failed: ${dep} timed out on ${op}`,
      });
    else if (slow)
      this.log({
        ...base,
        level: "warn",
        text: `slow call to ${dep}, request took ${ms} ms`,
      });
    else this.log({ ...base, level: "info", text: `${f.ok} in ${ms} ms` });
  }

  setVolume(volume: Volume) {
    this.volume = volume;
    this.untilAlert = Math.min(this.untilAlert, profile[volume].alertEvery / 2);
    for (const a of this.alerts) a.ttl = Math.min(a.ttl, profile[volume].ttl);
  }

  raise() {
    const p = profile[this.volume];
    const rule = alertRules[this.rule++ % alertRules.length];
    this.alerts = [
      { ...rule, id: this.id++, ttl: p.ttl, firing: true },
      ...this.alerts,
    ].slice(0, 3);
    this.log({
      level: rule.level === "crit" ? "error" : "warn",
      env: clusters.some(c => c.id === rule.target)
        ? clusterName(rule.target)
        : "platform",
      service: "alertmanager",
      text: `firing: ${rule.text}`,
    });
  }

  /** Returns true when the visible state changed. */
  step(dt: number) {
    const p = profile[this.volume];
    let changed = false;
    this.untilAlert -= dt;
    if (this.untilAlert <= 0) {
      this.untilAlert = p.alertEvery * (0.7 + Math.random() * 0.6);
      this.raise();
      changed = true;
    }
    for (const a of this.alerts) {
      if (!a.firing) continue;
      a.ttl -= dt;
      if (a.ttl <= 0) {
        a.firing = false;
        changed = true;
      }
    }
    this.sinceLog += dt;
    if (this.sinceLog >= Math.max(0.5, p.sample * 1.5)) {
      this.sinceLog = 0;
      this.observe(this.alerts.some(a => a.firing && a.level === "crit"));
      changed = true;
    }
    this.sinceSample += dt;
    if (this.sinceSample >= p.sample) {
      this.sinceSample = 0;
      const stress = this.alerts.some(a => a.firing && a.level === "crit");
      const noise = this.volume === "planet" ? 0.5 : 0.16;
      this.series = this.series.map((s, i) => {
        const target = stress && (i === 1 || i === 2) ? 1.6 : 1;
        const prev = s[s.length - 1];
        const next =
          prev + (target - prev) * 0.35 + (Math.random() - 0.5) * noise;
        return [...s.slice(1), Math.max(0.3, next)];
      });
      changed = true;
    }
    return changed;
  }

  state(): MonitorState {
    const { base } = profile[this.volume];
    return {
      metrics: defs.map((d, i) => ({
        id: d.id,
        label: d.label,
        value: d.fmt(base[i] * this.series[i][SAMPLES - 1]),
        series: this.series[i],
      })),
      alerts: this.alerts.map(a => ({ ...a })),
      logs: this.logs,
      traces: this.traces,
    };
  }
}
