import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve, dirname, relative, sep } from "node:path";
test("features depend on sibling features only through shared ports", () => {
  const root = resolve(__dirname, "../../src/features");
  const violations: string[] = [];
  for (const feature of readdirSync(root, { withFileTypes: true }).filter((d) =>
    d.isDirectory(),
  ))
    for (const file of readdirSync(resolve(root, feature.name), {
      recursive: true,
    })
      .map(String)
      .filter((p) => p.endsWith(".ts"))) {
      const source = readFileSync(resolve(root, feature.name, file), "utf8");
      for (const match of source.matchAll(
        /(?:from\s+|import\s*\(\s*)["'](\.[^"']+)["']/g,
      )) {
        const target = relative(
          root,
          resolve(dirname(resolve(root, feature.name, file)), match[1]),
        );
        if (
          !target.startsWith(".." + sep) &&
          target.split(sep)[0] !== feature.name
        )
          violations.push(feature.name + "/" + file + " -> " + match[1]);
      }
    }
  assert.deepEqual(violations, []);
});
