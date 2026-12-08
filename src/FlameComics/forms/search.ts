/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type { ListField, SearchField, SearchOption } from "../../utils/forms/search-form";
import type { FlameFilter, OptionItem, SearchMetadata } from "../models";

type Field = ListField<SearchMetadata>;

const options = (items: readonly OptionItem[] | undefined): SearchOption[] =>
  (items ?? []).map(({ id, value }) => ({ id, title: value }));

/** Every filter, applied locally against the aggregated catalog the option lists are built from. */
export function searchFields(filters: FlameFilter | undefined): SearchField<SearchMetadata>[] {
  const people = (id: "publisher" | "author" | "artist", title: string): Field => ({
    kind: "tags",
    id,
    title,
    options: options(filters?.[id]),
    exclusion: true,
    storage: { format: "states", at: id },
  });

  const list = (id: "types" | "status" | "year", title: string): Field => ({
    kind: "choice",
    id,
    title,
    options: options(filters?.[id]),
    multiple: true,
    storage: { format: "list", at: id },
  });

  const single = (id: "language" | "country", title: string): Field => ({
    kind: "choice",
    id,
    title,
    options: options(filters?.[id]),
    storage: { format: "value", at: id },
  });

  return [
    {
      kind: "group",
      id: "categories",
      title: "Categories",
      fields: [
        {
          kind: "tags",
          id: "categoryTags",
          title: "Categories",
          options: options(filters?.categories),
          exclusion: true,
          storage: { format: "states", at: "categories" },
        },
        {
          kind: "choice",
          id: "categoriesMode",
          title: "Included categories",
          footer: "Whether a title needs every included category or any one of them.",
          options: [
            { id: "and", title: "Match all" },
            { id: "or", title: "Match any" },
          ],
          defaultValue: "or",
          storage: { format: "value", at: "categoriesMode" },
        },
      ],
    },
    list("types", "Type"),
    list("status", "Status"),
    list("year", "Year"),
    single("language", "Language"),
    single("country", "Country"),
    people("publisher", "Publisher"),
    people("author", "Author"),
    people("artist", "Artist"),
  ];
}
