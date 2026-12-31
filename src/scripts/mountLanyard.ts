import {
  paintBadgeCanvases,
  type BadgeInfo,
} from "@/components/react/lanyard/badgeArt";
import { createLanyard, type LanyardHandle } from "@/scripts/lanyardCore";

export async function mountHeroLanyard(
  slot: HTMLElement,
  stage: HTMLElement,
  info: BadgeInfo
): Promise<void> {
  if (slot.dataset.lanyardMounted === "1") return;
  slot.dataset.lanyardMounted = "1";

  const anchorEl =
    slot.querySelector<HTMLElement>("[data-lanyard-anchor]") ?? slot;
  const measureAnchor = (): number | null => {
    const a = anchorEl.getBoundingClientRect();
    const b = stage.getBoundingClientRect();
    if (b.width <= 0 || a.width <= 0) return null;
    return (a.left + a.width / 2 - b.left) / b.width;
  };

  const art = await paintBadgeCanvases(info);
  if (!slot.isConnected) {
    slot.dataset.lanyardMounted = "";
    return;
  }

  const handle: LanyardHandle | null = createLanyard(stage, {
    frontCanvas: art.front,
    backCanvas: art.back,
    strapCanvas: art.strap,
    strapColor: art.accent,
    cardColor: "#f4f2ee",
    finish: "holographic",
    anchor: measureAnchor() ?? 0.5,
    size: 0.5,
    strapLength: 0.15,
    strapWidth: 0.8,
    intro: true,
    onFirstRender: () => {
      slot.classList.add("is-3d-ready");
    },
  });

  if (!handle) {
    slot.dataset.lanyardMounted = "";
    return;
  }

  const resizeObserver = new ResizeObserver(() => {
    const nextAnchor = measureAnchor();
    if (nextAnchor !== null) handle.update({ anchor: nextAnchor });
  });
  resizeObserver.observe(slot);
  resizeObserver.observe(anchorEl);
  resizeObserver.observe(stage);

  const themeObserver = new MutationObserver(async () => {
    if (!slot.isConnected) return;
    const next = await paintBadgeCanvases(info);
    if (!slot.isConnected) return;
    handle.update({
      frontCanvas: next.front,
      backCanvas: next.back,
      strapCanvas: next.strap,
      strapColor: next.accent,
    });
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  const cleanup = () => {
    resizeObserver.disconnect();
    themeObserver.disconnect();
    handle.destroy();
    slot.dataset.lanyardMounted = "";
  };
  document.addEventListener("astro:before-swap", cleanup, { once: true });
}
