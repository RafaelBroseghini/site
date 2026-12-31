import { CI } from "@/data/nodes";
import { PROD, addons, clusterName, languages, teams } from "@/data/pipeline";
import type { Tracked } from "../engine";
import { changes } from "./diffs";

type FileDiff = {
  path: string;
  src: string;
  start: number;
  added: number;
  removed: number;
};

function seeded(sha: string) {
  let s = parseInt(sha, 16) || 1;
  return (lo: number, hi: number) => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    s ^= s >>> 13;
    s = Math.imul(s, 0x5bd1e995) >>> 0;
    return lo + (s % (hi - lo + 1));
  };
}

function file(path: string, src: string, start: number): FileDiff {
  const lines = src.split("\n");
  const added = lines.filter(l => l[0] === "+").length;
  return {
    path,
    src,
    start: added === lines.length ? 1 : start,
    added,
    removed: lines.filter(l => l[0] === "-").length,
  };
}

export const duration = (s: number) =>
  s < 60
    ? `${s}s`
    : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;

function build(c: Tracked) {
  const r = seeded(c.sha);
  const [type, path, why, raw] = changes[c.message];
  const a = r(3, 9);
  const b = r(20, 90);
  const big = r(12, 48) * 10;
  const src = raw
    .replace(/\t/g, "    ")
    .replace(/\$A/g, String(a))
    .replace(/\$B/g, String(b))
    .replace(/\$C/g, String(big));
  const crew = teams.find(t => t.id === c.path[0])!;
  const who = r(0, crew.devs.length - 1);
  const author = crew.devs[who];
  const reviewers = [1, 2]
    .slice(0, r(1, 2))
    .map(i => crew.devs[(who + i) % crew.devs.length]);
  const ticket = `${crew.prefix}-${r(120, 2400)}`;
  const subject = c.resource?.name ?? c.service;
  const slug = c.message.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const chain = c.lang ? languages[c.lang] : null;
  const cut = path.lastIndexOf("/");
  const dir = path.slice(0, cut);
  const base = path.slice(cut + 1).replace(/\..*$/, "");

  const files = [file(path, src, r(8, 240))];
  const addon = addons.find(x => x.name === c.service);
  if (chain) {
    files.push(
      file(chain.testFile(dir, base), chain.testBody(c.message, a), 1)
    );
    if (r(0, 1)) {
      const old = r(1, 4) * 256;
      files.push(
        file(
          "config/app.yaml",
          ` service:\n-  timeoutMs: ${old}\n+  timeoutMs: ${old + 256}\n+limits:\n+  ${base.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase()}_LIMIT: "${b}"`,
          r(10, 60)
        )
      );
    }
  } else if (addon) {
    files.push(
      file(
        `addons/${addon.name}/prod.yaml`,
        ` # overrides for prod\n namespace: ${addon.namespace}\n-replicas: ${a - 1}\n+replicas: ${a}\n+resources.requests.cpu: ${big}m`,
        r(2, 30)
      )
    );
  } else {
    files.push(
      file(
        `${dir}/outputs.tf`,
        `+output "${c.service}_revision" {\n+  description = "${ticket}"\n+  value       = "${subject}"\n+}`,
        1
      )
    );
  }
  files.push(
    file(
      "CHANGELOG.md",
      ` ## Unreleased\n+- ${c.message} (${ticket})\n - routine dependency updates`,
      3
    )
  );

  const added = files.reduce((s, f) => s + f.added, 0);
  const removed = files.reduce((s, f) => s + f.removed, 0);
  const risk =
    c.kind === "infra" && removed > 0
      ? "High"
      : c.targets.includes(PROD) && added + removed > 16
        ? "Medium"
        : "Low";
  const tail = Array.from({ length: 33 }, () => r(0, 15).toString(16)).join("");
  const tests = chain ? r(80, 900) : r(6, 40);
  const jobs = [
    r(4, 12),
    r(15, 60),
    r(40, 160),
    r(20, 70),
    r(50, 180),
    r(60, 200),
    r(10, 40),
  ];
  const total =
    jobs[0] +
    Math.max(jobs[1], jobs[2], jobs[3]) +
    Math.max(jobs[4], jobs[5]) +
    jobs[6];

  return {
    type,
    why,
    subject,
    author,
    reviewers,
    ticket,
    files,
    added,
    removed,
    risk,
    fullSha: c.sha + tail,
    repo: chain
      ? `acme/${c.service}`
      : addon
        ? "acme/cluster-addons"
        : "acme/infra",
    branch: `${type}/${slug}`,
    pr: 1800 + c.seq,
    team: crew.name,
    commitsOnBranch: r(1, 4),
    reviewMins: r(12, 260),
    comments: r(0, 14),
    targets: c.targets.map(clusterName).join(" → "),
    stack: chain?.runtime ?? (addon ? `Helm ${addon.chart}` : "Terraform 1.11"),
    ci: {
      run: 5200 + c.seq,
      workflow: chain ? `${c.lang}-ci.yml` : "terraform.yml",
      runner: chain?.runner ?? "ubuntu-24.04",
      attempt: r(0, 6) === 0 ? 2 : 1,
      jobs,
      total,
      tests,
      integration: Math.round(tests / r(4, 8)),
      e2e: r(5, 30),
      coverage: r(68, 96),
      cache: r(0, 5) > 0,
      size: r(18, 240),
      lint: chain?.lint ?? "tflint --recursive",
      test: chain?.test ?? "terraform test",
      build: chain?.buildCmd ?? `terraform plan -out=${c.service}.tfplan`,
      scan: chain ? "trivy fs --exit-code 1 ." : "checkov -d .",
      output: c.artifacts[c.path.indexOf(CI)]?.name ?? "",
    },
  };
}

export type CommitInfo = ReturnType<typeof build>;
const cache = new Map<string, CommitInfo>();

/** Details derived from a commit's hash, so they stay stable while viewing it. */
export function infoFor(c: Tracked): CommitInfo {
  let hit = cache.get(c.sha);
  if (!hit) {
    if (cache.size > 300) cache.clear();
    hit = build(c);
    cache.set(c.sha, hit);
  }
  return hit;
}
