import { useState, type ReactNode } from "react";
import { CI, SOURCE } from "@/data/nodes";
import { nameOf } from "@/data/pipeline";
import type { Tracked } from "../engine";
import { duration, infoFor, type CommitInfo } from "./commitInfo";
import {
  Bar,
  Card,
  Code,
  Graph,
  Pill,
  Rows,
  Stats,
  Tabs,
  stateAt,
  useCtx,
} from "./kit";

function ago(at: number) {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 5) return "just now";
  return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)}m ago`;
}

function statusOf(c: Tracked) {
  if (c.done) return c.kind === "infra" ? "Applied" : "Deployed";
  if (c.reached === c.path.length - 1) return "Deploying";
  return nameOf(c.path[c.reached]);
}

const riskTone: Record<string, string> = {
  Low: "ok",
  Medium: "warn",
  High: "crit",
};

const Delta = ({ added, removed }: { added: number; removed: number }) => (
  <span className="ix-delta">
    <b className="ix-add">+{added}</b> <b className="ix-del">−{removed}</b>
  </span>
);

const Meta = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="ix-meta">
    {items.map(([k, v]) => (
      <div key={k}>
        <dt>{k}</dt>
        <dd>{v}</dd>
      </div>
    ))}
  </dl>
);

function Diffs({ info }: { info: CommitInfo }) {
  return (
    <Card
      title={`${info.files.length} files changed`}
      aside={<Delta added={info.added} removed={info.removed} />}
      wide
    >
      {info.files.map(f => (
        <Code
          key={f.path}
          diff
          file={f.path}
          src={f.src}
          start={f.start}
          aside={<Delta added={f.added} removed={f.removed} />}
        />
      ))}
    </Card>
  );
}

type FeedProps = {
  node: string;
  feed: Tracked[];
  current: Tracked;
  pinned: boolean;
  onPin: (sha: string | null) => void;
};

export function CommitBrowser({
  node,
  feed,
  current,
  pinned,
  onPin,
}: FeedProps) {
  const ci = node === CI;
  const [tab, setTab] = useState<Tab>("Run");
  const info = infoFor(current);
  const list = feed.some(c => c.sha === current.sha)
    ? feed
    : [current, ...feed];
  return (
    <div className="ix-split">
      <aside className="ix-feed" aria-label={ci ? "Live runs" : "Live commits"}>
        <div className="ix-mode" role="group" aria-label="Viewing mode">
          <button
            type="button"
            aria-pressed={!pinned}
            onClick={() => onPin(null)}
          >
            Live
          </button>
          <button
            type="button"
            aria-pressed={pinned}
            onClick={() => onPin(current.sha)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 4h6l-1 6 4 4H6l4-4zM12 14v6" />
            </svg>
            Pinned
          </button>
        </div>
        <p className="ix-note">
          {pinned
            ? `Holding ${current.sha}. Switch to Live to follow new ${ci ? "runs" : "commits"}.`
            : `Following the newest ${ci ? "run" : "commit"}. Pick one to pin it.`}
        </p>
        <ul>
          {list.map(c => {
            const m = infoFor(c);
            return (
              <li key={c.sha} className={`hue-${c.hue}`}>
                <button
                  type="button"
                  aria-pressed={c.sha === current.sha}
                  onClick={() => onPin(c.sha)}
                >
                  <strong>{c.message}</strong>
                  <span>
                    <code>{ci ? `#${m.ci.run}` : c.sha}</code> {m.subject}
                  </span>
                  <span className="ix-feed-foot">
                    <span className={c.done ? "" : "is-moving"}>
                      {statusOf(c)}
                    </span>
                    {ci ? (
                      <span>{duration(m.ci.total)}</span>
                    ) : (
                      <Delta added={m.added} removed={m.removed} />
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      <div className={`ix-grid hue-${current.hue}`}>
        <section className="ix-commit is-wide">
          <div className="ix-chips">
            <Pill tone="hue">{info.type}</Pill>
            <code>{current.sha}</code>
            <span className="ix-note">
              {info.author} committed {ago(current.at)}
            </span>
            <Pill tone="idle">{pinned ? "Pinned" : "Live"}</Pill>
          </div>
          <h4>{current.message}</h4>
          <p className="ix-note">{info.why}</p>
          <p className="ix-ref">
            <code>{info.repo}</code>
            <code>{info.branch}</code> → <code>main</code>
          </p>
        </section>
        {ci ? (
          <RunDetail
            key={current.sha}
            c={current}
            info={info}
            fast={!pinned}
            tab={tab}
            setTab={setTab}
          />
        ) : (
          <CommitDetail c={current} info={info} />
        )}
      </div>
    </div>
  );
}

function CommitDetail({ c, info }: { c: Tracked; info: CommitInfo }) {
  const stagesAfter = c.path.slice(c.path.indexOf(SOURCE));
  const at = c.reached - c.path.indexOf(SOURCE);
  const dots = Array.from(
    { length: info.commitsOnBranch },
    (_, i) => 270 + (i * 220) / Math.max(1, info.commitsOnBranch - 1)
  );
  return (
    <>
      <Card
        title="Metadata"
        aside={<Pill tone={riskTone[info.risk]}>{info.risk} risk</Pill>}
        wide
      >
        <Meta
          items={[
            ["Author", info.author],
            ["Team", info.team],
            ["Reviewers", info.reviewers.join(", ")],
            ["Pull request", `#${info.pr}`],
            ["Ticket", info.ticket],
            ["Stack", info.stack],
            ["Parent", <code key="p">{c.parent}</code>],
            [
              "Committed",
              new Date(c.at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              }),
            ],
            ["Review time", `${info.reviewMins} min`],
            ["Comments", info.comments],
            ["Signature", <Pill key="s">Verified</Pill>],
            ["Targets", info.targets],
          ]}
        />
        <code className="ix-fullsha">{info.fullSha}</code>
      </Card>
      <Diffs info={info} />
      <Card title="Delivery progress" aside={statusOf(c)} wide>
        <ol className="ix-track">
          {[...stagesAfter, ...c.targets].map((id, i) => {
            const target = i >= stagesAfter.length;
            const done = target
              ? c.done || c.landed.includes(id)
              : c.done || i < at || (i === at && at === stagesAfter.length - 1);
            const now =
              !done && (target ? at === stagesAfter.length - 1 : i === at);
            return (
              <li
                key={id}
                className={done ? "is-done" : now ? "is-now" : "is-next"}
              >
                {nameOf(id)}
              </li>
            );
          })}
        </ol>
      </Card>
      <Card
        title="Branch history"
        aside={`${info.commitsOnBranch} squashed into main`}
        wide
      >
        <svg
          className="ix-graph ix-history"
          viewBox="0 0 760 120"
          role="img"
          aria-label={`${info.branch} merging into main`}
        >
          <path className="ix-trunk" d="M40 80H720" />
          <path
            className="ix-branch"
            d="M170 80C220 80 220 35 270 35H490C540 35 540 80 590 80"
          />
          {[70, 170, 380].map(x => (
            <circle key={x} className="ix-dot is-next" cx={x} cy="80" r="8" />
          ))}
          {dots.map(x => (
            <circle key={x} className="ix-dot" cx={x} cy="35" r="7" />
          ))}
          <circle className="ix-dot" cx="590" cy="80" r="11" />
          <text className="ix-axis" x="60" y="110">
            main
          </text>
          <text className="ix-axis" x="380" y="110">
            {c.parent}
          </text>
          <text className="ix-axis" x="380" y="16">
            {info.branch}
          </text>
          <text x="590" y="112">
            {c.sha}
          </text>
        </svg>
      </Card>
    </>
  );
}

type Tab = "Run" | "Changes";
type Job = {
  id: string;
  x: number;
  y: number;
  l: number;
  label: string;
  cmd: string;
  out: string;
};

function RunDetail({
  c,
  info,
  fast,
  tab,
  setTab,
}: {
  tab: Tab;
  setTab: (t: Tab) => void;
  c: Tracked;
  info: CommitInfo;
  fast: boolean;
}) {
  const { t } = useCtx();
  const [from, setFrom] = useState(t);
  const { ci } = info;
  const app = c.kind === "app";
  const jobs: Job[] = [
    {
      id: "checkout",
      x: 70,
      y: 120,
      l: 0,
      label: "Checkout",
      cmd: `git checkout ${c.sha}`,
      out: `HEAD is now at ${c.sha} ${c.message}`,
    },
    {
      id: "lint",
      x: 250,
      y: 40,
      l: 1,
      label: "Lint",
      cmd: ci.lint,
      out: "no issues found",
    },
    {
      id: "unit",
      x: 250,
      y: 120,
      l: 1,
      label: app ? "Unit tests" : "Validate",
      cmd: ci.test,
      out: `${ci.tests} passed`,
    },
    {
      id: "scan",
      x: 250,
      y: 200,
      l: 1,
      label: "Security scan",
      cmd: ci.scan,
      out: "0 critical findings",
    },
    {
      id: "build",
      x: 450,
      y: 80,
      l: 2,
      label: app ? "Build" : "Plan",
      cmd: ci.build,
      out: app
        ? `built ${ci.output}`
        : `Plan: ${info.added > 8 ? 2 : 1} to add, ${info.removed ? 1 : 0} to change`,
    },
    {
      id: "e2e",
      x: 450,
      y: 170,
      l: 2,
      label: app ? "Integration" : "Policy check",
      cmd: app ? "make integration" : "conftest test plan.json",
      out: `${ci.integration} passed`,
    },
    {
      id: "push",
      x: 660,
      y: 120,
      l: 3,
      label: app ? "Publish" : "Save plan",
      cmd: app
        ? `docker push registry/${c.service}:${c.sha}`
        : `upload-artifact ${c.service}.tfplan`,
      out: app ? `pushed ${ci.size} MB` : "plan stored for apply",
    },
  ];
  const each = fast ? 0.7 : 1.8;
  const pos = Math.max(0, (t - from) / each);
  const i = Math.min(4, Math.floor(pos));
  const f = pos % 1;
  const lvl = Object.fromEntries(jobs.map(j => [j.id, j.l]));
  const edges: [string, string][] = [
    ["checkout", "lint"],
    ["checkout", "unit"],
    ["checkout", "scan"],
    ["lint", "build"],
    ["unit", "build"],
    ["unit", "e2e"],
    ["scan", "e2e"],
    ["build", "push"],
    ["e2e", "push"],
  ];
  const logs = [
    `Runner ${ci.runner} · ${info.stack} · cache ${ci.cache ? "hit" : "miss"}`,
    ...jobs.flatMap(j =>
      j.l < i
        ? [`$ ${j.cmd}`, `✓ ${j.out}`]
        : j.l === i
          ? [`$ ${j.cmd}`, ...(f > 0.6 ? [`✓ ${j.out}`] : [])]
          : []
    ),
  ];
  const begin = [0];
  for (let l = 0; l < 3; l++)
    begin.push(
      begin[l] +
        Math.max(...jobs.flatMap((j, k) => (j.l === l ? [ci.jobs[k]] : [])))
    );
  return (
    <>
      <Stats
        items={[
          ["Run", `#${ci.run}`],
          ["Status", i < 4 ? "Running" : "Passed"],
          ["Duration", duration(ci.total)],
          [
            app ? "Coverage" : "Checks",
            app ? `${ci.coverage}%` : ci.tests + ci.integration + ci.e2e,
          ],
        ]}
      />
      <div className="ix-runbar is-wide">
        <Tabs
          items={["Run", "Changes"] as const}
          value={tab}
          onChange={setTab}
        />
        <Delta added={info.added} removed={info.removed} />
        {tab === "Run" && (
          <button
            type="button"
            className="ix-btn is-end"
            onClick={() => setFrom(t)}
          >
            Replay run
          </button>
        )}
      </div>
      {tab === "Changes" ? (
        <Diffs info={info} />
      ) : (
        <>
          <Card
            title="Pipeline"
            aside={<code>.ci/pipelines/{ci.workflow}</code>}
            wide
          >
            <Graph
              label="CI job graph"
              w={740}
              nodes={jobs.map((j, k) => ({
                ...j,
                w: 120,
                sub:
                  j.l < i
                    ? `✓ ${duration(ci.jobs[k])}`
                    : j.l === i
                      ? `${Math.round(f * 100)}%`
                      : "queued",
                state: stateAt(j.l, i),
              }))}
              links={edges.map(([a, b]) => [a, b, stateAt(lvl[b], i)])}
            />
          </Card>
          <Card title="Run details">
            <Rows
              rows={[
                ["Triggered by", info.author],
                ["Event", <code key="e">push</code>],
                ["Runner", <code key="r">{ci.runner}</code>],
                ["Attempt", ci.attempt],
                [
                  "Cache",
                  <Pill key="c" tone={ci.cache ? "ok" : "warn"}>
                    {ci.cache ? "Hit" : "Miss"}
                  </Pill>,
                ],
                [
                  "Artifact",
                  <code key="a">
                    {app ? ci.output : `${c.service}.tfplan`}
                  </code>,
                ],
              ]}
            />
          </Card>
          <Card title={app ? "Tests" : "Checks"}>
            <div className="ix-col is-loose">
              <Bar
                label={app ? "Unit" : "Validation"}
                value={100}
                text={ci.tests}
                tone="hue-2"
              />
              <Bar
                label={app ? "Integration" : "Policy"}
                value={(ci.integration / ci.tests) * 300}
                text={ci.integration}
                tone="hue-0"
              />
              <Bar
                label={app ? "End to end" : "Security"}
                value={Math.min(100, (ci.e2e / ci.tests) * 300)}
                text={ci.e2e}
                tone="hue-3"
              />
            </div>
            <p className="ix-note">
              {ci.tests + ci.integration + ci.e2e} passed, 0 failed for{" "}
              {info.subject}.
            </p>
          </Card>
          <Card title="Job timeline" wide>
            <div className="ix-gantt">
              {jobs.map((j, k) => (
                <div key={j.id} className={stateAt(j.l, i)}>
                  <span>{j.label}</span>
                  <i>
                    <b
                      style={{
                        left: `${(begin[j.l] / ci.total) * 100}%`,
                        width: `${(ci.jobs[k] / ci.total) * 100}%`,
                      }}
                    />
                  </i>
                  <span>{duration(ci.jobs[k])}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Run log" wide>
            <Code file={`${ci.runner} · run ${ci.run}`} src={logs.join("\n")} />
          </Card>
        </>
      )}
    </>
  );
}
