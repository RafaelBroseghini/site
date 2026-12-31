import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  label: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
};

export default function Modal({ label, wide, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const down = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = document.activeElement as HTMLElement | null;
    el.showModal();
    el.focus();
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140 });
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = prev;
      el.close();
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`ix-modal ${wide ? "is-wide" : ""}`}
      aria-label={label}
      tabIndex={-1}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={e => (down.current = e.target === e.currentTarget)}
      onClick={e => {
        if (down.current && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ix-shell">{children}</div>
    </dialog>
  );
}
