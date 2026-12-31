let overlay: HTMLDivElement | null = null;
let lastFocused: HTMLElement | null = null;

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function closeLightbox(): void {
  if (!overlay) return;
  const el = overlay;
  overlay = null;

  document.removeEventListener("keydown", onKeyDown);
  document.body.style.overflow = "";
  lastFocused?.focus();
  lastFocused = null;

  if (prefersReducedMotion()) {
    el.remove();
    return;
  }
  const remove = () => el.remove();
  el.addEventListener("transitionend", remove, { once: true });
  setTimeout(remove, 250);
  el.classList.remove("opacity-100");
}

function trapFocus(e: KeyboardEvent): void {
  if (!overlay) return;
  const focusables = overlay.querySelectorAll<HTMLElement>(
    'a[href], button, [tabindex]:not([tabindex="-1"])'
  );
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.key === "Escape") {
    closeLightbox();
  } else if (e.key === "Tab") {
    trapFocus(e);
  }
}

export function openLightbox(
  src: string,
  alt: string,
  trigger?: HTMLElement | null
): void {
  if (overlay) return;
  lastFocused = trigger ?? (document.activeElement as HTMLElement | null);

  const root = document.createElement("div");
  overlay = root;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute(
    "aria-label",
    alt ? `Image preview: ${alt}` : "Image preview"
  );
  root.className =
    "fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/70 backdrop-blur-sm opacity-0 transition-opacity duration-200 motion-reduce:transition-none";

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "Close image preview");
  closeButton.className =
    "absolute end-4 top-4 rounded p-2 text-3xl leading-none text-white";
  closeButton.innerHTML = "&#10005;";
  closeButton.addEventListener("click", closeLightbox);

  const image = document.createElement("img");
  image.src = src;
  image.alt = "";
  image.className = "max-h-[90dvh] max-w-[90dvw] cursor-default object-contain";

  root.append(closeButton, image);
  root.addEventListener("click", e => {
    if (e.target === root && currentScale <= 1) closeLightbox();
  });

  let currentScale = 1;
  let translateX = 0;
  let translateY = 0;
  let initialDist = 0;
  let initialScale = 1;
  let panStartX = 0;
  let panStartY = 0;
  let panStartTranslateX = 0;
  let panStartTranslateY = 0;
  let lastTapTime = 0;

  const applyTransform = () => {
    image.style.transform = `scale(${currentScale}) translate(${translateX}px, ${translateY}px)`;
  };

  const resetTransform = () => {
    currentScale = 1;
    translateX = 0;
    translateY = 0;
    image.style.transform = "";
  };

  root.addEventListener(
    "touchstart",
    e => {
      const t = e.touches;
      if (t.length === 2) {
        initialDist = Math.hypot(
          t[1].clientX - t[0].clientX,
          t[1].clientY - t[0].clientY
        );
        initialScale = currentScale;
      } else if (t.length === 1) {
        const now = Date.now();
        if (now - lastTapTime < 300) {
          e.preventDefault();
          if (currentScale > 1) {
            resetTransform();
          } else {
            currentScale = 2;
            translateX = 0;
            translateY = 0;
            applyTransform();
          }
          lastTapTime = 0;
          panStartX = t[0].clientX;
          panStartY = t[0].clientY;
          panStartTranslateX = translateX;
          panStartTranslateY = translateY;
        } else {
          lastTapTime = now;
          if (currentScale > 1) {
            panStartX = t[0].clientX;
            panStartY = t[0].clientY;
            panStartTranslateX = translateX;
            panStartTranslateY = translateY;
          }
        }
      }
    },
    { passive: false }
  );

  root.addEventListener(
    "touchmove",
    e => {
      const t = e.touches;
      if (t.length === 2) {
        e.preventDefault();
        const dist = Math.hypot(
          t[1].clientX - t[0].clientX,
          t[1].clientY - t[0].clientY
        );
        currentScale = Math.min(
          4,
          Math.max(1, initialScale * (dist / initialDist))
        );
        applyTransform();
      } else if (t.length === 1) {
        if (currentScale > 1) {
          e.preventDefault();
          translateX =
            panStartTranslateX + (t[0].clientX - panStartX) / currentScale;
          translateY =
            panStartTranslateY + (t[0].clientY - panStartY) / currentScale;
          const maxX = Math.max(
            0,
            (image.clientWidth - root.clientWidth / currentScale) / 2
          );
          const maxY = Math.max(
            0,
            (image.clientHeight - root.clientHeight / currentScale) / 2
          );
          translateX = Math.min(maxX, Math.max(-maxX, translateX));
          translateY = Math.min(maxY, Math.max(-maxY, translateY));
          applyTransform();
        } else {
          e.preventDefault();
        }
      }
    },
    { passive: false }
  );

  const onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length === 0 && currentScale <= 1.05) resetTransform();
  };
  root.addEventListener("touchend", onTouchEnd);
  root.addEventListener("touchcancel", onTouchEnd);

  document.body.appendChild(root);
  document.body.style.overflow = "hidden";
  document.addEventListener("keydown", onKeyDown);

  requestAnimationFrame(() => root.classList.add("opacity-100"));
  closeButton.focus();
}
