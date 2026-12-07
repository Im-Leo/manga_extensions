/* SPDX-License-Identifier: GPL-3.0-or-later */

import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const toolchain = dirname(require.resolve("@paperback/toolchain/package.json"));

/** The `paperback-cli` entry script, run with `process.execPath` rather than through a shell. */
export const paperbackCli = join(
  toolchain,
  require("@paperback/toolchain/package.json").bin["paperback-cli"],
);
