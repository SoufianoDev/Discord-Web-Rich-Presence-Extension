import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = process.argv[2];

if (!["chromium", "firefox"].includes(target)) {
  throw new Error("Usage: node scripts/package.mjs <chromium|firefox>");
}

const output = join(root, "dist", target);
const manifestPath = target === "firefox"
  ? join(root, "manifests", "firefox.json")
  : join(root, "manifest.json");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const path of ["src", "popup"]) {
  await cp(join(root, path), join(output, path), { recursive: true });
}

const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(manifestPath, "utf8"));
await writeFile(join(output, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Packaged ${target} extension at dist/${target}`);
