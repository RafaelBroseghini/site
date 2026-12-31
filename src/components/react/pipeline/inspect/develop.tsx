import { languages, nameOf, routes, teams } from "@/data/pipeline";
import {
  Bar,
  Card,
  Chart,
  Flow,
  Graph,
  Pill,
  Rows,
  Stats,
  phase,
  stateAt,
  useCtx,
  wave,
} from "./kit";

export function TeamView() {
  const { id, t, n, go } = useCtx();
  const d = teams.find(x => x.id === id)!;
  const changes = routes
    .filter(r => r.team === id)
    .flatMap(r =>
      r.changes
        .slice(
          0,
          { app: undefined, infra: 4, addon: r.changes.length / 2 }[r.kind]
        )
        .map(([s, m]) => ({ s, m, via: r.via }))
    );
  const work = [...d.backlog, ...d.doing, ...changes.slice(0, 5).map(c => c.m)];
  const cols = ["Backlog", "In progress", "In review", "Shipped"];
  const shift = Math.floor(t / 2.2);
  const vias = [...new Set(changes.map(c => c.via))];
  return (
    <>
      <Stats
        items={[
          ["Engineers", n(d.size)],
          ["Services owned", n(changes.length)],
          ["Lead time", d.cycle],
          ["Deploys / week", n(d.size * 4)],
        ]}
      />
      <Card title="Sprint board" aside="Work moving left to right" wide>
        <div className="ix-board">
          {cols.map((c, ci) => (
            <div key={c}>
              <small>{c}</small>
              {work.map((w, i) =>
                Math.floor(((i + shift) % work.length) * (4 / work.length)) ===
                ci ? (
                  <span key={w}>{w}</span>
                ) : null
              )}
            </div>
          ))}
        </div>
      </Card>
      <Card title="Ownership">
        <Rows
          rows={changes.slice(0, 7).map((c, i) => [
            <code key="s">{c.s}</code>,
            languages[c.via] ? (
              nameOf(c.via)
            ) : (
              <button
                key="v"
                type="button"
                className="ix-jump"
                onClick={() => go(c.via)}
              >
                {nameOf(c.via)}
              </button>
            ),
            <Pill key="p" tone={i === 1 && wave(t, 2) > 0.8 ? "warn" : "ok"}>
              {i === 1 && wave(t, 2) > 0.8 ? "Degraded" : "Healthy"}
            </Pill>,
          ])}
        />
      </Card>
      <Card title="Where effort goes">
        <div className="ix-col">
          <Bar label={d.kpi} value={92 + wave(t) * 6} />
          <Bar label="Error budget left" value={55 + wave(t * 0.4, 3) * 20} />
        </div>
        <div className="ix-col">
          {d.focus.map(([k, v]) => (
            <Bar key={k} label={k} value={v} />
          ))}
        </div>
      </Card>
      <Card
        title="Delivery throughput"
        aside={vias.map(nameOf).join(" · ")}
        wide
      >
        <Chart seed={d.size} lines={2} />
      </Card>
    </>
  );
}

export function LlmView() {
  const { t, n, commit } = useCtx();
  const steps: [string, string][] = [
    ["Prompt", "Task from the team"],
    ["Retrieve", "Relevant code and docs"],
    ["Reason", "Plan the change"],
    ["Use tools", "Read, edit, run tests"],
    ["Draft", "Proposed diff"],
  ];
  const p = phase(t, steps.length, 1.8);
  const out = `I'll ${commit.message} in ${commit.service}.\nFirst I read the surrounding code and its tests,\nthen I apply the smallest change that works\nand run the suite to confirm it.`;
  const shown = Math.floor((p.i + p.f) * (out.length / 4.5));
  const calls = [
    `grep "${commit.service}"`,
    "read_file README.md",
    "edit_file",
    "run_tests",
  ];
  const probs: [string, number][] = [
    ["return", 62],
    ["await", 21],
    ["const", 9],
    ["throw", 5],
  ];
  return (
    <>
      <Stats
        items={[
          ["Context window", "200K"],
          ["Tokens / s", n(85)],
          ["Time to first token", `${Math.round(320 + wave(t) * 120)} ms`],
          ["Acceptance", "71%"],
        ]}
      />
      <Card
        title="How a draft is produced"
        aside={<code>{commit.service}</code>}
        wide
      >
        <Flow steps={steps} at={p.i} />
      </Card>
      <Card title="Agent loop" wide>
        <Graph
          label="Agent loop"
          h={190}
          nodes={[
            {
              id: "p",
              x: 70,
              y: 95,
              label: "Prompt",
              sub: "task + rules",
              state: stateAt(0, p.i),
            },
            {
              id: "c",
              x: 250,
              y: 40,
              label: "Repo search",
              sub: "embeddings",
              state: stateAt(1, p.i),
            },
            {
              id: "d",
              x: 250,
              y: 150,
              label: "Docs",
              sub: "guidelines",
              state: stateAt(1, p.i),
            },
            {
              id: "m",
              x: 440,
              y: 95,
              label: "Model",
              sub: "transformer",
              w: 120,
              state: stateAt(2, p.i),
            },
            {
              id: "t",
              x: 660,
              y: 40,
              label: "Tools",
              sub: "sandbox",
              state: stateAt(3, p.i),
            },
            {
              id: "o",
              x: 660,
              y: 150,
              label: "Draft diff",
              sub: "for review",
              state: stateAt(4, p.i),
            },
          ]}
          links={[
            ["p", "c"],
            ["p", "d"],
            ["c", "m"],
            ["d", "m"],
            ["m", "t"],
            ["m", "o"],
          ]}
        />
      </Card>
      <Card title="Streaming output">
        <p className="ix-stream">
          {out.slice(0, shown)}
          <i />
        </p>
        <Bar label="Context used" value={18 + p.i * 9} />
      </Card>
      <Card title="Tool calls">
        <Rows
          rows={calls.map((c, i) => {
            const done = p.i > 3 || (p.i === 3 && p.f * 4 > i + 1);
            return [
              <code key="c">{c}</code>,
              <Pill key="p" tone={done ? "ok" : "idle"}>
                {done ? "Done" : "Queued"}
              </Pill>,
            ];
          })}
        />
        <small className="ix-sub">Next-token probabilities</small>
        {probs.map(([k, v], i) => (
          <Bar key={k} label={<code>{k}</code>} value={v + wave(t, i) * 8} />
        ))}
      </Card>
    </>
  );
}
