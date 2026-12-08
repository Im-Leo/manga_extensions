/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type { JSONObject } from "@paperback/types";
import { expect } from "chai";

import {
  SearchForm,
  findField,
  genreTiles,
  searchFor,
  type SearchField,
} from "../utils/forms/search-form.js";
import { changeRow, openFilter, pressRow, rowOf, sectionOf, summaryOf, tapChip } from "./forms.js";
import type { TestSuite } from "./suite.js";

const GENRES = [
  { id: "action", title: "Action" },
  { id: "comedy", title: "Comedy" },
  { id: "romance", title: "Romance" },
  { id: "horror", title: "Horror" },
];

const MODES = [
  { id: "and", title: "Match all" },
  { id: "or", title: "Match any" },
];

/** Every kind and storage format, keyed the way real sources save them. */
type Metadata = JSONObject & {
  genres?: string[];
  exclude?: string[];
  categories?: Record<string, "included" | "excluded">;
  tagsByGroup?: Record<string, Record<string, "included" | "excluded">>;
  mode?: string;
  sort?: string;
  types?: string[];
  ongoing?: boolean;
  year?: string;
};

const FIELDS: SearchField<Metadata>[] = [
  {
    kind: "tags",
    id: "split",
    title: "Genres",
    options: GENRES,
    exclusion: true,
    storage: { format: "split", include: "genres", exclude: "exclude" },
  },
  {
    kind: "group",
    id: "categories",
    title: "Categories",
    fields: [
      {
        kind: "tags",
        id: "states",
        title: "Categories",
        options: GENRES,
        exclusion: true,
        storage: { format: "states", at: "categories" },
      },
      {
        kind: "choice",
        id: "mode",
        title: "Included categories",
        options: MODES,
        defaultValue: "or",
        storage: { format: "value", at: "mode" },
      },
    ],
  },
  {
    kind: "tags",
    id: "theme",
    title: "Theme",
    options: GENRES,
    exclusion: true,
    storage: { format: "states", at: ["tagsByGroup", "theme"] },
  },
  {
    kind: "choice",
    id: "sort",
    title: "Sort by",
    options: MODES,
    emptyLabel: "Default",
    storage: { format: "value", at: "sort" },
  },
  {
    kind: "choice",
    id: "types",
    title: "Type",
    options: GENRES,
    multiple: true,
    storage: { format: "list", at: "types" },
  },
  { kind: "toggle", id: "ongoing", title: "Ongoing", defaultValue: true, at: "ongoing" },
  { kind: "text", id: "year", title: "Year", at: "year" },
];

const form = (metadata?: unknown) =>
  new SearchForm<Metadata>({ title: "", metadata: metadata as Metadata }, FIELDS);

/** What an untouched form writes: only the required choice and the toggle. */
const DEFAULTS = { mode: "or", ongoing: true };

/** Counts the refreshes a form asks the app for. */
function countReloads(target: { reloadForm(): void }): () => number {
  let reloads = 0;
  target.reloadForm = () => {
    reloads += 1;
  };
  return () => reloads;
}

export function registerSearchFormTests(suite: TestSuite): void {
  suite.test("SearchForm: an untouched form writes only required values", async () => {
    expect(form().getSearchQueryMetadata()).to.deep.equal(DEFAULTS);
  });

  suite.test("SearchForm: every storage format round-trips", async () => {
    const saved = {
      genres: ["action"],
      exclude: ["romance"],
      categories: { comedy: "included", romance: "excluded" },
      mode: "and",
      tagsByGroup: { theme: { action: "excluded" } },
      sort: "or",
      types: ["action", "comedy"],
      ongoing: false,
      year: "2024",
    };

    expect(form(saved).getSearchQueryMetadata()).to.deep.equal(saved);
  });

  suite.test("SearchForm: values the options no longer offer are dropped", async () => {
    const stale = form({
      genres: ["gone", "action"],
      categories: { gone: "included" },
      tagsByGroup: { theme: { gone: "excluded" } },
      mode: "gone",
      sort: "gone",
      types: ["gone"],
    });

    for (const id of ["split", "categories", "theme", "sort", "types"]) {
      await openFilter(stale, id);
      expect(() => stale.getSections(), id).to.not.throw();
    }
    expect(stale.getSearchQueryMetadata()).to.deep.equal({ ...DEFAULTS, genres: ["action"] });
  });

  suite.test("SearchForm: malformed or array metadata reads as nothing saved", async () => {
    expect(form([]).getSearchQueryMetadata()).to.deep.equal(DEFAULTS);
    expect(
      form({
        genres: "action",
        categories: ["x"],
        ongoing: "yes",
        year: 7,
      }).getSearchQueryMetadata(),
    ).to.deep.equal(DEFAULTS);
  });

  suite.test("SearchForm: include-only tags ignore saved exclusions", async () => {
    const includeOnly = new SearchForm<Metadata>(
      { title: "", metadata: { categories: { action: "included", comedy: "excluded" } } },
      [
        {
          kind: "tags",
          id: "states",
          title: "Categories",
          options: GENRES,
          exclusion: false,
          storage: { format: "states", at: "categories" },
        },
      ],
    );

    expect(includeOnly.getSearchQueryMetadata()).to.deep.equal({
      categories: { action: "included" },
    });
  });

  suite.test("SearchForm: closed, every list is one header row", async () => {
    const closed = form();

    expect(closed.getSections().map((section) => section.id)).to.deep.equal([
      "filters",
      "options",
      "reset",
    ]);
    expect(sectionOf(closed, "filters")?.items.map((row) => [row.id, row.type])).to.deep.equal([
      ["split", "labelRow"],
      ["categories", "labelRow"],
      ["theme", "labelRow"],
      ["sort", "labelRow"],
      ["types", "labelRow"],
    ]);
    expect(rowOf(closed, "split")?.value).to.deep.equal({
      symbol: "chevron.down",
      style: undefined,
    });
    expect(sectionOf(closed, "options")?.items.map((row) => row.type)).to.deep.equal([
      "toggleRow",
      "inputRow",
    ]);
  });

  suite.test("SearchForm: headers summarize what is chosen", async () => {
    const untouched = form();
    expect(summaryOf(untouched, "split")).to.equal("Any");
    expect(summaryOf(untouched, "categories"), "the default mode goes unsaid").to.equal("Any");
    expect(summaryOf(untouched, "sort")).to.equal("Default");

    const chosen = form({
      genres: ["action", "comedy", "romance"],
      exclude: ["horror"],
      categories: { comedy: "included" },
      mode: "and",
      sort: "or",
      types: ["romance", "action"],
    });
    expect(summaryOf(chosen, "split")).to.equal("Action, Comedy +1 · without Horror");
    expect(summaryOf(chosen, "categories")).to.equal("Comedy · Match all");
    expect(summaryOf(chosen, "sort")).to.equal("Match any");
    expect(summaryOf(chosen, "types"), "in the options' order").to.equal("Action, Romance");
    expect(rowOf(chosen, "split")?.value, "tinted while set").to.deep.include({ style: "tinted" });
  });

  suite.test("SearchForm: a group of settings alone always names them", async () => {
    const settings = new SearchForm<Metadata>({ title: "" }, [
      {
        kind: "group",
        id: "matching",
        title: "Matching",
        fields: [
          {
            kind: "choice",
            id: "mode",
            title: "Mode",
            options: MODES,
            defaultValue: "and",
            storage: { format: "value", at: "mode" },
          },
          {
            kind: "choice",
            id: "sort",
            title: "Sort",
            options: MODES,
            defaultValue: "or",
            storage: { format: "value", at: "sort" },
          },
        ],
      },
    ]);

    expect(summaryOf(settings, "matching")).to.equal("Match all · Match any");
  });

  suite.test("SearchForm: a list with no options draws no row", async () => {
    const empty = new SearchForm<Metadata>({ title: "" }, [
      {
        kind: "tags",
        id: "split",
        title: "Genres",
        options: [],
        exclusion: true,
        storage: { format: "split", include: "genres" },
      },
      {
        kind: "choice",
        id: "sort",
        title: "Sort",
        options: [],
        storage: { format: "value", at: "sort" },
      },
    ]);

    expect(empty.getSections().map((section) => section.id)).to.deep.equal(["reset"]);
  });

  suite.test("SearchForm: a header opens its chips in place, and closes them", async () => {
    const edited = form();
    const reloads = countReloads(edited);

    await pressRow(edited, "theme");
    expect(edited.getSections().map((section) => section.id)).to.deep.equal([
      "filters",
      "theme",
      "filters-rest",
      "options",
      "reset",
    ]);
    expect(sectionOf(edited, "filters")?.items.at(-1)?.id, "chips follow their header").to.equal(
      "theme",
    );
    expect(rowOf(edited, "theme")?.value).to.deep.include({ symbol: "chevron.up" });

    await pressRow(edited, "theme");
    expect(sectionOf(edited, "theme"), "closed again").to.equal(undefined);
    expect(reloads()).to.equal(2);
  });

  suite.test("SearchForm: opening one list closes the other", async () => {
    const edited = form();

    await openFilter(edited, "split");
    await openFilter(edited, "sort");

    expect(sectionOf(edited, "split")).to.equal(undefined);
    expect(sectionOf(edited, "sort")?.type).to.equal("flowSection");
  });

  suite.test("SearchForm: taps apply at once and update the header", async () => {
    const edited = form();

    await openFilter(edited, "split");
    await tapChip(edited, "split", "action");
    await tapChip(edited, "split", "horror");
    await tapChip(edited, "split", "horror");

    expect(summaryOf(edited, "split")).to.equal("Action · without Horror");
    expect(sectionOf(edited, "split")?.footer).to.match(/again to exclude/);
    expect(edited.getSearchQueryMetadata()).to.deep.include({
      genres: ["action"],
      exclude: ["horror"],
    });
  });

  suite.test("SearchForm: an open group shows each list under a header", async () => {
    const edited = form();
    await openFilter(edited, "categories");

    expect(sectionOf(edited, "states")?.header).to.equal("Categories");
    expect(sectionOf(edited, "mode")?.header).to.equal("Included categories");
    await tapChip(edited, "states", "romance");
    await tapChip(edited, "mode", "and");

    expect(edited.getSearchQueryMetadata()).to.deep.include({
      categories: { romance: "included" },
      mode: "and",
    });
  });

  suite.test("SearchForm: Reset restores every default and then hides", async () => {
    const edited = form({ genres: ["action"], mode: "and", types: ["comedy"], year: "1999" });

    expect(rowOf(form(), "reset")?.isHidden, "nothing to reset").to.equal(true);
    await changeRow(edited, "ongoing", false);
    expect(rowOf(edited, "reset")?.isHidden).to.equal(false);
    await pressRow(edited, "reset");

    expect(edited.getSearchQueryMetadata()).to.deep.equal(DEFAULTS);
    expect(rowOf(edited, "reset")?.isHidden).to.equal(true);
  });

  suite.test("SearchForm: a required choice cannot be cleared; an optional one can", async () => {
    const edited = form({ sort: "and" });

    await tapChip(await openFilter(edited, "categories"), "mode", "or");
    await tapChip(await openFilter(edited, "sort"), "sort", "and");

    expect(edited.getSearchQueryMetadata()).to.deep.equal(DEFAULTS);
  });

  suite.test("SearchForm: short lists have no search field", async () => {
    const edited = form();
    await openFilter(edited, "split");

    expect(rowOf(edited, "split-search")).to.equal(undefined);
  });

  suite.test("SearchForm: a long list searches by name, ignoring case and accents", async () => {
    const edited = longForm({ genres: ["zombies"] });
    await openFilter(edited, "genres");
    expect(rowOf(edited, "genres-search")?.type, "right under the header").to.equal("inputRow");
    expect(sectionOf(edited, "filters")?.items.map((row) => row.id)).to.deep.equal([
      "genres",
      "genres-search",
    ]);

    await changeRow(edited, "genres-search", "ROM");
    expect(chipsOf(edited, "genres"), "chosen first, then matches").to.deep.equal([
      "zombies",
      "romance",
      "romcom",
    ]);

    await changeRow(edited, "genres-search", "eco");
    expect(chipsOf(edited, "genres"), "accents ignored").to.deep.equal(["zombies", "ecole"]);
  });

  suite.test("SearchForm: a search that matches nothing says so", async () => {
    const edited = longForm();
    await openFilter(edited, "genres");
    await changeRow(edited, "genres-search", "xyz");

    expect(chipsOf(edited, "genres")).to.deep.equal([]);
    expect(sectionOf(edited, "genres")?.footer).to.match(/^No genres match "xyz"\./);
  });

  suite.test("SearchForm: closing a list clears its search", async () => {
    const edited = longForm();
    await openFilter(edited, "genres");
    await changeRow(edited, "genres-search", "rom");
    await pressRow(edited, "genres");
    await openFilter(edited, "genres");

    expect(rowOf(edited, "genres-search")?.value).to.equal("");
    expect(chipsOf(edited, "genres")).to.have.length(LONG_GENRES.length);
  });

  suite.test("SearchForm: a searched choice keeps its chosen value drawable", async () => {
    const edited = new SearchForm<Metadata>({ title: "", metadata: { sort: "zombies" } }, [
      {
        kind: "choice",
        id: "sort",
        title: "Sort",
        options: LONG_GENRES,
        storage: { format: "value", at: "sort" },
      },
    ]);
    await openFilter(edited, "sort");
    await changeRow(edited, "sort-search", "rom");

    expect(chipsOf(edited, "sort")).to.deep.equal(["zombies", "romance", "romcom"]);
  });

  suite.test("SearchForm: a tile searches with what the form writes for one option", async () => {
    expect(searchFor(field("split"), "action")).to.deep.equal({ genres: ["action"] });
    expect(searchFor(field("states"), "comedy"), "found inside a group").to.deep.equal({
      categories: { comedy: "included" },
    });
    expect(searchFor(field("theme"), "horror")).to.deep.equal({
      tagsByGroup: { theme: { horror: "included" } },
    });
    expect(searchFor(field("sort"), "and")).to.deep.equal({ sort: "and" });
    expect(searchFor(field("types"), "romance")).to.deep.equal({ types: ["romance"] });

    const opened = form(searchFor(field("states"), "comedy"));
    expect(opened.getSearchQueryMetadata(), "the form reads a tile's search back").to.deep.equal({
      ...DEFAULTS,
      categories: { comedy: "included" },
    });
  });

  suite.test("SearchForm: genre tiles name each option and search for it alone", async () => {
    const tiles = genreTiles(findField(FIELDS, "split"));

    expect(tiles).to.have.lengthOf(GENRES.length);
    expect(tiles[0]).to.deep.equal({
      type: "genresCarouselItem",
      name: "Action",
      searchQuery: { title: "", metadata: { genres: ["action"] } },
    });
    expect(genreTiles(findField(FIELDS, "ongoing")), "not a list").to.deep.equal([]);
    expect(genreTiles(findField(FIELDS, "missing"))).to.deep.equal([]);
  });
}

const LONG_GENRES = [
  { id: "ecole", title: "École" },
  { id: "romance", title: "Romance" },
  { id: "romcom", title: "Romantic Comedy" },
  ...Array.from({ length: 10 }, (_, i) => ({ id: `filler${i}`, title: `Filler ${i}` })),
  { id: "zombies", title: "Zombies" },
];

/** A list long enough to get a search field. */
const longForm = (metadata?: Metadata) =>
  new SearchForm<Metadata>({ title: "", metadata }, [
    {
      kind: "tags",
      id: "genres",
      title: "Genres",
      options: LONG_GENRES,
      exclusion: true,
      storage: { format: "split", include: "genres", exclude: "exclude" },
    },
  ]);

/** A declared list by id; the tests name only lists that exist. */
function field(id: string) {
  const found = findField(FIELDS, id);
  if (!found) throw new Error(`no field ${id}`);
  return found;
}

function chipsOf(target: SearchForm<Metadata>, sectionId: string): string[] {
  return sectionOf(target, sectionId)?.items.map((chip) => chip.id) ?? [];
}
