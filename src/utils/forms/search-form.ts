/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import {
  AdvancedSearchForm,
  ButtonRow,
  closureSelector,
  InputRow,
  LabelRow,
  Section,
  SelectSection,
  ToggleRow,
  TriStateSelectSection,
  type DiscoverSectionItem,
  type FormItemElement,
  type FormSectionElement,
  type JSONObject,
  type SearchQuery,
} from "@paperback/types";

export interface SearchOption {
  id: string;
  title: string;
}

export type TagState = "included" | "excluded";

type Key<M> = keyof M & string;

/** A metadata key, or a key and the sub-key one value is grouped under. */
export type MetadataPath<M> = Key<M> | readonly [Key<M>, string];

/** Tags to include, and to exclude unless `exclusion` is off. */
export interface TagsField<M> {
  kind: "tags";
  id: string;
  title: string;
  footer?: string;
  options: readonly SearchOption[];
  exclusion: boolean;
  /** `states` keeps one `id → state` map; `split` keeps included and excluded ids apart. */
  storage:
    | { format: "states"; at: MetadataPath<M> }
    | { format: "split"; include: Key<M>; exclude?: Key<M> };
}

/** One option, or several with `multiple`, saved as a single `value` or as a `list`. */
export interface ChoiceField<M> {
  kind: "choice";
  id: string;
  title: string;
  footer?: string;
  options: readonly SearchOption[];
  multiple?: boolean;
  /** Makes the choice required: one option stays chosen, this one when nothing valid is saved. */
  defaultValue?: string;
  /** What the summary says while nothing is chosen; "Any" by default. */
  emptyLabel?: string;
  storage: { format: "value" | "list"; at: Key<M> };
}

/** Lists that only make sense together, such as tags and how they combine: one header, opened as one. */
export interface GroupField<M> {
  kind: "group";
  id: string;
  title: string;
  footer?: string;
  fields: readonly ListField<M>[];
}

export interface ToggleField<M> {
  kind: "toggle";
  id: string;
  title: string;
  subtitle?: string;
  defaultValue: boolean;
  at: Key<M>;
}

export interface TextField<M> {
  kind: "text";
  id: string;
  title: string;
  at: Key<M>;
}

export type ListField<M> = TagsField<M> | ChoiceField<M>;
export type SearchField<M> = ListField<M> | GroupField<M> | ToggleField<M> | TextField<M>;

/** A field that holds a value of its own: anything but a group. */
type ValueField<M> = ListField<M> | ToggleField<M> | TextField<M>;

type Metadata = Record<string, unknown>;

const ANY = "Any";
const EXCLUSION_HINT = "Tap once to include, again to exclude, and a third time to clear.";

/** Past this many options an open list gets a search field, since its chips no longer scan. */
const SEARCH_THRESHOLD = 12;

/**
 * The advanced-search form every source uses. A source declares the fields its site honors and
 * the shape its metadata is saved in; this form draws them, reads saved searches back and writes
 * the metadata the source's search reads.
 *
 * Each list works like a dropdown: a row naming what is chosen, which opens its chips in place,
 * one list at a time, with a search field when the list is long. Toggles and text sit inline.
 *
 * Saved searches and discover tiles store metadata in each source's own shape, so the shape is
 * declared per field rather than imposed here. An empty optional field is left out; toggles and
 * required choices are always written, so a reader's default never has to agree with this form's.
 */
export class SearchForm<M extends JSONObject> extends AdvancedSearchForm {
  // Chip sections edit these records and arrays in place, so they are created once and only
  // ever mutated.
  private readonly tags = new Map<string, Record<string, TagState>>();
  private readonly choices = new Map<string, string[]>();
  private readonly toggles = new Map<string, boolean>();
  private readonly texts = new Map<string, string>();
  private readonly valueFields: readonly ValueField<M>[];
  /** The list open in place, and what its search field holds. */
  private expanded: string | undefined;
  private query = "";

  constructor(
    searchQuery: SearchQuery<M>,
    private readonly fields: readonly SearchField<M>[],
  ) {
    super();
    this.valueFields = fields.flatMap<ValueField<M>>((field) =>
      field.kind === "group" ? field.fields : [field],
    );

    // The app may hand back an array for empty metadata.
    const saved: Metadata =
      searchQuery.metadata && !Array.isArray(searchQuery.metadata)
        ? (searchQuery.metadata as Metadata)
        : {};

    for (const field of this.valueFields) {
      switch (field.kind) {
        case "tags":
          this.tags.set(field.id, readTags(saved, field));
          break;
        case "choice":
          this.choices.set(field.id, readChoice(saved, field));
          break;
        case "toggle":
          this.toggles.set(field.id, asBoolean(saved[field.at]) ?? field.defaultValue);
          break;
        case "text":
          this.texts.set(field.id, asString(saved[field.at]) ?? "");
          break;
      }
    }
  }

  override getSearchQueryMetadata(): M {
    const metadata: Metadata = {};

    for (const field of this.valueFields) {
      switch (field.kind) {
        case "tags":
          writeTags(metadata, field, this.tagStates(field));
          break;
        case "choice":
          writeChoice(metadata, field, this.chosen(field));
          break;
        case "toggle":
          metadata[field.at] = this.toggle(field);
          break;
        case "text": {
          const text = this.texts.get(field.id) ?? "";
          if (text) metadata[field.at] = text;
          break;
        }
      }
    }

    return metadata as M;
  }

  override getSections(): FormSectionElement<unknown>[] {
    const sections: FormSectionElement<unknown>[] = [];
    let rows: FormItemElement<unknown>[] = [];
    // Rows before and after the open list keep to one section each, so the list reads as one
    // with the open chips between.
    const closeRows = () => {
      if (rows.length === 0) return;
      sections.push(Section(sections.length === 0 ? "filters" : "filters-rest", rows));
      rows = [];
    };

    for (const field of this.fields) {
      const members = this.membersOf(field);
      if (field.kind === "toggle" || field.kind === "text" || members.length === 0) continue;

      rows.push(this.headerRow(field, members));
      if (field.id !== this.expanded) continue;

      if (members.some(isSearchable)) rows.push(this.searchRow(field));
      closeRows();
      sections.push(...this.chipSections(field, members));
    }
    closeRows();

    const inline = this.fields.flatMap((field) => this.inlineRow(field) ?? []);
    return [
      ...sections,
      ...(inline.length > 0 ? [Section("options", inline)] : []),
      Section("reset", [
        ButtonRow("reset", {
          title: "Reset filters",
          isHidden: this.isUntouched(this.valueFields),
          onSelect: closureSelector(this, "reset", async () => {
            this.reset(this.valueFields);
            this.query = "";
            this.reloadForm();
          }),
        }),
      ]),
    ];
  }

  /** The lists behind a field that have options; none when the site offers nothing to filter. */
  private membersOf(field: SearchField<M>): readonly ListField<M>[] {
    if (field.kind === "toggle" || field.kind === "text") return [];
    return (field.kind === "group" ? field.fields : [field]).filter(
      (member) => member.options.length > 0,
    );
  }

  private headerRow(
    field: ListField<M> | GroupField<M>,
    members: readonly ListField<M>[],
  ): FormItemElement<unknown> {
    const open = field.id === this.expanded;

    return LabelRow(field.id, {
      title: field.title,
      subtitle: this.summary(field, members),
      value: {
        symbol: open ? "chevron.up" : "chevron.down",
        style: this.isUntouched(members) ? undefined : "tinted",
      },
      onSelect: closureSelector(this, `open-${field.id}`, async () => {
        this.expanded = open ? undefined : field.id;
        this.query = "";
        this.reloadForm();
      }),
    });
  }

  private searchRow(field: ListField<M> | GroupField<M>): FormItemElement<unknown> {
    return InputRow(`${field.id}-search`, {
      title: `Search ${field.title.toLowerCase()}`,
      value: this.query,
      onValueChange: closureSelector(this, `search-${field.id}`, async (value: string) => {
        this.query = value;
        this.reloadForm();
      }),
    });
  }

  private inlineRow(field: SearchField<M>): FormItemElement<unknown> | undefined {
    if (field.kind === "toggle") {
      return ToggleRow(field.id, {
        title: field.title,
        subtitle: field.subtitle,
        value: this.toggle(field),
        onValueChange: closureSelector(this, field.id, async (value: boolean) => {
          this.toggles.set(field.id, value);
          this.reloadForm();
        }),
      });
    }
    if (field.kind === "text") {
      return InputRow(field.id, {
        title: field.title,
        value: this.texts.get(field.id) ?? "",
        onValueChange: closureSelector(this, field.id, async (value: string) => {
          this.texts.set(field.id, value);
          this.reloadForm();
        }),
      });
    }
    return undefined;
  }

  /** The open list's chips; a group's lists each get a header of their own. */
  private chipSections(
    field: ListField<M> | GroupField<M>,
    members: readonly ListField<M>[],
  ): FormSectionElement<unknown>[] {
    const grouped = members.length > 1;

    return members.map((member, index) => {
      const items = this.visibleOptions(member).map(({ id, title }) => ({ id, title }));
      const noMatch =
        this.query && isSearchable(member) && items.length === this.chosenCount(member)
          ? `No ${member.title.toLowerCase()} match "${this.query}".`
          : undefined;
      const footer = joined([
        noMatch,
        grouped ? member.footer : field.footer,
        hint(member),
        grouped && index === members.length - 1 ? field.footer : undefined,
      ]);
      const header = grouped ? member.title : undefined;

      if (member.kind === "tags") {
        return TriStateSelectSection(this, {
          id: member.id,
          header,
          footer,
          layout: "flow",
          value: this.tagStates(member),
          items,
          allowExclusion: member.exclusion,
          allowEmptySelection: true,
        });
      }
      return SelectSection(this, {
        id: member.id,
        header,
        footer,
        layout: "flow",
        value: this.chosen(member),
        items,
        minItemCount: member.defaultValue === undefined ? 0 : 1,
        maxItemCount: member.multiple ? member.options.length : 1,
      });
    });
  }

  /**
   * A searched list shows what is chosen first, whether it matches or not, then the matches; a
   * choice section also refuses a value missing from its items.
   */
  private visibleOptions(field: ListField<M>): readonly SearchOption[] {
    if (!this.query || !isSearchable(field)) return field.options;

    const needle = folded(this.query);
    const isChosen = (id: string) => this.isChosen(field, id);
    return [
      ...field.options.filter(({ id }) => isChosen(id)),
      ...field.options.filter(({ id, title }) => !isChosen(id) && folded(title).includes(needle)),
    ];
  }

  private isChosen(field: ListField<M>, id: string): boolean {
    return field.kind === "tags" ? id in this.tagStates(field) : this.chosen(field).includes(id);
  }

  private chosenCount(field: ListField<M>): number {
    return field.options.filter(({ id }) => this.isChosen(field, id)).length;
  }

  /**
   * What a list row shows. A group names its tags and any setting moved off its default; a group
   * of settings alone names them all, since each is always in effect.
   */
  private summary(field: ListField<M> | GroupField<M>, members: readonly ListField<M>[]): string {
    if (field.kind === "tags") return this.tagSummary(field) ?? ANY;
    if (field.kind === "choice") return this.choiceSummary(field) ?? field.emptyLabel ?? ANY;

    const hasTags = members.some((member) => member.kind === "tags");
    const parts = members.map((member) =>
      member.kind === "tags"
        ? this.tagSummary(member)
        : hasTags && this.isUntouched([member])
          ? undefined
          : this.choiceSummary(member),
    );
    return joined(parts, " · ") ?? ANY;
  }

  private tagSummary(field: TagsField<M>): string | undefined {
    const states = this.tagStates(field);
    const titles = (state: TagState) =>
      field.options.filter(({ id }) => states[id] === state).map(({ title }) => title);
    const included = titles("included");
    const excluded = titles("excluded");

    return joined(
      [
        included.length > 0 ? listed(included) : undefined,
        excluded.length > 0 ? `without ${listed(excluded)}` : undefined,
      ],
      " · ",
    );
  }

  private choiceSummary(field: ChoiceField<M>): string | undefined {
    const chosen = new Set(this.chosen(field));
    const titles = field.options.filter(({ id }) => chosen.has(id)).map(({ title }) => title);
    return titles.length > 0 ? listed(titles) : undefined;
  }

  private isUntouched(fields: readonly ValueField<M>[]): boolean {
    return fields.every((field) => this.isDefault(field));
  }

  private isDefault(field: ValueField<M>): boolean {
    if (field.kind === "tags") return Object.keys(this.tagStates(field)).length === 0;
    if (field.kind === "toggle") return this.toggle(field) === field.defaultValue;
    if (field.kind === "text") return !this.texts.get(field.id);

    const chosen = this.chosen(field);
    const initial = readChoice({}, field);
    return chosen.length === initial.length && chosen.every((id, i) => id === initial[i]);
  }

  private reset(fields: readonly ValueField<M>[]) {
    for (const field of fields) {
      switch (field.kind) {
        case "tags": {
          const states = this.tagStates(field);
          for (const id of Object.keys(states)) delete states[id];
          break;
        }
        case "choice": {
          const chosen = this.chosen(field);
          chosen.splice(0, chosen.length, ...readChoice({}, field));
          break;
        }
        case "toggle":
          this.toggles.set(field.id, field.defaultValue);
          break;
        case "text":
          this.texts.set(field.id, "");
          break;
      }
    }
  }

  private tagStates(field: TagsField<M>): Record<string, TagState> {
    return getOrCreate(this.tags, field.id, () => ({}));
  }

  private chosen(field: ChoiceField<M>): string[] {
    return getOrCreate(this.choices, field.id, () => []);
  }

  private toggle(field: ToggleField<M>): boolean {
    return this.toggles.get(field.id) ?? field.defaultValue;
  }
}

function hint<M>(field: ListField<M> | undefined): string | undefined {
  return field?.kind === "tags" && field.exclusion ? EXCLUSION_HINT : undefined;
}

/** Up to two names, then a count, so a summary fits on its row. */
function listed(titles: readonly string[]): string {
  if (titles.length <= 2) return titles.join(", ");
  return `${titles.slice(0, 2).join(", ")} +${titles.length - 2}`;
}

function joined(parts: readonly (string | undefined)[], separator = " "): string | undefined {
  const present = parts.filter((part): part is string => Boolean(part));
  return present.length > 0 ? present.join(separator) : undefined;
}

function isSearchable<M>(field: ListField<M>): boolean {
  return field.options.length > SEARCH_THRESHOLD;
}

/** Lowercased, without accents, so "rom" finds "Romance" and "e" finds "É". */
function folded(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key);
  if (value === undefined) {
    value = create();
    map.set(key, value);
  }
  return value;
}

/** A list by id, including those inside groups. */
export function findField<M>(
  fields: readonly SearchField<M>[],
  id: string,
): ListField<M> | undefined {
  for (const field of fields) {
    if (field.kind === "group") {
      const member = field.fields.find((candidate) => candidate.id === id);
      if (member) return member;
    } else if (field.id === id && (field.kind === "tags" || field.kind === "choice")) {
      return field;
    }
  }
  return undefined;
}

/**
 * The metadata the form writes with only `optionId` chosen in `field`. Discover tiles search with
 * it, so a tile's search and the form's can never disagree on the shape.
 */
export function searchFor<M extends JSONObject>(field: ListField<M>, optionId: string): M {
  const metadata: Metadata = {};
  if (field.kind === "tags") writeTags(metadata, field, { [optionId]: "included" });
  else writeChoice(metadata, field, [optionId]);
  return metadata as M;
}

/** One discover tile per option of `field`, each opening a search with only that option chosen. */
export function genreTiles<M extends JSONObject>(
  field: ListField<M> | undefined,
): DiscoverSectionItem[] {
  if (!field) return [];
  return field.options.map(({ id, title }) => ({
    type: "genresCarouselItem",
    name: title,
    searchQuery: { title: "", metadata: searchFor(field, id) },
  }));
}

/** Saved ids the options no longer offer are dropped: no chip could show or clear them. */
function readTags<M>(saved: Metadata, field: TagsField<M>): Record<string, TagState> {
  const offered = new Set(field.options.map(({ id }) => id));
  const states: Record<string, TagState> = {};
  const set = (id: string, state: TagState) => {
    if (offered.has(id) && (state === "included" || field.exclusion)) states[id] = state;
  };

  const { storage } = field;
  if (storage.format === "states") {
    const stored = read(saved, storage.at);
    if (isRecord(stored)) {
      for (const [id, state] of Object.entries(stored)) {
        if (state === "included" || state === "excluded") set(id, state);
      }
    }
  } else {
    for (const id of asStrings(saved[storage.include])) set(id, "included");
    if (storage.exclude) for (const id of asStrings(saved[storage.exclude])) set(id, "excluded");
  }

  return states;
}

function writeTags<M>(metadata: Metadata, field: TagsField<M>, states: Record<string, TagState>) {
  const entries = Object.entries(states);
  if (entries.length === 0) return;

  const { storage } = field;
  if (storage.format === "states") {
    write(metadata, storage.at, { ...states });
    return;
  }

  const included = entries.filter(([, state]) => state === "included").map(([id]) => id);
  const excluded = entries.filter(([, state]) => state === "excluded").map(([id]) => id);
  if (included.length > 0) metadata[storage.include] = included;
  if (storage.exclude && excluded.length > 0) metadata[storage.exclude] = excluded;
}

function readChoice<M>(saved: Metadata, field: ChoiceField<M>): string[] {
  const offered = new Set(field.options.map(({ id }) => id));
  const stored = saved[field.storage.at];
  const ids = (typeof stored === "string" ? [stored] : asStrings(stored)).filter((id) =>
    offered.has(id),
  );
  const chosen = field.multiple ? ids : ids.slice(0, 1);
  if (chosen.length > 0 || field.defaultValue === undefined) return chosen;

  // A required choice must show one option, even when its default is no longer offered.
  const fallback = offered.has(field.defaultValue) ? field.defaultValue : field.options[0]?.id;
  return fallback ? [fallback] : [];
}

function writeChoice<M>(metadata: Metadata, field: ChoiceField<M>, chosen: string[]) {
  if (chosen.length === 0) return;
  metadata[field.storage.at] = field.storage.format === "value" ? chosen[0] : [...chosen];
}

function read<M>(metadata: Metadata, path: MetadataPath<M>): unknown {
  if (typeof path === "string") return metadata[path];

  const [key, subKey] = path;
  const group = metadata[key];
  return isRecord(group) ? group[subKey] : undefined;
}

function write<M>(metadata: Metadata, path: MetadataPath<M>, value: unknown) {
  if (typeof path === "string") {
    metadata[path] = value;
    return;
  }

  const [key, subKey] = path;
  const group = isRecord(metadata[key]) ? metadata[key] : {};
  group[subKey] = value;
  metadata[key] = group;
}

function isRecord(value: unknown): value is Metadata {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}
