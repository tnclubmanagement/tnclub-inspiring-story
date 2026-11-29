import { readdirSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = join(root, "assets", "less");
const outputDir = join(root, "assets", "css");

const sources = readdirSync(sourceDir)
  .filter((file) => extname(file) === ".less" && !file.startsWith("_"))
  .sort();

for (const source of sources) {
  const output = join(outputDir, `${basename(source, ".less")}.css`);
  execFileSync(join(root, "node_modules", ".bin", "lessc"), [
    join(sourceDir, source),
    output,
  ], { stdio: "inherit" });
}

console.log(`Compiled ${sources.length} Less file(s).`);
