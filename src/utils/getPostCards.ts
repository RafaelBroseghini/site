import type { CollectionEntry } from "astro:content";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { getPostUrl } from "@/utils/getPostPaths";
import { slugifyAll } from "@/utils/slugify";
import config from "@/config";

dayjs.extend(utc);
dayjs.extend(timezone);

export type PostCardData = {
  id: string;
  title: string;
  description: string;
  href: string;
  dateLabel: string;
  datetime: string;
  tags: string[];
};

export function toPostCards(
  posts: CollectionEntry<"posts">[],
  locale: string
): PostCardData[] {
  return posts.map(({ id, data, filePath }) => {
    const published = dayjs(data.modDatetime ?? data.pubDatetime).tz(
      data.timezone ?? config.site.timezone
    );
    return {
      id,
      title: data.title,
      description: data.description,
      href: getPostUrl(id, filePath, locale),
      dateLabel: published.format("D MMM, YYYY"),
      datetime: published.toISOString(),
      tags: slugifyAll(data.tags),
    };
  });
}
