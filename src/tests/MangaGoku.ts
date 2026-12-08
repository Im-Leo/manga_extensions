/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import {
  ContentRating,
  DiscoverSectionType,
  type SourceManga,
  type TestLogger,
} from "@paperback/types";
import { expect } from "chai";
import * as cheerio from "cheerio";

import { searchFields } from "../MangaGoku/forms/search.js";
import { MangaGoku, MangaGokuExtension } from "../MangaGoku/main.js";
import { DOMAIN, type SearchMetadata } from "../MangaGoku/models.js";
import {
  applyLearnedRatings,
  isLastPage,
  parseChapterDetails,
  parseChapterList,
  parseDiscoverSectionItems,
  parseGenres,
  parseMangaDetails,
  parseSearchResults,
} from "../MangaGoku/parsers.js";
import sourceInfo from "../MangaGoku/pbconfig.js";
import {
  chapterListUrl,
  chapterUrl,
  homeUrl,
  listingUrl,
  mangaUrl,
  searchUrl,
} from "../MangaGoku/urls.js";
import { ContentRatingCache, UNRATED_LISTING_DEFAULT } from "../utils/content-rating.js";
import { SearchForm } from "../utils/forms/search-form.js";
import { rejectionOf } from "./async.js";
import {
  assertDiscoverSectionItem,
  assertSearchResultItem,
  assertSourceManga,
  imagePagesOf,
  isMangaTile,
} from "./contracts.js";
import { registerDiscoverSettingsTests } from "./discover-settings.js";
import { withFakeNetwork } from "./fakes/application.js";
import {
  CHAPTER_LIST_FAILED_JSON,
  CHAPTER_LIST_JSON,
  DETAIL_HTML,
  DETAIL_SAFE_HTML,
  DETAIL_WITHOUT_BOOK_HTML,
  GENRES_HTML,
  LISTING_HTML,
  LISTING_LAST_PAGE_HTML,
  LISTING_SINGLE_PAGE_HTML,
  LISTING_WITH_INVALID_ENTRY_HTML,
  READER_HTML,
} from "./fixtures/mangagoku.js";
import { openFilter, sectionOf, summaryOf, tapChip } from "./forms.js";
import { registerPagingTests } from "./paging.js";
import { registerSearchFormTests } from "./search-form.js";
import { registerSharedNetworkTests } from "./shared-network.js";
import { registerSharedUtilTests } from "./shared-utils.js";
import { TestSuite, registerSourceTests } from "./suite.js";

const SOURCE_MANGA = {
  mangaId: "detailed-title",
  mangaInfo: { primaryTitle: "Detailed Title" },
} as SourceManga;

function registerOfflineTests(suite: TestSuite): void {
  suite.test("requests: a title removed from the site says so", async () => {
    const extension = new MangaGokuExtension();

    await withFakeNetwork(
      [["/manga/removed-title", { status: 404, body: "<title>404</title>" }]],
      async () => {
        const error = await rejectionOf(extension.getMangaDetails("removed-title"));
        expect(error.message).to.contain("no longer on mangagoku.com");
        expect(error.message).to.contain("Migrate it");
      },
    );
  });

  suite.test("urls: one builder per endpoint", async () => {
    expect(homeUrl()).to.equal(DOMAIN);
    expect(listingUrl("hot-manga", 2)).to.equal(`${DOMAIN}/manga-list/hot-manga?page=2`);
    expect(mangaUrl("alpha-title")).to.equal(`${DOMAIN}/manga/alpha-title`);
    expect(chapterListUrl("alpha-title")).to.equal(
      `${DOMAIN}/api/manga/alpha-title/chapters?limit=9000&offset=0`,
    );
    expect(chapterUrl("alpha-title", "chapter-3")).to.equal(
      `${DOMAIN}/manga/alpha-title/chapter-3`,
    );
  });

  suite.test("urls: search filters title and genre on one endpoint", async () => {
    expect(searchUrl({ title: "solo leveling" }, 1)).to.equal(
      `${DOMAIN}/search?q=solo%20leveling&page=1`,
    );
    expect(searchUrl({ title: "", metadata: { genres: ["action"] } }, 2)).to.equal(
      `${DOMAIN}/search?genres=action&page=2`,
    );
    expect(searchUrl({ title: "solo", metadata: { genres: ["action"] } }, 1)).to.equal(
      `${DOMAIN}/search?q=solo&genres=action&page=1`,
    );
    expect(searchUrl({ title: "" }, 1)).to.equal(`${DOMAIN}/search?page=1`);
  });

  suite.test("urls: a blank title is left out of the search", async () => {
    expect(searchUrl({ title: "   ", metadata: { genres: ["action"] } }, 1)).to.equal(
      `${DOMAIN}/search?genres=action&page=1`,
    );
  });

  suite.test("urls: every filter goes to the search, in the site's own order", async () => {
    const metadata = {
      genres: ["action", "fantasy"],
      exclude: ["romance", "harem"],
      type: "manhwa",
      status: "completed",
      sort: "rating",
    };

    expect(searchUrl({ title: "god", metadata }, 3)).to.equal(
      `${DOMAIN}/search?q=god&type=manhwa&status=completed&genres=action%2Cfantasy` +
        `&exclude=romance%2Charem&sort=rating&page=3`,
    );
    expect(searchUrl({ title: "", metadata: { exclude: ["romance"] } }, 1)).to.equal(
      `${DOMAIN}/search?exclude=romance&page=1`,
    );
  });

  suite.test("urls: punctuation in a title is kept and encoded", async () => {
    expect(searchUrl({ title: ' Regressor\'s "Life". ' }, 1)).to.equal(
      `${DOMAIN}/search?q=Regressor's%20%22Life%22.&page=1`,
    );
  });

  suite.test("parseDiscoverSectionItems: maps every entry and honors section type", async () => {
    const $ = cheerio.load(LISTING_HTML);
    const items = parseDiscoverSectionItems(
      $,
      {
        id: "most_popular",
        title: "Most Popular",
        type: DiscoverSectionType.simpleCarousel,
      },
      new ContentRatingCache(),
    );

    expect(items).to.have.lengthOf(3);
    items.forEach((item, index) => assertDiscoverSectionItem(item, `item ${index}`));
    expect(items.every((item) => item.type === "simpleCarouselItem")).to.equal(true);

    const tiles = items.filter(isMangaTile);
    expect(tiles[1]?.title).to.equal("Beta & Friends");
  });

  suite.test("parseDiscoverSectionItems: update tiles open the title", async () => {
    const items = parseDiscoverSectionItems(
      cheerio.load(LISTING_HTML),
      {
        id: "latest_updates",
        title: "Latest Updates",
        type: DiscoverSectionType.chapterUpdates,
      },
      new ContentRatingCache(),
    );

    // Tiles link the title only; an empty chapter id opens it rather than a guessed chapter.
    const chapterIds = items.map((item) => (item as { chapterId?: string }).chapterId);
    expect(chapterIds).to.deep.equal(["", "", ""]);
    expect(items.map((item) => (item as { subtitle?: string }).subtitle)).to.deep.equal([
      "Ch 12",
      "Ch 3",
      "",
    ]);
  });

  suite.test("no discover section uses the featured hero", async () => {
    // Paperback masks grid tiles by content rating but not the featured hero, so
    // an adult cover shows there unblurred however the tile is rated. The parser
    // still handles `featured`; no section may opt into it.
    const sections = await MangaGoku.getDiscoverSections();

    expect(sections.length, "sections are declared").to.be.greaterThan(0);
    for (const section of sections) {
      expect(section.type, `${section.id} must not be featured`).to.not.equal(
        DiscoverSectionType.featured,
      );
    }
  });

  suite.test("parseDiscoverSectionItems: featured items expose a supertitle", async () => {
    const $ = cheerio.load(LISTING_HTML);
    const [item] = parseDiscoverSectionItems(
      $,
      {
        id: "new_titles",
        title: "New Titles",
        type: DiscoverSectionType.featured,
      },
      new ContentRatingCache(),
    );

    expect(item?.type).to.equal("featuredCarouselItem");
    expect(item && "supertitle" in item ? item.supertitle : undefined).to.equal("Ch 12");
  });

  suite.test("image sources: data-src wins, relative and http are normalized", async () => {
    const $ = cheerio.load(LISTING_HTML);
    const items = parseDiscoverSectionItems(
      $,
      {
        id: "most_popular",
        title: "Most Popular",
        type: DiscoverSectionType.simpleCarousel,
      },
      new ContentRatingCache(),
    );

    const tiles = items.filter(isMangaTile);
    expect(tiles[0]?.imageUrl).to.equal("https://img-r1.2xstorage.com/thumb/alpha.webp");
    expect(tiles[1]?.imageUrl).to.equal(`${DOMAIN}/uploads/beta.webp`);
    expect(tiles[2]?.imageUrl).to.equal("https://img-r2.2xstorage.com/thumb/gamma.webp");
  });

  suite.test("parseDiscoverSectionItems: drops entries with no id or title", async () => {
    const $ = cheerio.load(LISTING_WITH_INVALID_ENTRY_HTML);
    const items = parseDiscoverSectionItems(
      $,
      {
        id: "most_popular",
        title: "Most Popular",
        type: DiscoverSectionType.simpleCarousel,
      },
      new ContentRatingCache(),
    );

    expect(items).to.have.lengthOf(1);
    expect(items.find(isMangaTile)?.mangaId).to.equal("valid-one");
  });

  suite.test("isLastPage: mid-listing, final page, and no pager", async () => {
    expect(isLastPage(cheerio.load(LISTING_HTML), 2), "page 2 of 7").to.equal(false);
    expect(isLastPage(cheerio.load(LISTING_LAST_PAGE_HTML), 7), "page 7 of 7").to.equal(true);
    expect(isLastPage(cheerio.load(LISTING_SINGLE_PAGE_HTML), 1), "no pager").to.equal(true);
  });

  suite.test("isLastPage: matches the next page exactly, not by prefix", async () => {
    const $ = cheerio.load('<a href="/manga-list/latest-manga?page=30">30</a>');

    expect(isLastPage($, 2), "page=30 is not page 3").to.equal(true);
    expect(isLastPage($, 29), "links page 30").to.equal(false);
  });

  suite.test("parseSearchResults: reads the shared listing tile", async () => {
    const results = parseSearchResults(cheerio.load(LISTING_HTML), new ContentRatingCache());

    expect(results).to.have.lengthOf(3);
    results.forEach((result, index) => assertSearchResultItem(result, `search result ${index}`));
    expect(results.map((result) => result.mangaId)).to.deep.equal([
      "alpha-title",
      "beta-title",
      "gamma-title",
    ]);
  });

  suite.test("parseMangaDetails: extracts every field", async () => {
    const manga = parseMangaDetails(
      cheerio.load(DETAIL_HTML),
      "detailed-title",
      new ContentRatingCache(),
    );
    assertSourceManga(manga, "detail");

    const info = manga.mangaInfo;
    expect(info.primaryTitle).to.equal("Detailed Title");
    expect(info.secondaryTitles).to.deep.equal(["Second Name", "Third Name"]);
    expect(info.thumbnailUrl).to.equal("https://img-r1.2xstorage.com/thumb/detailed.webp");
    expect(info.author).to.equal("Some Author, Another");
    expect(info.status).to.equal("Completed");
    expect(info.rating, "4.25 out of 5").to.be.closeTo(0.85, 1e-9);
    expect(info.synopsis).to.equal("A real synopsis follows.");
    expect(info.shareUrl).to.equal(`${DOMAIN}/manga/detailed-title`);
  });

  suite.test("parseMangaDetails: tag ids come from the title's links, not the menu", async () => {
    const manga = parseMangaDetails(
      cheerio.load(DETAIL_HTML),
      "detailed-title",
      new ContentRatingCache(),
    );

    expect(manga.mangaInfo.tagGroups?.[0]?.tags).to.deep.equal([
      { title: "Action", id: "action" },
      { title: "Smut", id: "smut" },
    ]);
  });

  suite.test("parseMangaDetails: a single author string and an ongoing status", async () => {
    const info = parseMangaDetails(
      cheerio.load(DETAIL_SAFE_HTML),
      "safe-title",
      new ContentRatingCache(),
    ).mangaInfo;

    expect(info.author).to.equal("Solo Author");
    expect(info.status).to.equal("Ongoing");
    expect(info.secondaryTitles).to.deep.equal([]);
  });

  suite.test("parseMangaDetails: a page without Book data fails", async () => {
    expect(() =>
      parseMangaDetails(cheerio.load(DETAIL_WITHOUT_BOOK_HTML), "moved", new ContentRatingCache()),
    ).to.throw(/no title data/);
  });

  suite.test("parseMangaDetails: an adult genre raises the content rating", async () => {
    const adult = parseMangaDetails(
      cheerio.load(DETAIL_HTML),
      "detailed-title",
      new ContentRatingCache(),
    );
    expect(adult.mangaInfo.contentRating, "smut must map to ADULT").to.equal(ContentRating.ADULT);

    const safe = parseMangaDetails(
      cheerio.load(DETAIL_SAFE_HTML),
      "safe-title",
      new ContentRatingCache(),
    );
    expect(safe.mangaInfo.contentRating, "no adult genre stays EVERYONE").to.equal(
      ContentRating.EVERYONE,
    );
  });

  suite.test("content rating: listing tiles default to the conservative rating", async () => {
    const results = parseSearchResults(cheerio.load(LISTING_HTML), new ContentRatingCache());

    expect(results.length, "fixture has entries").to.be.greaterThan(0);
    for (const item of results) {
      expect(item.contentRating, `${item.mangaId} carries a rating`).to.equal(
        UNRATED_LISTING_DEFAULT,
      );
      expect(item.contentRating, "and it is never EVERYONE").to.not.equal(ContentRating.EVERYONE);
    }
  });

  suite.test("content rating: browsing a genre rates every tile on the page", async () => {
    const adult = parseSearchResults(cheerio.load(LISTING_HTML), new ContentRatingCache(), [
      "adult",
    ]);
    expect(adult.length, "the fixture's tiles parsed").to.be.greaterThan(0);
    for (const item of adult) {
      expect(item.contentRating, `${item.mangaId} from an adult genre`).to.equal(
        ContentRating.ADULT,
      );
    }

    const comedy = parseSearchResults(cheerio.load(LISTING_HTML), new ContentRatingCache(), [
      "comedy",
    ]);
    expect(comedy.length, "the fixture's tiles parsed").to.be.greaterThan(0);
    for (const item of comedy) {
      expect(item.contentRating, "a safe genre does not assert safety").to.not.equal(
        ContentRating.EVERYONE,
      );
    }
  });

  suite.test("content rating: a rating learned from details reaches later tiles", async () => {
    const ratings = new ContentRatingCache();
    const before = parseSearchResults(cheerio.load(LISTING_HTML), ratings).find(
      (item) => item.mangaId === "alpha-title",
    );
    expect(before?.contentRating, "not yet known").to.equal(UNRATED_LISTING_DEFAULT);

    parseMangaDetails(cheerio.load(DETAIL_SAFE_HTML), "alpha-title", ratings);

    const after = parseSearchResults(cheerio.load(LISTING_HTML), ratings).find(
      (item) => item.mangaId === "alpha-title",
    );
    expect(after?.contentRating, "learned from the detail page").to.equal(ContentRating.EVERYONE);
  });

  suite.test("applyLearnedRatings: restamps manga tiles, leaves genre tiles alone", async () => {
    const ratings = new ContentRatingCache();
    ratings.remember("alpha-title", ContentRating.EVERYONE);
    const genreTile: { name: string; contentRating?: ContentRating } = { name: "Action" };
    const mangaTile: { mangaId: string; contentRating?: ContentRating } = {
      mangaId: "alpha-title",
      contentRating: ContentRating.MATURE,
    };

    const [manga, genre] = applyLearnedRatings<{ contentRating?: ContentRating }>(
      [mangaTile, genreTile],
      ratings,
    );

    expect(manga?.contentRating).to.equal(ContentRating.EVERYONE);
    expect(genre, "passed through untouched").to.equal(genreTile);
  });

  suite.test("parseChapterDetails: collects reader pages only, dropping empty ones", async () => {
    const details = parseChapterDetails(cheerio.load(READER_HTML), {
      chapterId: "chapter-1",
      sourceManga: SOURCE_MANGA,
    } as never);

    expect(imagePagesOf(details, "chapter details")).to.deep.equal([
      "https://img-r1.2xstorage.com/chapter/1.webp",
      "https://img-r1.2xstorage.com/chapter/2.webp",
    ]);
  });

  suite.test("parseChapterDetails: a page without reader images fails", async () => {
    const $ = cheerio.load("<html><body></body></html>");
    const chapter = { chapterId: "chapter-1", sourceManga: SOURCE_MANGA } as never;

    expect(() => parseChapterDetails($, chapter)).to.throw(/no pages/);
  });

  suite.test("parseGenres: reads the menu, skipping its all-genres and broken links", async () => {
    const genres = parseGenres(cheerio.load(GENRES_HTML));

    expect(genres.id).to.equal("genres");
    expect(genres.tags.map((tag) => tag.id)).to.deep.equal(["action", "comedy", "menu-smut"]);
  });

  suite.test("parseChapterList: inverts sortingIndex so ordering is ascending", async () => {
    const chapters = parseChapterList(CHAPTER_LIST_JSON, SOURCE_MANGA);

    expect(chapters).to.have.lengthOf(3);
    expect(chapters.map((chapter) => chapter.sortingIndex)).to.deep.equal([3, 2, 1]);
    expect(chapters.map((chapter) => chapter.chapNum)).to.deep.equal([3, 2, 1]);
    expect(chapters[0]?.chapterId).to.equal("chapter-3");
    expect(Number.isFinite(chapters[0]!.publishDate!.getTime())).to.equal(true);
  });

  suite.test("parseChapterList: an unsuccessful payload fails instead of emptying", async () => {
    expect(() => parseChapterList(CHAPTER_LIST_FAILED_JSON, SOURCE_MANGA)).to.throw(
      "failed to load",
    );
    expect(() => parseChapterList({ success: true }, SOURCE_MANGA)).to.throw("failed to load");
  });
}

/** The form exactly as the extension builds it. */
const gokuForm = (metadata?: SearchMetadata) =>
  new SearchForm({ title: "", metadata }, searchFields(GENRE_OPTIONS));

const GENRE_OPTIONS = [
  { id: "action", title: "Action" },
  { id: "comedy", title: "Comedy" },
  { id: "romance", title: "Romance" },
];

function registerFormTests(suite: TestSuite): void {
  suite.test("search form: one summary row per filter", async () => {
    const form = gokuForm();

    expect(sectionOf(form, "filters")?.items.map((row) => row.id)).to.deep.equal([
      "genres",
      "type",
      "status",
      "sort",
    ]);
    expect(summaryOf(form, "genres")).to.equal("Any");
    expect(summaryOf(form, "sort")).to.equal("Default");
    expect(form.getSearchQueryMetadata(), "nothing chosen").to.deep.equal({});
  });

  suite.test("search form: a genre chip cycles include, exclude, clear", async () => {
    const form = gokuForm();
    const genres = await openFilter(form, "genres");

    await tapChip(genres, "genres", "action");
    await tapChip(genres, "genres", "comedy");
    expect(form.getSearchQueryMetadata()).to.deep.equal({ genres: ["action", "comedy"] });

    await tapChip(genres, "genres", "comedy");
    expect(form.getSearchQueryMetadata()).to.deep.equal({
      genres: ["action"],
      exclude: ["comedy"],
    });
    expect(summaryOf(form, "genres")).to.equal("Action · without Comedy");

    await tapChip(genres, "genres", "comedy");
    expect(form.getSearchQueryMetadata()).to.deep.equal({ genres: ["action"] });
  });

  suite.test("search form: one type, status and sort at a time; tapping again clears", async () => {
    const form = gokuForm();

    await tapChip(await openFilter(form, "type"), "type", "manga");
    await tapChip(await openFilter(form, "type"), "type", "manhwa");
    await tapChip(await openFilter(form, "status"), "status", "ongoing");
    await tapChip(await openFilter(form, "sort"), "sort", "rating");
    expect(form.getSearchQueryMetadata()).to.deep.equal({
      type: "manhwa",
      status: "ongoing",
      sort: "rating",
    });

    await tapChip(await openFilter(form, "status"), "status", "ongoing");
    expect(form.getSearchQueryMetadata()).to.deep.equal({ type: "manhwa", sort: "rating" });
  });

  suite.test("search form: a saved search round-trips", async () => {
    const metadata = {
      genres: ["action"],
      exclude: ["romance"],
      type: "manhua",
      status: "completed",
      sort: "views",
    };

    const form = gokuForm(metadata);
    expect(form.getSearchQueryMetadata()).to.deep.equal(metadata);
  });
}

function registerRequestTests(suite: TestSuite): void {
  suite.test("requests: the search form and genre tiles read the genre list once", async () => {
    const extension = new MangaGokuExtension();
    const genres = { id: "genres", title: "Genres", type: DiscoverSectionType.genres };

    await withFakeNetwork([[/mangagoku\.com$/, { body: GENRES_HTML }]], async (network) => {
      await extension.getAdvancedSearchForm({ title: "" });
      const { items } = await extension.getDiscoverSectionItems(genres, undefined);

      expect(network.requests).to.have.lengthOf(1);
      expect(
        items.map((item) => (item.type === "genresCarouselItem" ? item.name : "")),
      ).to.deep.equal(["Action", "Comedy", "Smut"]);
      const first = items[0];
      expect(first?.type === "genresCarouselItem" && first.searchQuery.metadata).to.deep.equal({
        genres: ["action"],
      });
    });
  });

  suite.test("requests: a non-JSON chapter list fails instead of emptying", async () => {
    await withFakeNetwork(
      [["/chapters", { body: "<!DOCTYPE html><title>Just a moment...</title>" }]],
      async () => {
        await rejectionOf(MangaGoku.getChapters(SOURCE_MANGA));
      },
    );
  });
}

export async function runTests(logger: TestLogger) {
  const suite = new TestSuite("MangaGoku tests", logger);

  registerOfflineTests(suite);
  registerFormTests(suite);
  registerRequestTests(suite);

  registerSharedUtilTests(suite);
  registerSharedNetworkTests(suite);
  registerSearchFormTests(suite);
  registerPagingTests(suite);
  registerDiscoverSettingsTests(suite);

  registerSourceTests(suite, MangaGoku, sourceInfo);

  await suite.run();
}
