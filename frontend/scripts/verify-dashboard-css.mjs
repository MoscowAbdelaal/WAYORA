import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(directory, entry.name))
      : [join(directory, entry.name)],
  );
}
const stylesheets = files(".next/static").filter((file) =>
  file.endsWith(".css"),
);
assert(
  stylesheets.length,
  "Build the frontend before verifying production CSS.",
);
const css = stylesheets.map((file) => readFileSync(file, "utf8")).join("\n");
const utilities = [
  ".grid",
  ".flex",
  ".p-6",
  ".bg-blue-600",
  ".bg-zinc-50",
  ".fixed",
  ".z-50",
  ".overflow-x-auto",
  ".sm\\:grid-cols-2",
  ".lg\\:flex-col",
  ".dark\\:bg-zinc-950",
];
for (const selector of utilities)
  assert(
    css.includes(selector + "{") || css.includes(selector + " {"),
    `Missing compiled utility ${selector}`,
  );
assert(css.includes("grid-template-columns"), "Missing grid declarations.");
assert(css.includes("@media"), "Missing responsive/color-scheme rules.");
assert(
  !css.includes("@tailwind utilities"),
  "Unexpanded Tailwind directive remains.",
);
console.log(
  JSON.stringify(
    {
      status: "PASS",
      files: stylesheets,
      bytes: Buffer.byteLength(css),
      verifiedUtilities: utilities,
    },
    null,
    2,
  ),
);
