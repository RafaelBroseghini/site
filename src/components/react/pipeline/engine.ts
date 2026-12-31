import { CI, CLOUD, REGISTRY, SOURCE, glyphs } from "@/data/nodes";
import {
  PROD,
  clusterName,
  clusters,
  isSink,
  makeCommit,
  pointOn,
  randomItem,
  touches,
  trackFor,
  type Commit,
  type Layout,
  type Point,
  type Route,
  type Track,
  type Volume,
} from "@/data/pipeline";
import { ClusterSim, type ClusterView } from "./cluster";
import { Monitor, type MonitorState } from "./monitor";

const SVG_NS = "http://www.w3.org/2000/svg";
const HISTORY = 6;
const MEMORY = 400;
const FEED = 12;
const POOLS = 3;
export const POOL_SIZE = 6;

const pace = {
  steady: {
    every: 3.2,
    auto: 5,
    max: 8,
    speed: 1.15,
    dwell: 0.5,
    traffic: 1,
    trip: 1.1,
    stagger: 0.7,
    weight: 1,
  },
  high: {
    every: 0.2,
    auto: 60,
    max: 70,
    speed: 1.9,
    dwell: 0.12,
    traffic: 2.5,
    trip: 0.9,
    stagger: 0.25,
    weight: 1,
  },
  // Each drawn commit stands in for thousands of real ones.
  planet: {
    every: 0.004,
    auto: 420,
    max: 440,
    speed: 7,
    dwell: 0.02,
    traffic: 40,
    trip: 0.35,
    stagger: 0.05,
    weight: 2500,
  },
};

export type Tracked = Commit & {
  seq: number;
  parent: string;
  at: number;
  reached: number;
  landed: string[];
  done: boolean;
};

type Pod = { sha: string; hue: number; service: string; name?: string };

type ClusterState = {
  id: string;
  pools: number;
  pods: (Pod | null)[];
  latest: Pod | null;
  deploys: number;
  incoming: number | null;
};

type Request = {
  env: number;
  t: number;
  back: boolean;
  slot: number;
  el: SVGCircleElement;
};

export type Snapshot = {
  commits: Tracked[];
  followed: Tracked | null;
  busy: Record<string, number>;
  clusters: ClusterState[];
  cloud: ClusterState;
  active: number;
  deployed: number;
  monitor: MonitorState;
  view: ClusterView | null;
  /** Commits that recently passed the inspected node, newest first. */
  feed: Tracked[];
  held: Tracked | null;
};

type Flight = {
  commit: Tracked;
  from: string;
  to: string;
  t: number;
  delay: number;
  dwell: number;
  dwellTotal: number;
  track: Track;
  duration: number;
  el: SVGGElement;
  body: SVGGElement;
  glyph: SVGPathElement;
  label: SVGTextElement;
  trail: SVGPathElement;
  lite: boolean;
  /** An image travelling the side branch through the registry. */
  image: boolean;
  jitter: number;
};

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>
) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const glide = (t: number) => t * 0.6 + ease(t) * 0.4;
const copy = (c: Tracked): Tracked => ({ ...c, landed: [...c.landed] });

function emptyCluster(id: string): ClusterState {
  return {
    id,
    pools: clusters.find(c => c.id === id)?.pools ?? POOLS,
    pods: Array(POOLS * POOL_SIZE).fill(null),
    latest: null,
    deploys: 0,
    incoming: null,
  };
}

export class PipelineEngine {
  private flights: Flight[] = [];
  private memory = new Map<string, Tracked>();
  private history: Tracked[] = [];
  private fleet = clusters.map(c => emptyCluster(c.id));
  private cursors = clusters.map(() => 0);
  private cloud = { ...emptyCluster(CLOUD), pods: [] as (Pod | null)[] };
  private count = 0;
  private made = new Map<Route, number>();
  private deployed = 0;
  private clock = 0;
  private listed = 0;
  private sinceEmit = 0;
  private dirty = false;
  private frame = 0;
  private last = 0;
  private running = false;
  private warming = false;
  private volume: Volume = "steady";
  private monitor = new Monitor();
  private sims = clusters.map(c => new ClusterSim(c.id));
  private watched: ClusterSim | null = null;
  private seenAlert = -1;
  private kept: Tracked | null = null;
  private held: Tracked | null = null;
  private feedNode: string | null = null;
  private parent = "4be1c09";
  private feeds: Record<string, { list: Tracked[]; since: number }> = {
    [SOURCE]: { list: [], since: 0 },
    [CI]: { list: [], since: 0 },
  };
  private followed: Tracked | null = null;
  private requests: Request[] = [];
  private calls: {
    el: SVGCircleElement;
    to: string;
    t: number;
    back: boolean;
  }[] = [];
  private nextCall = 0;
  private traffic = clusters.map((_, i) => i * 0.3);

  readonly trails = svg("g", {});
  readonly tokens = svg("g", {});

  constructor(
    private layout: Layout,
    private onChange: (snapshot: Snapshot) => void,
    private onPick: (sha: string) => void
  ) {}

  private get high() {
    return this.volume !== "steady";
  }

  private get pace() {
    return pace[this.volume];
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  destroy() {
    this.stop();
    this.trails.replaceChildren();
    this.tokens.replaceChildren();
    this.flights = [];
    this.requests = [];
    this.calls = [];
  }

  setLayout(layout: Layout) {
    this.layout = layout;
    for (const flight of this.flights) {
      this.enterLeg(flight, flight.from, flight.to);
      this.draw(flight);
    }
  }

  setVolume(volume: Volume) {
    if (volume === this.volume) return;
    const wasPlanet = this.volume === "planet";
    if (wasPlanet || volume === "planet") {
      this.deployed = 0;
      for (const c of [...this.fleet, this.cloud]) c.deploys = 0;
    }
    if (wasPlanet)
      this.flights = this.flights.filter(f => {
        if (!f.lite) return true;
        f.el.remove();
        f.commit.done = true;
        return false;
      });
    this.volume = volume;
    this.monitor.setVolume(volume);
    for (const sim of this.sims) sim.setVolume(volume);
    this.clock = this.pace.every;
    for (const flight of this.flights) {
      this.enterLeg(flight, flight.from, flight.to);
      if (this.high && flight.dwell > this.pace.dwell) {
        flight.dwell = flight.dwellTotal = this.pace.dwell;
      }
    }
    this.emit();
  }

  raiseAlert() {
    this.monitor.raise();
    this.emit();
  }

  /** Open or close the detailed view of one cluster. */
  watch(id: string | null) {
    this.watched = this.sims[clusters.findIndex(c => c.id === id)] ?? null;
    this.watched?.seed();
    this.feedNode = id && this.feeds[id] ? id : null;
    if (!this.feedNode) this.held = null;
    this.emit();
  }

  act(fn: (sim: ClusterSim) => void) {
    if (!this.watched) return;
    fn(this.watched);
    this.emit();
  }

  /** Keep a selected commit around after it leaves the recent list. */
  retain(sha: string | null) {
    this.kept = (sha && this.find(sha)) || null;
    for (const f of this.flights) this.mark(f);
    this.emit();
  }

  sample(id: string): Tracked | null {
    const live = this.flights.find(f => touches(f.commit, id))?.commit;
    if (live) return copy(live);
    const past = [...this.memory.values()].reverse().find(c => touches(c, id));
    return past ? copy(past) : null;
  }

  /** Follow one commit inside an inspector, even after it leaves the feed. */
  hold(sha: string | null) {
    this.held = (sha && this.find(sha)) || null;
    this.emit();
  }

  private find(sha: string) {
    return (
      this.memory.get(sha) ??
      (this.held?.sha === sha ? this.held : undefined) ??
      (this.kept?.sha === sha ? this.kept : undefined) ??
      Object.values(this.feeds)
        .flatMap(f => f.list)
        .find(c => c.sha === sha)
    );
  }

  private record(commit: Tracked, node: string) {
    const feed = this.feeds[node];
    if (!feed) return;
    if (this.high && feed.since < 2.5 && commit !== this.kept) return;
    feed.list = [commit, ...feed.list].slice(0, FEED);
    feed.since = 0;
  }

  has(sha: string) {
    return !!this.find(sha);
  }

  private mark(f: Flight) {
    const on = f.commit === this.kept;
    f.el.classList.toggle("is-picked", on);
    f.trail.classList.toggle("is-picked", on);
    if (on) this.tokens.append(f.el);
  }

  private create(team?: string): Tracked {
    const commit: Tracked = {
      ...makeCommit(this.count, team, route => {
        const n = this.made.get(route) ?? 0;
        this.made.set(route, n + 1);
        return n;
      }),
      seq: this.count++,
      parent: this.parent,
      at: Date.now(),
      reached: 0,
      landed: [],
      done: false,
    };
    this.parent = commit.sha;
    this.memory.set(commit.sha, commit);
    if (this.memory.size > MEMORY) {
      for (const [sha, c] of this.memory) {
        if (c.done && c !== this.kept && c !== this.followed) {
          this.memory.delete(sha);
          break;
        }
      }
    }
    return commit;
  }

  private list(commit: Tracked) {
    this.history = [commit, ...this.history].slice(0, HISTORY);
    this.listed = 0;
  }

  /** Fill the clusters and put a few commits on the road before first paint. */
  warmUp() {
    for (let i = 0; i < 12; i++) {
      const commit = this.create();
      commit.reached = commit.path.length - 1;
      commit.done = true;
      commit.at -= (12 - i) * 95000;
      for (const node of commit.path) this.record(commit, node);
      for (const target of commit.targets) this.land(commit, target);
      this.list(commit);
    }
    this.deployed = 0;
    this.clock = this.pace.every;
    this.warming = true;
    for (let i = 0; i < 160; i++) this.step(0.05);
    this.warming = false;
    for (const f of this.flights) this.draw(f);
    this.emit();
  }

  spawn(manual = false, team?: string): string | null {
    if (manual && this.activeCount() >= this.pace.max + 8) return null;
    if (!manual) this.clock -= this.pace.every;
    const commit = this.create(team);
    this.launch(
      commit,
      commit.path[0],
      commit.path[1],
      this.volume === "planet" && !manual
    );
    // In high volume the list refreshes slowly enough to stay clickable.
    if (manual || !this.high || this.listed > 2.5) this.list(commit);
    if (!this.followed || this.followed.done) this.followed = commit;
    this.dirty = true;
    if (manual) this.emit();
    return commit.sha;
  }

  private activeCount() {
    return new Set(this.flights.map(f => f.commit)).size;
  }

  private launch(
    commit: Tracked,
    from: string,
    to: string,
    lite = false,
    image = false,
    delay = 0
  ) {
    const trail = svg("path", {
      class: `pipe-trail hue-${commit.hue}`,
      pathLength: "1",
    });
    const el = svg("g", { class: `pipe-token hue-${commit.hue}` });
    const body = svg("g", { class: "pipe-token-body" });
    const hit = svg("circle", { r: "14", class: "pipe-token-hit" });
    const halo = svg("circle", { r: "11", class: "pipe-token-halo" });
    const glyph = svg("path", {
      class: "pipe-token-glyph",
      d: glyphs[image ? "image" : commit.artifacts[commit.reached].kind],
    });
    const label = svg("text", { class: "pipe-token-label", y: "-17" });
    if (lite) {
      el.append(
        svg("circle", {
          r: (2.5 + Math.random() * 2.5).toFixed(1),
          class: "pipe-spark",
        })
      );
    } else {
      body.append(halo, glyph);
      el.append(hit, body, label);
      el.addEventListener("click", () => this.onPick(commit.sha));
      this.trails.append(trail);
    }
    this.tokens.append(el);

    const flight: Flight = {
      commit,
      from,
      to,
      t: 0,
      delay,
      dwell: 0,
      dwellTotal: 1,
      track: trackFor(this.layout, from, to),
      duration: 1,
      el,
      body,
      glyph,
      label,
      trail,
      lite,
      image,
      jitter: (Math.random() - 0.5) * 10,
    };
    this.enterLeg(flight, from, to);
    this.flights.push(flight);
    this.mark(flight);
    this.draw(flight);
  }

  private enterLeg(flight: Flight, from: string, to: string) {
    flight.from = from;
    flight.to = to;
    flight.track = trackFor(this.layout, from, to);
    const base = this.layout.vertical ? 120 : 190;
    const speed =
      base *
      this.pace.speed *
      (isSink(to) && to !== CLOUD && this.layout.vertical ? 1.8 : 1);
    flight.duration = Math.max(
      0.8 / this.pace.speed,
      flight.track.length / speed
    );
    if (flight.lite) return;
    flight.trail.setAttribute("d", flight.track.d);
    const { commit } = flight;
    flight.label.textContent = flight.image
      ? `${commit.service}:${commit.sha}`
      : commit.reached < commit.path.indexOf(SOURCE)
        ? commit.service
        : commit.sha;
  }

  private land(commit: Tracked, target: string) {
    commit.landed.push(target);
    if (
      !this.warming &&
      commit.seq >= 12 &&
      (!this.high || commit === this.kept)
    )
      this.monitor.log({
        level: "info",
        env: target === CLOUD ? "platform" : clusterName(target),
        service: target === CLOUD ? "terraform" : "argocd",
        text:
          target === CLOUD
            ? `applied ${commit.resource?.name} (${commit.sha})`
            : `synced ${commit.service} to ${commit.sha}`,
      });
    const pod: Pod = {
      sha: commit.sha,
      hue: commit.hue,
      service: commit.service,
    };
    if (target === CLOUD) {
      const change = { ...pod, name: commit.resource?.name };
      this.cloud.latest = change;
      this.cloud.deploys += this.pace.weight;
      const prev = this.cloud.pods.find(p => p?.service === commit.service);
      if (!prev || prev.sha !== this.kept?.sha)
        this.cloud.pods = [...this.cloud.pods.filter(p => p !== prev), change];
      return;
    }
    const index = this.fleet.findIndex(c => c.id === target);
    const cluster = this.fleet[index];
    cluster.latest = pod;
    this.sims[index].deploy(commit, this.sims[index] === this.watched);
    cluster.deploys += this.pace.weight;
    // Spread replicas over different node pools, as the scheduler would.
    for (let i = 0; i < clusters[index].replicas; i++) {
      let slot = 0;
      // Leave the selected commit's pods in place while they are inspected.
      for (let tries = 0; tries < POOLS * POOL_SIZE; tries++) {
        const n = this.cursors[index]++ % (cluster.pools * POOL_SIZE);
        slot = (n % cluster.pools) * POOL_SIZE + Math.floor(n / cluster.pools);
        if (!this.kept || cluster.pods[slot]?.sha !== this.kept.sha) break;
      }
      cluster.pods[slot] = pod;
    }
  }

  private arrive(flight: Flight) {
    const { commit } = flight;
    this.dirty = true;
    if (flight.image) {
      if (isSink(flight.to)) {
        flight.trail.remove();
        flight.el.remove();
      } else flight.dwell = flight.dwellTotal = this.pace.dwell;
      return;
    }
    if (isSink(flight.to)) {
      this.land(commit, flight.to);
      flight.trail.remove();
      flight.el.remove();
      if (commit.landed.length === commit.targets.length) {
        commit.done = true;
        this.deployed += this.pace.weight;
      }
      return;
    }
    commit.reached++;
    this.record(commit, flight.to);
    flight.dwell = flight.dwellTotal = this.pace.dwell;
    flight.glyph.setAttribute(
      "d",
      glyphs[commit.artifacts[commit.reached].kind]
    );
    if (!this.high && !this.warming)
      flight.body.animate?.(
        [
          { transform: "scale(0.3)" },
          { transform: "scale(1.35)" },
          { transform: "scale(1)" },
        ],
        {
          duration: 520,
          delay: flight.dwell * 1000 - 120,
          easing: "ease-out",
        }
      );
  }

  private fanOut(flight: Flight, wait = 0) {
    const { commit, to, lite, image } = flight;
    const [first, ...rest] = commit.targets;
    this.enterLeg(flight, to, first);
    flight.delay = wait;
    rest.forEach((target, i) =>
      this.launch(
        commit,
        to,
        target,
        lite,
        image,
        wait + (i + 1) * this.pace.stagger
      )
    );
  }

  private depart(flight: Flight) {
    const { commit, to } = flight;
    flight.dwell = 0;
    flight.t = 0;
    this.dirty = true;
    if (flight.image) {
      // Hold the image until Argo CD has picked up the new tag.
      this.fanOut(flight, 2 * this.pace.dwell + 1.4 / this.pace.speed);
      return;
    }
    if (commit.path[commit.reached + 1] === REGISTRY) {
      if (!flight.lite || commit.seq % 4 === 0)
        this.launch(commit, to, REGISTRY, flight.lite, true);
      commit.reached++;
    }
    if (commit.reached < commit.path.length - 1) {
      this.enterLeg(flight, to, commit.path[commit.reached + 1]);
      return;
    }
    this.fanOut(flight);
  }

  private step(dt: number) {
    this.clock += dt;
    this.listed += dt;
    this.feeds[SOURCE].since += dt;
    this.feeds[CI].since += dt;
    if (this.monitor.step(dt)) this.dirty = true;
    if (this.watched?.step(dt)) this.dirty = true;
    if (this.clock >= this.pace.every) {
      let active = this.activeCount();
      while (this.clock >= this.pace.every && active < this.pace.auto) {
        this.spawn();
        active++;
      }
      if (active >= this.pace.auto) this.clock = this.pace.every;
    }

    this.serve(dt);
    this.query(dt);

    for (const flight of [...this.flights]) {
      if (flight.delay > 0) {
        flight.delay -= dt;
        continue;
      }
      if (flight.dwell > 0) {
        flight.dwell -= dt;
        if (flight.dwell <= 0) this.depart(flight);
      } else {
        flight.t = Math.min(1, flight.t + dt / flight.duration);
        if (flight.t === 1) this.arrive(flight);
      }
      if (!this.warming && flight.el.parentNode) this.draw(flight);
    }
    this.flights = this.flights.filter(f => f.el.parentNode);
  }

  /** Calls from the clusters to databases, caches and queues. */
  private query(dt: number) {
    this.nextCall -= dt * Math.min(this.pace.traffic, 8);
    if (this.nextCall <= 0) {
      this.nextCall = 0.5 + Math.random() * 0.6;
      const to =
        Math.random() < 0.6
          ? PROD
          : randomItem(clusters.filter(c => c.id !== PROD)).id;
      const el = svg("circle", { r: "2.8", class: "pipe-call" });
      this.trails.append(el);
      this.calls.push({ el, to, t: 0, back: false });
    }
    this.calls = this.calls.filter(c => {
      c.t += dt / (this.pace.trip * 1.6);
      if (c.t >= 1) {
        if (c.back) {
          c.el.remove();
          return false;
        }
        c.back = true;
        c.t = 0;
      }
      const p = pointOn(
        trackFor(this.layout, CLOUD, c.to),
        c.back ? c.t : 1 - c.t
      );
      c.el.setAttribute("cx", p.x.toFixed(1));
      c.el.setAttribute("cy", p.y.toFixed(1));
      return true;
    });
  }

  burst(id: string) {
    const env = clusters.findIndex(c => c.id === id);
    for (let i = 0; i < 6; i++) this.request(env, -i * 0.18);
  }

  private request(env: number, t = 0) {
    const live = this.fleet[env].pods.flatMap((p, i) => (p ? [i] : []));
    if (!live.length) return;
    const slot = randomItem(live);
    const el = svg("circle", { r: "3.2", class: "pipe-request" });
    this.trails.append(el);
    this.requests.push({ env, t, back: false, slot, el });
    this.drawRequest(this.requests[this.requests.length - 1]);
  }

  private drawRequest(r: Request) {
    const c = clusters[r.env];
    const track = trackFor(this.layout, c.users, r.back ? "out" : "in");
    const p = pointOn(track, r.back ? 1 - r.t : r.t);
    r.el.setAttribute("cx", p.x.toFixed(1));
    r.el.setAttribute("cy", p.y.toFixed(1));
    r.el.style.opacity = r.t < 0 ? "0" : "";
  }

  private serve(dt: number) {
    clusters.forEach((c, env) => {
      this.traffic[env] -= dt * this.pace.traffic;
      if (this.traffic[env] <= 0) {
        this.traffic[env] = c.every * (0.6 + Math.random() * 0.8);
        this.request(env);
      }
    });
    this.requests = this.requests.filter(r => {
      r.t += dt / this.pace.trip;
      if (r.t >= 1) {
        if (r.back) {
          r.el.remove();
          return false;
        }
        const cluster = this.fleet[r.env];
        const pod = cluster.pods[r.slot];
        r.back = true;
        r.t = 0;
        r.el.setAttribute("class", `pipe-request is-back hue-${pod?.hue ?? 0}`);
        if (!this.warming && this.volume !== "planet") {
          const root = this.trails.closest(".pipe-stage");
          root
            ?.querySelector(`[data-pod="${cluster.id}-${r.slot}"]`)
            ?.animate?.([{ scale: 1.45 }, { scale: 1 }], {
              duration: 350,
              easing: "ease-out",
            });
        }
      }
      this.drawRequest(r);
      return true;
    });
  }

  private tick = (now: number) => {
    if (!this.running) return;
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    this.step(dt);
    this.sinceEmit += dt;
    if (this.dirty && (!this.high || this.sinceEmit > 0.15)) this.emit();
    this.frame = requestAnimationFrame(this.tick);
  };

  private draw(flight: Flight) {
    const { track } = flight;
    const e = this.high ? flight.t : glide(flight.t);
    const p = pointOn(track, e);
    flight.el.setAttribute(
      "transform",
      `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`
    );
    if (flight.lite) {
      const j = flight.jitter * Math.sin(Math.PI * flight.t);
      flight.el.setAttribute(
        "transform",
        `translate(${(p.x + j).toFixed(1)} ${(p.y - j).toFixed(1)})`
      );
      flight.el.style.display = flight.delay > 0 ? "none" : "";
      return;
    }
    const tail = Math.min(0.35, (this.high ? 36 : 60) / track.length);
    const docked = flight.dwell > 0 || flight.delay > 0;
    const head =
      flight.dwell > 0 ? 1 + (1 - flight.dwell / flight.dwellTotal) * tail : e;
    flight.trail.style.strokeDasharray = `${tail} 2`;
    flight.trail.style.strokeDashoffset = String(tail - head);
    flight.el.classList.toggle("is-docked", docked);
    if (this.high && flight.commit !== this.kept) return;
    const near = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y) < 48;
    const { samples } = track;
    flight.label.classList.toggle("is-flipped", p.x > this.layout.width - 100);
    flight.label.classList.toggle(
      "is-hidden",
      near(samples[0]) || near(samples[samples.length - 1]) || isSink(flight.to)
    );
  }

  private emit() {
    this.dirty = false;
    this.sinceEmit = 0;
    const busy: Record<string, number> = {};
    const incoming: Record<string, number> = {};
    for (const f of this.flights) {
      if (f.commit.reached === 0 && f.t < 0.5) busy[f.from] = f.commit.hue;
      if (f.dwell > 0 || (f.lite && !isSink(f.to))) {
        busy[f.to] = f.commit.hue;
      } else if (isSink(f.to) && f.delay <= 0) incoming[f.to] = f.commit.hue;
    }
    if (this.followed?.done) {
      // Hand over to a commit that still has most of its trip ahead.
      const next = this.flights.find(f => f.commit.reached <= 1);
      if (next) this.followed = next.commit;
    }
    const list = this.history.map(copy);
    if (this.kept && !this.history.includes(this.kept))
      list.push(copy(this.kept));
    const monitor = this.monitor.state();
    const latest = monitor.alerts[0];
    if (latest && latest.id !== this.seenAlert) {
      this.seenAlert = latest.id;
      const sim = this.sims[clusters.findIndex(c => c.id === latest.target)];
      if (sim && sim === this.watched && latest.firing) sim.incident();
    }
    this.onChange({
      view: this.watched?.view() ?? null,
      feed: this.feedNode ? this.feeds[this.feedNode].list.map(copy) : [],
      held: this.held && copy(this.held),
      commits: list,
      followed: this.followed && copy(this.followed),
      busy,
      clusters: this.fleet.map(c => ({
        ...c,
        pods: [...c.pods],
        incoming: incoming[c.id] ?? null,
      })),
      cloud: {
        ...this.cloud,
        pods: [...this.cloud.pods],
        incoming: incoming[CLOUD] ?? null,
      },
      active: this.activeCount() * this.pace.weight,
      deployed: this.deployed,
      monitor,
    });
  }
}
