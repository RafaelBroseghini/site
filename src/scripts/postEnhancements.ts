let scrollBound = false;
let swapBound = false;

function initProgressBar(): void {
  document.querySelector(".progress-container")?.remove();
  if (!document.getElementById("article")) return;

  const progressContainer = document.createElement("div");
  progressContainer.className =
    "progress-container fixed top-0 z-10 h-1 w-full bg-background";

  const progressBar = document.createElement("div");
  progressBar.className =
    "progress-bar h-1 w-full origin-left bg-accent will-change-transform";
  progressBar.style.transform = "scaleX(0)";
  progressBar.id = "myBar";

  progressContainer.appendChild(progressBar);
  document.body.appendChild(progressContainer);

  if (!scrollBound) {
    scrollBound = true;
    let ticking = false;
    document.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          const myBar = document.getElementById("myBar");
          if (!myBar) return;
          const winScroll =
            document.body.scrollTop || document.documentElement.scrollTop;
          const height =
            document.documentElement.scrollHeight -
            document.documentElement.clientHeight;
          const ratio =
            height > 0 ? Math.min(1, Math.max(0, winScroll / height)) : 0;
          myBar.style.transform = `scaleX(${ratio})`;
        });
      },
      { passive: true }
    );
  }
}

function addHeadingLinks(article: HTMLElement): void {
  const headings = article.querySelectorAll<HTMLElement>("h2, h3, h4, h5, h6");
  for (const heading of headings) {
    if (!heading.id || heading.querySelector(".heading-link")) continue;
    heading.classList.add("group");
    const link = document.createElement("a");
    link.className =
      "heading-link ms-2 no-underline opacity-75 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100";
    link.href = `#${heading.id}`;

    const span = document.createElement("span");
    span.ariaHidden = "true";
    span.innerText = "#";
    link.appendChild(span);
    heading.appendChild(link);
  }
}

function attachCopyButtons(article: HTMLElement): void {
  const codeBlocks = Array.from(
    article.querySelectorAll<HTMLPreElement>("pre")
  ).filter(block => !block.querySelector(".copy-code"));
  if (codeBlocks.length === 0) return;

  // Batch all style reads before DOM mutations to avoid layout thrashing.
  const offsets = codeBlocks.map(
    block =>
      getComputedStyle(block).getPropertyValue("--file-name-offset").trim() !==
      ""
  );

  codeBlocks.forEach((codeBlock, index) => {
    const wrapper = document.createElement("div");
    wrapper.style.position = "relative";

    const topClass = offsets[index] ? "top-(--file-name-offset)" : "-top-3";
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = `copy-code absolute end-3 ${topClass} rounded bg-muted border border-muted px-2 py-1 text-xs leading-4 text-foreground font-medium`;
    copyButton.textContent = "Copy";

    codeBlock.setAttribute("tabindex", "0");
    codeBlock.appendChild(copyButton);
    codeBlock.parentNode?.insertBefore(wrapper, codeBlock);
    wrapper.appendChild(codeBlock);

    copyButton.addEventListener("click", async () => {
      const text = codeBlock.querySelector("code")?.innerText ?? "";
      await navigator.clipboard.writeText(text);
      copyButton.textContent = "Copied";
      setTimeout(() => {
        copyButton.textContent = "Copy";
      }, 700);
    });
  });
}

function initLightboxTriggers(article: HTMLElement): void {
  if (article.dataset.lightboxBound === "1") return;
  article.dataset.lightboxBound = "1";

  requestAnimationFrame(() => {
    article.querySelectorAll<HTMLImageElement>("img").forEach(image => {
      if (image.closest("a")) return;
      image.setAttribute("role", "button");
      image.setAttribute("tabindex", "0");
      image.setAttribute("aria-haspopup", "dialog");
      image.setAttribute(
        "aria-label",
        image.alt ? `Zoom image: ${image.alt}` : "Zoom image"
      );
    });
  });

  const triggerFromEvent = (target: EventTarget | null) => {
    const image = (target as HTMLElement | null)?.closest("img");
    if (!image || !article.contains(image) || image.closest("a")) return null;
    return image;
  };

  const activate = (image: HTMLImageElement) => {
    void import("@/scripts/lightbox").then(m =>
      m.openLightbox(image.currentSrc || image.src, image.alt, image)
    );
  };

  article.addEventListener("click", e => {
    const image = triggerFromEvent(e.target);
    if (!image) return;
    e.preventDefault();
    activate(image);
  });

  article.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
    const image = triggerFromEvent(e.target);
    if (!image) return;
    e.preventDefault();
    activate(image);
  });
}

export function initPostPage(): void {
  initProgressBar();
  const article = document.getElementById("article");
  if (!article) return;

  addHeadingLinks(article);
  attachCopyButtons(article);
  initLightboxTriggers(article);

  if (!swapBound) {
    swapBound = true;
    document.addEventListener("astro:before-swap", () => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        void import("@/scripts/lightbox").then(m => m.closeLightbox());
      }
    });
    document.addEventListener("astro:after-swap", () => {
      window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    });
  }
}
