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
    "a/../clip.mp4",
    "a/./clip.mp4",
    "/a.mp4",
    "a//clip.mp4",
    "a/.hidden/clip.mp4",
    "a\\clip.mp4",
    "a/clip.mp4/",
    "~/clip.mp4",
    "a.mov",
    'x".mp4',
    ".hidden.mp4",
  ])
    assert.throws(() => context.layout(page(path), 1, null, []), /filename/);
});
test("authors can keep movies in subfolders, and equal basenames stay distinct", () => {
  // Decks often store every animation as zt.mp4 in its own folder. Keying
  // clips by basename would play the wrong movie on the second slide.
  const clips = [{ name: "Sims/a/zt.mp4" }, { name: "Sims/b/zt.mp4" }];
  const first = context.layout(page("Sims/a/zt.mp4"), 1, null, clips);
  const second = context.layout(page("Sims/b/zt.mp4"), 2, null, clips);
  assert.equal(first.movies[0].id, 0);
  assert.equal(second.movies[0].id, 1);
  assert.equal(clips.length, 2);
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

// Exercise the actual embedded player without granting a browser fullscreen permissions.
function startPlayer(denied = false) {
  const events = {};
  const button = {
    classList: { add() {}, remove() {} },
    addEventListener(name, fn) {
      events[name] = fn;
    },
    blur() {},
  };
  const message = { hidden: true };
  const pages = [0, 1, 2].map(() => ({
    hidden: true,
    querySelectorAll: () => [],
  }));
  function change(element) {
    document.fullscreenElement = element;
    events.fullscreenchange?.();
  }
  const document = {
    fullscreenElement: null,
    documentElement: {
      async requestFullscreen() {
        if (denied) throw new Error("Permission denied");
        change(this);
      },
    },
    async exitFullscreen() {
      change(null);
    },
    querySelectorAll: () => pages,
    getElementById: (id) => (id === "fullscreen" ? button : message),
    addEventListener(name, fn) {
      events[name] = fn;
    },
  };
  const env = {
    document,
    HTMLVideoElement: class {},
    Element: class {},
    setTimeout: () => 1,
    clearTimeout() {},
  };
  vm.runInNewContext("(" + context.player.toString() + ")()", env);
  function press(key, options = {}) {
    let prevented = false;
    events.keydown({
      key,
      preventDefault() {
        prevented = true;
      },
      ...options,
    });
    return prevented;
  }
  return { press, document, button, message, events, change };
}

test("the button and F share whole-deck fullscreen and stay in sync after Esc", async () => {
  const { button, events, document, press, change } = startPlayer();
  assert.equal(button.textContent, "Full screen");
  await events.click();
  assert.equal(document.fullscreenElement, document.documentElement);
  assert.equal(button.textContent, "Exit full screen");
  change(null);
  assert.equal(button.textContent, "Full screen");
  press("f");
  assert.equal(document.fullscreenElement, document.documentElement);
  press("F");
  assert.equal(document.fullscreenElement, null);
  assert.equal(press(" ", { target: button }), false);
  assert.equal(document.title, "Slide 1 / 3");
});

test("a rejected fullscreen request leaves the presenter with a usable fallback", async () => {
  const { message, events } = startPlayer(true);
  await events.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(message.hidden, false);
  assert.match(message.textContent, /View.*Full Screen/);
});

test("presenter keys step through overlays and respect the deck boundaries", () => {
  const { press, document } = startPlayer();
  for (const key of ["ArrowRight", "ArrowDown", "PageDown", " "]) press(key);
  assert.equal(document.title, "Slide 3 / 3");
  press(" ", { shiftKey: true });
  assert.equal(document.title, "Slide 2 / 3");
  press("ArrowUp");
  assert.equal(document.title, "Slide 1 / 3");
  press("End");
  press("PageUp");
  assert.equal(document.title, "Slide 2 / 3");
  press("Home");
  press("ArrowLeft");
  assert.equal(document.title, "Slide 1 / 3");
});

// PDFKit returns opaque page objects. Only resolved local destinations are safe.
function link(action) {
  const p = page("ignored");
  const item = p.annotations.objectAtIndex();
  item.type = "Link";
  item.action = action;
  p.annotations.objectAtIndex = () => item;
  return context.layout(p, 1, null, [], {
    pageCount: "3",
    indexForPage: (v) => v,
  }).links;
}
test("internal PDF jumps retain their location relative to the crop box", () => {
  const [item] = link({ className: "PDFActionGoTo", destination: { page: 2 } });
  assert.equal(item.action, "page-3");
  assert.equal(item.left, 0.25);
  assert.equal(item.width, 0.5);
  assert.ok(Math.abs(item.top - 0.3) < 1e-6);
});
test("unresolved jumps, scripts, remote files and URLs never become browser controls", () => {
  for (const action of [
    null,
    { className: "PDFActionGoTo", destination: { page: 4 } },
    { className: "PDFActionRemoteGoTo" },
    { className: "PDFActionURL" },
    { className: "PDFActionJavaScript" },
    { className: "PDFActionNamed", name: "9" },
  ])
    assert.equal(link(action).length, 0);
});
test("only known PDFKit named actions are mapped to presentation operations", () => {
  for (const [i, action] of [
    "next",
    "previous",
    "first",
    "last",
    "back",
    "forward",
    "jump",
    "find",
  ].entries()) {
    assert.equal(
      link({ className: "PDFActionNamed", name: String(i + 1) })[0].action,
      action,
    );
  }
});

// Beamer overlays adjacent PDF links on a single drawn symbol. PDF link
// margins must not move the highlight or steal clicks from the other half.
function symbolRow(widths, margin = 1) {
  const pt = 72 / 72.27;
  let x = 22;
  const annotations = widths.map((width, i) => {
    const annotation = {
      type: "Link",
      action: { className: "PDFActionGoTo", destination: { page: i } },
      bounds: {
        origin: { x: 10 + (x - margin) * pt, y: 20 + (32 - margin) * pt },
        size: {
          width: (width + 2 * margin) * pt,
          height: (7.5 + 2 * margin) * pt,
        },
      },
    };
    x += width;
    return annotation;
  });
  const p = page("ignored");
  p.annotations = {
    count: annotations.length,
    objectAtIndex: (i) => annotations[i],
  };
  return context.layout(p, 1, null, [], {
    pageCount: 10,
    indexForPage: (i) => i,
  }).links;
}
test("shared icons show a centered highlight while keeping both destinations", () => {
  for (const widths of [
    [5, 5, 5, 5],
    [9, 11],
    [5, 5, 3.5, 6.5],
  ]) {
    for (const margin of [0, 1, 1.5]) {
      const row = symbolRow(widths, margin);
      for (let i = 1; i < row.length; i++)
        assert.ok(
          Math.abs(row[i - 1].left + row[i - 1].width - row[i].left) < 0.00001,
          "adjacent links overlap",
        );
      const j = widths[2] === 5 ? 1 : 0;
      const a = row[j],
        b = row[j + 1];
      assert.notEqual(a.action, b.action);
      assert.equal(a.side, "start");
      assert.equal(b.side, "end");
      const center = (x) => x.left + x.width * x.center;
      assert.ok(Math.abs(center(a) - center(b)) < 0.00001);
      const expected = widths[2] === 3.5 ? 5.5 : 10;
      assert.ok(
        Math.abs(center(a) * 200 - ((22 + expected) * 72) / 72.27) < 0.001,
      );
    }
  }
});
test("ordinary theme links retain their original geometry", () => {
  const row = symbolRow([12, 15, 10]);
  assert.equal(row[0].center, undefined);
  assert.ok(Math.abs(row[0].width * 200 - (14 * 72) / 72.27) < 0.001);
});
