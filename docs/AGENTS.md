# Repository Map

## Overview
Beamer Web turns a pdfLaTeX Beamer talk and its local movies into an offline browser presentation. The exporter runs on macOS.

## Architecture & Module Boundaries
- `beamer-web.js` contains a JavaScript for Automation exporter and the browser player embedded in each export.
- `package_shortcut.py` wraps that same exporter for Finder. Keep a single copy of the conversion logic.
- `example.tex`, `wave.png` and `wave.mp4` form the reproducible playback example.
- `tests/` covers packaging, player behavior and local WebKit playback.

## Key Invariants
- A PDF movie label identifies only an MP4 path relative to the PDF. Every component must start with a letter or digit, and every folder on the way must be a real directory, never a symbolic link. Never evaluate PDF text, follow a movie's own file specification or invoke a shell with annotation data.
- Resolve links before stripping annotations from the in-memory PDF pages. Only local page jumps and supported named actions become HTML controls. Keep the PNG fallback for unsupported browsers and video poster crops.
- Beamer navigation marks can have multiple link targets per symbol. Match complete symbol groups by PDF geometry, never by theme name or fixed screen position. Keep nonstandard link rectangles intact.
- Keep slides and media self-contained. The player must work without a server or network.
- Validate before replacing an export. Preserve unrelated files. Never sign a shortcut containing user material.

## Deeper Docs
See README.md for setup, checks, supported input, release steps and limits.

## Out of Bounds
Never commit personal talks, downloaded correspondence, generated presentations or signing output. Keep macOS checks on a local Mac.
