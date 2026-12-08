/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Copyright © 2026 Im-Leo */

import {
  ButtonRow,
  Form,
  NavigationRow,
  Section,
  type FormSectionElement,
  type ListSectionElement,
} from "@paperback/types";

import { DiscoverSettingsForm } from "../../utils/forms/discover-settings";
import { discoverLayout, resetAllSettings } from "../state";
import { resetTagCache } from "../tags";
import { ContentSettingsForm } from "./content-settings";
import { GroupBlockForm } from "./group-block";
import { SearchSettingsForm } from "./search-settings";
import { UpdateFilterSettingsForm } from "./update-filter-settings";
import { UploaderBlockForm } from "./uploader-block";
import { WebsiteSettingsForm } from "./website-settings";

/** The settings root; every other form is reached from here. */
export class MangaDexSettingsForm extends Form {
  override getSections(): FormSectionElement<unknown>[] {
    return [this.createMainSettingsSection(), this.createResetSection()];
  }

  private createMainSettingsSection(): ListSectionElement {
    return Section("mainSettings", [
      NavigationRow("mangadex_settings", {
        title: "Account & Status",
        form: new WebsiteSettingsForm(),
      }),
      NavigationRow("discover_settings", {
        title: "Home",
        form: new DiscoverSettingsForm(discoverLayout),
      }),
      NavigationRow("content_settings", {
        title: "Content",
        form: new ContentSettingsForm(),
      }),
      NavigationRow("search_settings", {
        title: "Search",
        form: new SearchSettingsForm(),
      }),
      NavigationRow("update_filter_settings", {
        title: "Updates",
        form: new UpdateFilterSettingsForm(),
      }),
      NavigationRow("group_block_settings", {
        title: "Blocked Groups",
        form: new GroupBlockForm(),
      }),
      NavigationRow("uploader_block_settings", {
        title: "Blocked Uploaders",
        form: new UploaderBlockForm(),
      }),
    ]);
  }

  private createResetSection(): ListSectionElement {
    return Section("reset_section", [
      ButtonRow("reset_settings", {
        title: "Reset All Settings",
        onSelect: Application.Selector(this as MangaDexSettingsForm, "handleResetSettings"),
      }),
    ]);
  }

  async handleResetSettings(): Promise<void> {
    resetAllSettings();
    resetTagCache();
    Application.invalidateDiscoverSections();
    this.reloadForm();
  }
}
