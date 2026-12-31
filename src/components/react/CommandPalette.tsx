import { useEffect, useState } from "react";

export type PaletteItem = {
  id: string;
  label: string;
  hint: string;
  href?: string;
  action?: "theme";
  group: string;
};

type Props = {
  items: PaletteItem[];
};

export default function CommandPalette({ items }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);

  const results = filterItems(items, query);

  useEffect(() => {
    const show = (next: boolean | ((value: boolean) => boolean)) => {
      setQuery("");
      setCursor(0);
      setOpen(next);
    };
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "k") {
        event.preventDefault();
        show(value => !value);
      }
      if (event.key === "Escape") setOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-open-palette]")) {
        event.preventDefault();
        show(true);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  if (!open) return null;

  const run = (item: PaletteItem) => {
    setOpen(false);
    if (item.action === "theme") {
      document.querySelector<HTMLButtonElement>("#theme-btn")?.click();
      return;
    }
    if (!item.href) return;
    if (item.href.startsWith("http"))
      window.open(item.href, "_blank", "noreferrer");
    else window.location.href = item.href;
  };

  return (
    <div
      className="palette-root"
      role="dialog"
      aria-modal="true"
      aria-label="Go to a page or post"
      onMouseDown={event => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="palette-panel plate">
        <input
          autoFocus
          value={query}
          placeholder="Search pages, posts, and tags…"
          aria-label="Filter commands"
          onChange={event => {
            setQuery(event.target.value);
            setCursor(0);
          }}
          onKeyDown={event => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setCursor(value => Math.min(value + 1, results.length - 1));
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setCursor(value => Math.max(value - 1, 0));
            }
            if (event.key === "Enter" && results[cursor]) {
              event.preventDefault();
              run(results[cursor]);
            }
          }}
        />
        <div className="palette-list" role="listbox">
          {results.length === 0 ? (
            <div className="palette-empty">No matches.</div>
          ) : (
            results.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className="palette-item"
                role="option"
                aria-selected={index === cursor}
                onMouseEnter={() => setCursor(index)}
                onClick={() => run(item)}
              >
                <span>{item.label}</span>
                <small>
                  {item.group} · {item.hint}
                </small>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function filterItems(items: PaletteItem[], query: string): PaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items
    .map(item => ({ item, score: scoreMatch(q, `${item.label} ${item.hint}`) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item);
}

function scoreMatch(query: string, text: string): number {
  const hay = text.toLowerCase();
  if (hay.includes(query)) return 2;
  let i = 0;
  for (const char of hay) {
    if (char === query[i]) i += 1;
    if (i === query.length) return 1;
  }
  return 0;
}
