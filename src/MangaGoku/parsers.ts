/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type {
  Chapter,
  ChapterDetails,
  ContentRating,
  DiscoverSection,
  DiscoverSectionItem,
  SearchResultItem,
  SourceManga,
  Tag,
  TagSection,
} from "@paperback/types";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { Element } from "domhandler";

import { rateContent, type ContentRatingCache } from "../utils/content-rating";
import { toDiscoverItem, type ListingEntry } from "../utils/listing";
import { normalizeRating } from "../utils/rating";
import { DOMAIN, LANGUAGE, type ApiChapter, type BookLd, type ChapterListResponse } from "./models";

// The site styles with generated utility classes that change on any restyle, so these anchor on
// structure, ids, data attributes and the JSON-LD it publishes for search engines instead.

/** A tile's title link. Listing, genre and search grids all render the same tile around it. */
const TILE_LINK = 'h3 > a[href^="/manga/"]';

/** Related-title tiles share the reader page, so pages are scoped to the reader column. */
const READER_PAGE_IMAGE = "[data-reader-pages] [data-page] img";

/** The site-wide genre menu, present on every page. */
const GENRES_MENU = "#genres-menu";

const GENRE_LINK = 'a[href^="/genre/"]';

/** The genre menu's "all genres" entry, which is not a genre. */
const ALL_GENRES_ID = "all";

/** Lazy-loading attributes in the order the site fills them; `srcset` needs splitting. */
const IMAGE_ATTRIBUTES = ["data-src", "data-lazy-src", "srcset", "src", "data-cfsrc"];

/**
 * Throws when the page carries no `Book` data: a moved or redesigned page still parses, and
 * would otherwise open as a title with every field blank.
 */
export function parseMangaDetails(
  $: CheerioAPI,
  mangaId: string,
  ratings: ContentRatingCache,
): SourceManga {
  const book = findBook($);
  if (!book?.name) {
    throw new Error(`MangaGoku: no title data found for ${mangaId}`);
  }

  const title = book.name.trim();

  const secondaryTitles = $("h1")
    .first()
    .next("p")
    .text()
    .split("•")
    .map((alt) => alt.trim())
    .filter((alt) => alt.length > 0 && alt !== title);

  const author = [book.author ?? []]
    .flat()
    .map((person) => (typeof person === "string" ? person : (person.name ?? "")).trim())
    .filter((name) => name.length > 0)
    .join(", ");

  const synopsis = Application.decodeHTMLEntities(
    (book.description ?? "")
      .replace(/<[^>]*>?/gm, "")
      .replace(/\s{2,}/g, " ")
      .trim(),
  );

  const rating = normalizeRating(
    Number(book.aggregateRating?.ratingValue),
    Number(book.aggregateRating?.bestRating),
  );

  const status = detailValue($, "Status").toUpperCase().includes("COMPLETED")
    ? "Completed"
    : "Ongoing";

  const genreTitles = (book.genre ?? []).map((genre) => genre.trim()).filter(Boolean);
  const genreIds = genreIdsByTitle($);
  const genres: Tag[] = genreTitles.flatMap((genreTitle) => {
    const id = genreIds.get(genreTitle);
    return id ? [{ title: genreTitle, id }] : [];
  });

  // Detail pages are the only place this site exposes genres, so the result is
  // remembered for later listing tiles of the same title.
  const contentRating = rateContent(genreTitles);
  ratings.remember(mangaId, contentRating);

  return {
    mangaId,
    mangaInfo: {
      primaryTitle: Application.decodeHTMLEntities(title),
      secondaryTitles,
      thumbnailUrl: normalizeImageUrl(book.image ?? ""),
      author,
      synopsis,
      rating,
      status,
      contentRating,
      tagGroups: [{ title: "genres", id: "genres", tags: genres }],
      shareUrl: `${DOMAIN}/manga/${mangaId}`,
    },
  };
}

/** The first JSON-LD entry typed `Book`; entries that fail to parse are skipped. */
function findBook($: CheerioAPI): BookLd | undefined {
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    try {
      const data: unknown = JSON.parse($(script).text());
      const book = [data].flat().find(isBook);
      if (book) return book;
    } catch {
      continue;
    }
  }

  return undefined;
}

function isBook(entry: unknown): entry is BookLd {
  return typeof entry === "object" && entry !== null && (entry as BookLd)["@type"] === "Book";
}

/** The value beside a detail row's label, or "" when the page has no such row. */
function detailValue($: CheerioAPI, label: string): string {
  return $("span")
    .filter((_, node) => $(node).text().trim() === label)
    .first()
    .next()
    .text()
    .trim();
}

/** `Book.genre` holds only names; the ids come from the page's own genre links. */
function genreIdsByTitle($: CheerioAPI): Map<string, string> {
  const ids = new Map<string, string>();

  for (const node of $(GENRE_LINK).not(`${GENRES_MENU} *`).toArray()) {
    const id = cleanId($(node).attr("href") ?? "");
    if (id) ids.set($(node).text().trim(), id);
  }

  return ids;
}

/**
 * Throws on an unsuccessful payload. Returning `[]` there would tell the app the
 * title lost its chapters, rather than that the request failed and can be retried.
 */
export function parseChapterList(
  response: ChapterListResponse,
  sourceManga: SourceManga,
): Chapter[] {
  const apiChapters = response.data?.chapters;
  if (!response.success || !Array.isArray(apiChapters)) {
    throw new Error(`MangaGoku: the chapter list for ${sourceManga.mangaId} failed to load`);
  }

  return apiChapters.map((chapter: ApiChapter, index) => ({
    sourceManga,
    chapterId: chapter.chapter_slug,
    title: chapter.chapter_name,
    langCode: LANGUAGE,
    chapNum: Number(chapter.chapter_num) || 0,
    publishDate: new Date(chapter.updated_at),
    // The API returns newest first; invert so Paperback orders oldest to newest.
    sortingIndex: apiChapters.length - index,
  }));
}

export function parseChapterDetails($: CheerioAPI, chapter: Chapter): ChapterDetails {
  const pages = $(READER_PAGE_IMAGE)
    .toArray()
    .map((node) => resolveImageUrl($(node)))
    .filter((url) => url.length > 0);

  // An error or moved page still parses; an empty chapter must not open as if it were one.
  if (pages.length === 0) {
    throw new Error(`MangaGoku: no pages found for chapter ${chapter.chapterId}`);
  }

  return {
    id: chapter.chapterId,
    mangaId: chapter.sourceManga.mangaId,
    pages,
  };
}

/** Tiles link the title only, so a chapter-update tile opens the title rather than a chapter. */
export function parseDiscoverSectionItems(
  $: CheerioAPI,
  section: DiscoverSection,
  ratings: ContentRatingCache,
): DiscoverSectionItem[] {
  return parseListing($, ratings).map((entry) => toDiscoverItem(entry, section.type));
}

export function parseSearchResults(
  $: CheerioAPI,
  ratings: ContentRatingCache,
  browsedGenres: readonly string[] = [],
): SearchResultItem[] {
  return parseListing($, ratings, browsedGenres);
}

export function parseGenres($: CheerioAPI): TagSection {
  const tags: Tag[] = [];

  for (const node of $(`${GENRES_MENU} ${GENRE_LINK}`).toArray()) {
    const title = $(node).text().trim();
    const id = cleanId($(node).attr("href") ?? "");
    if (!title || !id || id === ALL_GENRES_ID) continue;

    tags.push({ title, id });
  }

  return { title: "Genres", id: "genres", tags };
}

/** The pager links the next page while one exists; no link to it means `page` is the last. */
export function isLastPage($: CheerioAPI, page: number): boolean {
  return !$('a[href*="page="]')
    .toArray()
    .some((node) => pageOf($(node).attr("href")) === page + 1);
}

function pageOf(href: string | undefined): number | undefined {
  const match = /[?&]page=(\d+)(?:[&#]|$)/.exec(href ?? "");
  return match ? Number(match[1]) : undefined;
}

function parseListing(
  $: CheerioAPI,
  ratings: ContentRatingCache,
  browsedGenres: readonly string[] = [],
): ListingEntry[] {
  const entries: ListingEntry[] = [];

  for (const node of $(TILE_LINK).toArray()) {
    const link = $(node);
    const tile = link.parent().parent();
    const mangaId = cleanId(link.attr("href") ?? "");
    const title = (link.attr("title") ?? link.text()).trim();
    if (!mangaId || !title) continue;

    // The latest-chapter badge reads "Ch 23"; the tile's other badges are type and score.
    const latestChapter = tile
      .find("span")
      .filter((_, badge) => /^Ch\b/.test($(badge).text().trim()))
      .first();

    entries.push({
      mangaId,
      title: Application.decodeHTMLEntities(title),
      subtitle: Application.decodeHTMLEntities(latestChapter.text().trim()),
      imageUrl: resolveImageUrl(tile.find("img").first()),
      contentRating: ratings.rateListing(mangaId, browsedGenres),
    });
  }

  return entries;
}

/** The URL in the first image attribute that holds one, normalized; "" when none does. */
function resolveImageUrl(image: Cheerio<Element>): string {
  for (const attribute of IMAGE_ATTRIBUTES) {
    const value = image.attr(attribute);
    if (value == null || value.trim() === "") continue;

    return normalizeImageUrl(
      attribute === "srcset" ? (value.split(",")[0]?.trim().split(" ")[0] ?? "") : value,
    );
  }

  return "";
}

/**
 * A request-ready absolute URL, or "" for an empty one. The result is already
 * percent-encoded; callers must not encode it again.
 */
function normalizeImageUrl(raw: string): string {
  let url = raw.trim();
  if (!url) return "";
  if (url.startsWith("/")) url = DOMAIN + url;

  url = url
    .replace(/\s{2,}/gi, "")
    .replace(/http:\/\/\//g, "http://")
    .replace(/http:\/\//g, "https://")
    .replace(/https:\/\/\//g, "https://");

  return encodeURI(safeDecodeURI(Application.decodeHTMLEntities(url)));
}

/** `decodeURI` throws on a literal `%` that is not a valid escape. */
function safeDecodeURI(value: string): string {
  try {
    return decodeURI(value);
  } catch {
    return value;
  }
}

/** The id in `/manga/<id>` or `/genre/<id>`, relative or absolute; "" when it is missing. */
function cleanId(href: string): string {
  return /^(?:https?:\/\/[^/]+)?\/(?:manga|genre)\/([^/?#]+)/.exec(href)?.[1] ?? "";
}

/**
 * Re-stamps parsed tiles with what the cache now knows. Listing parsers run
 * before the detail fetches, so their tiles carry the default until this runs.
 *
 * Discover items are a union whose genres member has no `mangaId`; those pass
 * through untouched rather than being filtered out by the caller.
 */
export function applyLearnedRatings<T extends { contentRating?: ContentRating }>(
  items: T[],
  ratings: ContentRatingCache,
): T[] {
  return items.map((item) =>
    hasMangaId(item) ? { ...item, contentRating: ratings.recall(item.mangaId) } : item,
  );
}

/** The ids worth resolving: every entry that addresses a manga. */
export function ratableIds(items: readonly unknown[]): string[] {
  return items.filter(hasMangaId).map((item) => item.mangaId);
}

function hasMangaId(item: unknown): item is { mangaId: string } {
  return (
    typeof item === "object" &&
    item !== null &&
    "mangaId" in item &&
    typeof item.mangaId === "string"
  );
}
