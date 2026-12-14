import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { readSceneLibrary, searchSceneLibrary } from "../../src/main/cinemap/library";

test("the cloud library is available without a configured archive and deduplicates the original room IDs", () => {
  const root = mkdtempSync(join(tmpdir(), "studio-empty-library-"));
  try {
    const result = readSceneLibrary(null, root);
    expect(result.builtinError).toBeNull();
    expect(new Set(result.entries.map(row => row.id)).size).toBe(164);
    expect(result.entries).toHaveLength(164);
    const page = searchSceneLibrary(result, { library: "cloud", query: "教室", limit: 1 });
    expect(page.entries).toHaveLength(1);
    expect(page.entries[0]).toMatchObject({ id: "in_room_classroom", source: "builtin", sourceObjects: 32 });
    const glacier = searchSceneLibrary(result, { library: "cloud", query: "glacier_valley" }).entries[0];
    expect(glacier).toMatchObject({ importable: true, scope: "地形与已捕获布置" });
    expect(glacier?.limitations).toContain("12");
    expect(searchSceneLibrary(result, { library: "archive" }).entries).toEqual([]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
