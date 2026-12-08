/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import {
  implementsChapterProviding,
  implementsSearchResultsProviding,
  SourceIntents,
  type Chapter,
  type ChapterProviding,
  type Extension,
  type ExtensionInfo,
  type Form,
  type MangaProviding,
  type PagedResults,
  type SearchResultItem,
  type SearchResultsProviding,
  type SortingOption,
  type SourceManga,
  type TestLogger,
} from "@paperback/types";
import { expect } from "chai";

import {
  assertChapter,
  assertChapterDetails,
  assertSearchResultItem,
  assertSourceManga,
  assertUniqueInterceptorIds,
} from "./contracts.js";
import { liveTestsEnabled } from "./live-tests.js";

export type TestCase = {
  name: string;
  fn: (testLogger: TestLogger) => Promise<unknown>;
};

export type TestResult = {
  name: string;
  passed: boolean;
  error?: Error;
  duration: number;
  returnValue?: unknown;
};

export class TestSuite {
  readonly state: Record<string, unknown> = {};
  private testCases: TestCase[] = [];
  private skippedCases: { name: string; reason: string }[] = [];
  private logger: TestLogger;

  constructor(name: string, logger: TestLogger) {
    this.logger = logger;
    this.logger.log("name", name);
  }

  test(name: string, fn: () => Promise<void>): void {
    this.testCases.push({ name, fn });
  }

  /** Recorded distinctly from a pass, so a disabled test cannot read as green. */
  skip(name: string, reason: string): void {
    this.skippedCases.push({ name, reason });
  }

  async run() {
    const startTime = Date.now();
    let passed = 0;
    let failed = 0;

    const tests = this.logger.list("tests");
    for (const testCase of this.testCases) {
      const testStartTime = Date.now();

      const testLogger = tests.scope(testCase.name);
      try {
        const returnValue = await testCase.fn(testLogger.scope("runner"));
        const duration = Date.now() - testStartTime;
        passed++;
        testLogger.log("status", "pass");
        testLogger.log("duration", duration);
        testLogger.log("returnValue", returnValue);
      } catch (error) {
        const duration = Date.now() - testStartTime;
        failed++;
        testLogger.log("status", "fail");
        testLogger.log("error", String(error));
        testLogger.log("duration", duration);
      }
    }

    for (const skipped of this.skippedCases) {
      const skippedLogger = tests.scope(skipped.name);
      skippedLogger.log("status", "skip");
      skippedLogger.log("reason", skipped.reason);
      skippedLogger.log("duration", 0);
    }

    const totalDuration = Date.now() - startTime;

    const suiteResult = {
      passed,
      failed,
      skipped: this.skippedCases.length,
      total: this.testCases.length + this.skippedCases.length,
      duration: totalDuration,
    };

    this.logger.log("summary", suiteResult);
  }
}

type ExtensionTestData = {
  searchResultsProviding?:
    | {
        getSearchResults: Parameters<SearchResultsProviding["getSearchResults"]> | false;
        getSortingOptions?:
          | Parameters<Exclude<SearchResultsProviding["getSortingOptions"], undefined>>
          | false;
      }
    | false;
  mangaProviding?:
    | {
        getMangaDetails: Parameters<MangaProviding["getMangaDetails"]> | false;
      }
    | false;
  chapterProviding?:
    | {
        getChapters: Parameters<ChapterProviding["getChapters"]> | false;
        getChapterDetails: Parameters<ChapterProviding["getChapterDetails"]> | false;
      }
    | false;
};

/**
 * The end-to-end pass every source shares: discover, search, details, chapters,
 * pages. Each step feeds the next, so a failure early on cascades by design —
 * there is nothing to assert about a chapter that was never found.
 */
export const registerDefaultTests = function (
  suite: TestSuite,
  extension: Extension,
  extensionInfo: ExtensionInfo,
  testData: ExtensionTestData = {},
) {
  registerDefaultInitializationTests(suite, extension);

  let sourceCapabilities: SourceIntents = 0;
  if (Array.isArray(extensionInfo.capabilities)) {
    sourceCapabilities = extensionInfo.capabilities.reduce((a, b) => a | b, sourceCapabilities);
  } else {
    sourceCapabilities = extensionInfo.capabilities;
  }

  if (
    sourceCapabilities & SourceIntents.SEARCH_RESULT_PROVIDING &&
    testData.searchResultsProviding !== false
  ) {
    if (implementsSearchResultsProviding(extension)) {
      registerDefaultSearchResultsProvidingSourceTests(
        suite,
        extension,
        testData.searchResultsProviding,
      );
    } else {
      throw new Error(
        `extension does not implement 'SearchResultsProviding' but has the 'SEARCH_RESULT_PROVIDING' capability`,
      );
    }
  }

  if (testData.mangaProviding !== false) {
    registerDefaultMangaProvidingSourceTests(suite, extension, testData.mangaProviding);
  }

  if (sourceCapabilities & SourceIntents.CHAPTER_PROVIDING && testData.chapterProviding !== false) {
    if (implementsChapterProviding(extension)) {
      registerDefaultChapterProvidingSourceTests(suite, extension, testData.chapterProviding);
    } else {
      throw new Error(
        `extension does not implement 'ChapterProviding' but has the 'CHAPTER_PROVIDING' capability`,
      );
    }
  }
};

export const registerDefaultInitializationTests = function (
  suite: TestSuite,
  extension: Extension,
) {
  suite.test("initialization", async () => {
    await extension.initialise();
  });
};

const STATE_KEY = {
  SearchResultsProviding: {
    getSearchResults: "SearchResultsProviding.getSearchResults",
    getSortingOptions: "SearchResultsProviding.getSortingOptions",
  },
  MangaProviding: {
    getMangaDetails: "MangaProviding.getMangaDetails",
  },
  ChapterProviding: {
    getChapters: "ChapterProviding.getChapters",
    getChapterDetails: "ChapterProviding.getChapterDetails",
  },
};

export const registerDefaultSearchResultsProvidingSourceTests = function (
  suite: TestSuite,
  extension: Extension & SearchResultsProviding,
  testData: Exclude<ExtensionTestData["searchResultsProviding"], false>,
) {
  if ("getSortingOptions" in extension && testData?.getSortingOptions !== false) {
    suite.test("getSortingOptions", async () => {
      let params = testData?.getSortingOptions;
      if (!params) {
        params = [{ title: "" }];
      }

      const sortingOptions = await extension.getSortingOptions!(...params);
      expect(sortingOptions.length, "sorting options must not be empty").to.be.greaterThan(0);

      suite.state[STATE_KEY.SearchResultsProviding.getSortingOptions] = sortingOptions;
    });
  }

  if (testData?.getSearchResults !== false) {
    suite.test("getSearchResults", async () => {
      expect(extension).to.have.property("getSearchResults");

      let params = testData?.getSearchResults;
      if (!params) {
        const sortingOptions = suite.state[STATE_KEY.SearchResultsProviding.getSortingOptions] as
          | SortingOption[]
          | undefined;
        params = [{ title: "" }, undefined, sortingOptions?.[0]];
      }

      const searchResults = await extension.getSearchResults(...params);
      expect(searchResults, "search results missing").to.not.equal(undefined);
      expect(searchResults.items.length, "no search results").to.be.greaterThan(0);
      searchResults.items
        .slice(0, 3)
        .forEach((item, i) => assertSearchResultItem(item, `item ${i}`));

      suite.state[STATE_KEY.SearchResultsProviding.getSearchResults] = searchResults;
    });
  }
};

export const registerDefaultMangaProvidingSourceTests = function (
  suite: TestSuite,
  extension: Extension,
  testData: Exclude<ExtensionTestData["mangaProviding"], false>,
) {
  if (testData?.getMangaDetails !== false) {
    suite.test("getMangaDetails", async () => {
      expect(extension).to.have.property("getMangaDetails");

      let params = testData?.getMangaDetails;
      if (!params) {
        const searchResults = suite.state[STATE_KEY.SearchResultsProviding.getSearchResults] as
          | PagedResults<SearchResultItem>
          | undefined;
        if (searchResults?.items[0]?.mangaId) {
          params = [searchResults.items[0].mangaId];
        } else {
          throw new Error(
            "No `mangaId` provided in test data. Unable to infer from `SearchResultsProviding.getSearchResults`",
          );
        }
      }

      const mangaDetails = await extension.getMangaDetails(...params);
      expect(mangaDetails, "manga details missing").to.not.equal(undefined);
      assertSourceManga(mangaDetails, "manga details");

      suite.state[STATE_KEY.MangaProviding.getMangaDetails] = mangaDetails;
    });
  }
};

export const registerDefaultChapterProvidingSourceTests = function (
  suite: TestSuite,
  extension: Extension & ChapterProviding,
  testData: Exclude<ExtensionTestData["chapterProviding"], false>,
) {
  if (testData?.getChapters !== false) {
    suite.test("getChapters", async () => {
      expect(extension).to.have.property("getChapters");

      let params = testData?.getChapters;
      if (!params) {
        const sourceManga = suite.state[STATE_KEY.MangaProviding.getMangaDetails] as
          | SourceManga
          | undefined;

        if (sourceManga) {
          params = [sourceManga];
        } else {
          throw new Error(
            "No `sourceManga` provided in test data. Unable to infer from `MangaProviding.getMangaDetails`",
          );
        }
      }

      const chapters = await extension.getChapters(...params);
      expect(chapters.length, "no chapters").to.be.greaterThan(0);
      chapters.slice(0, 3).forEach((chapter, i) => assertChapter(chapter, `chapter ${i}`));

      suite.state[STATE_KEY.ChapterProviding.getChapters] = chapters;
    });
  }

  if (testData?.getChapterDetails !== false) {
    suite.test("getChapterDetails", async () => {
      expect(extension).to.have.property("getChapterDetails");

      let params = testData?.getChapterDetails;
      if (!params) {
        const chapters = suite.state[STATE_KEY.ChapterProviding.getChapters] as
          | Chapter[]
          | undefined;

        if (chapters?.[0]) {
          params = [chapters[0]];
        } else {
          throw new Error(
            "No `chapter` provided in test data. Unable to infer from `ChapterProviding.getChapters`",
          );
        }
      }

      const chapterDetails = await extension.getChapterDetails(...params);
      assertChapterDetails(chapterDetails, "chapter details");

      suite.state[STATE_KEY.ChapterProviding.getChapterDetails] = chapterDetails;
    });
  }
};

/**
 * What every source suite registers: its interceptor ids, and the end-to-end
 * pass when live tests are on (a recorded skip otherwise, so it cannot read as
 * a pass).
 */
export function registerSourceTests(
  suite: TestSuite,
  extension: Extension,
  extensionInfo: ExtensionInfo,
  testData: ExtensionTestData = {},
): void {
  suite.test("interceptor ids are unique", async () => {
    assertUniqueInterceptorIds(extension, extensionInfo.name);
  });

  if (extensionInfo.capabilities.includes(SourceIntents.SETTINGS_FORM_PROVIDING)) {
    suite.test("settings reach the Home sections", async () => {
      const source = extension as { getSettingsForm?: () => Promise<Form> };
      expect(source.getSettingsForm, "declares settings but offers none").to.be.a("function");
      const form = await source.getSettingsForm!();
      expect(reachesDiscoverSettings(form), "no Home sections in settings").to.equal(true);
    });
  }

  if (liveTestsEnabled()) {
    registerDefaultTests(suite, extension, extensionInfo, testData);
  } else {
    suite.skip("live end-to-end", "set PB_LIVE=1 to run network tests");
  }
}

/** Whether `form`, or a screen one row away, is the shared Discover settings. */
function reachesDiscoverSettings(form: Form, depth = 1): boolean {
  const sections = form.getSections() as { id?: string; items?: { form?: Form }[] }[];
  if (sections.some((section) => section.id === "discover_sections")) return true;
  if (depth === 0) return false;
  return sections.some((section) =>
    (section.items ?? []).some((row) => row.form && reachesDiscoverSettings(row.form, depth - 1)),
  );
}
