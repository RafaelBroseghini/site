import { useEffect, useMemo, useState, type ReactNode } from "react";
import inspectCss from "@/styles/inspect.css?url";
import { ensureStylesheet } from "@/scripts/loadCss";
import {
  ADDONS,
  ARGO,
  CLOUD,
  CLOUD_API,
  GITOPS,
  LLMS,
  POLICY,
  REGISTRY,
  TERRAFORM,
} from "@/data/nodes";
import {
  PROD,
  clusterForUsers,
  isFeed,
  isInternet,
  isTeam,
  languages,
  makeCommit,
  nameOf,
  roleOf,
  routes,
  teams,
  type Commit,
  type Volume,
} from "@/data/pipeline";
import {
  AlertBanner,
  CloseButton,
  NodeIcon,
  PlayButton,
  type AlertInfo,
} from "../ui";
import { Inspect, fmt, scaleOf, speedOf, useClock } from "./kit";
import type { Tracked } from "../engine";
import { CommitBrowser } from "./commits";
import InternetView from "./internet";
import { LlmView, TeamView } from "./develop";
import {
  AddonsView,
  ArgoView,
  GitOpsView,
  PolicyView,
  RegistryView,
} from "./deliver";
import { CloudApiView, CloudView, TerraformView, UsersView } from "./infra";

const views: Record<string, () => ReactNode> = {
  [LLMS]: LlmView,
  [ADDONS]: AddonsView,
  [POLICY]: PolicyView,
  [REGISTRY]: RegistryView,
  [GITOPS]: GitOpsView,
  [ARGO]: ArgoView,
  [TERRAFORM]: TerraformView,
  [CLOUD_API]: CloudApiView,
};

ensureStylesheet(inspectCss);

type Props = {
  id: string;
  sub: string | null;
  volume: Volume;
  commit: Commit | null;
  alert?: AlertInfo;
  onGo: (id: string) => void;
  onClose: () => void;
  onPush: (team: string) => void;
  onBurst: (id: string) => void;
  onTrace: (sha?: string) => void;
  feed: Tracked[];
  held: Tracked | null;
  onPin: (sha: string | null) => void;
};

export default function Inspector(props: Props) {
  useEffect(() => {
    ensureStylesheet(inspectCss);
  }, []);
  const { id, sub, volume, alert, onGo, onClose } = props;
  const [running, setRunning] = useState(true);
  const t = useClock(running, speedOf[volume]);
  const env = clusterForUsers(id);
  const team = teams.findIndex(x => x.id === id);
  const browsing = isFeed(id);
  const held = browsing && props.held?.path.includes(id) ? props.held : null;
  const current = browsing ? (held ?? props.feed[0]) : undefined;
  const fallback = useMemo(() => {
    if (props.commit) return props.commit;
    const i = routes.findIndex(
      r => r.path.includes(id) || r.targets.flat().includes(id)
    );
    return makeCommit(Math.max(0, i));
    // Keep one example commit for as long as this node is open.
  }, [id]);
  const commit = current ?? fallback;

  const hue = team >= 0 ? team : current?.hue;
  let title = nameOf(id);
  let blurb = roleOf(id);
  let body: ReactNode;
  if (isTeam(id)) {
    title = `${title} team`;
    body = <TeamView />;
  } else if (browsing) {
  } else if (id === CLOUD) {
    blurb =
      "The databases, queues and other cloud resources the clusters run on";
    body = <CloudView initial={sub} />;
  } else if (env && isInternet(id)) {
    blurb = `Carries every request from ${env.audience.toLowerCase()} across the network to the ${env.name} cluster`;
    body = <InternetView />;
  } else if (env) {
    blurb = env.access;
    body = <UsersView onBurst={props.onBurst} />;
  } else {
    const View = views[id];
    body = <View />;
  }

  const stops = commit.path.filter(
    n =>
      !languages[n] &&
      (id === REGISTRY ? n !== GITOPS && n !== ARGO : n !== REGISTRY)
  );
  const at = stops.indexOf(id);
  const prev = env
    ? isInternet(id)
      ? env.users
      : null
    : at > 0
      ? stops[at - 1]
      : id === CLOUD
        ? CLOUD_API
        : null;
  const next = env
    ? isInternet(id)
      ? env.id
      : env.internet
    : at >= 0
      ? (stops[at + 1] ?? commit.targets[0])
      : id === CLOUD
        ? PROD
        : null;

  const ctx = {
    id,
    t,
    volume,
    commit,
    n: (v: number) => fmt(v * scaleOf[volume]),
    go: onGo,
  };
  return (
    <Inspect.Provider value={ctx}>
      <div className={hue == null ? "ix" : `ix hue-${hue}`}>
        <header className="ix-head">
          <div>
            <h3>
              <NodeIcon id={id} />
              {title}
            </h3>
            <p>{blurb}</p>
          </div>
          <PlayButton
            playing={running}
            label={running ? "Pause" : "Play"}
            onClick={() => setRunning(r => !r)}
          />
          <CloseButton label="Close" onClick={onClose} />
        </header>
        <div className="ix-body">
          {alert && <AlertBanner alert={alert} />}
          {current ? (
            <CommitBrowser
              node={id}
              feed={props.feed}
              current={current}
              pinned={!!held}
              onPin={props.onPin}
            />
          ) : (
            <div className="ix-grid">{body}</div>
          )}
        </div>
        <footer className="ix-foot">
          {prev && (
            <button type="button" className="ix-btn" onClick={() => onGo(prev)}>
              ← {nameOf(prev)}
            </button>
          )}
          <div className="ix-chips">
            {isTeam(id) && (
              <button
                type="button"
                className="ix-btn is-primary"
                onClick={() => props.onPush(id)}
              >
                Push a commit
              </button>
            )}
            <button
              type="button"
              className="ix-btn"
              onClick={() => props.onTrace(held?.sha)}
            >
              {held ? "Trace commit" : "Trace on diagram"}
            </button>
          </div>
          {next && (
            <button
              type="button"
              className="ix-btn is-end"
              onClick={() => onGo(next)}
            >
              {nameOf(next)} →
            </button>
          )}
        </footer>
      </div>
    </Inspect.Provider>
  );
}
