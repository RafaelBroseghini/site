import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
} from "react";
import pipelineCss from "@/styles/pipeline.css?url";
import clusterCss from "@/styles/cluster.css?url";
import { ensureStylesheet } from "@/scripts/loadCss";
import { CLOUD, POLICY, REGISTRY } from "@/data/nodes";

ensureStylesheet(pipelineCss);
ensureStylesheet(clusterCss);
import {
  resources,
  isTeam,
  isFeed,
  teams,
  clusterName,
  clusterForUsers,
  isInternet,
  lanes,
  clusters,
  desktopLayout,
  edges,
  isSink,
  mobileLayout,
  nameOf,
  roleOf,
  routeEdges,
  routes,
  touches,
  trackFor,
  type Box,
  type Volume,
  languages,
} from "@/data/pipeline";
import { Glyph } from "../icons";
import { POOL_SIZE, PipelineEngine, type Snapshot } from "./engine";
import { short } from "./monitor";
import MonitorPanel from "./MonitorPanel";
import ClusterDetail from "./ClusterDetail";
import Modal from "./Modal";
import { NodeIcon, PlayButton } from "./ui";

const loadInspector = () => import("./inspect/Inspector");
const Inspector = lazy(loadInspector);
const isCluster = (id: string) => clusters.some(c => c.id === id);

const volumes: [Volume, string][] = [
  ["steady", "Steady"],
  ["high", "High volume"],
  ["planet", "Planet scale volume"],
];

const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");

type PipelineProps = {
  focusTarget?: string | null;
  onClearFocus?: () => void;
};

type ViewProps = {
  engine: PipelineEngine;
  snap: Snapshot;
  vertical: boolean;
  picked: string | null;
  setPicked: (sha: string | null) => void;
  pick: (sha: string) => void;
  focusTarget?: string | null;
  onClearFocus?: () => void;
};

export default function Pipeline({
  focusTarget = null,
  onClearFocus,
}: PipelineProps) {
  const [live, setLive] = useState<{
    engine: PipelineEngine;
    snap: Snapshot;
  } | null>(null);
  const [vertical, setVertical] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const pick = useCallback((sha: string) => {
    setPicked(current => (current === sha ? null : sha));
  }, []);

  useLayoutEffect(() => {
    ensureStylesheet(pipelineCss);
    ensureStylesheet(clusterCss);
    const media = window.matchMedia("(max-width: 959px)");
    const layout = () => (media.matches ? mobileLayout : desktopLayout);
    const engine: PipelineEngine = new PipelineEngine(
      layout(),
      snap => setLive({ engine, snap }),
      pick
    );
    const sync = () => {
      setVertical(media.matches);
      engine.setLayout(layout());
    };
    sync();
    media.addEventListener("change", sync);
    engine.warmUp();
    const preload = setTimeout(loadInspector, 2000);
    return () => {
      clearTimeout(preload);
      media.removeEventListener("change", sync);
      engine.destroy();
    };
  }, [pick]);

  return (
    live && (
      <View
        {...live}
        vertical={vertical}
        picked={picked}
        setPicked={setPicked}
        pick={sha => live.engine.has(sha) && pick(sha)}
        focusTarget={focusTarget}
        onClearFocus={onClearFocus}
      />
    )
  );
}

function View({
  engine,
  snap,
  vertical,
  picked,
  setPicked,
  pick,
  focusTarget,
  onClearFocus,
}: ViewProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(true);
  const [volume, setVolume] = useState<Volume>("steady");
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const high = volume !== "steady";
  const planet = volume === "planet";
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [monitorFocused, setMonitorFocused] = useState(false);
  const [modal, setModal] = useState<{ id: string; sub: string | null } | null>(
    null
  );

  useEffect(() => {
    if (focusTarget === "monitor") {
      setPinned(null);
      setPicked(null);
      setMonitorFocused(true);
      const monitorEl =
        rootRef.current?.querySelector<HTMLElement>(".pipe-monitor");
      monitorEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } else if (focusTarget) {
      setMonitorFocused(false);
      setPicked(null);
      setPinned(focusTarget);
    } else {
      setMonitorFocused(false);
      setPinned(null);
    }
  }, [focusTarget, setPicked]);

  const layout = vertical ? mobileLayout : desktopLayout;
  const attachTrails = useCallback(
    (el: SVGGElement | null) => el?.append(engine.trails),
    [engine]
  );
  const attachTokens = useCallback(
    (el: SVGGElement | null) => el?.append(engine.tokens),
    [engine]
  );

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting)
    );
    if (rootRef.current) observer.observe(rootRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (playing && (visible || modal)) engine.start();
    else engine.stop();
  }, [engine, playing, visible, modal]);

  useEffect(() => {
    engine.retain(picked);
  }, [engine, picked]);

  useEffect(() => {
    engine.setVolume(volume);
  }, [engine, volume]);

  const push = (team?: string) => {
    const sha = engine.spawn(true, team);
    if (!sha) return;
    close();
    setPlaying(true);
    setPicked(sha);
  };

  const close = useCallback(() => {
    engine.watch(null);
    setModal(null);
  }, [engine]);

  const inspect = (id: string, sub: string | null = null) => {
    setHovered(null);
    engine.watch(id);
    if (!modal && isFeed(id) && picked) engine.hold(picked);
    setModal({ id, sub });
  };

  const hoverProps = (id: string) => ({
    onMouseEnter: () => setHovered(id),
    onMouseLeave: () => setHovered(null),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(":focus-visible")) setHovered(id);
    },
    onBlur: () => setHovered(null),
  });

  const selected = snap.commits.find(c => c.sha === picked) ?? null;
  const focus = hovered ?? pinned;
  const audience = clusterForUsers(focus);
  const focusTool = audience?.id ?? focus;
  const focusCluster = [...snap.clusters, snap.cloud].find(
    c => c.id === focusTool
  );

  const sampled = useMemo(
    () => (focusTool ? (engine.sample(focusTool) ?? null) : null),
    [engine, focusTool]
  );

  const followed =
    selected ||
    (focusTool &&
      !(snap.followed && touches(snap.followed, focusTool)) &&
      snap.commits.find(c => touches(c, focusTool))) ||
    sampled ||
    snap.followed;

  const highlight = useMemo(() => {
    if (focusTool) {
      const through = routes.filter(
        r => r.path.includes(focusTool) || r.targets.flat().includes(focusTool)
      );
      const targetsOf = (r: (typeof routes)[number]) =>
        isSink(focusTool) ? [focusTool] : r.targets.flat();
      return {
        edges: new Set(through.flatMap(r => routeEdges(r.path, targetsOf(r)))),
        nodes: new Set(through.flatMap(r => [...r.path, ...targetsOf(r)])),
        hue: null as number | null,
      };
    }
    if (selected)
      return {
        edges: new Set(routeEdges(selected.path, selected.targets)),
        nodes: new Set([...selected.path, ...selected.targets]),
        hue: selected.hue as number | null,
      };
    return null;
  }, [focusTool, selected]);

  const travelled =
    selected && !focusTool
      ? new Set(
          routeEdges(
            selected.path.slice(0, selected.reached + 1),
            selected.landed
          )
        )
      : null;

  const pct = (x: number, y: number) => ({
    left: `${(x / layout.width) * 100}%`,
    top: `${(y / layout.height) * 100}%`,
  });
  const box = (b: Box) => ({
    ...pct(b.x, b.y),
    width: `${(b.w / layout.width) * 100}%`,
    height: `${(b.h / layout.height) * 100}%`,
  });
  const viewBox = `0 0 ${layout.width} ${layout.height}`;
  const recent = snap.commits.slice(0, high ? 3 : 6);

  // Highlighted edges go last so they sit on top of the shared trunk.
  const orderedEdges = highlight
    ? [...edges].sort(
        (a, b) =>
          Number(highlight.edges.has(a.key)) -
          Number(highlight.edges.has(b.key))
      )
    : edges;

  const alertFor = (id: string) =>
    snap.monitor.alerts.find(a => a.firing && a.target === id);
  const alertClass = (id: string) => {
    const a = alertFor(id);
    return a && `alert-${a.level}`;
  };
  const modalId = modal?.id;
  const example = useMemo(
    () => (modalId ? (engine.sample(modalId) ?? null) : null),
    [engine, modalId]
  );

  const services = focusCluster
    ? [
        ...new Map(
          focusCluster.pods.flatMap(p => (p ? [[p.service, p] as const] : []))
        ).values(),
      ]
    : [];

  return (
    <div
      className={cx(
        "pipe",
        high && "is-high",
        planet && "is-planet",
        !playing && "is-paused"
      )}
      ref={rootRef}
    >
      <div className="pipe-bar">
        <button type="button" className="pipe-push" onClick={() => push()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Push a commit
        </button>
        <div className="pipe-feed">
          {high && (
            <p className="pipe-stats">
              <span>
                <strong>{short(snap.active)}</strong> in flight
              </span>
              <span>
                <strong>{short(snap.deployed)}</strong> deployed
              </span>
            </p>
          )}
          <ul className="pipe-recent" aria-label="Recent commits">
            {recent.map(c => (
              <li key={c.sha}>
                <button
                  type="button"
                  className={`pipe-sha hue-${c.hue}`}
                  aria-pressed={c.sha === picked}
                  title={c.message}
                  onClick={() => pick(c.sha)}
                >
                  <Glyph kind={c.artifacts[c.reached].kind} />
                  {c.sha}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="pipe-controls">
          <div className="pipe-volume" role="group" aria-label="Commit volume">
            {volumes.map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                data-mode={mode}
                aria-pressed={volume === mode}
                onClick={() => {
                  setVolume(mode);
                  setPlaying(true);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <PlayButton
            playing={playing}
            label={playing ? "Pause animation" : "Play animation"}
            onClick={() => setPlaying(p => !p)}
          />
        </div>
      </div>

      {modal && (
        <Modal
          label={`${nameOf(modal.id)} details`}
          wide={isCluster(modal.id) || isFeed(modal.id)}
          onClose={close}
        >
          {isCluster(modal.id) ? (
            snap.view && (
              <ClusterDetail
                view={snap.view}
                volume={volume}
                alert={alertFor(modal.id)}
                act={fn => engine.act(fn)}
                onSwitch={id => inspect(id)}
                onClose={close}
                onTrace={sha => {
                  close();
                  if (engine.has(sha)) setPicked(sha);
                }}
              />
            )
          ) : (
            <Suspense fallback={<div className="ix-loading" />}>
              <Inspector
                key={modal.id}
                id={modal.id}
                sub={modal.sub}
                volume={volume}
                commit={
                  (selected && touches(selected, modal.id) && selected) ||
                  example
                }
                alert={alertFor(modal.id)}
                onGo={id => inspect(id)}
                onClose={close}
                onPush={push}
                onBurst={id => {
                  setPlaying(true);
                  engine.burst(id);
                }}
                feed={snap.feed}
                held={snap.held}
                onPin={sha => engine.hold(sha)}
                onTrace={sha => {
                  if (sha && engine.has(sha)) {
                    engine.retain(sha);
                    setPinned(null);
                    setPicked(sha);
                  } else setPinned(modal.id);
                  close();
                }}
              />
            </Suspense>
          )}
        </Modal>
      )}

      <div className="pipe-canvas">
        <div
          className={cx(
            "pipe-stage",
            vertical && "is-vertical",
            highlight && "has-focus"
          )}
          style={
            {
              aspectRatio: `${layout.width} / ${layout.height}`,
              "--units": layout.width,
            } as CSSProperties
          }
        >
          <svg className="pipe-layer" viewBox={viewBox} aria-hidden="true">
            {layout.groups.map(g => (
              <g key={g.name}>
                {g.span > 0 && (
                  <rect
                    className="pipe-zone"
                    x={g.x - g.span / 2 - 6}
                    y={g.y + 22}
                    width={g.span + 12}
                    height={layout.height - (g.y + 30)}
                    rx={14}
                  />
                )}
                <text className="pipe-group" x={g.x} y={g.y}>
                  {g.name}
                </text>
                {g.span > 0 && (
                  <path
                    className="pipe-rule"
                    d={`M${g.x - g.span / 2} ${g.y + 13}h${g.span}`}
                  />
                )}
              </g>
            ))}
            {!layout.vertical && layout.nodes[POLICY] && (
              <g className="pipe-gate">
                <text
                  className="pipe-group pipe-gate-title"
                  x={layout.nodes[POLICY].x}
                  y={22}
                >
                  Gate
                </text>
                <line
                  className="pipe-gate-line"
                  x1={layout.nodes[POLICY].x}
                  y1={42}
                  x2={layout.nodes[POLICY].x}
                  y2={layout.height - 14}
                />
              </g>
            )}
            {layout.telemetry.map(t => (
              <path
                key={t.x}
                className="pipe-telemetry"
                d={`M${t.x} ${t.y}V${layout.height + 16}`}
              />
            ))}
            {orderedEdges.map(edge => {
              const on = highlight?.edges.has(edge.key);
              return (
                <path
                  key={edge.key}
                  className={cx(
                    "pipe-edge",
                    edge.from === REGISTRY && "is-pull",
                    on && "is-on",
                    on && highlight?.hue != null && `hue-${highlight.hue}`,
                    on && travelled && !travelled.has(edge.key) && "is-ahead"
                  )}
                  d={trackFor(layout, edge.from, edge.to).d}
                />
              );
            })}
            {clusters.map(c => (
              <path
                key={c.id}
                className={cx(
                  "pipe-dep",
                  highlight && "is-dim",
                  (focusTool === c.id || focusTool === CLOUD) && "is-on"
                )}
                d={trackFor(layout, CLOUD, c.id).d}
              />
            ))}
            {clusters.map(c => (
              <g
                key={c.users}
                className={cx(
                  "pipe-lane",
                  highlight && !highlight.nodes.has(c.id) && "is-dim",
                  focusTool === c.id && "is-on"
                )}
              >
                {lanes.map(lane => (
                  <path
                    key={lane}
                    className={lane === "out" ? "is-out" : undefined}
                    d={trackFor(layout, c.users, lane).d}
                  />
                ))}
              </g>
            ))}
            <g ref={attachTrails} />
          </svg>

          <ul
            className="pipe-fleet"
            aria-label="Cloud infrastructure and clusters"
          >
            {[snap.cloud, ...snap.clusters].map(c => {
              const cloud = c.id === CLOUD;
              const running = c.pods.filter(Boolean).length;
              return (
                <li
                  key={c.id}
                  onClick={() => inspect(c.id)}
                  className={cx(
                    "pipe-cluster",
                    c.incoming != null && `is-incoming hue-${c.incoming}`,
                    highlight && !highlight.nodes.has(c.id) && "is-dim",
                    highlight?.nodes.has(c.id) && "is-on",
                    highlight?.nodes.has(c.id) &&
                      highlight.hue != null &&
                      `hue-${highlight.hue}`,
                    pinned === c.id && "is-pinned",
                    alertClass(c.id)
                  )}
                  style={box(layout.clusters[c.id])}
                >
                  <button
                    type="button"
                    className="pipe-cluster-head"
                    aria-haspopup="dialog"
                    aria-label={`Look inside ${cloud ? "cloud infra" : `the ${clusterName(c.id)} cluster`}`}
                    title="Click to look inside"
                    {...hoverProps(c.id)}
                  >
                    <NodeIcon id={c.id} />
                    <strong>{clusterName(c.id)}</strong>
                    <span className="pipe-cluster-status">
                      {cloud
                        ? c.incoming != null
                          ? "Applying"
                          : "Applied"
                        : c.incoming != null
                          ? "Deploying"
                          : "Synced"}
                    </span>
                  </button>
                  {cloud ? (
                    <div className="pipe-resources">
                      {resources.map(r => {
                        const change = c.pods.find(p => p?.service === r.id);
                        return (
                          <button
                            key={planet ? r.id : `${r.id}-${change?.sha ?? ""}`}
                            type="button"
                            title={
                              change ? `${change.name} ${change.sha}` : r.name
                            }
                            className={cx(
                              "pipe-resource",
                              change && `is-live hue-${change.hue}`,
                              change &&
                                change.sha === c.latest?.sha &&
                                "is-latest",
                              change && change.sha === picked && "is-picked",
                              selected && change?.sha !== picked && "is-other"
                            )}
                            onClick={e => {
                              e.stopPropagation();
                              inspect(c.id, r.id);
                            }}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d={r.icon} />
                            </svg>
                            {r.name}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="pipe-pools" aria-hidden="true">
                      {Array.from({ length: c.pools }, (_, pool) => (
                        <div key={pool} className="pipe-pool">
                          {c.pods
                            .slice(pool * POOL_SIZE, (pool + 1) * POOL_SIZE)
                            .map((pod, i) => (
                              <span
                                data-pod={`${c.id}-${pool * POOL_SIZE + i}`}
                                key={planet ? i : `${i}-${pod?.sha ?? ""}`}
                                title={
                                  pod ? `${pod.service} ${pod.sha}` : undefined
                                }
                                className={
                                  pod
                                    ? cx(
                                        "pipe-pod",
                                        `hue-${pod.hue}`,
                                        pod.sha === picked && "is-picked",
                                        selected &&
                                          pod.sha !== picked &&
                                          "is-other"
                                      )
                                    : "pipe-pod is-empty"
                                }
                              />
                            ))}
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="pipe-cluster-foot">
                    {cloud ? (
                      <code className="pipe-resource-name">
                        {c.latest?.name}
                      </code>
                    ) : (
                      <span>
                        {planet
                          ? short(
                              clusters.find(k => k.id === c.id)?.scale.pods ?? 0
                            )
                          : running}{" "}
                        pods
                      </span>
                    )}
                    {c.latest && (
                      <code className={`hue-${c.latest.hue}`}>
                        {c.latest.sha}
                      </code>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>

          <svg
            className="pipe-layer pipe-tokens"
            viewBox={viewBox}
            aria-hidden="true"
          >
            <g ref={attachTokens} />
          </svg>

          <ul className="pipe-nodes" aria-label="Stack">
            {Object.entries(layout.nodes)
              .filter(([id]) => !isSink(id))
              .map(([id, p]) => {
                const busy = snap.busy[id];
                const env = clusterForUsers(id);
                const net = isInternet(id);
                const lang = !!languages[id];
                const team = teams.findIndex(t => t.id === id);
                return (
                  <li key={id} style={pct(p.x, p.y)}>
                    <button
                      type="button"
                      className={cx(
                        "pipe-node",
                        env && (net ? "is-internet" : "is-users"),
                        lang && "is-lang",
                        id === POLICY && "is-policy",
                        alertClass(id),
                        team >= 0 && `is-team hue-${team}`,
                        `label-${layout.labels[id] ?? "below"}`,
                        busy != null && `is-busy hue-${busy}`,
                        highlight &&
                          !highlight.nodes.has(env?.id ?? id) &&
                          "is-dim",
                        id === pinned && "is-pinned"
                      )}
                      aria-haspopup={lang ? undefined : "dialog"}
                      aria-pressed={lang ? pinned === id : undefined}
                      aria-label={
                        isTeam(id)
                          ? `${nameOf(id)} team`
                          : net
                            ? `Internet connection to ${env?.name}`
                            : undefined
                      }
                      {...hoverProps(id)}
                      onClick={() =>
                        lang
                          ? setPinned(pinned === id ? null : id)
                          : inspect(id)
                      }
                    >
                      <span className="pipe-circle">
                        <NodeIcon id={id} />
                      </span>
                      {!net && (
                        <span className="pipe-label">
                          {nameOf(id)}
                          {env && <small>{env.rate[volume]}</small>}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
          </ul>
        </div>
      </div>

      <MonitorPanel
        state={snap.monitor}
        focused={monitorFocused}
        onHover={setHovered}
        onSelect={id => inspect(id)}
        onRaise={() => engine.raiseAlert()}
      />

      <div
        className={cx(
          "pipe-detail",
          open && "is-open",
          followed && `hue-${followed.hue}`
        )}
      >
        <div className="pipe-detail-head">
          <button
            type="button"
            className="pipe-detail-toggle"
            aria-expanded={open}
            aria-controls={detailId}
            onClick={() => setOpen(o => !o)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
            <span className="pipe-detail-title">
              {open ? "Hide details" : "Commit details"}
            </span>
          </button>
          <p className="pipe-detail-summary">
            {focusTool ? (
              <>
                <strong>{nameOf(focus ?? focusTool)}</strong>
                <span>
                  {audience
                    ? isInternet(focus)
                      ? `Carries traffic between ${audience.audience.toLowerCase()} and ${audience.name}. Click to look inside`
                      : `${audience.access}. Click to look inside`
                    : focusCluster
                      ? `${short(focusCluster.deploys)} changes ${focusCluster.id === CLOUD ? "applied to the cloud resources the clusters use" : "delivered to this cluster"}`
                      : isTeam(focusTool)
                        ? `${roleOf(focusTool)}. Click to look inside`
                        : roleOf(focusTool)}
                </span>
              </>
            ) : followed && (open || selected) ? (
              <>
                <code>{followed.sha}</code>
                <span>{followed.message}</span>
              </>
            ) : null}
          </p>
          {(selected || pinned || monitorFocused) && (
            <button
              type="button"
              className="pipe-link"
              onClick={() => {
                if (selected) setPicked(null);
                else {
                  setPinned(null);
                  setMonitorFocused(false);
                  onClearFocus?.();
                }
              }}
            >
              Clear
            </button>
          )}
        </div>
        <div id={detailId} className="pipe-detail-body" hidden={!open}>
          {focusCluster && !selected ? (
            <ul className="pipe-services">
              {services.map(s => (
                <li key={s.service}>
                  <button
                    type="button"
                    className={`hue-${s.hue}`}
                    onClick={() => {
                      setPinned(null);
                      setHovered(null);
                      pick(s.sha);
                    }}
                  >
                    <Glyph kind={s.name ? "infra" : "pods"} />
                    <span className="pipe-step-label">
                      {s.name ?? s.service}
                    </span>
                    <code>{s.sha}</code>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            followed && (
              <ol className="pipe-steps">
                {followed.artifacts.map((a, i) => {
                  const last = i === followed.artifacts.length - 1;
                  const done = last ? followed.done : i <= followed.reached;
                  return (
                    <li
                      key={i}
                      className={cx(
                        done && "is-done",
                        followed.path[i] === focusTool && "is-current"
                      )}
                    >
                      <Glyph kind={a.kind} />
                      <span className="pipe-step-label">{a.label}</span>
                      <code>{a.name}</code>
                    </li>
                  );
                })}
              </ol>
            )
          )}
        </div>
      </div>
    </div>
  );
}
