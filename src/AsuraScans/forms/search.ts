/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type { TagSection } from "@paperback/types";

import type { SearchField, SearchOption } from "../../utils/forms/search-form";
import { TagSectionId, type SearchMetadata } from "../models";

/** Genre, status and type, applied by the API; status and type take one value each. */
export function searchFields(tags: readonly TagSection[]): SearchField<SearchMetadata>[] {
  const section = (id: TagSectionId) => tags.find((tag) => tag.id === id);
  const options = (id: TagSectionId): SearchOption[] =>
    (section(id)?.tags ?? []).map(({ id: tagId, title }) => ({ id: tagId, title }));

  return [
    {
      kind: "choice",
      id: "genres",
      title: section(TagSectionId.Genres)?.title ?? "Genres",
      options: options(TagSectionId.Genres),
      multiple: true,
      storage: { format: "list", at: "genres" },
    },
    {
      kind: "choice",
      id: "seriesStatus",
      title: section(TagSectionId.SeriesStatus)?.title ?? "Status",
      options: options(TagSectionId.SeriesStatus),
      storage: { format: "list", at: "seriesStatus" },
    },
    {
      kind: "choice",
      id: "seriesType",
      title: section(TagSectionId.SeriesType)?.title ?? "Type",
      options: options(TagSectionId.SeriesType),
      storage: { format: "list", at: "seriesType" },
    },
    {
      kind: "toggle",
      id: "order",
      title: "Descending order",
      defaultValue: true,
      at: "orderIsDescending",
    },
  ];
}
