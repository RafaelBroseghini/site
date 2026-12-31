import type { PaletteItem } from "@/pages/palette.json";

let itemsPromise: Promise<PaletteItem[]> | null = null;
let rootEl: HTMLDivElement | null = null;
let lastFocused: HTMLElement | null = null;

function loadItems(endpoint: string): Promise<PaletteItem[]> {
  if (!itemsPromise) {
    itemsPromise = fetch(endpoint)
      .then(res => (res.ok ? (res.json() as Promise<PaletteItem[]>) : []))
      .catch(() => []);
  }
  return itemsPromise;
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

function filterItems(items: PaletteItem[], query: string): PaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items
    .map(item => ({ item, score: scoreMatch(q, `${item.label} ${item.hint}`) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item);
}

export function closePalette(): void {
  if (!rootEl) return;
  rootEl.remove();
  rootEl = null;
  document.body.style.overflow = "";
  lastFocused?.focus();
  lastFocused = null;
}

function runItem(item: PaletteItem): void {
  closePalette();
  if (item.action === "theme") {
    document.querySelector<HTMLButtonElement>("#theme-btn")?.click();
    return;
  }
  if (!item.href) return;
  if (item.href.startsWith("http")) {
    window.open(item.href, "_blank", "noreferrer");
  } else {
    window.location.href = item.href;
  }
}

export async function togglePalette(
  endpoint: string,
  forceOpen = false
): Promise<void> {
  if (rootEl) {
    if (!forceOpen) closePalette();
    return;
  }

  lastFocused = document.activeElement as HTMLElement | null;
  const items = await loadItems(endpoint);
  if (rootEl) return;

  let query = "";
  let cursor = 0;
  let results = items;

  const root = document.createElement("div");
  root.className = "palette-root";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Go to a page or post");

  const panel = document.createElement("div");
  panel.className = "palette-panel plate";

  const input = document.createElement("input");
  input.placeholder = "Search pages, posts, and tags…";
  input.setAttribute("aria-label", "Filter commands");

  const list = document.createElement("div");
  list.className = "palette-list";
  list.setAttribute("role", "listbox");

  const renderList = () => {
    results = filterItems(items, query);
    if (cursor >= results.length) cursor = Math.max(0, results.length - 1);
    list.textContent = "";

    if (results.length === 0) {
      const empty = document.createElement("div");
      empty.className = "palette-empty";
      empty.textContent = "No matches.";
      list.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    results.forEach((item, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "palette-item";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(index === cursor));

      const labelSpan = document.createElement("span");
      labelSpan.textContent = item.label;
      const hintSmall = document.createElement("small");
      hintSmall.textContent = `${item.group} · ${item.hint}`;

      btn.append(labelSpan, hintSmall);
      btn.addEventListener("mouseenter", () => {
        if (cursor === index) return;
        list.children[cursor]?.setAttribute("aria-selected", "false");
        cursor = index;
        btn.setAttribute("aria-selected", "true");
      });
      btn.addEventListener("click", () => runItem(item));
      frag.appendChild(btn);
    });
    list.appendChild(frag);
  };

  input.addEventListener("input", () => {
    query = input.value;
    cursor = 0;
    renderList();
  });

  input.addEventListener("keydown", event => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (results.length === 0) return;
      list.children[cursor]?.setAttribute("aria-selected", "false");
      cursor = Math.min(cursor + 1, results.length - 1);
      const active = list.children[cursor] as HTMLElement | undefined;
      active?.setAttribute("aria-selected", "true");
      active?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length === 0) return;
      list.children[cursor]?.setAttribute("aria-selected", "false");
      cursor = Math.max(cursor - 1, 0);
      const active = list.children[cursor] as HTMLElement | undefined;
      active?.setAttribute("aria-selected", "true");
      active?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && results[cursor]) {
      event.preventDefault();
      runItem(results[cursor]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closePalette();
    }
  });

  root.addEventListener("mousedown", event => {
    if (event.target === root) closePalette();
  });

  panel.append(input, list);
  root.appendChild(panel);
  document.body.appendChild(root);
  document.body.style.overflow = "hidden";
  rootEl = root;
  renderList();
  input.focus();
}
