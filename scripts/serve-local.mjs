/* SPDX-License-Identifier: GPL-3.0-or-later */

/**
 * Runs `paperback-cli serve` with the repository and every extension labeled as local, so they
 * are told apart from the GitHub Pages copies once both are added in Paperback.
 *
 * The toolchain takes the repository name from package.json and each extension's from its
 * pbconfig, and offers no override. Each build recreates bundles/ and writes versioning.json last,
 * and the server reads files from disk per request, so labeling the written files after every
 * build is enough. Polling the file, unlike watching the folder, survives bundles/ being deleted.
 *
 * Usage: `node scripts/serve-local.mjs [serve flags]`, such as `--port 8081`.
 */
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, unwatchFile, watchFile, writeFileSync } from "node:fs";
import { join } from "node:path";

import { paperbackCli } from "./paperback-cli.mjs";

const REPOSITORY_PREFIX = "Local ";
const SOURCE_SUFFIX = " (Local)";

const BUNDLES = "bundles";
const VERSIONING = join(BUNDLES, "versioning.json");
const POLL_INTERVAL_MS = 250;

const server = spawn(process.execPath, [paperbackCli, "serve", ...process.argv.slice(2)], {
  stdio: "inherit",
});

// A missing file reports an mtime of 0, which is the window between a build's cleanup and its end.
watchFile(VERSIONING, { interval: POLL_INTERVAL_MS }, (stats) => {
  if (stats.mtimeMs > 0) labelBundles();
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.kill(signal));
}

server.on("error", (error) => {
  console.error(`Could not start paperback-cli: ${error.message}`);
  process.exit(1);
});

server.on("exit", (code, signal) => {
  unwatchFile(VERSIONING);
  process.exit(code ?? (signal ? 1 : 0));
});

/**
 * Labels the build in place. Already-labeled names are kept, so the poll this write triggers
 * changes nothing and writes nothing.
 */
function labelBundles() {
  updateJson(VERSIONING, 2, (versioning) => {
    versioning.repository.name = withPrefix(versioning.repository.name);
    for (const source of versioning.sources) source.name = withSuffix(source.name);
  });

  for (const entry of readdirSync(BUNDLES, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    updateJson(join(BUNDLES, entry.name, "info.json"), 0, (info) => {
      info.name = withSuffix(info.name);
    });
  }
}

/**
 * Applies `edit` and writes the file back only if it changed, with the toolchain's indentation.
 * A file that is missing or mid-write is skipped; the build's final write polls again.
 */
function updateJson(path, indent, edit) {
  let original;
  let data;
  try {
    original = readFileSync(path, "utf8");
    data = JSON.parse(original);
  } catch {
    return;
  }

  edit(data);
  const updated = JSON.stringify(data, null, indent);
  if (updated !== original) writeFileSync(path, updated);
}

function withPrefix(name) {
  return name.startsWith(REPOSITORY_PREFIX) ? name : REPOSITORY_PREFIX + name;
}

function withSuffix(name) {
  return name.endsWith(SOURCE_SUFFIX) ? name : name + SOURCE_SUFFIX;
}
