import { useState } from "react";
import { clusterForUsers, clusters } from "@/data/pipeline";
import {
  Bar,
  Card,
  Code,
  Flow,
  Pill,
  Rows,
  Stats,
  phase,
  useCtx,
  wave,
} from "./kit";

type Geo = [lon: number, lat: number];
type Vec = [number, number, number];

const rad = Math.PI / 180;
const vec = ([lon, lat]: Geo): Vec => [
  Math.cos(lat * rad) * Math.sin(lon * rad),
  Math.sin(lat * rad),
  Math.cos(lat * rad) * Math.cos(lon * rad),
];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const land: Geo[][] = [
  // North America
  [
    [-165, 65],
    [-140, 70],
    [-110, 68],
    [-85, 68],
    [-80, 55],
    [-65, 60],
    [-56, 52],
    [-66, 45],
    [-70, 42],
    [-76, 35],
    [-81, 31],
    [-80, 26],
    [-83, 30],
    [-90, 29],
    [-97, 27],
    [-97, 20],
    [-91, 19],
    [-87, 21],
    [-88, 16],
    [-83, 15],
    [-83, 10],
    [-78, 8],
    [-85, 10],
    [-92, 14],
    [-105, 20],
    [-112, 29],
    [-117, 32],
    [-124, 40],
    [-124, 48],
    [-135, 57],
    [-152, 59],
    [-165, 55],
  ],
  // Greenland
  [
    [-44, 60],
    [-22, 70],
    [-20, 80],
    [-60, 82],
    [-55, 70],
  ],
  // South America
  [
    [-78, 8],
    [-72, 12],
    [-62, 10],
    [-52, 5],
    [-50, 0],
    [-35, -6],
    [-39, -15],
    [-41, -22],
    [-48, -26],
    [-58, -35],
    [-65, -42],
    [-68, -52],
    [-74, -52],
    [-73, -40],
    [-71, -30],
    [-70, -18],
    [-81, -6],
    [-80, 0],
  ],
  // Africa
  [
    [-17, 15],
    [-16, 22],
    [-9, 31],
    [-6, 36],
    [10, 37],
    [11, 33],
    [20, 31],
    [32, 31],
    [37, 20],
    [43, 12],
    [51, 12],
    [41, -2],
    [40, -15],
    [35, -24],
    [28, -33],
    [19, -35],
    [12, -17],
    [13, -8],
    [9, 4],
    [-8, 4],
  ],
  // Eurasia
  [
    [-9, 37],
    [-9, 43],
    [-2, 43],
    [-4, 48],
    [4, 52],
    [8, 54],
    [10, 57],
    [5, 60],
    [12, 66],
    [25, 71],
    [40, 67],
    [60, 69],
    [100, 77],
    [140, 72],
    [140, 40],
    [120, 30],
    [108, 12],
    [100, 13],
    [92, 21],
    [80, 10],
    [72, 21],
    [66, 25],
    [57, 25],
    [59, 22],
    [44, 13],
    [35, 28],
    [36, 36],
    [27, 37],
    [23, 37],
    [19, 42],
    [13, 45],
    [16, 38],
    [10, 44],
    [3, 43],
    [0, 39],
    [-5, 36],
  ],
  // Britain and Ireland
  [
    [-5, 50],
    [1, 51],
    [-2, 58],
    [-6, 58],
    [-5, 54],
    [-10, 52],
  ],
];

const home: Geo = [-78, 38];

const origins: { city: string; at: Geo; ms: number }[] = [
  { city: "São Paulo", at: [-46.6, -23.5], ms: 118 },
  { city: "London", at: [-0.1, 51.5], ms: 76 },
  { city: "Mexico City", at: [-99.1, 19.4], ms: 58 },
  { city: "Lagos", at: [3.4, 6.5], ms: 142 },
  { city: "Lisbon", at: [-9.1, 38.7], ms: 84 },
];

const R = 130;
const TILT = 18 * rad;

/** Orthographic projection; points behind the globe are pushed to the rim. */
function project([x, y, z]: Vec, spin: number, lift = 1) {
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  const x1 = x * c - z * s;
  const z1 = x * s + z * c;
  const y2 = y * Math.cos(TILT) - z1 * Math.sin(TILT);
  const z2 = y * Math.sin(TILT) + z1 * Math.cos(TILT);
  const k = z2 < 0 && lift === 1 ? 1 / (Math.hypot(x1, y2) || 1) : lift;
  return { x: x1 * R * k, y: -y2 * R * k, front: z2 >= 0 };
}
type P = ReturnType<typeof project>;
const xy = (p: P) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;

function stroke(points: P[]) {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (p.front) d += `${pen ? "L" : "M"}${xy(p)}`;
    pen = p.front;
  }
  return d;
}

const graticule: Vec[][] = [
  ...Array.from({ length: 12 }, (_, i) =>
    Array.from({ length: 19 }, (_, k) => vec([i * 30, -90 + k * 10]))
  ),
  ...[-60, -30, 0, 30, 60].map(lat =>
    Array.from({ length: 37 }, (_, k) => vec([k * 10, lat]))
  ),
];
const coasts = land.map(l => l.map(vec));

function Globe({ active, name }: { active: number; name: string }) {
  const { t } = useCtx();
  const spin = (-46 + Math.sin(t * 0.35) * 10) * rad;
  const end = vec(home);
  const target = project(end, spin);
  const picked = project(vec(origins[active].at), spin);
  return (
    <svg
      viewBox="-165 -150 330 300"
      role="img"
      aria-label={`Globe showing traffic from cities to the ${name} cluster`}
    >
      <circle className="ix-sea" r={R} />
      <path
        className="ix-grid-line"
        d={graticule.map(g => stroke(g.map(v => project(v, spin)))).join("")}
      />
      {coasts.map((coast, i) => (
        <path
          key={i}
          className="ix-land"
          d={`M${coast.map(v => xy(project(v, spin))).join("L")}Z`}
        />
      ))}
      {origins.map((o, i) => {
        const start = vec(o.at);
        const angle = Math.acos(dot(start, end));
        const along = (u: number) => {
          const a = Math.sin((1 - u) * angle) / Math.sin(angle);
          const b = Math.sin(u * angle) / Math.sin(angle);
          const v = start.map((n, k) => n * a + end[k] * b) as Vec;
          const lift = 1.0001 + Math.sin(u * Math.PI) * angle * 0.22;
          return project(v, spin, lift);
        };
        const path = Array.from({ length: 25 }, (_, k) => xy(along(k / 24)));
        const city = project(start, spin);
        const now = i === active;
        return (
          <g key={o.city} className={`ix-arc hue-${i} ${now ? "is-now" : ""}`}>
            <path d={`M${path.join("L")}`} />
            {(now ? [0, 0.33, 0.66] : [0]).map(off => {
              const p = along((t * 0.45 + i * 0.23 + off) % 1);
              return <circle key={off} cx={p.x} cy={p.y} r={now ? 4 : 2.8} />;
            })}
            <circle className="ix-city" cx={city.x} cy={city.y} r={5} />
          </g>
        );
      })}
      <circle className="ix-home" cx={target.x} cy={target.y} r={7} />
      <text x={target.x} y={target.y - 14}>
        {name}
      </text>
      <text x={picked.x} y={picked.y + 20}>
        {origins[active].city}
      </text>
    </svg>
  );
}

export default function InternetView() {
  const { id, t, n, volume, go } = useCtx();
  const c = clusterForUsers(id)!;
  const env = clusters.indexOf(c);
  const [active, setActive] = useState(env);
  const host = c.name === "prod" ? "app.example.com" : `${c.name}.example.com`;
  const ip = `203.0.113.${10 + env}`;
  const steps: [string, string][] = [
    ["DNS", "Find the address"],
    ["TCP", "Open a connection"],
    ["TLS", "Encrypt the channel"],
    ["Routing", "Cross the networks"],
    ["HTTP", "Deliver the request"],
  ];
  const p = phase(t, steps.length, 1.3);
  const rttOf = (i: number) => Math.round(origins[i].ms + wave(t, i) * 10);
  const rtt = rttOf(active);
  const timing: [string, number][] = [
    ["DNS lookup", 18],
    ["TCP handshake", rtt],
    ["TLS handshake", rtt],
    ["Server response", 45],
    ["Download", Math.round(rtt * 0.6)],
  ];
  const total = timing.reduce((sum, [, v]) => sum + v, 0);
  const hops = [
    ["Home or office", "192.168.1.1", 0.02],
    ["Internet provider", "198.51.100.1", 0.12],
    ["Backbone", "198.51.100.77", 0.45],
    ["Cloud edge", "192.0.2.9", 0.9],
    [host, ip, 1],
  ] as const;
  const hop = Math.floor(t * 1.5) % (hops.length + 2);
  return (
    <>
      <Stats
        items={[
          ["Traffic", c.rate[volume]],
          ["Open connections", n(c.connections)],
          ["Round trip", `${rtt} ms`],
          ["Encryption", "TLS 1.3"],
        ]}
      />
      <Card title="Where requests come from" aside={<code>{host}</code>} wide>
        <div className="ix-world">
          <Globe active={active} name={c.name} />
          <ul className="ix-list">
            {origins.map((x, i) => (
              <li key={x.city} className={`hue-${i}`}>
                <button
                  type="button"
                  aria-pressed={i === active}
                  onClick={() => setActive(i)}
                >
                  <strong>{x.city}</strong>
                  <span>to {c.name} in us-east</span>
                  <code>{rttOf(i)} ms</code>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Card>
      <Card title="How a connection opens" wide>
        <Flow steps={steps} at={p.i} />
      </Card>
      <Card title={`Hops from ${origins[active].city}`}>
        <Rows
          rows={hops.map(([label, addr, share], i) => [
            label,
            <code key="a">{addr}</code>,
            <Pill key="p" tone={i <= hop ? "ok" : "idle"}>
              {Math.max(1, Math.round(rtt * share))} ms
            </Pill>,
          ])}
        />
      </Card>
      <Card title="Time to first page" aside={`${total} ms`}>
        <div className="ix-col">
          {timing.map(([label, ms], i) => (
            <Bar
              key={label}
              label={label}
              value={(ms / 160) * 100}
              text={`${ms} ms`}
              tone={`hue-${i}`}
            />
          ))}
        </div>
      </Card>
      <Card title="Request on the wire">
        <Code
          file={`https://${host}`}
          src={`GET / HTTP/2
host: ${host}
accept: text/html
accept-encoding: br, gzip

HTTP/2 200
content-type: text/html
strict-transport-security: max-age=31536000`}
          mark={p.i >= 4 ? 5 : 1}
        />
      </Card>
      <Card title="Responses">
        <div className="ix-col">
          <Bar label="2xx" value={94} tone="is-ok" />
          <Bar label="3xx" value={4} tone="hue-0" />
          <Bar
            label="4xx"
            value={1.6 + wave(t)}
            text={`${(1 + wave(t)).toFixed(1)}%`}
            tone="is-warn"
          />
          <Bar label="5xx" value={0.8} text="0.2%" tone="is-crit" />
        </div>
        <Rows rows={[["Certificate", <Pill key="c">Renews in 41d</Pill>]]} />
        <button type="button" className="ix-btn" onClick={() => go(c.id)}>
          Open {c.name} cluster
        </button>
      </Card>
    </>
  );
}
