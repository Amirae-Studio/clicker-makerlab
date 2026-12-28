import assert from "node:assert/strict";
import test from "node:test";
import "tsx";

const { DEFAULT_CLICKER } = await import("../lib/defaultClicker.ts");

test("the studio opens with the Love clicker as an ordinary, editable project", () => {
  const { name, design, art } = DEFAULT_CLICKER;
  assert.equal(name, "my-clicker");
  assert.equal(design.starter, null);
  assert.equal(design.colors.shell, "#af172b");
  assert.equal(design.shell.texture, "fluted");
  assert.ok(design.charm.on);
  assert.ok(art.src.startsWith("data:image/"));
  assert.ok(art.layers.length > 1);
});
