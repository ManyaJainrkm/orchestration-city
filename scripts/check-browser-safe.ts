/**
 * Fails if a package that must also run in a browser imports a Node API (DECISIONS.md D11).
 * Bundles each entry for the browser platform; esbuild cannot resolve Node built-ins there.
 */
import { build } from "esbuild";

const BROWSER_SAFE = [
  "packages/schema/src/index.ts",
  "packages/analyzer/src/index.ts",
  "packages/compiler/src/index.ts",
  "packages/player/src/index.ts",
  "packages/pipeline/src/browser.ts",
];

let failed = false;
for (const entry of BROWSER_SAFE) {
  try {
    await build({
      entryPoints: [entry],
      bundle: true,
      platform: "browser",
      format: "esm",
      write: false,
      logLevel: "silent",
    });
    console.log(`browser-safe: ${entry}`);
  } catch (err) {
    failed = true;
    const messages = (err as { errors?: { text: string }[] }).errors?.map((e) => e.text) ?? [
      String(err),
    ];
    console.error(`NOT browser-safe: ${entry}\n  ${messages.join("\n  ")}`);
  }
}
process.exit(failed ? 1 : 0);
