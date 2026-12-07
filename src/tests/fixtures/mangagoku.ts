/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

/**
 * Hand-written markup carrying only what each selector reads, in the shape the
 * site renders. The three tiles differ in image attribute, so one fixture covers
 * every branch of the cover-URL resolver; the last has no chapter badge.
 */
export const LISTING_HTML = `
<html><body>
  <div class="grid">
    <div class="group">
      <div><div><img alt="Alpha Title" src="https://img.example.com/placeholder.gif"
        data-src="https://img-r1.2xstorage.com/thumb/alpha.webp"></div>
        <span>Manhwa</span><span>★ 5.0</span><span>Ch 12</span></div>
      <h3><a title="Alpha Title" href="/manga/alpha-title">Alpha Title</a></h3>
    </div>
    <div class="group">
      <div><div><img alt="Beta" src="/uploads/beta.webp"></div><span>Ch 3</span></div>
      <h3><a title="Beta &amp; Friends" href="/manga/beta-title/">Beta &amp; Friends</a></h3>
    </div>
    <div class="group">
      <div><div><img alt="Gamma" src="http://img-r2.2xstorage.com/thumb/gamma.webp"></div>
        <span>Manga</span></div>
      <h3><a href="/manga/gamma-title">Gamma</a></h3>
    </div>
  </div>
  <nav>
    <a href="/manga-list/latest-manga?page=1">1</a>
    <a href="/manga-list/latest-manga?page=3">3</a>
    <a href="/manga-list/latest-manga?page=7">7</a>
  </nav>
</body></html>`;

/** No pager at all: a result set that fits on one page. */
export const LISTING_SINGLE_PAGE_HTML = `
<html><body>
  <div class="group">
    <div><img alt="Solo" src="https://cdn.example.com/s.webp"></div>
    <h3><a title="Solo" href="/manga/solo">Solo</a></h3>
  </div>
</body></html>`;

/** Page 7 of 7: the pager links only earlier pages. */
export const LISTING_LAST_PAGE_HTML = `
<html><body>
  <nav>
    <a href="/manga-list/latest-manga?page=5">5</a>
    <a href="/manga-list/latest-manga?page=6">6</a>
  </nav>
</body></html>`;

/** An entry missing an id or title, which must be dropped rather than half-parsed. */
export const LISTING_WITH_INVALID_ENTRY_HTML = `
<html><body>
  <div class="group">
    <div><img alt="Valid One" src="https://cdn.example.com/v.webp"></div>
    <h3><a title="Valid One" href="/manga/valid-one">Valid One</a></h3>
  </div>
  <div class="group">
    <div><img alt="" src=""></div>
    <h3><a title="" href="/manga/"></a></h3>
  </div>
</body></html>`;

/**
 * The site-wide genre menu, present on every page. Its "Smut" link carries a
 * different id from the title's own genre link, proving tags read the latter.
 */
const GENRES_MENU = `
  <div id="genres-menu"><ul>
    <li><a href="/genre/all">Genres</a></li>
    <li><a href="/genre/action">Action</a></li>
    <li><a href="/genre/comedy">Comedy</a></li>
    <li><a href="/genre/menu-smut">Smut</a></li>
    <li><a href="/genre/">Broken</a></li>
  </ul></div>`;

/**
 * Carries an adult genre, a malformed JSON-LD block and an unrelated entry
 * before the \`Book\`, and alternative titles that repeat the primary one.
 */
export const DETAIL_HTML = `
<html><head>
  <script type="application/ld+json">{ not json</script>
  <script type="application/ld+json">{"@type":"Organization","name":"Site"}</script>
  <script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Book",
    name: "Detailed Title",
    image: "https://img-r1.2xstorage.com/thumb/detailed.webp",
    author: [
      { "@type": "Person", name: "Some Author" },
      { "@type": "Person", name: "Another" },
    ],
    genre: ["Action", "Smut"],
    description: "A real synopsis<br>  follows.",
    aggregateRating: { "@type": "AggregateRating", ratingValue: "4.25", bestRating: "5" },
  })}</script>
</head><body>
  ${GENRES_MENU}
  <span>Manhwa</span><span>Completed</span>
  <h1>Detailed Title</h1>
  <p>Second Name • Third Name • Detailed Title</p>
  <div><a href="/genre/action">Action</a><a href="/genre/smut">Smut</a></div>
  <aside>
    <div><span>Author</span><span>Some Author</span></div>
    <div><span>Status</span><span>Completed</span></div>
  </aside>
</body></html>`;

/** The same shape without an adult genre, proving the rating is not hard-coded. */
export const DETAIL_SAFE_HTML = `
<html><head>
  <script type="application/ld+json">${JSON.stringify({
    "@type": "Book",
    name: "Safe Title",
    image: "https://img-r1.2xstorage.com/thumb/safe.webp",
    author: "Solo Author",
    genre: ["Comedy"],
    description: "A safe synopsis.",
    aggregateRating: { ratingValue: "5.00", bestRating: "5" },
  })}</script>
</head><body>
  ${GENRES_MENU}
  <h1>Safe Title</h1>
  <div><a href="/genre/comedy">Comedy</a></div>
  <aside><div><span>Status</span><span>Ongoing</span></div></aside>
</body></html>`;

/** A page that parses but publishes no \`Book\`, as a moved or redesigned page would. */
export const DETAIL_WITHOUT_BOOK_HTML = `
<html><head>
  <script type="application/ld+json">{"@type":"Organization","name":"Site"}</script>
</head><body>${GENRES_MENU}<h1>Something</h1></body></html>`;

/** Related-title tiles share the reader page and must not become pages. */
export const READER_HTML = `
<html><body>
  <div data-reader-pages="true"><div data-reader-column="true">
    <div data-page="0"><img src="https://img-r1.2xstorage.com/chapter/1.webp"></div>
    <div data-page="1"><img data-src="https://img-r1.2xstorage.com/chapter/2.webp"></div>
    <div data-page="2"><img src=""></div>
  </div></div>
  <div class="group">
    <div><img alt="Related" src="https://img-r1.2xstorage.com/thumb/related.webp"></div>
    <h3><a title="Related" href="/manga/related">Related</a></h3>
  </div>
</body></html>`;

/** A genre link outside the menu belongs to a tile, not the genre list. */
export const GENRES_HTML = `
<html><body>
  ${GENRES_MENU}
  <a href="/genre/drama">Drama</a>
</body></html>`;

export const CHAPTER_LIST_JSON = {
  success: true,
  data: {
    chapters: [
      {
        chapter_slug: "chapter-3",
        chapter_name: "Chapter 3",
        chapter_num: 3,
        updated_at: "2026-01-03T00:00:00Z",
      },
      {
        chapter_slug: "chapter-2",
        chapter_name: "Chapter 2",
        chapter_num: 2,
        updated_at: "2026-01-02T00:00:00Z",
      },
      {
        chapter_slug: "chapter-1",
        chapter_name: "Chapter 1",
        chapter_num: 1,
        updated_at: "2026-01-01T00:00:00Z",
      },
    ],
  },
};

/** `success: false` must fail rather than read as a title with no chapters. */
export const CHAPTER_LIST_FAILED_JSON = { success: false };
