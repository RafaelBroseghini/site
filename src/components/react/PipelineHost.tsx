import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";

const Pipeline = lazy(() => import("./pipeline/Pipeline"));

type Props = {
  focusEvent?: string;
};

type BoundaryState = { hasError: boolean };

class PipelineErrorBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  BoundaryState
> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="peek-loading" role="alert">
          <p>Couldn&apos;t load the interactive architecture diagram.</p>
          <button
            type="button"
            className="hero-peek-action"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRetry();
            }}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function isHostOpen(): boolean {
  const host = document.querySelector<HTMLElement>("[data-hero-body]");
  if (!host) return false;
  return !host.hidden || host.dataset.platformOpen === "1";
}

export default function PipelineHost({ focusEvent }: Props) {
  const [opened, setOpened] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    const syncFromHost = () => {
      const host = document.querySelector<HTMLElement>("[data-hero-body]");
      if (host?.dataset.focus) setFocus(host.dataset.focus);
      if (isHostOpen()) setOpened(true);
    };

    syncFromHost();

    const onOpen = () => {
      syncFromHost();
      setOpened(true);
    };
    window.addEventListener("platform:open", onOpen);

    const host = document.querySelector<HTMLElement>("[data-hero-body]");
    const observer = host
      ? new MutationObserver(() => {
          syncFromHost();
        })
      : null;
    if (host && observer) {
      observer.observe(host, {
        attributes: true,
        attributeFilter: ["hidden", "data-platform-open", "data-focus"],
      });
    }

    return () => {
      window.removeEventListener("platform:open", onOpen);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!focusEvent) return;
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ focus?: string | null }>).detail;
      setFocus(detail?.focus ?? null);
    };
    window.addEventListener(focusEvent, onFocus);
    return () => window.removeEventListener(focusEvent, onFocus);
  }, [focusEvent]);

  const onClearFocus = useCallback(() => {
    setFocus(null);
    if (focusEvent) {
      window.dispatchEvent(new CustomEvent(`${focusEvent}:clear`));
    }
  }, [focusEvent]);

  if (!opened) return null;

  return (
    <PipelineErrorBoundary onRetry={() => setAttempt(a => a + 1)}>
      <Suspense
        fallback={
          <p className="peek-loading" role="status">
            Starting the pipeline…
          </p>
        }
      >
        <Pipeline
          key={attempt}
          focusTarget={focus}
          onClearFocus={onClearFocus}
        />
      </Suspense>
    </PipelineErrorBoundary>
  );
}
