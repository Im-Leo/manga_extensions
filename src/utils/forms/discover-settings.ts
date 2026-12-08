/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import {
  ButtonRow,
  closureSelector,
  EditSection,
  Form,
  Section,
  ToggleRow,
  type FormSectionElement,
} from "@paperback/types";

/** A carousel a source offers on its Discover page. */
export interface DiscoverEntry {
  id: string;
  title: string;
}

/** The user's arrangement: an order, and the carousels hidden from it. */
export interface SavedLayout {
  order: readonly string[];
  hidden: readonly string[];
}

/** Where a layout is kept, so a source with settings of its own keeps its existing keys. */
export interface LayoutStore {
  load(): Partial<SavedLayout>;
  save(layout: SavedLayout): void;
}

const ORDER_KEY = "discover_order";
const HIDDEN_KEY = "discover_hidden";

/** The default store: two keys in the source's own state. */
export const stateLayoutStore: LayoutStore = {
  load: () => ({
    order: strings(Application.getState(ORDER_KEY)),
    hidden: strings(Application.getState(HIDDEN_KEY)),
  }),
  save: ({ order, hidden }) => {
    Application.setState([...order], ORDER_KEY);
    Application.setState([...hidden], HIDDEN_KEY);
  },
};

/**
 * Which of a source's carousels show, and in what order. Carousels a later version adds are shown,
 * last, and ids no longer offered are dropped, so a saved layout survives updates either way.
 */
export class DiscoverLayout {
  constructor(
    private readonly entries: readonly DiscoverEntry[],
    private readonly store: LayoutStore = stateLayoutStore,
  ) {}

  /** The carousels of `sections` that show, in the user's order. */
  arrange<T extends { id: string }>(sections: readonly T[]): T[] {
    const byId = new Map(sections.map((section) => [section.id, section]));
    const { order, hidden } = this.current();
    return order.flatMap((id) => {
      const section = byId.get(id);
      return section && !hidden.has(id) ? [section] : [];
    });
  }

  /** Every carousel, shown or not, in the user's order. */
  ordered(): DiscoverEntry[] {
    const byId = new Map(this.entries.map((entry) => [entry.id, entry]));
    return this.current().order.flatMap((id) => byId.get(id) ?? []);
  }

  isShown(id: string): boolean {
    return !this.current().hidden.has(id);
  }

  setShown(id: string, shown: boolean) {
    const { order, hidden } = this.current();
    if (shown) hidden.delete(id);
    else hidden.add(id);
    this.store.save({ order, hidden: [...hidden] });
  }

  /** Moves the carousel at `from` so it ends up at `to`; out-of-range indexes change nothing. */
  move(from: number, to: number) {
    const { order, hidden } = this.current();
    const inRange = (index: number) => index >= 0 && index < order.length;
    if (!inRange(from) || !inRange(to) || from === to) return;

    const [moved] = order.splice(from, 1);
    if (moved === undefined) return;
    order.splice(to, 0, moved);
    this.store.save({ order, hidden: [...hidden] });
  }

  reset() {
    this.store.save({ order: this.defaultOrder(), hidden: [] });
  }

  isDefault(): boolean {
    const { order, hidden } = this.current();
    const defaults = this.defaultOrder();
    return hidden.size === 0 && order.every((id, i) => id === defaults[i]);
  }

  private defaultOrder(): string[] {
    return this.entries.map(({ id }) => id);
  }

  private current(): { order: string[]; hidden: Set<string> } {
    const saved = this.store.load();
    const known = new Set(this.defaultOrder());
    const order = [...new Set(saved.order ?? [])].filter((id) => known.has(id));
    for (const id of this.defaultOrder()) if (!order.includes(id)) order.push(id);

    return { order, hidden: new Set((saved.hidden ?? []).filter((id) => known.has(id))) };
  }
}

/**
 * The Discover settings every source shares: one list of its carousels, each with a switch, in the
 * order they show; dragging a row reorders them.
 */
export class DiscoverSettingsForm extends Form {
  constructor(private readonly layout: DiscoverLayout) {
    super();
  }

  override getSections(): FormSectionElement<unknown>[] {
    return [
      EditSection("discover_sections", {
        id: "discover_sections",
        header: "Home sections",
        footer: "Drag a section to move it. Hidden sections are not loaded.",
        allowReorder: true,
        onReorder: closureSelector(this, "reorder", async (from: number, to: number) => {
          this.layout.move(from, to);
          this.changed();
        }),
        items: this.layout.ordered().map(({ id, title }) =>
          ToggleRow(id, {
            title,
            value: this.layout.isShown(id),
            onValueChange: closureSelector(this, `show-${id}`, async (shown: boolean) => {
              this.layout.setShown(id, shown);
              this.changed();
            }),
          }),
        ),
      }),
      Section("discover_reset", [
        ButtonRow("discover_reset", {
          title: "Reset to default",
          isHidden: this.layout.isDefault(),
          onSelect: closureSelector(this, "reset", async () => {
            this.layout.reset();
            this.changed();
          }),
        }),
      ]),
    ];
  }

  private changed() {
    Application.invalidateDiscoverSections();
    this.reloadForm();
  }
}

function strings(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : undefined;
}
