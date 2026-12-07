/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import { URL, type SearchQuery } from "@paperback/types";

import { DOMAIN, type SearchMetadata } from "./models";

/** The chapter API is unpaginated in practice; one oversized page fetches all. */
const CHAPTER_PAGE_SIZE = 9000;

export function homeUrl(): string {
  return DOMAIN;
}

export function listingUrl(path: string, page: number): string {
  return `${DOMAIN}/manga-list/${path}?page=${page}`;
}

export function mangaUrl(mangaId: string): string {
  return `${DOMAIN}/manga/${mangaId}`;
}

export function chapterListUrl(mangaId: string): string {
  return `${DOMAIN}/api/manga/${mangaId}/chapters?limit=${CHAPTER_PAGE_SIZE}&offset=0`;
}

export function chapterUrl(mangaId: string, chapterId: string): string {
  return `${DOMAIN}/manga/${mangaId}/${chapterId}`;
}

/**
 * Title and genre filter one endpoint together; with neither, it lists the latest updates. The
 * older `/search/story/<title>` path sits behind a Cloudflare challenge, this one does not.
 */
export function searchUrl(query: SearchQuery<SearchMetadata>, page: number): string {
  const url = new URL(DOMAIN).addPathComponent("search");
  const title = query.title?.trim();
  const genre = query.metadata?.genres?.[0];

  if (title) url.setQueryItem("q", title);
  if (genre) url.setQueryItem("genres", genre);
  url.setQueryItem("page", page.toString());
  return url.toString();
}
