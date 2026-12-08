# Architecture

How the extensions are organized, and the rules they share.

## Bundling

`paperback-cli` inlines each extension's entire import graph into one self-contained file.
Extensions share no runtime and cannot affect one another, and code in `src/utils/` is copied into
every bundle that imports it, so one edit there reaches several sources at once.

## Source layout

Every extension follows the same layering:

| File          | Responsibility                                    |
| ------------- | ------------------------------------------------- |
| `pbconfig.ts` | manifest only                                     |
| `models.ts`   | domain types and site constants                   |
| `network.ts`  | request helpers, where a source needs its own     |
| `parsers.ts`  | raw HTML/JSON into Paperback domain objects       |
| `reader.ts`   | page-image extraction, where a site obfuscates it |
| `urls.ts`     | one named builder per endpoint                    |
| `forms/`      | settings forms, and the declared search fields    |
| `main.ts`     | the `ExtensionImpl`, wiring only                  |

`main.ts` reads as a table of contents; parsing logic does not belong there. URLs are built by named
functions in `urls.ts`, each pinned by a test, because a URL built inline in an `async` method can
only be checked by making the request. A source's `forms/search.ts` only declares its search
fields; the shared form in `utils/forms/search-form.ts` draws them.

Sources add modules for responsibilities the others lack:

| Source      | Module        | Owns                                                                         |
| ----------- | ------------- | ---------------------------------------------------------------------------- |
| AsuraScans  | `session.ts`  | the account: secure-state tokens, refreshed near expiry, never twice at once |
| AsuraScans  | `tracking.ts` | bookmark and progress sync; `forms/progress.ts` is only its UI               |
| AsuraScans  | `tags.ts`     | search tags persisted for a day                                              |
| FlameComics | `network.ts`  | `_next/data` routes under the site's rotating build id                       |
| FlameComics | `search.ts`   | local search over the aggregated catalog; the site has no search endpoint    |
| MangaFox    | `unpack.ts`   | decoding the packed scripts that carry page URLs                             |

MangaDex is several times the size of the others and is split further, so that no module answers
more than one question:

| Module                                  | Owns                                                                                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `state/`                                | persisted settings, one file per area; every setting key is in `state/keys.ts`, which reset iterates                                     |
| `search.ts`, `search-dispatch.ts`       | the search request, and recognizing pasted links and prefixes such as `id:`                                                              |
| `search/`                               | `filters.ts` (form selections into query options), `fetchers.ts` (the requests behind a page), `by-prefix.ts` (`usr:` and `list:` feeds) |
| `manga.ts`                              | details, cached briefly so a title opening fetches them once                                                                             |
| `chapters.ts`, `chapter-helpers.ts`     | paging through a feed, and the pure steps of reading one                                                                                 |
| `updates.ts`                            | the library-update flow: skip filters, then batched change checks                                                                        |
| `collection.ts`                         | library sync through Paperback's managed collections                                                                                     |
| `discover.ts`, `curated-lists.ts`       | the Home sections, and discovery of MangaDex's curated lists                                                                             |
| `ids.ts`, `legacy.ts`                   | the v4 UUID shape, and converting pre-2021 numeric ids                                                                                   |
| `ratings.ts`, `relationships.ts`        | the rating vocabularies, and navigation of the `relationships` array                                                                     |
| `tags.ts`, `languages.ts`, `lookups.ts` | the tag vocabulary, languages, and the other fixed vocabularies                                                                          |
| `urls.ts`                               | every endpoint, with every query parameter named once in `QUERY`                                                                         |

## Shared utilities

| Module                       | Purpose                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| `network.ts`                 | request helpers; non-2xx and malformed bodies throw, naming the endpoint; a removed title says to migrate |
| `interceptor.ts`             | default `Referer` and user agent, Cloudflare challenges, and `SiteNetwork`, a scraping source's setup     |
| `paging.ts`                  | page and offset cursors, their stop rules, and the ids remembered to drop repeats across pages            |
| `cache.ts`                   | `singleFlight` and `TtlCache`, which coalesce requests made together                                      |
| `content-rating.ts`          | the rating classifier, the cache of ratings learned from detail pages, and `RatingResolver`               |
| `rating.ts`                  | scores scaled to Paperback's 0-1 rating                                                                   |
| `listing.ts`                 | the scraped listing tile, and the discover item each section type shows for it                            |
| `text.ts`                    | HTML descriptions as plain text, and error messages for forms                                             |
| `forms/search-form.ts`       | the advanced-search form every source configures with declared fields, and genre tiles from them          |
| `forms/discover-settings.ts` | which Home sections show and in what order, and the form that edits it                                    |
| `url-builder/`               | query-string building for the AsuraScans API, values left as given                                        |
| `developers.ts`              | the developer credit every manifest carries                                                               |

The search form takes a list of fields: tags, choices, toggles, text, and groups of lists that only
make sense together. Each field names the metadata key it is saved under and its format, because
saved searches and discover tiles already hold each source's own shape; the form reads and writes
that shape, so a source's search code never changes with the form. Each list is drawn as a header
row that opens its chips in place, since Paperback forms have no dropdown control. Genre carousel
tiles are built from the same fields, with the metadata the form itself writes for one option, so
a tile and the form cannot disagree on its shape.

`DiscoverLayout` keeps a source's Home order and hidden sections. Sections a later version adds
show last, and ids no longer offered are dropped, so a saved layout survives updates. It saves to
`discover_order` and `discover_hidden` unless a source passes its own store; MangaDex passes one
over its existing keys.

Paging stays split the same way: whether a site has another page is read from its markup or
payload by each source, while the cursor arithmetic and stop rules are shared.

Readers fail loudly: an error page or a non-JSON body becomes an error the app can offer to retry,
never an empty shelf or an empty chapter list.

The app asks for the same data several times at once, such as every discover section on launch, or
details and chapters when a title opens. Caches owned by the extension instance give those callers
one request between them.

Ratings are reported on Paperback's 0-1 scale whatever the site scores out of, and a title without
a score reports none rather than the lowest rating.

## Rate limiting

Each scraping source passes its budget to `SiteNetwork`, which builds the `BasicRateLimiter` with
`ignoreImages: true`, so cover and page images bypass the budget; only API and page requests are
paced. MangaDex declares its own limiter alongside its specialized interceptors.

| Source      | Requests/sec | Basis                           |
| ----------- | ------------ | ------------------------------- |
| FlameComics | 10           | plain JSON endpoints            |
| AsuraScans  | 6            | tolerant CDN                    |
| MangaDex    | 5            | the documented public API limit |
| MangaFox    | 12           | measured against the site       |
| MangaGoku   | 8            | measured against the site       |

**MangaGoku** is the one source Cloudflare challenges in practice. FlameComics and MangaFox sit
behind it too and declare the bypass in case it starts challenging them. A re-triggered challenge
fails MangaGoku closed rather than slowing it, so its limit stays below what the site absorbed.
Cloudflare challenges the site's old `/search/story/<title>` path, which the source no longer uses,
but not `/search`, listings, details or chapters, and the measurement comes from listings; if the
source starts failing closed on device, this limit is the first thing to lower.

**MangaFox's** limit governs how fast a chapter opens. A paginated chapter needs one
`chapterfun.ashx` request per page, behind a single-use key, so `reader.ts` requests page 1 alone
and the remaining pages together. The site answered 45 concurrent page requests in about half a
second.

Page URLs arrive inside Dean Edwards-packed scripts, which `unpack.ts` decodes as data; nothing the
site sends is evaluated. Each page gets three attempts, and a page that still fails fails the
chapter.

A MangaFox chapter id is its chapter segment (`c052`), which the site resolves without the volume
and which stored reading progress already uses. Only where numbering restarts each volume, and that
segment repeats within a title, is the id qualified as `v01/c001`.

## Content ratings

Paperback blurs artwork by rating, so a wrong rating is a privacy problem rather than a cosmetic
one. `src/utils/content-rating.ts` enforces two rules:

**A rating is derived from the title in hand, never asserted for a whole source.** A blanket
`EVERYONE` tells the app adult artwork is safe, and no user setting can override it. Rating from a
site's genre catalog fails the other way, since the catalog always contains "Adult".

**Unknown never reads as safe.** A title with no genres at all rates `UNRATED_LISTING_DEFAULT`, and
only an unrecognized genre rates `EVERYONE`. MangaFox and MangaGoku listings carry only title,
cover and latest chapter. Such tiles report `UNRATED_LISTING_DEFAULT` (`MATURE`), so the cost of not knowing
is a blurred safe cover rather than exposed adult artwork.

| Source                  | Where the rating comes from                                               |
| ----------------------- | ------------------------------------------------------------------------- |
| MangaDex                | the API's own `contentRating`                                             |
| AsuraScans, FlameComics | `genres[]` / `categories`+`tags`, present on listings and details         |
| MangaFox, MangaGoku     | detail genres; genre-browse and genre-search pages; otherwise the default |

Genres reach the classifier as display names ("Sexual Violence") and as URL slugs
("sexual-violence"), so separators are folded before matching. Browsing a genre such as
`/genre/adult` is evidence about every tile on that page, as is each included genre of a MangaGoku
search, whose results carry all of them; only a genre that raises the rating counts.
`ContentRatingCache` remembers what detail pages teach, so a title moves from the default to its
real rating once opened.

**MangaGoku resolves listing tiles eagerly.** It reads the detail page of every unrated tile
before returning a listing. One `RatingResolver` per extension shares each lookup and a bounded pool
across listings loading together, because the rate limiter caps requests per second but not how
many are outstanding. Its learned ratings persist across launches, capped and
written once per batch.

**MangaFox does not.** Its listings carry 70 tiles and its detail pages are about 366 KB, roughly
24 MB per carousel, which is not a reasonable cost on a phone. A MangaFox tile therefore stays
`MATURE` until its title has been opened once.

Paperback masks grid tiles by rating but not the featured hero carousel, so MangaGoku declares no
`featured` section; a test pins that.
