/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import type { Form, FormSectionElement, SelectorID } from "@paperback/types";

export function sectionOf(form: Form, id: string): FormSectionElement<unknown> | undefined {
  return form.getSections().find((section) => section.id === id);
}

/**
 * Taps a chip the way the app does: through the selector its row registered. Sections are rebuilt
 * on every call, since each row captures the state it was drawn with.
 */
export async function tapChip(form: Form, sectionId: string, chipId: string): Promise<void> {
  const chip = sectionOf(form, sectionId)?.items.find((item) => item.id === chipId) as
    | { onSelect?: SelectorID<() => Promise<void>> }
    | undefined;
  if (!chip?.onSelect) throw new Error(`no chip ${sectionId}#${chipId}`);

  await Application.SelectorRegistry.selector(chip.onSelect)();
}

/** The parts of a row the tests read; which ones a row has depends on its type. */
interface Row {
  id: string;
  type: string;
  subtitle?: string;
  value?: unknown;
  isHidden?: boolean;
  form?: Form;
  onSelect?: SelectorID<() => Promise<void>>;
  onValueChange?: SelectorID<(value: never) => Promise<void>>;
}

/** A row anywhere in the form, by its id. */
export function rowOf(form: Form, rowId: string): Row | undefined {
  return form
    .getSections()
    .flatMap((section) => section.items)
    .find((item) => item.id === rowId) as Row | undefined;
}

/** What a filter's header says is chosen. */
export function summaryOf(form: Form, rowId: string): string | undefined {
  return rowOf(form, rowId)?.subtitle;
}

/** Opens a filter in place, as tapping its header does, unless it is open already. */
export async function openFilter(form: Form, filterId: string): Promise<Form> {
  const header = rowOf(form, filterId);
  if (!header?.onSelect) throw new Error(`no filter ${filterId}`);

  const isOpen = (header.value as { symbol?: string } | undefined)?.symbol === "chevron.up";
  if (!isOpen) await Application.SelectorRegistry.selector(header.onSelect)();
  return form;
}

/** Sends a row's new value the way the app does, for rows that report one: toggles and inputs. */
export async function changeRow<T>(form: Form, rowId: string, value: T): Promise<void> {
  const onValueChange = rowOf(form, rowId)?.onValueChange as
    | SelectorID<(value: T) => Promise<void>>
    | undefined;
  if (!onValueChange) throw new Error(`no value row ${rowId}`);

  await Application.SelectorRegistry.selector(onValueChange)(value);
}

/** Presses a button row the way the app does. */
export async function pressRow(form: Form, rowId: string): Promise<void> {
  const onSelect = rowOf(form, rowId)?.onSelect;
  if (!onSelect) throw new Error(`no button row ${rowId}`);

  await Application.SelectorRegistry.selector(onSelect)();
}
