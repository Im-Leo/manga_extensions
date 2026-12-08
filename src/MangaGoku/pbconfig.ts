/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import { ContentRating, SourceIntents, type ExtensionInfo } from "@paperback/types";

import { DEVELOPERS } from "../utils/developers";

export default {
  name: "MangaGoku",
  description: "Extension that pulls content from mangagoku.com (formerly MangaKakalot).",
  version: "1.0.0",
  icon: "icon.png",
  language: "en",
  contentRating: ContentRating.MATURE,
  capabilities: [
    SourceIntents.CHAPTER_PROVIDING,
    SourceIntents.DISCOVER_SECTION_PROVIDING,
    SourceIntents.SEARCH_RESULT_PROVIDING,
    SourceIntents.SETTINGS_FORM_PROVIDING,
    SourceIntents.CLOUDFLARE_BYPASS_PROVIDING,
  ],
  badges: [],
  developers: DEVELOPERS,
} satisfies ExtensionInfo;
