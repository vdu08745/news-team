import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

type Tree = { [key: string]: string | Tree };

const load = (locale: string): Tree =>
  JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), "utf8"));

function leaves(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value]] : leaves(value, `${prefix}${key}.`)
  );
}

/** ICU argument names like {count} or {count, plural, ...}. */
const argumentNames = (s: string) =>
  [...new Set([...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort();

test("vi.json has exactly the keys of en.json, with non-empty text and the same ICU arguments", () => {
  const en = new Map(leaves(load("en")));
  const vi = new Map(leaves(load("vi")));
  assert.ok(en.size > 100);
  assert.deepEqual([...vi.keys()].sort(), [...en.keys()].sort());
  for (const [key, enText] of en) {
    const viText = vi.get(key) ?? "";
    assert.ok(viText.trim().length > 0, `${key}: empty Vietnamese text`);
    assert.deepEqual(argumentNames(viText), argumentNames(enText), `${key}: arguments differ`);
  }
});

test("messages avoid characters that ICU would treat as syntax", () => {
  for (const locale of ["en", "vi"]) {
    for (const [key, text] of leaves(load(locale))) {
      // A quote before a brace starts an ICU escape; angle brackets are parsed as rich-text tags.
      assert.ok(!/'[{}#]/.test(text), `${locale}:${key} contains a quoted ICU character`);
      assert.ok(!/[<>]/.test(text), `${locale}:${key} contains < or >`);
    }
  }
});
