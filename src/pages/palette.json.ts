import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { getRelativeLocaleUrl } from "astro:i18n";
import { getSortedPosts } from "@/utils/getSortedPosts";
import { getPostUrl } from "@/utils/getPostPaths";
import { getUniqueTags } from "@/utils/getUniqueTags";
import config from "@/config";

export type PaletteItem = {
  id: string;
  label: string;
  hint: string;
  href?: string;
  action?: "theme";
  group: string;
};

export const GET: APIRoute = async () => {
  const locale = config.site.lang;
  const posts = getSortedPosts(await getCollection("posts"));
  const tags = getUniqueTags(posts);
  const github = config.socials.find(s => s.name === "github")?.url;

  const items: PaletteItem[] = [
    {
      id: "page-home",
      label: "Home",
      hint: "home",
      href: getRelativeLocaleUrl(locale, ""),
      group: "page",
    },
    {
      id: "page-posts",
      label: "Posts",
      hint: "all posts",
      href: getRelativeLocaleUrl(locale, "posts"),
      group: "page",
    },
    {
      id: "page-tags",
      label: "Tags",
      hint: "topics",
      href: getRelativeLocaleUrl(locale, "tags"),
      group: "page",
    },
    {
      id: "page-about",
      label: "About",
      hint: "platform engineer",
      href: getRelativeLocaleUrl(locale, "about"),
      group: "page",
    },
    {
      id: "page-archives",
      label: "Archives",
      hint: "by year",
      href: getRelativeLocaleUrl(locale, "archives"),
      group: "page",
    },
    {
      id: "action-theme",
      label: "Toggle theme",
      hint: "light / dark",
      action: "theme",
      group: "action",
    },
    ...(github
      ? [
          {
            id: "action-github",
            label: "GitHub",
            hint: github.split("/").pop() ?? "",
            href: github,
            group: "action",
          },
        ]
      : []),
    ...posts.map(post => ({
      id: `post-${post.id}`,
      label: post.data.title,
      hint: post.data.description,
      href: getPostUrl(post.id, post.filePath, locale),
      group: "post",
    })),
    ...tags.map(tag => ({
      id: `tag-${tag.tag}`,
      label: `#${tag.tagName}`,
      hint: "tag",
      href: getRelativeLocaleUrl(locale, `tags/${tag.tag}`),
      group: "tag",
    })),
  ];

  return new Response(JSON.stringify(items), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
