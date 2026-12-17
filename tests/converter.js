const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const context = {
  ObjC: { import() {}, unwrap: (s) => s },
  $: { NSFileManager: {} },
};
vm.runInNewContext(
  fs.readFileSync("beamer-web.js", "utf8") +
    "\n globalThis.escape = escapeHTML;",
  context,
);

function page(name, x = 60) {
  // JXA returns some NSInteger values as strings, including a zero rotation.
  return {
    rotation: "0",
    boundsForBox: () => ({
      origin: { x: 10, y: 20 },
      size: { width: 200, height: 100 },
    }),
    annotations: {
      count: "1",
      objectAtIndex: () => ({
        type: "Movie",
        userName: name,
        bounds: { origin: { x, y: 30 }, size: { width: 100, height: 60 } },
      }),
    },
  };
}

test("crop origin and vertical coordinate conversion keep the movie over its poster", () => {
  const clips = [{ name: "wave.mp4" }];
  const m = context.layout(page("wave.mp4"), 1, null, clips).movies[0];
  assert.equal(m.left, 0.25);
  assert.ok(Math.abs(m.top - 0.3) < 0.0001);
  assert.equal(m.width, 0.5);
  assert.equal(m.height, 0.6);
  assert.equal(m.id, 0);
  assert.equal(clips.length, 1);
});
test("untrusted annotations cannot choose arbitrary files or inject markup", () => {
  for (const path of [
    "../clip.mp4",
    "/a.mp4",
    "a/clip.mp4",
    "a.mov",
    'x".mp4',
    ".hidden.mp4",
  ])
    assert.throws(() => context.layout(page(path), 1, null, []), /filename/);
});
test("malformed annotations cannot spill into a neighboring slide", () => {
  assert.throws(
    () =>
      context.layout(page("wave.mp4", 170), 1, null, [{ name: "wave.mp4" }]),
    /outside/,
  );
});
test("PDF text cannot terminate alt attributes or insert HTML", () => {
  assert.equal(context.escape('"><script>&'), "&quot;&gt;&lt;script&gt;&amp;");
});
