/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import { DiscoverSectionType } from "@paperback/types";

import type { SearchOption } from "../utils/forms/search-form";

/** The site moved here from kakamanga.com, which now only redirects. */
export const DOMAIN = "https://www.mangagoku.com";

export const LANGUAGE = "en";

/** Paging cursor; absent means the last page was reached. */
export type Metadata = { page: number };

/** `path` is the `/manga-list/<path>` segment backing each section. */
export const DISCOVER_SECTIONS = [
  {
    id: "new_titles",
    title: "New Titles",
    path: "new-manga",
    // Not `featured`: Paperback does not mask the hero carousel by content
    // rating the way it masks grid tiles, so an adult cover shows unblurred
    // there however the tile is rated.
    type: DiscoverSectionType.prominentCarousel,
  },
  {
    id: "latest_updates",
    title: "Latest Updates",
    path: "latest-manga",
    type: DiscoverSectionType.chapterUpdates,
  },
  {
    id: "most_popular",
    title: "Most Popular",
    path: "hot-manga",
    type: DiscoverSectionType.simpleCarousel,
  },
  {
    id: "completed_titles",
    title: "Completed Titles",
    path: "completed-manga",
    type: DiscoverSectionType.simpleCarousel,
  },
] as const;

/** One entry of `/api/manga/<id>/chapters`, the source's only JSON endpoint. */
export interface ApiChapter {
  chapter_slug: string;
  chapter_name: string;
  chapter_num: string | number;
  updated_at: string;
}

export interface ChapterListResponse {
  success?: boolean;
  data?: { chapters?: ApiChapter[] };
}

/**
 * The schema.org `Book` a title page publishes as JSON-LD: the fields read here. `author` is a
 * string, a person or a list of either, as schema.org allows all three.
 */
export interface BookLd {
  "@type"?: string;
  name?: string;
  image?: string;
  author?: BookAuthor | BookAuthor[];
  genre?: string[];
  description?: string;
  aggregateRating?: { ratingValue?: string | number; bestRating?: string | number };
}

type BookAuthor = string | { name?: string };

/** The filters `/search` applies together with any title; an absent field is the site's default. */
export type SearchMetadata = {
  /** Titles must carry every one of these. */
  genres?: string[];
  /** Titles must carry none of these. */
  exclude?: string[];
  type?: string;
  status?: string;
  sort?: string;
};

/** Values as `/search` takes them, labeled as the site's own search page shows them. */
export const SEARCH_TYPES: readonly SearchOption[] = [
  { id: "manga", title: "Manga" },
  { id: "manhwa", title: "Manhwa" },
  { id: "manhua", title: "Manhua" },
];

export const SEARCH_STATUSES: readonly SearchOption[] = [
  { id: "ongoing", title: "Ongoing" },
  { id: "completed", title: "Completed" },
];

/** No `relevance`: it is already the default for a title search, and means nothing without one. */
export const SEARCH_SORTS: readonly SearchOption[] = [
  { id: "latest", title: "Latest" },
  { id: "newest", title: "Newest" },
  { id: "az", title: "A → Z" },
  { id: "chapters", title: "Chapters" },
  { id: "views", title: "Most viewed" },
  { id: "follows", title: "Most followed" },
  { id: "rating", title: "Top rated" },
];
