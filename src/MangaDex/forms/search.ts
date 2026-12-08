/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type { JSONObject, TagSection } from "@paperback/types";

import type { ListField, SearchField } from "../../utils/forms/search-form";
import { DEMOGRAPHICS, ORIGINAL_LANGUAGES, PUBLICATION_STATUSES } from "../lookups";

export interface MangaDexSearchMetadata extends JSONObject {
  includeOperator?: string[];
  excludeOperator?: string[];
  tagsByGroup?: Record<string, Record<string, "included" | "excluded">>;
  demographics?: string[];
  statuses?: string[];
  originalLanguages?: string[];
  year?: string;
  hasAvailableChapters?: boolean;
  authorOrArtist?: string;
  group?: string;
}

type Field = SearchField<MangaDexSearchMetadata>;

const operator = (
  at: "includeOperator" | "excludeOperator",
  title: string,
  options: readonly { id: string; title: string }[],
): ListField<MangaDexSearchMetadata> => ({
  kind: "choice",
  id: at,
  title,
  options,
  defaultValue: options[0]?.id,
  storage: { format: "list", at },
});

const multiple = (
  at: "demographics" | "statuses" | "originalLanguages",
  title: string,
  items: readonly { enum: string; name: string }[],
): Field => ({
  kind: "choice",
  id: at,
  title,
  options: items.map((item) => ({ id: item.enum, title: item.name })),
  multiple: true,
  storage: { format: "list", at },
});

/** Tag, rating, language and status filters, all applied by the API. */
export function searchFields(tagSections: readonly TagSection[]): Field[] {
  const tagGroups = tagSections.map((section): Field => ({
    kind: "tags",
    id: `tags-${section.id}`,
    title: section.title,
    options: (section.tags ?? []).map(({ id, title }) => ({ id, title })),
    exclusion: true,
    storage: { format: "states", at: ["tagsByGroup", section.id] },
  }));

  return [
    ...tagGroups,
    {
      kind: "group",
      id: "tagMatching",
      title: "Tag matching",
      footer:
        "Whether a title needs every included tag or any one, and whether any excluded tag " +
        "hides it or only all of them together.",
      fields: [
        // The API's defaults come first: all included tags, any excluded one.
        operator("includeOperator", "Included tags", [
          { id: "AND", title: "All included" },
          { id: "OR", title: "Any included" },
        ]),
        operator("excludeOperator", "Excluded tags", [
          { id: "OR", title: "Any excluded" },
          { id: "AND", title: "All excluded" },
        ]),
      ],
    },
    multiple("demographics", "Demographic", DEMOGRAPHICS),
    multiple("statuses", "Status", PUBLICATION_STATUSES),
    multiple("originalLanguages", "Original language", ORIGINAL_LANGUAGES),
    {
      kind: "toggle",
      id: "hasAvailableChapters",
      title: "Has available chapters",
      subtitle: "Hide titles with no chapters in your languages",
      defaultValue: true,
      at: "hasAvailableChapters",
    },
    { kind: "text", id: "year", title: "Year", at: "year" },
    {
      kind: "text",
      id: "authorOrArtist",
      title: "Author or artist (link or ID)",
      at: "authorOrArtist",
    },
    { kind: "text", id: "group", title: "Scanlation group (link or ID)", at: "group" },
  ];
}
