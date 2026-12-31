import { useRef, useState } from "react";
import type { PostCardData } from "@/utils/getPostCards";

function CalendarIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7z" />
      <path d="M16 3v4" />
      <path d="M8 3v4" />
      <path d="M4 11h16" />
      <path d="M7 14h.013" />
      <path d="M10.01 14h.005" />
      <path d="M13.01 14h.005" />
      <path d="M16.015 14h.005" />
      <path d="M13.015 17h.005" />
      <path d="M7.01 17h.005" />
      <path d="M10.01 17h.005" />
    </svg>
  );
}

function ArrowIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="inline-block shrink-0 rtl:rotate-180"
    >
      {direction === "left" ? (
        <>
          <path d="M5 12h14" />
          <path d="M5 12l6 6" />
          <path d="M5 12l6-6" />
        </>
      ) : (
        <>
          <path d="M5 12h14" />
          <path d="M13 18l6-6" />
          <path d="M13 6l6 6" />
        </>
      )}
    </svg>
  );
}

type Props = {
  posts: PostCardData[];
  /** Omit to show a static list without filters or pagination. */
  tags?: { tag: string; tagName: string }[];
  initialTag?: string;
  pageSize?: number;
};

export default function PostBoard({
  posts,
  tags,
  initialTag = "all",
  pageSize = Infinity,
}: Props) {
  const [active, setActive] = useState(initialTag);
  const [page, setPage] = useState(1);
  const rootRef = useRef<HTMLDivElement>(null);

  const filter = (tag: string) => {
    setActive(tag);
    setPage(1);
  };

  const goToPage = (next: number) => {
    setPage(next);
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const visible =
    active === "all" ? posts : posts.filter(post => post.tags.includes(active));
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const paged = visible.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div ref={rootRef}>
      {tags && (
        <div
          className="chip-row"
          role="toolbar"
          aria-label="Filter posts by tag"
        >
          {[{ tag: "all", tagName: "All" }, ...tags].map(({ tag, tagName }) => (
            <button
              key={tag}
              type="button"
              className="chip"
              aria-pressed={active === tag}
              onClick={() => filter(tag)}
            >
              {tagName}
            </button>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="text-muted-foreground">No posts with that tag.</p>
      ) : (
        <>
          <ul className="post-cards">
            {paged.map(post => (
              <li key={post.id} className="post-card">
                <a className="post-card-title" href={post.href}>
                  <h3>{post.title}</h3>
                </a>
                <div className="post-card-date">
                  <CalendarIcon />
                  <time dateTime={post.datetime}>{post.dateLabel}</time>
                </div>
                <p>{post.description}</p>
              </li>
            ))}
          </ul>

          {pageCount > 1 && (
            <nav className="post-pagination" aria-label="Pagination Navigation">
              <button
                type="button"
                className="post-pagination-btn post-pagination-prev"
                disabled={page <= 1}
                aria-label="Go to previous page"
                onClick={() => goToPage(page - 1)}
              >
                <ArrowIcon direction="left" />
                Previous
              </button>
              <span className="post-pagination-status">
                Page {page} of {pageCount}
              </span>
              <button
                type="button"
                className="post-pagination-btn post-pagination-next"
                disabled={page >= pageCount}
                aria-label="Go to next page"
                onClick={() => goToPage(page + 1)}
              >
                Next
                <ArrowIcon direction="right" />
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
