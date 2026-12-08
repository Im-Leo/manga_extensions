/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type { SelectorID } from "@paperback/types";
import { expect } from "chai";

import {
  DiscoverLayout,
  DiscoverSettingsForm,
  type LayoutStore,
  type SavedLayout,
} from "../utils/forms/discover-settings.js";
import { changeRow, pressRow, rowOf, sectionOf } from "./forms.js";
import type { TestSuite } from "./suite.js";

const ENTRIES = [
  { id: "popular", title: "Popular" },
  { id: "latest", title: "Latest" },
  { id: "genres", title: "Genres" },
];

/** A store in memory, starting from `saved`. */
function memoryStore(
  saved: Partial<SavedLayout> = {},
): LayoutStore & { saved: Partial<SavedLayout> } {
  const store = {
    saved,
    load: () => store.saved,
    save: (layout: SavedLayout) => {
      store.saved = layout;
    },
  };
  return store;
}

const ids = (sections: readonly { id: string }[]) => sections.map(({ id }) => id);

/** Counts the app being told the Discover page changed. */
function countInvalidations(): { count: () => number; restore: () => void } {
  const original = Application.invalidateDiscoverSections;
  let count = 0;
  Application.invalidateDiscoverSections = () => {
    count += 1;
  };
  return { count: () => count, restore: () => (Application.invalidateDiscoverSections = original) };
}

export function registerDiscoverSettingsTests(suite: TestSuite): void {
  suite.test("DiscoverLayout: everything shows in the source's order by default", async () => {
    const layout = new DiscoverLayout(ENTRIES, memoryStore());

    expect(ids(layout.arrange(ENTRIES))).to.deep.equal(["popular", "latest", "genres"]);
    expect(layout.isDefault()).to.equal(true);
  });

  suite.test("DiscoverLayout: a saved layout orders and hides carousels", async () => {
    const layout = new DiscoverLayout(
      ENTRIES,
      memoryStore({ order: ["genres", "popular", "latest"], hidden: ["popular"] }),
    );

    expect(ids(layout.arrange(ENTRIES))).to.deep.equal(["genres", "latest"]);
    expect(ids(layout.ordered()), "settings list hidden ones too").to.deep.equal([
      "genres",
      "popular",
      "latest",
    ]);
    expect(layout.isDefault()).to.equal(false);
  });

  suite.test("DiscoverLayout: new carousels show last, and gone ones are dropped", async () => {
    const layout = new DiscoverLayout(
      ENTRIES,
      memoryStore({ order: ["latest", "removed", "latest", "popular"], hidden: ["removed"] }),
    );

    expect(ids(layout.arrange(ENTRIES))).to.deep.equal(["latest", "popular", "genres"]);
  });

  suite.test("DiscoverLayout: move, hide and reset save the layout", async () => {
    const store = memoryStore();
    const layout = new DiscoverLayout(ENTRIES, store);

    layout.move(2, 0);
    expect(store.saved.order).to.deep.equal(["genres", "popular", "latest"]);
    layout.move(0, 2);
    expect(store.saved.order, "moving down lands at the target").to.deep.equal([
      "popular",
      "latest",
      "genres",
    ]);
    layout.move(0, 9);
    expect(store.saved.order, "out of range changes nothing").to.deep.equal([
      "popular",
      "latest",
      "genres",
    ]);

    layout.setShown("latest", false);
    expect(ids(layout.arrange(ENTRIES))).to.deep.equal(["popular", "genres"]);

    layout.reset();
    expect(store.saved).to.deep.equal({ order: ["popular", "latest", "genres"], hidden: [] });
  });

  suite.test("DiscoverSettingsForm: one reorderable list of switches, then reset", async () => {
    const form = new DiscoverSettingsForm(new DiscoverLayout(ENTRIES, memoryStore()));
    const list = sectionOf(form, "discover_sections") as
      | { allowReorder?: boolean; items: { id: string; type: string }[] }
      | undefined;

    expect(list?.allowReorder).to.equal(true);
    expect(list?.items.map((row) => [row.id, row.type])).to.deep.equal([
      ["popular", "toggleRow"],
      ["latest", "toggleRow"],
      ["genres", "toggleRow"],
    ]);
    expect(rowOf(form, "discover_reset")?.isHidden, "nothing to reset").to.equal(true);
  });

  suite.test("DiscoverSettingsForm: switches, dragging and reset update Discover", async () => {
    const store = memoryStore();
    const form = new DiscoverSettingsForm(new DiscoverLayout(ENTRIES, store));
    const invalidations = countInvalidations();

    try {
      await changeRow(form, "latest", false);
      expect(store.saved.hidden).to.deep.equal(["latest"]);

      const onReorder = (
        sectionOf(form, "discover_sections") as
          | { onReorder?: SelectorID<(from: number, to: number) => Promise<void>> }
          | undefined
      )?.onReorder;
      if (!onReorder) throw new Error("the list cannot be reordered");
      await Application.SelectorRegistry.selector(onReorder)(2, 0);
      expect(store.saved.order).to.deep.equal(["genres", "popular", "latest"]);
      expect(rowOf(form, "discover_reset")?.isHidden).to.equal(false);

      await pressRow(form, "discover_reset");
      expect(store.saved).to.deep.equal({ order: ["popular", "latest", "genres"], hidden: [] });
      expect(invalidations.count(), "Discover refreshed after each change").to.equal(3);
    } finally {
      invalidations.restore();
    }
  });
}
