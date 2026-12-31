import {
  INFRA_TEAM,
  addons,
  randomHex,
  randomItem as pick,
  clusters,
  routes,
  teams,
  type Commit,
  type Volume,
} from "@/data/pipeline";

type PodStatus =
  | "Running"
  | "Pending"
  | "ContainerCreating"
  | "Terminating"
  | "CrashLoopBackOff"
  | "OOMKilled"
  | "ImagePullBackOff"
  | "Unhealthy";

export type LivePod = {
  id: number;
  name: string;
  status: PodStatus;
  node: string;
  version: string;
  restarts: number;
  /** Cluster clock when the pod started. */
  born: number;
  cpu: number;
  mem: number;
  timer: number;
};

type Rollout = {
  kind: "restart" | "deploy";
  done: number;
  total: number;
  timer: number;
};

export type Workload = {
  name: string;
  namespace: string;
  hue: number;
  role?: string;
  version: string;
  sha: string | null;
  replicas: number;
  pods: LivePod[];
  rollout: Rollout | null;
};

type ClusterEvent = {
  id: number;
  at: number;
  level: "info" | "warn" | "crit";
  reason: string;
  target: string;
  text: string;
};

export type ClusterView = {
  id: string;
  now: number;
  nodes: number;
  workloads: Workload[];
  events: ClusterEvent[];
  restarts: number;
};

export const MAX_REPLICAS = 8;

export const isFailing = (s: PodStatus) =>
  s === "CrashLoopBackOff" ||
  s === "OOMKilled" ||
  s === "ImagePullBackOff" ||
  s === "Unhealthy";

const failures: { status: PodStatus; reason: string; text: string }[] = [
  {
    status: "CrashLoopBackOff",
    reason: "BackOff",
    text: "Back-off restarting failed container",
  },
  {
    status: "OOMKilled",
    reason: "OOMKilling",
    text: "Container exceeded its memory limit",
  },
  {
    status: "ImagePullBackOff",
    reason: "Failed",
    text: "Failed to pull image",
  },
  {
    status: "Unhealthy",
    reason: "Unhealthy",
    text: "Readiness probe failed: HTTP 503",
  },
];

const tempo: Record<Volume, { speed: number; chaos: number; gap: number }> = {
  steady: { speed: 1, chaos: 7, gap: 0 },
  high: { speed: 1.8, chaos: 3, gap: 1.5 },
  planet: { speed: 4, chaos: 0.8, gap: 0.6 },
};

const alphabet = "bcdfghjklmnpqrstvwxz2456789";
const suffix = (n: number) =>
  Array.from(
    { length: n },
    () => alphabet[Math.floor(Math.random() * alphabet.length)]
  ).join("");

export class ClusterSim {
  private now = 0;
  private id = 0;
  private workloads: Workload[] = [];
  private events: ClusterEvent[] = [];
  private restarts = 0;
  private chaos = 2;
  private sinceDeploy = 0;
  private sinceEmit = 0;
  private dirty = true;
  private volume: Volume = "steady";
  private nodes: number;
  private base: number;

  constructor(private clusterId: string) {
    const env = clusters.findIndex(c => c.id === clusterId);
    this.nodes = clusters[env].pools + 1;
    this.base = env + 2;
    for (const r of routes) {
      if (!r.lang || !r.targets.some(t => t.includes(clusterId))) continue;
      for (const [name] of r.changes)
        this.add(name, r.team.replace("team-", ""), r.team, randomHex());
    }
    for (const a of addons)
      this.add(a.name, a.namespace, INFRA_TEAM, `v${a.chart}.0`, a.role);
  }

  private add(
    name: string,
    namespace: string,
    team: string,
    version: string,
    role?: string
  ) {
    const replicas = role ? Math.max(2, this.base - 1) : this.base;
    const w: Workload = {
      name,
      namespace,
      hue: teams.findIndex(t => t.id === team),
      role,
      version,
      sha: null,
      replicas,
      pods: [],
      rollout: null,
    };
    for (let i = 0; i < replicas; i++) {
      const pod = this.pod(w, "Running");
      pod.born = -Math.floor(600 + Math.random() * 200000);
      w.pods.push(pod);
    }
    this.workloads.push(w);
  }

  private pod(w: Workload, status: PodStatus): LivePod {
    const id = this.id++;
    return {
      id,
      name: `${w.name}-${suffix(5)}-${suffix(4)}`,
      status,
      node: `node-${(id % this.nodes) + 1}`,
      version: w.version,
      restarts: 0,
      born: this.now,
      cpu: 15 + Math.random() * 40,
      mem: 25 + Math.random() * 35,
      timer: 0.5,
    };
  }

  private log(
    level: ClusterEvent["level"],
    reason: string,
    target: string,
    text: string
  ) {
    this.events = [
      { id: this.id++, at: this.now, level, reason, target, text },
      ...this.events,
    ].slice(0, 30);
    this.dirty = true;
  }

  private find(name: string) {
    return this.workloads.find(w => w.name === name);
  }

  setVolume(volume: Volume) {
    this.volume = volume;
    this.chaos = Math.min(this.chaos, tempo[volume].chaos);
  }

  /** Give a freshly opened cluster some activity to look at. */
  seed() {
    if (this.events.length) return;
    const apps = this.workloads.filter(w => !w.role);
    const first = apps.filter(w => w.namespace === apps[0].namespace);
    this.fail(first[0].name);
    this.restart((first[1] ?? apps[1]).name);
    this.incident();
  }

  /** Record a landed commit; animate it only while someone is watching. */
  deploy(commit: Commit, watched: boolean) {
    const w = this.find(commit.service);
    if (!w) return;
    const addon = addons.find(a => a.name === w.name);
    w.sha = commit.sha;
    w.version = addon
      ? `v${addon.chart}.${Number(w.version.split(".")[2]) + 1}`
      : commit.sha;
    const busy = this.workloads.filter(x => x.rollout).length;
    const limit = this.volume === "steady" ? 4 : this.volume === "high" ? 5 : 9;
    if (
      watched &&
      !w.rollout &&
      busy < limit &&
      this.sinceDeploy >= tempo[this.volume].gap
    ) {
      this.sinceDeploy = 0;
      this.roll(w, "deploy");
      this.log("info", "Synced", w.name, `Argo CD synced ${w.version}`);
    } else if (!w.rollout) {
      for (const p of w.pods) p.version = w.version;
    }
  }

  private roll(w: Workload, kind: Rollout["kind"]) {
    w.rollout = { kind, done: 0, total: w.replicas, timer: 0 };
    this.dirty = true;
  }

  restart(name: string) {
    const w = this.find(name);
    if (!w || w.rollout) return;
    this.roll(w, "restart");
    this.log("info", "RollingRestart", w.name, "Rolling restart started");
  }

  scale(name: string, by: number) {
    const w = this.find(name);
    if (!w || w.rollout) return;
    const next = Math.min(MAX_REPLICAS, Math.max(1, w.replicas + by));
    if (next === w.replicas) return;
    w.replicas = next;
    if (by > 0) w.pods.push(this.pod(w, "Pending"));
    else {
      const live = w.pods.filter(p => p.status !== "Terminating");
      this.terminate(live[live.length - 1]);
    }
    this.log("info", "ScalingReplicaSet", w.name, `Scaled to ${next} replicas`);
  }

  fail(name: string) {
    const w = this.find(name);
    if (!w) return;
    const healthy = w.pods.filter(p => p.status === "Running");
    const pod = pick(healthy);
    if (!pod) return;
    const f = pick(failures);
    pod.status = f.status;
    pod.timer = 9;
    if (f.status !== "ImagePullBackOff") {
      pod.restarts++;
      this.restarts++;
    }
    if (f.status === "OOMKilled") pod.mem = 100;
    this.log(
      f.status === "Unhealthy" ? "warn" : "crit",
      f.reason,
      w.name,
      f.text
    );
  }

  kill(name: string, podId: number) {
    const w = this.find(name);
    const pod = w?.pods.find(p => p.id === podId);
    if (!w || !pod || pod.status === "Terminating" || w.rollout) return;
    this.terminate(pod);
    w.pods.push(this.pod(w, "Pending"));
    this.log("warn", "Killing", w.name, `Deleted pod ${pod.name.slice(-4)}`);
  }

  incident() {
    const calm = this.workloads.filter(
      w => !w.rollout && w.pods.every(p => p.status === "Running")
    );
    if (calm.length) this.fail(pick(calm).name);
  }

  private terminate(pod: LivePod) {
    pod.status = "Terminating";
    pod.timer = 0.9;
  }

  private advance(w: Workload, dt: number) {
    for (const p of w.pods) {
      if (p.status === "Running") continue;
      p.timer -= dt;
      if (p.timer > 0) continue;
      this.dirty = true;
      if (p.status === "Pending") {
        p.status = "ContainerCreating";
        p.timer = 0.8;
      } else if (p.status === "ContainerCreating") {
        p.status = "Running";
      } else if (isFailing(p.status)) {
        p.status = "Running";
        p.mem = Math.min(p.mem, 55);
        this.log("info", "Recovered", w.name, `Pod ${p.name.slice(-4)} ready`);
      }
    }
    w.pods = w.pods.filter(p => p.status !== "Terminating" || p.timer > 0);

    const r = w.rollout;
    if (!r) return;
    r.timer -= dt;
    if (r.timer > 0) return;
    r.timer = 1.5;
    if (r.done < r.total) {
      const old = w.pods.find(p => p.status !== "Terminating");
      w.pods.push(this.pod(w, "Pending"));
      if (old) this.terminate(old);
      r.done++;
      this.dirty = true;
    } else {
      w.rollout = null;
      this.log(
        "info",
        "Completed",
        w.name,
        r.kind === "restart" ? "Rolling restart complete" : "Rollout complete"
      );
    }
  }

  /** Returns true when the view should be redrawn. */
  step(dt: number) {
    const t = tempo[this.volume];
    this.now += dt;
    this.sinceDeploy += dt;
    this.sinceEmit += dt;
    this.chaos -= dt;
    if (this.chaos <= 0) {
      this.chaos = t.chaos * (0.7 + Math.random() * 0.6);
      const failing = this.workloads.filter(w =>
        w.pods.some(p => isFailing(p.status))
      ).length;
      if (Math.random() < 0.45) {
        const calm = this.workloads.filter(w => !w.rollout);
        if (calm.length) this.restart(pick(calm).name);
      } else if (failing < (this.volume === "planet" ? 8 : 3)) this.incident();
    }
    for (const w of this.workloads) this.advance(w, dt * t.speed);
    if (this.sinceEmit > 1 / t.speed) {
      const swing = 8 * t.speed;
      for (const w of this.workloads)
        for (const p of w.pods) {
          p.cpu = Math.min(
            96,
            Math.max(4, p.cpu + (Math.random() - 0.5) * swing)
          );
          if (p.status !== "OOMKilled")
            p.mem = Math.min(
              92,
              Math.max(10, p.mem + (Math.random() - 0.5) * 4)
            );
        }
      this.dirty = true;
    }
    return this.dirty && this.sinceEmit >= 0.15;
  }

  view(): ClusterView {
    this.dirty = false;
    this.sinceEmit = 0;
    return {
      id: this.clusterId,
      now: this.now,
      nodes: this.nodes,
      workloads: this.workloads.map(w => ({
        ...w,
        pods: w.pods.map(p => ({ ...p })),
        rollout: w.rollout && { ...w.rollout },
      })),
      events: this.events,
      restarts: this.restarts,
    };
  }
}
