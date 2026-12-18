// macOS JavaScript for Automation. Only Foundation, PDFKit, Core Graphics and
// media APIs are used.
// Run with /usr/bin/osascript -l JavaScript beamer-web.js talk.pdf
ObjC.import("AppKit");
ObjC.import("PDFKit");
ObjC.import("AVFoundation");
ObjC.import("CoreMedia");
ObjC.import("CoreVideo");
ObjC.import("CoreGraphics");

const fm = $.NSFileManager.defaultManager;
const str = ObjC.unwrap;
const signature = "<!doctype html>\n<!-- Beamer Web v1 -->\n";
const utf8 = (s) => $(s).dataUsingEncoding($.NSUTF8StringEncoding);
const fail = (message) => {
  throw new Error(message);
};
const escapeHTML = (s) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function regular(path) {
  return (
    fm.fileExistsAtPath(path) &&
    str(fm.attributesOfItemAtPathError(path, null).fileType) ===
      "NSFileTypeRegular"
  );
}

// A movie label is a path relative to the PDF. Every component starts with a
// letter or digit, so labels cannot express "..", hidden folders, absolute
// paths or a home directory.
const clipLabel =
  /^(?:[a-zA-Z0-9][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9][a-zA-Z0-9_.-]*\.mp4$/i;

// Walk the label one component at a time without following symbolic links,
// so a label reaches only files stored inside the talk's folder.
function localClip(folder, name) {
  const parts = name.split("/");
  let url = folder;
  parts.forEach((part, i) => {
    url = url.URLByAppendingPathComponent(part);
    const path = str(url.path);
    const last = i === parts.length - 1;
    if (
      !fm.fileExistsAtPath(path) ||
      str(fm.attributesOfItemAtPathError(path, null).fileType) !==
        (last ? "NSFileTypeRegular" : "NSFileTypeDirectory")
    )
      fail("Expected a local MP4 at " + name + " relative to the PDF");
  });
  return str(url.path);
}

function checkClip(path, name) {
  if (!regular(path)) fail("Expected a local MP4 at " + name);
  const asset = $.NSClassFromString("AVURLAsset").alloc.initWithURLOptions(
    $.NSURL.fileURLWithPath(path),
    $({}),
  );
  if (!asset.isPlayable) fail("macOS cannot play " + name);
  let video = false;
  for (let i = 0; i < asset.tracks.count; i++) {
    const track = asset.tracks.objectAtIndex(i);
    const kind = str(track.mediaType);
    if (kind !== "vide" && kind !== "soun") continue;
    if (kind === "vide") video = true;
    for (let j = 0; j < track.formatDescriptions.count; j++) {
      const type = $.CMFormatDescriptionGetMediaSubType(
        track.formatDescriptions.objectAtIndex(j),
      );
      if (kind === "vide" && type !== 0x61766331 && type !== 0x61766333)
        fail("Export H.264 video for " + name);
      if (kind === "soun" && type !== 0x61616320)
        fail("Export AAC audio or omit the audio track for " + name);
    }
  }
  if (!video) fail("No video track in " + name);
}

// animate.sty draws frame i of animation N as a hidden push button named
// "N.i" over one rectangle, with a controller button named "anmN".
function findAnimations(widgets) {
  const found = [];
  for (const control of widgets) {
    const match = /^anm(\d+)$/.exec(control.name || "");
    if (!match || !/^animation by animate\b/.test(control.contents || ""))
      continue;
    const id = match[1];
    const frames = [];
    for (const w of widgets) {
      const frame = /^(\d+)\.(\d+)$/.exec(w.name || "");
      if (frame && frame[1] === id) frames[Number(frame[2])] = w;
    }
    for (let i = 0; i < Math.max(frames.length, 1); i++) {
      const f = frames[i];
      if (
        !f ||
        ["left", "top", "width", "height"].some(
          (k) => Math.abs(f[k] - control[k]) > 1e-4,
        )
      )
        fail("Cannot read the frames of animation " + id + ". Recompile it.");
    }
    if (frames.length > 20000) fail("Animation " + id + " has too many frames");
    const { left, top, width, height } = control;
    found.push({ id, frames, left, top, width, height });
  }
  return found;
}

// Read playback settings from animate's page-open script as plain data. Only
// literal numbers and fixed statement shapes are recognized. Never run it.
function animationTiming(script, id, count) {
  const a = "a" + id + "_";
  const start = "(?:^|[;{}\\s])";
  const fps = new RegExp(start + a + "fps=(\\d+(?:\\.\\d+)?);").exec(script);
  const perFrame = new RegExp(
    start + a + "nFpsAt=new Array\\(([\\d.,]+)\\);",
  ).exec(script);
  let rates = Array(count).fill(fps ? Number(fps[1]) : NaN);
  if (perFrame) {
    const list = perFrame[1].split(",").map(Number);
    if (list.length === count) rates = list;
  }
  if (!rates.every((r) => Number.isFinite(r) && r >= 0.01 && r <= 120))
    fail("Cannot read the frame rate of animation " + id);
  const loop = script.includes(
    a +
      "gotoNext=function(){if(" +
      a +
      "seekFrame(" +
      a +
      "idx+1)<0){if(" +
      a +
      "playing){" +
      a +
      "seekFrame(0);",
  );
  const autoplay = new RegExp(
    "\\}if\\(" + a + "playsRight\\)\\{" + a + "playFwd\\(\\);?\\}",
  ).test(script);
  return { durations: rates.map((r) => 1 / r), loop, autoplay };
}

const cfString = (ref) => str(ObjC.castRefToObject(ref));

// PDFKit hides widget actions, so read the controller's script through Core
// Graphics. Accept only a JavaScript string or stream under /AA /PO or /PV.
function animationScript(page, id) {
  const annots = Ref();
  const dict = $.CGPDFPageGetDictionary(page.pageRef);
  if (!$.CGPDFDictionaryGetArray(dict, "Annots", annots)) return "";
  for (let i = 0; i < $.CGPDFArrayGetCount(annots[0]); i++) {
    const entry = Ref(),
      title = Ref(),
      actions = Ref();
    if (
      !$.CGPDFArrayGetDictionary(annots[0], i, entry) ||
      !$.CGPDFDictionaryGetString(entry[0], "T", title) ||
      cfString($.CGPDFStringCopyTextString(title[0])) !== "anm" + id ||
      !$.CGPDFDictionaryGetDictionary(entry[0], "AA", actions)
    )
      continue;
    for (const key of ["PO", "PV"]) {
      const action = Ref(),
        stream = Ref(),
        text = Ref(),
        format = Ref();
      if (!$.CGPDFDictionaryGetDictionary(actions[0], key, action)) continue;
      if ($.CGPDFDictionaryGetStream(action[0], "JS", stream)) {
        const data = ObjC.castRefToObject(
          $.CGPDFStreamCopyData(stream[0], format),
        );
        // Latin-1 decodes any bytes; only ASCII patterns are matched.
        if (data && !data.isNil())
          return str($.NSString.alloc.initWithDataEncoding(data, 5)) || "";
      }
      if ($.CGPDFDictionaryGetString(action[0], "JS", text))
        return cfString($.CGPDFStringCopyTextString(text[0])) || "";
    }
  }
  return "";
}

// A SHA-256 digest of rendered frames identifies an animation that Beamer
// repeats on overlay pages. H.264 output differs between identical runs.
function digest() {
  if (!$.CC_SHA256_Init) {
    ObjC.bindFunction("CC_SHA256_Init", ["int", ["void *"]]);
    ObjC.bindFunction("CC_SHA256_Update", [
      "int",
      ["void *", "void *", "unsigned int"],
    ]);
    ObjC.bindFunction("CC_SHA256_Final", ["int", ["void *", "void *"]]);
  }
  // Hold the object, not only its bytes: a bare pointer outlives the
  // NSMutableData once JavaScript collects it, and SHA-256 then writes
  // into freed memory. A long animation reliably crashed this way.
  const state = $.NSMutableData.dataWithLength(256);
  $.CC_SHA256_Init(state.mutableBytes);
  return {
    add: (bytes, length) =>
      $.CC_SHA256_Update(state.mutableBytes, bytes, length),
    text(s) {
      const data = utf8(s);
      this.add(data.bytes, Number(data.length));
    },
    done() {
      const out = $.NSMutableData.dataWithLength(32);
      $.CC_SHA256_Final(out.mutableBytes, state.mutableBytes);
      return str(out.base64EncodedStringWithOptions(0));
    },
  };
}

function waitFor(ready, what) {
  const deadline = Date.now() + 60000;
  while (!ready()) {
    if (Date.now() > deadline) fail("Timed out while " + what);
    $.NSRunLoop.currentRunLoop.runUntilDate(
      $.NSDate.dateWithTimeIntervalSinceNow(0.01),
    );
  }
}

// Render each frame over the slide background at the slide's PNG scale and
// encode the frames as H.264 in a private temporary MP4.
function encodeAnimation(page, n, w, anim, timing) {
  const pixels = (pt) =>
    Math.min(4096, Math.max(2, 2 * Math.round((pt * 1920) / w / 2)));
  const rect = anim.frames[0].annotation.bounds;
  const W = pixels(rect.size.width),
    H = pixels(rect.size.height);
  const path =
    str($.NSTemporaryDirectory()).replace(/\/?$/, "/") +
    "beamer-web-" +
    str($.NSUUID.UUID.UUIDString) +
    ".mp4";
  const failed = () => fail("Could not encode the animation on page " + n);
  const writer = $.NSClassFromString(
    "AVAssetWriter",
  ).assetWriterWithURLFileTypeError(
    $.NSURL.fileURLWithPath(path),
    "public.mpeg-4",
    null,
  );
  if (!writer || writer.isNil()) failed();
  const input = $.NSClassFromString(
    "AVAssetWriterInput",
  ).assetWriterInputWithMediaTypeOutputSettings(
    "vide",
    $({
      AVVideoCodecKey: "avc1",
      AVVideoWidthKey: W,
      AVVideoHeightKey: H,
      AVVideoCompressionPropertiesKey: {
        AverageBitRate: Math.min(20e6, Math.max(2e6, W * H * 4)),
      },
    }),
  );
  const adaptor = $.NSClassFromString(
    "AVAssetWriterInputPixelBufferAdaptor",
  ).assetWriterInputPixelBufferAdaptorWithAssetWriterInputSourcePixelBufferAttributes(
    input,
    $({ PixelFormatType: 0x42475241, Width: W, Height: H }), // 32BGRA
  );
  writer.addInput(input);
  if (!writer.startWriting) failed();
  writer.startSessionAtSourceTime($.CMTimeMake(0, 600));
  const space = $.CGColorSpaceCreateWithName($.kCGColorSpaceSRGB);
  const info = 2 | (2 << 12); // premultiplied first alpha, 32-bit little endian
  /** @type {any} PNG data of the first frame */
  let poster;
  let time = 0;
  const hash = digest();
  hash.text(JSON.stringify([W, H, timing]));
  page.displaysAnnotations = false;
  try {
    anim.frames.forEach(({ annotation }, i) => {
      waitFor(() => input.readyForMoreMediaData, "encoding an animation");
      // Create functions return owned objects. Release each frame's buffer and
      // context, or a long animation holds every frame in memory.
      const buffer = Ref();
      if (
        $.CVPixelBufferPoolCreatePixelBuffer(
          null,
          adaptor.pixelBufferPool,
          buffer,
        )
      )
        failed();
      $.CVPixelBufferLockBaseAddress(buffer[0], 0);
      const ctx = $.CGBitmapContextCreate(
        $.CVPixelBufferGetBaseAddress(buffer[0]),
        W,
        H,
        8,
        $.CVPixelBufferGetBytesPerRow(buffer[0]),
        space,
        info,
      );
      try {
        $.CGContextSetRGBFillColor(ctx, 1, 1, 1, 1);
        $.CGContextFillRect(ctx, $.CGRectMake(0, 0, W, H));
        $.CGContextScaleCTM(ctx, W / rect.size.width, H / rect.size.height);
        $.CGContextTranslateCTM(ctx, -rect.origin.x, -rect.origin.y);
        page.drawWithBoxToContext(1, ctx);
        // Draw hidden frames directly. Toggling shouldDisplay makes PDFKit
        // keep per-widget state, about 2 MB a frame in a real 2,250-frame deck.
        annotation.drawWithBoxInContext(1, ctx);
        hash.add(
          $.CVPixelBufferGetBaseAddress(buffer[0]),
          H * Number($.CVPixelBufferGetBytesPerRow(buffer[0])),
        );
        if (i === 0) {
          const image = $.CGBitmapContextCreateImage(ctx);
          poster = $.NSBitmapImageRep.alloc
            .initWithCGImage(image)
            .representationUsingTypeProperties(4, $({}));
          poster.retain;
          $.CGImageRelease(image);
        }
      } finally {
        $.CGContextRelease(ctx);
        $.CVPixelBufferUnlockBaseAddress(buffer[0], 0);
      }
      const at = $.CMTimeMake(Math.round(time * 600), 600);
      const appended = adaptor.appendPixelBufferWithPresentationTime(
        buffer[0],
        at,
      );
      $.CVPixelBufferRelease(buffer[0]);
      if (!appended) failed();
      time += timing.durations[i];
    });
    input.markAsFinished;
    writer.endSessionAtSourceTime($.CMTimeMake(Math.round(time * 600), 600));
    writer.finishWritingWithCompletionHandler(() => {});
    waitFor(() => Number(writer.status) !== 1, "saving an animation");
    if (Number(writer.status) !== 2) failed(); // AVAssetWriterStatusCompleted
  } catch (error) {
    writer.cancelWriting;
    fm.removeItemAtPathError(path, null);
    throw error;
  } finally {
    page.displaysAnnotations = true;
  }
  return { path, poster, key: hash.done() };
}

// Only native PDFKit operations with a known local meaning may create buttons.
// PDFActionNamedName constants 1 through 8 are defined in PDFActionNamed.h.
function linkTarget(action, doc) {
  if (!action) return;
  const kind = str(action.className);
  if (kind === "PDFActionNamed") {
    const names = [
      "next",
      "previous",
      "first",
      "last",
      "back",
      "forward",
      "jump",
      "find",
    ];
    const index = Number(action.name) - 1;
    if (Number.isInteger(index)) return names[index];
  }
  if (
    kind === "PDFActionGoTo" &&
    action.destination &&
    action.destination.page != null
  ) {
    const index = Number(doc.indexForPage(action.destination.page));
    if (Number.isInteger(index) && index >= 0 && index < Number(doc.pageCount))
      return "page-" + (index + 1);
  }
}

// beamerbasenavigationsymbols.tex draws 20pt groups over consecutive
// 7.5pt-high link boxes. Entries are [click width, glyph center] in TeX pt.
// Repeated centers mean two different actions share one printed glyph.
const symbols = [
  [
    [6, 3],
    [8, 10],
    [6, 17],
  ], // slide
  [
    [5, 3],
    [5, 10],
    [5, 10],
    [5, 17],
  ], // frame, subsection or section
  [
    [9, 10],
    [11, 10],
  ], // document
  [
    [5, 5.5],
    [5, 5.5],
    [3.5, 14],
    [6.5, 14],
  ], // document and appendix
  [
    [7, 3.5],
    [6, 10],
    [7, 16.5],
  ], // history and search
];

function alignSymbols(links, w, h) {
  const pt = 72 / 72.27; // PDF coordinates are in big points
  const dx = pt / w,
    dy = pt / h;
  for (let i = 0; i < links.length; i++) {
    const first = links[i];
    // pdfTeX expands every edge by the configured link margin. Infer it
    // from the height, then require the entire group to match in both axes.
    const margin = (first.height / dy - 7.5) / 2;
    if (margin < -0.01 || margin > 3) continue;
    for (const group of symbols) {
      let offset = 0;
      const matches = group.every(([width], j) => {
        const link = links[i + j];
        if (
          !link ||
          Math.abs((link.top - first.top) / dy) > 0.01 ||
          Math.abs((link.height - first.height) / dy) > 0.01 ||
          Math.abs((link.left - first.left) / dx - offset) > 0.01 ||
          Math.abs(link.width / dx - width - 2 * margin) > 0.01
        )
          return false;
        offset += width;
        return true;
      });
      if (!matches) continue;
      const left = first.left + margin * dx;
      const top = first.top + margin * dy;
      offset = 0;
      group.forEach(([width, center], j) => {
        const link = links[i + j];
        link.left = left + offset * dx;
        link.width = width * dx;
        link.top = top;
        link.height = 7.5 * dy;
        link.center = (center - offset) / width;
        if (group[j + 1] && group[j + 1][1] === center) link.side = "start";
        if (group[j - 1] && group[j - 1][1] === center) link.side = "end";
        offset += width;
      });
      i += group.length - 1;
      break;
    }
  }
}

// With a problems list, record each movie or animation that cannot be used
// and keep checking the deck, so authors can fix every problem in one pass.
function layout(page, n, folder, clips, doc, problems) {
  const check = (task) => {
    try {
      task();
    } catch (error) {
      if (!problems) throw error;
      const text = String(error.message);
      const message = / page \d/.test(text) ? text : text + " (page " + n + ")";
      if (!problems.includes(message)) problems.push(message);
    }
  };
  const box = page.boundsForBox(1); // PDF crop box, in points from the lower left
  const w = box.size.width,
    h = box.size.height;
  if (
    Number(page.rotation) !== 0 ||
    !(w > 0 && h > 0 && w / h >= 0.25 && w / h <= 5)
  )
    fail("Invalid or rotated page " + n);
  const movies = [],
    links = [],
    widgets = [];
  const annotations = page.annotations;
  for (let j = 0; j < annotations.count; j++) {
    const a = annotations.objectAtIndex(j);
    const kind = str(a.type);
    if (kind !== "Movie" && kind !== "Link" && kind !== "Widget") continue;
    const r = a.bounds;
    const left = (r.origin.x - box.origin.x) / w;
    const width = r.size.width / w,
      height = r.size.height / h;
    const top = 1 - (r.origin.y - box.origin.y) / h - height;
    const position = { left, top, width, height };
    if (kind === "Widget") {
      widgets.push({
        name: str(a.fieldName),
        contents: str(a.contents),
        annotation: a,
        ...position,
      });
      continue;
    }
    if (kind === "Link") {
      const action = linkTarget(a.action, doc);
      if (
        action &&
        width > 0 &&
        height > 0 &&
        left < 1 &&
        top < 1 &&
        left + width > 0 &&
        top + height > 0 &&
        [left, top, width, height].every(Number.isFinite)
      )
        links.push({ action, ...position, center: undefined, side: undefined });
      continue;
    }
    check(() => {
      if (
        !(
          left >= -0.001 &&
          top >= -0.001 &&
          width > 0 &&
          height > 0 &&
          left + width <= 1.001 &&
          top + height <= 1.001
        )
      )
        fail("Movie extends outside page " + n);

      // PDFKit exposes the Beamer label (/T). Resolve it only within the PDF's
      // folder and never follow the movie's own file specification.
      const name = str(a.userName);
      if (typeof name !== "string" || !clipLabel.test(name))
        fail(
          "Use an MP4 filename or a relative path such as movies/wave.mp4 as the movie label on page " +
            n,
        );
      let id = clips.findIndex((clip) => clip.name === name);
      if (id < 0) {
        const path = localClip(folder, name);
        checkClip(path, name);
        id = clips.push({ name, path }) - 1;
      }
      movies.push({ id, name, ...position });
    });
  }
  check(() => {
    for (const anim of findAnimations(widgets))
      check(() => {
        const { left, top, width, height } = anim;
        if (
          !(left >= -0.001 && top >= -0.001 && left + width <= 1.001) ||
          !(top + height <= 1.001 && width > 0 && height > 0)
        )
          fail("Animation extends outside page " + n);
        const timing = animationTiming(
          animationScript(page, anim.id),
          anim.id,
          anim.frames.length,
        );
        // After a problem, keep checking but skip the slow encoding.
        if (problems && problems.length) return;
        const { path, poster, key } = encodeAnimation(page, n, w, anim, timing);
        const name = "Animation on page " + n;
        // Beamer repeats an animation on each overlay page. Embed it once.
        let id = clips.findIndex((clip) => clip.key === key);
        if (id < 0) {
          id = clips.push({ name, path, key, temporary: true }) - 1;
          checkClip(path, name);
        } else fm.removeItemAtPathError(path, null);
        const { loop, autoplay } = timing;
        movies.push({
          id,
          name,
          left,
          top,
          width,
          height,
          poster,
          loop,
          autoplay,
        });
      });
  });
  alignSymbols(links, w, h);
  return { page, w, h, movies, links };
}

function positionCSS(rect) {
  return ["left", "top", "width", "height"]
    .map((k) => k + ":" + 100 * rect[k] + "%")
    .join(";");
}

function linkLabel(action) {
  if (action.startsWith("page-")) return "Go to page " + action.slice(5);
  return {
    next: "Next page",
    previous: "Previous page",
    first: "First page",
    last: "Last page",
    back: "Go back",
    forward: "Go forward",
    jump: "Go to page",
    find: "Find text",
  }[action];
}

const header =
  signature +
  `<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'">
<title>Beamer presentation</title>
<style>
body{margin:0;background:#000;color:white;display:grid;height:100vh;place-items:center;overflow:hidden;font:18px system-ui}
section{position:relative;overflow:hidden;background:white}
img{width:100%;height:100%;display:block}
.vector{position:absolute;inset:auto auto 0 0;background:white;pointer-events:none}
.jump{position:absolute;appearance:none;padding:0;border:0;background:transparent;cursor:pointer;border-radius:3px}
.jump:is(:hover,:focus-visible){outline:none;z-index:1}
.jump:is(:hover,:focus-visible)::after{content:"";position:absolute;inset:0;pointer-events:none;background:#00958e20;box-shadow:inset 0 0 0 1.5px #00746c;border-radius:3px}
.symbol:is(:hover,:focus-visible)::after{inset:53.333% auto auto var(--center);height:94%;aspect-ratio:1;transform:translate(-50%,-50%);box-shadow:inset 0 0 0 1px #00746c}
.symbol[data-side=start]::after{border-left:1.5px solid #00746c;box-sizing:border-box}
.symbol[data-side=end]::after{border-right:1.5px solid #00746c;box-sizing:border-box}
.jump:focus-visible::after{outline:2px solid #00746c;outline-offset:1px}
@media(forced-colors:active){.jump:is(:hover,:focus-visible)::after{outline:2px solid Highlight}}
dialog{border:none;border-radius:12px;color:#10283b;padding:24px;width:min(340px,80vw);box-shadow:0 8px 36px #0004}
dialog::backdrop{background:#09192e66}
dialog label{font-weight:600}
dialog input{display:block;box-sizing:border-box;width:100%;margin:16px 0;padding:9px;font:inherit;border:1px solid #64808a;border-radius:6px}
dialog button{font:inherit;color:#fff;background:#00746c;border:none;border-radius:6px;padding:8px 16px;cursor:pointer}
dialog button[type=button]{background:#ecf2f5;color:#10283b}
dialog footer{display:flex;justify-content:flex-end;gap:10px}
video{position:absolute;background:black;object-fit:contain}
video:focus-visible{outline:3px solid #0af;outline-offset:-3px}
#fullscreen{position:fixed;top:14px;right:14px;z-index:2;display:flex;align-items:center;gap:9px;padding:10px 14px;border:1px solid #ffffff45;border-radius:9px;background:#10283bf2;color:#fff;box-shadow:0 2px 9px #0002;font:600 14px system-ui;cursor:pointer;transition:opacity .18s}
#fullscreen::before{content:"";width:15px;height:12px;border:2px solid;border-radius:2px;mask:linear-gradient(90deg,#000 30%,transparent 30% 70%,#000 70%) intersect,linear-gradient(#000 36%,transparent 36% 64%,#000 64%)}
#fullscreen:hover{background:#00746c}
#fullscreen:focus-visible{outline:3px solid #0af;outline-offset:3px}
#fullscreen.idle:not(:focus-visible){opacity:0;pointer-events:none}
@media(prefers-reduced-motion:reduce){#fullscreen{transition:none}}
#message{position:fixed;z-index:3;bottom:1rem;left:50%;transform:translateX(-50%);padding:.5rem 1rem;background:#101e2f;border-radius:.5rem}
</style>
<body><noscript>Enable JavaScript to present these slides.</noscript>
<button id="fullscreen" type="button" aria-keyshortcuts="F" title="Toggle presentation full screen (F)">Full screen</button>
<dialog id="locator" aria-labelledby="locator-label">
<form><label id="locator-label" for="query"></label>
<input id="query" required autocomplete="off" autofocus>
<footer><button type="button">Cancel</button><button type="submit">Go</button></footer></form>
</dialog>
<div id="message" role="alert" hidden></div>\n`;

function player() {
  "use strict";
  const pages = Array.from(document.querySelectorAll("section"));
  const message = document.getElementById("message");
  const urls = new Map();
  let current = -1;
  const videos = () => pages[current].querySelectorAll("video");
  function warn(text) {
    message.textContent = text;
    message.hidden = false;
  }
  const fullscreen = document.getElementById("fullscreen");
  let hideTimer;
  function revealControl() {
    fullscreen.classList.remove("idle");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => fullscreen.classList.add("idle"), 3000);
  }
  function syncFullscreen() {
    fullscreen.textContent = document.fullscreenElement
      ? "Exit full screen"
      : "Full screen";
    revealControl();
  }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      warn(
        "Use the browser’s View menu to Enter Full Screen or press Esc to exit.",
      );
    }
  }
  fullscreen.addEventListener("click", () => {
    // Leave Space available for slide navigation after activating the button.
    fullscreen.blur();
    return toggleFullscreen();
  });
  document.addEventListener("fullscreenchange", syncFullscreen);
  document.addEventListener("pointermove", revealControl);
  document.addEventListener("pointerdown", revealControl);
  syncFullscreen();
  function mediaURL(id) {
    if (!urls.has(id)) {
      const el = document.getElementById("clip" + id);
      const data = el.textContent,
        parts = [];
      for (let i = 0; i < data.length; i += 262144) {
        const raw = atob(data.slice(i, i + 262144));
        const bytes = new Uint8Array(raw.length);
        for (let j = 0; j < bytes.length; j++) bytes[j] = raw.charCodeAt(j);
        parts.push(bytes);
      }
      urls.set(id, URL.createObjectURL(new Blob(parts, { type: "video/mp4" })));
      el.remove();
    }
    return urls.get(id);
  }
  async function setPoster(v) {
    const image = v.parentElement.querySelector("img");
    await image.decode();
    const scale = (key) => parseFloat(v.style[key]) / 100;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(scale("width") * image.naturalWidth);
    canvas.height = Math.round(scale("height") * image.naturalHeight);
    canvas
      .getContext("2d")
      .drawImage(
        image,
        -scale("left") * image.naturalWidth,
        -scale("top") * image.naturalHeight,
      );
    v.poster = canvas.toDataURL();
  }
  // Safari can decode a PDF as an image. Keep the PNG visible until
  // decoding succeeds, and always use the PNG for video poster crops.
  async function tryVector(image) {
    const vector = new Image();
    vector.alt = "";
    vector.className = "vector";
    vector.src = image.dataset.pdf;
    delete image.dataset.pdf;
    try {
      await vector.decode();
      if (!vector.naturalWidth || !vector.naturalHeight) return;
      // WebKit pads PDF images to whole points on the top and right.
      // Scale that padding outside the clipped slide, keeping the origin fixed.
      const { pdfWidth, pdfHeight } = image.dataset;
      const w = Number(pdfWidth),
        h = Number(pdfHeight);
      if (
        vector.naturalWidth === Math.ceil(w) &&
        vector.naturalHeight === Math.ceil(h)
      ) {
        vector.style.width = (100 * vector.naturalWidth) / w + "%";
        vector.style.height = (100 * vector.naturalHeight) / h + "%";
      }
      image.after(vector);
    } catch {
      // Browsers without PDF image support already have the PNG.
    }
  }
  // A slide shown before its images decode paints blank, then the PNG, then
  // the vector page, so text visibly flashes on first view. Decode slides
  // before showing them and prepare the neighbors of each shown slide.
  const preparing = new Map(),
    ready = new Set();
  function prepare(n) {
    const page = pages[n];
    if (!page) return Promise.resolve();
    if (!preparing.has(n)) {
      const image = page.querySelector("img");
      let task = Promise.resolve();
      if (image) {
        image.loading = "eager";
        task = Promise.all([
          image.decode().catch(() => {}),
          image.dataset.pdf ? tryVector(image) : undefined,
        ]).then(() => {
          ready.add(n);
        });
      } else ready.add(n);
      preparing.set(n, task);
    }
    return preparing.get(n);
  }
  const past = [],
    future = [];
  const locator = /** @type {HTMLDialogElement} */ (
    document.getElementById("locator")
  );
  let lastSearch = "";
  function locate(find) {
    const form = locator.querySelector("form");
    const input = form.querySelector("input");
    locator.querySelector("label").textContent = find
      ? "Find text on a slide"
      : "Go to page (1–" + pages.length + ")";
    form.querySelector("button[type=submit]").textContent = find
      ? "Find next"
      : "Go";
    form.querySelector("button").onclick = () => locator.close();
    input.type = find ? "search" : "number";
    input.min = "1";
    input.max = String(pages.length);
    input.value = find ? lastSearch : String(current + 1);
    input.setCustomValidity("");
    input.oninput = () => input.setCustomValidity("");
    form.onsubmit = (e) => {
      e.preventDefault();
      let target = Number(input.value) - 1;
      if (find) {
        lastSearch = input.value.trim();
        const term = lastSearch.toLowerCase();
        target = -1;
        for (let step = 1; term && step <= pages.length; step++) {
          const n = (current + step) % pages.length;
          if (pages[n].querySelector("img").alt.toLowerCase().includes(term)) {
            target = n;
            break;
          }
        }
        if (target < 0) {
          input.setCustomValidity("No matching slide. Try another word.");
          input.reportValidity();
          return;
        }
      }
      locator.close();
      show(target);
    };
    locator.showModal();
    input.select();
  }

  function navigate(action) {
    if (action === "find" || action === "jump")
      return locate(action === "find");
    if (action === "back" || action === "forward") {
      const [from, to] = action === "back" ? [past, future] : [future, past];
      if (from.length) {
        to.push(current);
        show(from.pop(), false);
      }
      return;
    }
    const targets = {
      next: current + 1,
      previous: current - 1,
      first: 0,
      last: pages.length - 1,
    };
    show(
      action.startsWith("page-")
        ? Number(action.slice(5)) - 1
        : targets[action],
    );
  }

  let shown = -1; // the slide on screen, which can lag current while decoding
  function show(n, record = true) {
    if (!Number.isInteger(n) || n < 0 || n >= pages.length || n === current)
      return;
    if (record && current >= 0) {
      past.push(current);
      future.length = 0;
    }
    if (current >= 0) videos().forEach((v) => v.pause());
    current = n;
    message.hidden = true;
    document.title = "Slide " + (n + 1) + " / " + pages.length;
    // Keep the previous slide up until this one is decoded, but never block
    // navigation for long on a slow or failed decode.
    prepare(n);
    if (ready.has(n)) reveal(n);
    else
      Promise.race([
        preparing.get(n),
        new Promise((resolve) => setTimeout(resolve, 300)),
      ]).then(() => reveal(n));
  }

  function reveal(n) {
    if (n !== current || n === shown) return;
    if (shown >= 0) pages[shown].hidden = true;
    pages[n].hidden = false;
    shown = n;
    videos().forEach((v) => {
      v.onerror = () =>
        warn(
          "Cannot play " +
            v.getAttribute("aria-label") +
            ". Check the video format.",
        );
      if (!v.src) {
        // Animations carry their first frame as the poster.
        if (!v.poster)
          setPoster(v).catch(() => warn("Could not load the slide poster."));
        v.src = mediaURL(v.dataset.clip);
      }
      if (v.error) v.onerror(new Event("error"));
      if ("autoplay" in v.dataset) v.play().catch(() => {});
    });
    prepare(n + 1);
    prepare(n - 1);
  }
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        locator.open ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        document.fullscreenElement instanceof HTMLVideoElement
      )
        return;
      const key = e.key.toLowerCase();
      if (
        key === " " &&
        (e.target instanceof HTMLVideoElement ||
          e.target === fullscreen ||
          (e.target instanceof Element && e.target.matches(".jump")))
      )
        return;
      if (key === " ") show(current + (e.shiftKey ? -1 : 1));
      else if (["arrowright", "arrowdown", "pagedown"].includes(key))
        show(current + 1);
      else if (["arrowleft", "arrowup", "pageup"].includes(key))
        show(current - 1);
      else if (key === "home") show(0);
      else if (key === "end") show(pages.length - 1);
      else if (key === "k" && !e.repeat) {
        const v = e.target instanceof HTMLVideoElement ? e.target : videos()[0];
        if (v && v.paused)
          v.play().catch(() => warn("Click Play on the video."));
        else if (v) v.pause();
      } else if (key === "f" && !e.repeat) {
        toggleFullscreen();
      } else return;
      e.preventDefault();
    },
    true,
  );
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) videos().forEach((v) => v.pause());
  });
  pages.forEach((page) =>
    page
      .querySelectorAll("button.jump")
      .forEach((button) =>
        button.addEventListener("click", () =>
          navigate(button.getAttribute("data-action")),
        ),
      ),
  );
  show(0);
}

function run(args) {
  if (args.length !== 1 || !/\.pdf$/i.test(args[0]))
    fail("Supply one Beamer PDF.");
  const source = $.NSURL.fileURLWithPath(args[0]);
  const folder = source.URLByDeletingLastPathComponent;
  const base = str(source.URLByDeletingPathExtension.lastPathComponent);
  const target = folder.URLByAppendingPathComponent(base + ".slides.html").path;
  if (fm.fileExistsAtPath(target)) {
    if (!regular(target)) fail("Output must be a regular file.");
    const old = $.NSFileHandle.fileHandleForReadingAtPath(target);
    const ours = old
      .readDataOfLength(signature.length)
      .isEqualToData(utf8(signature));
    old.closeFile;
    if (!ours) fail("An unrelated file already exists at the output path.");
  }
  const doc = $.PDFDocument.alloc.initWithURL(source);
  if (!doc || !Number(doc.pageCount) || doc.isLocked)
    fail("Cannot read the PDF.");
  const clips = [];
  try {
    return write(doc, folder, clips, target);
  } finally {
    // Encoded animations live in private temporary files until embedded.
    for (const clip of clips)
      if (clip.temporary) fm.removeItemAtPathError(clip.path, null);
  }
}

function write(doc, folder, clips, target) {
  const slides = [],
    problems = [];
  for (let i = 0; i < doc.pageCount; i++)
    slides.push(
      layout(doc.pageAtIndex(i), i + 1, folder, clips, doc, problems),
    );
  if (problems.length)
    fail(
      "Fix " +
        (problems.length === 1 ? "this problem" : "these problems") +
        ", compile and export again:\n- " +
        problems.join("\n- "),
    );
  if (!clips.length)
    fail(
      "No Beamer movies or animations found. Use the clip macro or animate and compile with pdfLaTeX.",
    );

  // Write only after all inputs pass validation. Replace the previous export atomically.
  const html = $.NSMutableData.data;
  function add(s) {
    html.appendData(utf8(s));
  }
  add(header);
  slides.forEach(({ page, w, h, movies, links }, i) => {
    // Flatten no additional content into the PDF. Strip actions, attachments
    // and movie annotations from this in-memory copy before serialization.
    for (const annotation of page.annotations.js)
      page.removeAnnotation(annotation);
    const ratio = w / h;
    const size = $.NSMakeSize(1920, Math.round(1920 / ratio));
    const image = page.thumbnailOfSizeForBox(size, 1);
    const cg = image.CGImageForProposedRectContextHints(
      undefined,
      undefined,
      undefined,
    );
    const bitmap = $.NSBitmapImageRep.alloc.initWithCGImage(cg);
    const png = bitmap.representationUsingTypeProperties(4, $({}));
    if (!Number(png.length)) fail("Failed to render page " + (i + 1));
    add(
      '<section hidden aria-label="Slide ' +
        (i + 1) +
        '" style="aspect-ratio:' +
        ratio +
        ";width:min(100vw," +
        100 * ratio +
        'vh)">\n',
    );
    const vector = page.dataRepresentation;
    add('<img loading="lazy" ');
    if (vector && Number(vector.length)) {
      add(
        'data-pdf-width="' +
          w +
          '" data-pdf-height="' +
          h +
          '" data-pdf="data:application/pdf;base64,',
      );
      html.appendData(vector.base64EncodedDataWithOptions(0));
      add('" ');
    }
    add(
      'alt="' +
        escapeHTML(str(page.string) || "Slide " + (i + 1)) +
        '" src="data:image/png;base64,',
    );
    html.appendData(png.base64EncodedDataWithOptions(0));
    add('">\n');
    links.forEach((link) => {
      const label = linkLabel(link.action);
      const symbol = link.center !== undefined;
      const side = link.side ? ' data-side="' + link.side + '"' : "";
      add(
        '<button type="button" class="jump' +
          (symbol ? " symbol" : "") +
          '"' +
          side +
          ' data-action="' +
          link.action +
          '" aria-label="' +
          label +
          '" title="' +
          label +
          '" style="' +
          positionCSS(link) +
          (symbol ? ";--center:" + link.center * 100 + "%" : "") +
          '"></button>\n',
      );
    });
    movies.forEach((m) => {
      const css = positionCSS(m);
      add("<video controls playsinline");
      if (m.poster) {
        // An animation has no audio. Muting lets browsers honor autoplay.
        add(
          " muted" +
            (m.loop ? " loop" : "") +
            (m.autoplay ? " data-autoplay" : ""),
        );
        add(' poster="data:image/png;base64,');
        html.appendData(m.poster.base64EncodedDataWithOptions(0));
        add('"');
      }
      add(
        ' preload="auto" aria-label="' +
          m.name +
          '" data-clip="' +
          m.id +
          '" style="' +
          css +
          '"></video>\n',
      );
    });
    add("</section>\n");
  });
  clips.forEach(({ path, name }, i) => {
    const data = $.NSData.dataWithContentsOfFile(path);
    if (!Number(data.length)) fail("Could not read " + name);
    add('<script type="application/octet-stream" id="clip' + i + '">');
    html.appendData(data.base64EncodedDataWithOptions(0));
    add("</script>\n");
  });
  add("<script>(" + player.toString() + ")()</script></body></html>\n");
  if (!html.writeToFileAtomically(target, true))
    fail("Failed to save the presentation.");
  return str(target);
}
