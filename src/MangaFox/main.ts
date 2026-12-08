/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import {
  BasicRateLimiter,
  CookieStorageInterceptor,
  DiscoverSectionType,
  type Chapter,
  type ChapterDetails,
  type Cookie,
  type DiscoverSection,
  type DiscoverSectionItem,
  type Form,
  type ExtensionImpl,
  type PagedResults,
  type Request,
  type AdvancedSearchForm,
  type SearchQuery,
  type SearchResultItem,
  type SourceManga,
} from "@paperback/types";
import type { CheerioAPI } from "cheerio";

import { TtlCache } from "../utils/cache";
import { ContentRatingCache } from "../utils/content-rating";
import { DiscoverLayout, DiscoverSettingsForm } from "../utils/forms/discover-settings";
import { SearchForm, findField, genreTiles } from "../utils/forms/search-form";
import { SiteInterceptor, persistCloudflareCookies } from "../utils/interceptor";
import { toDiscoverItem, type ListingEntry } from "../utils/listing";
import { fetchCheerio, fetchTitlePage } from "../utils/network";
import { rememberSeen, unseen } from "../utils/paging";
import { searchFields } from "./forms/search";
import { DOMAIN, GENRES, type Metadata, type SearchMetadata } from "./models";
import {
  LAYOUT_COMPACT,
  LAYOUT_COMPACT_WITH_CHAPTER,
  LAYOUT_DETAILED,
  parseChapters,
  parseListing,
  parseMangaDetails,
  parseNextPage,
} from "./parsers";
import type MangaFoxConfig from "./pbconfig";
import { extractChapterPages } from "./reader";
import { chapterUrl, directoryUrl, mangaUrl, releasesUrl, searchUrl } from "./urls";

const SECTION_HOT = "hot-release";
const SECTION_NEW = "new-manga";
const SECTION_LATEST = "latest-updates";
const SECTION_GENRES = "genres";

/** Every carousel the source offers; the user picks which show, and their order. */
const SECTIONS: DiscoverSection[] = [
  { id: SECTION_HOT, title: "Hot Release", type: DiscoverSectionType.featured },
  { id: SECTION_NEW, title: "New Manga", type: DiscoverSectionType.prominentCarousel },
  { id: SECTION_LATEST, title: "Latest Updates", type: DiscoverSectionType.simpleCarousel },
  { id: SECTION_GENRES, title: "Genres", type: DiscoverSectionType.genres },
];

/** Long enough to span details and chapters loading together, short enough to see new chapters. */
const DETAIL_PAGE_TTL_MS = 60 * 1000;

export class MangaFoxExtension implements ExtensionImpl<typeof MangaFoxConfig> {
  private readonly discover = new DiscoverLayout(SECTIONS);

  // Paginated chapters cost one request per page, so this budget sets how fast a
  // chapter opens rather than merely pacing background traffic.
  private readonly rateLimiter = new BasicRateLimiter("rateLimiter", {
    numberOfRequests: 12,
    bufferInterval: 1,
    ignoreImages: true,
  });

  private readonly interceptor = new SiteInterceptor("main", {
    domain: DOMAIN,
    // isAdult unlocks the mature listings.
    cookies: { isAdult: "1" },
  });

  private readonly cookieStorage = new CookieStorageInterceptor({ storage: "stateManager" });

  /**
   * Details and chapters both parse the title page; opening a title asks for both.
   * Few entries, because a parsed page is large and a library refresh walks many titles.
   */
  private readonly detailPages = new TtlCache<string, CheerioAPI>(DETAIL_PAGE_TTL_MS, 4);

  /** Listing markup carries no genres, so tiles default until a detail page teaches this. */
  private readonly ratings = new ContentRatingCache();

  async initialise(): Promise<void> {
    this.rateLimiter.registerInterceptor();
    this.interceptor.registerInterceptor();
    this.cookieStorage.registerInterceptor();
  }

  async cloudflareBypassCompleted(
    _request: Request,
    cookies: Cookie[],
    _localStorage: Record<string, string>,
  ): Promise<void> {
    persistCloudflareCookies(cookies, this.cookieStorage);
  }

  async getDiscoverSections(): Promise<DiscoverSection[]> {
    return this.discover.arrange(SECTIONS);
  }

  async getSettingsForm(): Promise<Form> {
    return new DiscoverSettingsForm(this.discover);
  }

  async getDiscoverSectionItems(
    section: DiscoverSection,
    metadata: Metadata | undefined,
  ): Promise<PagedResults<DiscoverSectionItem>> {
    if (section.id === SECTION_GENRES) {
      return { items: genreTiles(findField(searchFields(), "genres")) };
    }

    const page = metadata?.page ?? 1;
    const seenIds = metadata?.collectedIds ?? [];

    switch (section.id) {
      case SECTION_HOT: {
        const $ = await fetchCheerio(DOMAIN);
        const entries = unseen(parseListing($, LAYOUT_COMPACT, this.ratings), [], idOf);
        return { items: toItems(entries, section.type) };
      }

      case SECTION_NEW: {
        const $ = await fetchCheerio(directoryUrl(page));
        const entries = parseListing($, LAYOUT_COMPACT_WITH_CHAPTER, this.ratings);
        return pageOf($, page, seenIds, entries, (fresh) => toItems(fresh, section.type));
      }

      case SECTION_LATEST: {
        const $ = await fetchCheerio(releasesUrl(page));
        const entries = parseListing($, LAYOUT_DETAILED, this.ratings);
        return pageOf($, page, seenIds, entries, (fresh) => toItems(fresh, section.type));
      }

      default:
        return { items: [] };
    }
  }

  async getAdvancedSearchForm(query: SearchQuery<SearchMetadata>): Promise<AdvancedSearchForm> {
    return new SearchForm(query, searchFields());
  }

  async getSearchResults(
    query: SearchQuery<SearchMetadata>,
    metadata: Metadata | undefined,
  ): Promise<PagedResults<SearchResultItem>> {
    const page = metadata?.page ?? 1;
    const seenIds = metadata?.collectedIds ?? [];

    const genre = query.metadata?.genres?.[0];
    // The site filters by numeric id; the rating classifier needs the genre name.
    const genreTitle = GENRES.find((entry) => entry.id === genre)?.title;

    const $ = await fetchCheerio(searchUrl(query.title, genre, page));

    const entries = parseListing($, LAYOUT_DETAILED, this.ratings, genreTitle ? [genreTitle] : []);
    return pageOf($, page, seenIds, entries, (fresh) => fresh);
  }

  async getMangaDetails(mangaId: string): Promise<SourceManga> {
    return parseMangaDetails(await this.detailPage(mangaId), mangaId, this.ratings);
  }

  async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
    return parseChapters(await this.detailPage(sourceManga.mangaId), sourceManga);
  }

  private detailPage(mangaId: string): Promise<CheerioAPI> {
    return this.detailPages.get(mangaId, (id) =>
      fetchTitlePage(mangaUrl(id), "MangaFox", "fanfox.net"),
    );
  }

  async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
    const url = chapterUrl(chapter.sourceManga.mangaId, chapter.chapterId);

    const pages = await extractChapterPages(await fetchCheerio(url), url);
    if (pages.length === 0) {
      throw new Error(`MangaFox: no pages found for chapter ${chapter.chapterId}`);
    }

    return { id: chapter.chapterId, mangaId: chapter.sourceManga.mangaId, pages };
  }
}

const idOf = (entry: ListingEntry) => entry.mangaId;

/** A page without the titles earlier pages showed, and the cursor that remembers them. */
function pageOf<T>(
  $: Parameters<typeof parseNextPage>[0],
  page: number,
  seenIds: readonly string[],
  entries: ListingEntry[],
  present: (fresh: ListingEntry[]) => T[],
): PagedResults<T> {
  const fresh = unseen(entries, seenIds, idOf);
  const next = parseNextPage($, page);
  return {
    items: present(fresh),
    metadata: next
      ? { page: next, collectedIds: rememberSeen(seenIds, fresh.map(idOf)) }
      : undefined,
  };
}

export const MangaFox = new MangaFoxExtension();

function toItems(entries: ListingEntry[], type: DiscoverSectionType): DiscoverSectionItem[] {
  return entries.map((entry) => toDiscoverItem(entry, type));
}
