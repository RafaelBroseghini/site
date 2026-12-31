import { useEffect, useId, useRef, type ReactNode } from "react";
import "@/styles/hero.css";
import PipelinePeek from "./PipelinePeek";
import { preloadProps, usePlatform } from "./WithTools";
import { Chevron } from "./icons";
import type { BadgeInfo } from "./lanyard/badgeArt";
import HeroLanyard from "./lanyard/HeroLanyard";

type Props = {
  children?: ReactNode;
  badge: BadgeInfo;
};

export default function Hero({ children, badge }: Props) {
  const { open, toggle, content } = usePlatform();
  const id = useId();
  const openRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const toggled = useRef(false);

  // Each control hides itself, so hand focus to its counterpart.
  useEffect(() => {
    if (!toggled.current) return;
    (open ? closeRef : openRef).current?.focus({ preventScroll: open });
  }, [open]);

  const onToggle = () => {
    toggled.current = true;
    toggle();
  };

  return (
    <>
      <div className={open ? "hero-grid is-expanded" : "hero-grid"}>
        <div className="hero-main">
          {children}
          <button
            ref={openRef}
            type="button"
            className="peek hero-peek"
            hidden={open}
            aria-expanded={open}
            aria-controls={id}
            onClick={onToggle}
            {...preloadProps}
          >
            {!open && <PipelinePeek />}
            <span className="hero-peek-action">
              Explore the platform
              <Chevron />
            </span>
          </button>
          {open && (
            <button
              ref={closeRef}
              type="button"
              className="hero-peek-action"
              aria-expanded={open}
              aria-controls={id}
              onClick={onToggle}
            >
              Collapse the platform
              <Chevron />
            </button>
          )}
        </div>
        <HeroLanyard {...badge} />
      </div>
      <div id={id} className="peek-body hero-body" hidden={!open}>
        {content}
      </div>
    </>
  );
}
