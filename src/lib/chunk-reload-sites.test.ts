// Every React.lazy loader must go through lazyChunk (./chunk-reload.ts): a bare
// `lazy(() => import(...))` reads `.default` off the `undefined` that Vite's
// swallowed preload error resolves to, and throws into an ErrorBoundary.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const BARE = /\blazy\(\s*(?:async\s*)?\(\)\s*=>\s*import\(/g;

describe("lazy() call sites", () => {
  it("wrap every dynamic import in lazyChunk", () => {
    const offenders: string[] = [];
    for (const file of readdirSync(SRC, { recursive: true }) as string[]) {
      if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
      const text = readFileSync(join(SRC, file), "utf8");
      for (const m of text.matchAll(BARE)) {
        const line = text.slice(text.lastIndexOf("\n", m.index) + 1, text.indexOf("\n", m.index));
        // The DEV-only volunteer DevPanel never ships to readers.
        if (line.includes("import.meta.env.DEV")) continue;
        offenders.push(`${file}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
