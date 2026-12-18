# Repository Map

## Overview
Beamer Web turns a pdfLaTeX Beamer talk and its local movies into an offline browser presentation. The exporter runs on macOS.

## Architecture & Module Boundaries
- `beamer-web.js` contains a JavaScript for Automation exporter and the browser player embedded in each export.
- `package_shortcut.py` wraps that same exporter for Finder. Keep a single copy of the conversion logic.
- `cli/beamer-web` is the zsh command that runs that same exporter. `install.sh` holds all install, update and uninstall logic for copies made without Homebrew. `package_cli.py` builds the reproducible release tarball, its checksum and the formula for the pu-shd/homebrew-beamer-web tap.
- `example.tex`, `wave.png` and `wave.mp4` form the reproducible playback example.
- `tests/` covers packaging, player behavior and local WebKit playback.

## Key Invariants
- A PDF movie label identifies only an MP4 path relative to the PDF. Every component must start with a letter or digit, and every folder on the way must be a real directory, never a symbolic link. Never evaluate PDF text, follow a movie's own file specification or invoke a shell with annotation data.
- Resolve links before stripping annotations from the in-memory PDF pages. Only local page jumps and supported named actions become HTML controls. Keep the PNG fallback for unsupported browsers and video poster crops.
- Beamer navigation marks can have multiple link targets per symbol. Match complete symbol groups by PDF geometry, never by theme name or fixed screen position. Keep nonstandard link rectangles intact.
- animate frames are found only through animate's `anmN` controller and its `N.i` frame widgets. Read its page-open JavaScript as text and match literal numbers only. Never execute PDF JavaScript.
- Encoded animations are temporary files. Remove them after embedding or on failure. Deduplicate repeated overlays by a digest of rendered pixels, because H.264 output differs between identical runs.
- JXA memory rules from a real 2,250-frame deck: keep the Objective-C object alive while C code uses its bytes, release every CF or CV object returned by a Create function, and draw hidden PDF widgets without toggling `shouldDisplay`. Test long animations with `test_long_animation`.
- Never reveal a slide before its PNG and vector image decode. The player prepares neighbors of the shown slide and holds the previous slide for at most 300 ms on a jump. Revealing early made text flash on first view.
- The installer verifies the tarball checksum and archive paths before writing, refuses to touch a `beamer-web` link or folder it did not create, and supports `--dry-run` with zero writes. Homebrew copies defer update and removal to brew. Resolve paths with zsh `:A` so `/var` and `/private/var` compare equal.
- Keep slides and media self-contained. The player must work without a server or network.
- Validate before replacing an export. Preserve unrelated files. Never sign a shortcut containing user material.

## Deeper Docs
See README.md for setup, checks, supported input, release steps and limits.

## Out of Bounds
Never commit personal talks, downloaded correspondence, generated presentations or signing output. Keep macOS checks on a local Mac.
