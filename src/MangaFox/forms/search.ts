/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type { SearchField } from "../../utils/forms/search-form";
import { GENRES, type SearchMetadata } from "../models";

/** The site appends a single `?genres=` id and has no multi-genre endpoint. */
export function searchFields(): SearchField<SearchMetadata>[] {
  return [
    {
      kind: "choice",
      id: "genres",
      title: "Genre",
      footer: "The site searches one genre at a time.",
      options: GENRES,
      storage: { format: "list", at: "genres" },
    },
  ];
}
