/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import { expect } from "chai";

import { nextOffset, nextPage, rememberSeen, unseen } from "../utils/paging.js";
import type { TestSuite } from "./suite.js";

export function registerPagingTests(suite: TestSuite): void {
  suite.test("paging: a page cursor advances only while the site shows another page", async () => {
    expect(nextPage(3, true)).to.deep.equal({ page: 4 });
    expect(nextPage(3, false)).to.equal(undefined);
  });

  suite.test("paging: an offset cursor stops on every end signal", async () => {
    expect(nextOffset({ offset: 0, received: 20, pageSize: 20 })).to.deep.equal({ offset: 20 });
    expect(nextOffset({ offset: 0, received: 0 }), "empty page").to.equal(undefined);
    expect(nextOffset({ offset: 0, received: 12, pageSize: 20 }), "short page").to.equal(undefined);
    expect(nextOffset({ offset: 0, received: 20, hasMore: false }), "hasMore false").to.equal(
      undefined,
    );
    expect(nextOffset({ offset: 80, received: 20, total: 100 }), "total reached").to.equal(
      undefined,
    );
    expect(
      nextOffset({ offset: 9980, received: 20, pageSize: 20, maxOffset: 10000 }),
      "offset the API refuses",
    ).to.equal(undefined);
  });

  suite.test("paging: without a page size the offset steps by what arrived", async () => {
    expect(nextOffset({ offset: 40, received: 7, hasMore: true })).to.deep.equal({ offset: 47 });
  });

  suite.test("paging: titles shown before, or twice on one page, are left out", async () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "a" }, { id: "c" }];

    expect(unseen(items, ["b"], (item) => item.id)).to.deep.equal([{ id: "a" }, { id: "c" }]);
  });

  suite.test("paging: remembered ids keep only the most recent", async () => {
    const many = Array.from({ length: 1200 }, (_, i) => `id${i}`);
    const remembered = rememberSeen(["old"], many);

    expect(remembered).to.have.lengthOf(1000);
    expect(remembered.at(-1)).to.equal("id1199");
    expect(remembered).to.not.include("old");
  });
}
