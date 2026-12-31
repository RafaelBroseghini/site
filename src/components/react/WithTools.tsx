import { Suspense, lazy, useId, useState } from "react";
import "@/styles/peek.css";
import PipelinePeek from "./PipelinePeek";
import { Chevron } from "./icons";

const loadPipeline = () => import("./pipeline/Pipeline");
const Pipeline = lazy(loadPipeline);
const preload = () => void loadPipeline().catch(() => {});

export const preloadProps = {
  onPointerEnter: preload,
  onFocus: preload,
  onTouchStart: preload,
};

export function usePlatform() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const toggle = () => {
    setLoaded(true);
    setOpen(!open);
  };

  const content = loaded && (
    <Suspense
      fallback={
        <p className="peek-loading" role="status">
          Starting the pipeline…
        </p>
      }
    >
      <Pipeline />
    </Suspense>
  );

  return { open, toggle, content };
}

export default function WithTools() {
  const { open, toggle, content } = usePlatform();
  const id = useId();

  return (
    <div>
      <button
        type="button"
        className={open ? "peek is-open" : "peek"}
        aria-expanded={open}
        aria-controls={`${id}-body`}
        aria-labelledby={`${id}-title ${id}-action`}
        aria-describedby={open ? undefined : `${id}-sub`}
        onClick={toggle}
        {...preloadProps}
      >
        <span className="peek-head">
          <span className="peek-copy">
            <span id={`${id}-title`} className="peek-title display">
              Follow a commit to production
            </span>
            {!open && (
              <span id={`${id}-sub`} className="peek-sub">
                Push code, break a pod, or crank traffic up to planet scale.
              </span>
            )}
          </span>
          <span id={`${id}-action`} className="peek-action">
            {open ? "Collapse" : "Explore the platform"}
            <Chevron />
          </span>
        </span>
        {!open && <PipelinePeek />}
      </button>
      <div id={`${id}-body`} className="peek-body" hidden={!open}>
        {content}
      </div>
    </div>
  );
}
