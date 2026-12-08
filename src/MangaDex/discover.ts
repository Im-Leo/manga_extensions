/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import {
  DiscoverSectionType,
  type DiscoverSection,
  type DiscoverSectionItem,
  type PagedResults,
} from "@paperback/types";

import { findField, genreTiles } from "../utils/forms/search-form";
import { rememberSeen } from "../utils/paging";
import { ensureCuratedListIds, fetchCustomListMangaIds } from "./curated-lists";
import { searchFields } from "./forms/search";
import type { ChapterResponse, Metadata, SearchResponse } from "./models";
import { fetchJSON } from "./network";
import { assertDataArray, parseChapterTitle, parseMangaList } from "./parsers";
import { collectUniqueMangaIdsFromChapters } from "./relationships";
import { getSearchTags } from "./search";
import {
  DISCOVER_SECTIONS,
  SECTION_DEFINITIONS,
  getActiveBlockedGroupIds,
  getBlockedUploaders,
  getDiscoverSectionOrder,
  getDiscoverThumbnail,
  getLanguages,
  getLatestUpdatesEnabled,
  getPopularEnabled,
  getRatings,
  getRecentlyAddedEnabled,
  getGenresEnabled,
  getRecommendedEnabled,
  getSeasonalEnabled,
  getSelfPublishedEnabled,
  getShowChapter,
  getShowVolume,
} from "./state";
import { GENRE_TAG_GROUP } from "./tags";
import { buildLatestChaptersUrl, buildMangaListUrl } from "./urls";
import {
  MANGA_PAGE_LIMIT,
  chunk,
  computeNextMetadata,
  formatCreatedAtSince,
  parseDateOrEpoch,
  reorderById,
} from "./utils";

/** Matches the window the MangaDex website uses for "Popular New Titles". */
const POPULAR_NEW_TITLES_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const SECTION_TYPE_MAP: Record<string, DiscoverSectionType> = {
  prominentCarousel: DiscoverSectionType.prominentCarousel,
  chapterUpdates: DiscoverSectionType.chapterUpdates,
  simpleCarousel: DiscoverSectionType.simpleCarousel,
  featured: DiscoverSectionType.featured,
  genres: DiscoverSectionType.genres,
};

function toCarouselItems<T extends "prominentCarouselItem" | "simpleCarouselItem">(
  items: ReturnType<typeof parseMangaList>,
  type: T,
) {
  return items.map((x) => ({
    type,
    mangaId: x.mangaId,
    imageUrl: x.imageUrl,
    title: x.title,
    subtitle: x.subtitle,
    contentRating: x.contentRating,
  }));
}

export async function getDiscoverSections(): Promise<DiscoverSection[]> {
  const sectionOrder = getDiscoverSectionOrder();
  const definitionsById = new Map(SECTION_DEFINITIONS.map((s) => [s.id, s]));
  const sections: DiscoverSection[] = [];
  for (const sectionId of sectionOrder) {
    const definition = definitionsById.get(sectionId);
    if (definition && definition.getEnabled()) {
      const type = SECTION_TYPE_MAP[definition.type];
      if (type) {
        sections.push({ id: definition.id, title: definition.title, type });
      }
    }
  }
  return sections;
}

export async function getDiscoverSectionItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  const sectionId = section.id;

  if (sectionId === DISCOVER_SECTIONS.POPULAR) {
    if (!getPopularEnabled()) return { items: [], metadata: undefined };
    return getPopularNewTitlesItems(section, metadata);
  }

  if (sectionId === DISCOVER_SECTIONS.LATEST_UPDATES) {
    if (!getLatestUpdatesEnabled()) return { items: [], metadata: undefined };
    return getLatestUpdatesItems(section, metadata);
  }

  if (sectionId === DISCOVER_SECTIONS.RECOMMENDED) {
    if (!getRecommendedEnabled()) return { items: [], metadata: undefined };
    const ids = await ensureCuratedListIds();
    return getCuratedListItems(section, ids.recommended, "simpleCarouselItem");
  }

  if (sectionId === DISCOVER_SECTIONS.SELF_PUBLISHED) {
    if (!getSelfPublishedEnabled()) return { items: [], metadata: undefined };
    const ids = await ensureCuratedListIds();
    return getCuratedListItems(section, ids.selfPublished, "simpleCarouselItem");
  }

  if (sectionId === DISCOVER_SECTIONS.SEASONAL) {
    if (!getSeasonalEnabled()) return { items: [], metadata: undefined };
    const ids = await ensureCuratedListIds();
    return getCuratedListItems(section, ids.seasonal, "featuredCarouselItem");
  }

  if (sectionId === DISCOVER_SECTIONS.RECENTLY_ADDED) {
    if (!getRecentlyAddedEnabled()) return { items: [], metadata: undefined };
    return getRecentlyAddedItems(section, metadata);
  }

  if (sectionId === DISCOVER_SECTIONS.GENRES) {
    if (!getGenresEnabled()) return { items: [], metadata: undefined };
    const fields = searchFields(await getSearchTags());
    return { items: genreTiles(findField(fields, `tags-${GENRE_TAG_GROUP}`)) };
  }

  return { items: [], metadata: undefined };
}

async function getCustomListManga(
  listId: string,
  ratings: string[],
  languages: string[],
): Promise<{ ids: string[]; urls: string[] } | null> {
  const ids = await fetchCustomListMangaIds(listId);
  if (ids === null) {
    throw new Error(`MangaDex returned no list data for ${listId}`);
  }

  if (ids.length === 0) return null;

  const urls = chunk(ids, MANGA_PAGE_LIMIT).map((batch) =>
    buildMangaListUrl({
      limit: batch.length,
      ratings,
      languages,
      ids: batch,
    }).toString(),
  );

  return { ids, urls };
}

async function getCuratedListItems(
  section: DiscoverSection,
  listId: string,
  carouselType: "featuredCarouselItem" | "simpleCarouselItem",
): Promise<PagedResults<DiscoverSectionItem>> {
  const ratings: string[] = getRatings();
  const languages: string[] = getLanguages();

  const listData = await getCustomListManga(listId, ratings, languages);
  if (!listData) return { items: [], metadata: undefined };

  const responses = await Promise.allSettled(
    listData.urls.map((url) => fetchJSON<SearchResponse>({ url, method: "GET" })),
  );
  const allData: SearchResponse["data"] = responses.flatMap((result) => {
    if (result.status === "rejected") return [];
    return Array.isArray(result.value.data) ? result.value.data : [];
  });
  if (allData.length === 0) {
    if (responses.some((r) => r.status === "fulfilled")) {
      return { items: [], metadata: undefined };
    }
    throw new Error(`Failed to create results for ${section.title}, check MangaDex status`);
  }

  const items = parseMangaList(reorderById(allData, listData.ids), getDiscoverThumbnail);

  if (carouselType === "featuredCarouselItem") {
    return {
      items: items.map((x) => ({
        type: "featuredCarouselItem",
        imageUrl: x.imageUrl,
        mangaId: x.mangaId,
        title: x.title,
        supertitle: undefined,
        metadata: undefined,
        contentRating: x.contentRating,
      })),
      metadata: undefined,
    };
  }

  return {
    items: toCarouselItems(items, "simpleCarouselItem"),
    metadata: undefined,
  };
}

async function getOrderedMangaCarousel(
  section: DiscoverSection,
  metadata: Metadata | undefined,
  orderKey: string,
  carouselType: "prominentCarouselItem" | "simpleCarouselItem",
  createdAtSince?: string,
): Promise<PagedResults<DiscoverSectionItem>> {
  const offset: number = metadata?.offset ?? 0;

  const ratings: string[] = getRatings();
  const languages: string[] = getLanguages();

  const url = buildMangaListUrl({
    limit: MANGA_PAGE_LIMIT,
    offset,
    ratings,
    languages,
    hasAvailableChapters: true,
    orderKey,
    orderValue: "desc",
    createdAtSince,
  });

  const json = await fetchJSON<SearchResponse>({ url: url.toString(), method: "GET" });
  assertDataArray(json, section.title);

  const items = parseMangaList(json.data, getDiscoverThumbnail);
  const nextMetadata = computeNextMetadata(offset, json.data.length, json.total, MANGA_PAGE_LIMIT);
  return {
    items: toCarouselItems(items, carouselType),
    metadata: nextMetadata,
  };
}

function getPopularNewTitlesItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  return getOrderedMangaCarousel(
    section,
    metadata,
    "order[followedCount]",
    "prominentCarouselItem",
    formatCreatedAtSince(Date.now() - POPULAR_NEW_TITLES_WINDOW_MS),
  );
}

async function getLatestUpdatesItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  const offset: number = metadata?.offset ?? 0;

  const ratings: string[] = getRatings();
  const languages: string[] = getLanguages();
  const excludedUploaders = getBlockedUploaders();
  const excludedGroups = getActiveBlockedGroupIds();

  const chaptersResponse = await fetchJSON<ChapterResponse>({
    url: buildLatestChaptersUrl({
      limit: MANGA_PAGE_LIMIT,
      offset,
      languages,
      ratings,
      excludedUploaders,
      excludedGroups,
    }).toString(),
    method: "GET",
  });
  assertDataArray(chaptersResponse, section.title);

  const nextMetadata = computeNextMetadata(
    offset,
    chaptersResponse.data.length,
    chaptersResponse.total,
    MANGA_PAGE_LIMIT,
  );

  const shown = metadata?.shownMangaIds ?? [];
  const { ids: orderedMangaIds, chapterByMangaId } = collectUniqueMangaIdsFromChapters(
    chaptersResponse.data,
    shown,
  );
  const nextPage = nextMetadata && {
    ...nextMetadata,
    shownMangaIds: rememberSeen(shown, orderedMangaIds),
  };

  if (orderedMangaIds.length === 0) {
    return { items: [], metadata: nextPage };
  }

  const mangaResponse = await fetchJSON<SearchResponse>({
    url: buildMangaListUrl({
      limit: orderedMangaIds.length,
      ratings,
      languages,
      ids: orderedMangaIds,
    }).toString(),
    method: "GET",
  });
  assertDataArray(mangaResponse, section.title);

  const items = parseMangaList(
    reorderById(mangaResponse.data, orderedMangaIds),
    getDiscoverThumbnail,
  );
  const showVolume = getShowVolume();
  const showChapter = getShowChapter();

  const carouselItems = items.flatMap((x) => {
    const chapter = chapterByMangaId.get(x.mangaId);
    if (!chapter) return [];
    const publishDate = parseDateOrEpoch(chapter.attributes?.readableAt);
    return [
      {
        chapterId: chapter.id,
        imageUrl: x.imageUrl,
        mangaId: x.mangaId,
        title: x.title,
        subtitle: parseChapterTitle(chapter.attributes ?? {}, {
          compact: false,
          showVolume,
          showChapter,
        }),
        publishDate,
        contentRating: x.contentRating,
        type: "chapterUpdatesCarouselItem" as const,
      },
    ];
  });

  return {
    items: carouselItems,
    metadata: nextPage,
  };
}

function getRecentlyAddedItems(
  section: DiscoverSection,
  metadata: Metadata | undefined,
): Promise<PagedResults<DiscoverSectionItem>> {
  return getOrderedMangaCarousel(section, metadata, "order[createdAt]", "simpleCarouselItem");
}
