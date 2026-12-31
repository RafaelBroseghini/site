import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { paintBadge, type BadgeInfo } from "./badgeArt";

const Lanyard = lazy(() => import("./Lanyard"));

type Art = Awaited<ReturnType<typeof paintBadge>>;

export default function HeroLanyard({ name, role, company }: BadgeInfo) {
  const slotRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [art, setArt] = useState<Art | null>(null);
  const [anchor, setAnchor] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const paint = () =>
      paintBadge({ name, role, company }).then(next => {
        if (alive) setArt(next);
      });
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [name, role, company]);

  useEffect(() => {
    const slot = slotRef.current;
    const stage = stageRef.current;
    if (!slot || !stage) return;
    const measure = () => {
      const a = slot.getBoundingClientRect();
      const b = stage.getBoundingClientRect();
      if (b.width) setAnchor((a.left + a.width / 2 - b.left) / b.width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={slotRef} className="hero-lanyard" aria-hidden="true">
      <div ref={stageRef} className="hero-lanyard-stage">
        {art && anchor !== null && (
          <Suspense fallback={null}>
            <Lanyard
              frontImage={art.front}
              backImage={art.back}
              strapImage={art.strap}
              strapColor={art.accent}
              cardColor="#f4f2ee"
              finish="holographic"
              anchor={anchor}
              size={0.5}
              strapLength={0.15}
              strapWidth={0.8}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
