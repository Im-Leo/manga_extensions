/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

/*
 * The cursors and stop rules every paged listing shares. Telling whether a site has another page
 * stays with each source, since only its markup or payload knows.
 */

/**
 * Ids remembered across pages: enough for any scroll, and bounded because they ride along in every
 * page's metadata.
 */
const SEEN_IDS_CAP = 1000;

/** The cursor for the page after `page`; none once the site shows no next page. */
export function nextPage(page: number, hasNext: boolean): { page: number } | undefined {
  return hasNext ? { page: page + 1 } : undefined;
}

export interface OffsetPage {
  offset: number;
  /** Items this page returned. */
  received: number;
  /** The size asked for. A page shorter than this is the last, and the next offset steps by it. */
  pageSize?: number;
  /** Items the API reports in all. */
  total?: number;
  /** The API's own flag for another page. */
  hasMore?: boolean;
  /** The first offset the API refuses. */
  maxOffset?: number;
}

/**
 * The cursor for the page after an offset page, or none at the end: an empty or short page, a
 * `hasMore` of false, the total reached, or an offset the API refuses. Without a page size the
 * offset steps by what arrived, so a page the API cut short neither repeats nor skips titles.
 */
export function nextOffset(page: OffsetPage): { offset: number } | undefined {
  const { offset, received, pageSize, total, hasMore, maxOffset } = page;

  if (received === 0 || hasMore === false) return undefined;
  if (pageSize !== undefined && received < pageSize) return undefined;
  if (total !== undefined && offset + received >= total) return undefined;

  const next = offset + (pageSize ?? received);
  if (maxOffset !== undefined && next >= maxOffset) return undefined;
  return { offset: next };
}

/** The items no earlier page showed, each once, in order. */
export function unseen<T>(
  items: readonly T[],
  seen: readonly string[],
  idOf: (item: T) => string,
): T[] {
  const shown = new Set(seen);
  return items.filter((item) => {
    const id = idOf(item);
    if (shown.has(id)) return false;
    shown.add(id);
    return true;
  });
}

/** `seen` with `added` appended, keeping only the most recent ids. */
export function rememberSeen(seen: readonly string[], added: readonly string[]): string[] {
  return [...seen, ...added].slice(-SEEN_IDS_CAP);
}
