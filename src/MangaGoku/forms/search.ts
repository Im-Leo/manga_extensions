/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type { SearchField, SearchOption } from "../../utils/forms/search-form";
import { SEARCH_SORTS, SEARCH_STATUSES, SEARCH_TYPES, type SearchMetadata } from "../models";

/** Every filter the site's search applies; genres and their exclusions go to separate keys. */
export function searchFields(genres: readonly SearchOption[]): SearchField<SearchMetadata>[] {
  return [
    {
      kind: "tags",
      id: "genres",
      title: "Genres",
      footer: "Titles need every included genre and none of the excluded ones.",
      options: genres,
      exclusion: true,
      storage: { format: "split", include: "genres", exclude: "exclude" },
    },
    {
      kind: "choice",
      id: "type",
      title: "Type",
      options: SEARCH_TYPES,
      storage: { format: "value", at: "type" },
    },
    {
      kind: "choice",
      id: "status",
      title: "Status",
      options: SEARCH_STATUSES,
      storage: { format: "value", at: "status" },
    },
    {
      kind: "choice",
      id: "sort",
      title: "Sort by",
      footer: "By default, a title search sorts by relevance and browsing by latest.",
      emptyLabel: "Default",
      options: SEARCH_SORTS,
      storage: { format: "value", at: "sort" },
    },
  ];
}
