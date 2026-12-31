import { interests } from "@/data/interests";
import { ARGO, KUBERNETES, TERRAFORM, TRIMBLE_ICON, nodes } from "@/data/nodes";

const W = 800;
const H = 1125;
const INK = "#161a26";
const PAPER = "#f4f2ee";

export type BadgeInfo = { name: string; role: string; company: string };

type Fonts = { display: string; body: string; mono: string };

async function loadFonts(): Promise<Fonts> {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) =>
    css.getPropertyValue(name).trim() || fallback;
  const mono = read("--font-google-sans-code", "monospace");
  const fonts = {
    display: mono,
    body: mono,
    mono,
  };
  await Promise.allSettled([
    document.fonts.load(`700 80px ${fonts.display}`),
    document.fonts.load(`600 40px ${fonts.body}`),
    document.fonts.load(`500 30px ${fonts.mono}`),
  ]);
  return fonts;
}

function surface(w = W, h = H, scale = 1) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  if (scale !== 1) ctx.scale(scale, scale);
  return { canvas, ctx };
}

function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = "left"
) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

function icon(
  ctx: CanvasRenderingContext2D,
  paths: string[],
  x: number,
  y: number,
  size: number,
  color: string,
  stroke = false
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const d of paths) {
    const path = new Path2D(d);
    if (stroke) ctx.stroke(path);
    else ctx.fill(path);
  }
  ctx.restore();
}

function frontCanvas(info: BadgeInfo, f: Fonts, accent: string, scale = 1) {
  const { canvas, ctx } = surface(W, H, scale);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);

  const [first, ...rest] = info.name.split(" ");
  const initials = first[0] + (rest.at(-1)?.[0] ?? "");
  const roleWords = info.role.trim().split(/\s+/);
  const roleLines =
    roleWords.length > 2
      ? [roleWords.slice(0, -1).join(" "), roleWords.at(-1)!]
      : [info.role];

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(64, 140, W - 128, 640, 36);
  ctx.clip();
  const wash = ctx.createLinearGradient(64, 140, W - 64, 780);
  wash.addColorStop(0, "#ffffff");
  wash.addColorStop(1, "#d9dce6");
  ctx.fillStyle = wash;
  ctx.fillRect(64, 140, W - 128, 640);
  ctx.strokeStyle = "rgba(22,26,38,0.14)";
  ctx.lineWidth = 3;
  for (let r = 156; r < 600; r += 68) {
    ctx.beginPath();
    ctx.arc(W / 2, 460, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tools = ["python", "go", ARGO, KUBERNETES, TERRAFORM, "prometheus"].map(
    id => nodes[id]
  );
  tools.forEach((tool, i) => {
    const a = (i / tools.length) * Math.PI * 2 + 0.3;
    const r = i % 2 ? 272 : 216;
    const x = W / 2 + Math.cos(a) * r;
    const y = 460 + Math.sin(a) * r * 0.88;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "rgba(22,26,38,0.18)";
    ctx.beginPath();
    ctx.arc(x, y, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    icon(ctx, [tool.path], x - 23, y - 23, 46, tool.color!);
  });
  ctx.restore();
  text(ctx, initials, W / 2, 518, `700 172px ${f.display}`, INK, "center");

  if (roleLines.length === 1) {
    text(ctx, roleLines[0], 68, 916, `700 58px ${f.display}`, INK);
  } else {
    text(ctx, roleLines[0], 68, 882, `700 58px ${f.display}`, INK);
    text(ctx, roleLines[1], 68, 956, `700 58px ${f.display}`, INK);
  }

  ctx.fillStyle = accent;
  ctx.fillRect(0, H - 100, W, 100);
  icon(ctx, [TRIMBLE_ICON], 72, H - 77, 54, "#ffffff");
  text(
    ctx,
    "ENGINEERING",
    W - 72,
    H - 38,
    `500 30px ${f.mono}`,
    "#ffffff",
    "right"
  );
  return canvas;
}

function backCanvas(f: Fonts, accent: string, scale = 1) {
  const { canvas, ctx } = surface(W, H, scale);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  text(ctx, "Off the clock", 72, 250, `700 76px ${f.display}`, PAPER);
  interests.forEach((interest, i) => {
    const y = 320 + i * 88;
    icon(ctx, interest.paths, 72, y, 52, accent, true);
    text(ctx, interest.name, 156, y + 42, `600 46px ${f.body}`, PAPER);
  });
  return canvas;
}

function strapCanvas(_info: BadgeInfo, f: Fonts, accent: string, scale = 1) {
  const { canvas, ctx } = surface(900, 96, scale);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 900, 96);
  ctx.textBaseline = "middle";
  text(ctx, "PLATFORM  •", 450, 50, `700 44px ${f.mono}`, "#ffffff", "center");
  return canvas;
}

export async function paintBadgeCanvases(info: BadgeInfo) {
  const fonts = await loadFonts();
  const accent =
    getComputedStyle(document.documentElement)
      .getPropertyValue("--accent")
      .trim() || "#ff6b01";
  const scale = 0.64; // 512x720 crisp @2x without over-allocating GPU textures
  return {
    accent,
    front: frontCanvas(info, fonts, accent, scale),
    back: backCanvas(fonts, accent, scale),
    strap: strapCanvas(info, fonts, accent, scale),
  };
}

export async function paintBadge(info: BadgeInfo) {
  const canvases = await paintBadgeCanvases(info);
  return {
    accent: canvases.accent,
    front: canvases.front.toDataURL("image/png"),
    back: canvases.back.toDataURL("image/png"),
    strap: canvases.strap.toDataURL("image/png"),
  };
}
