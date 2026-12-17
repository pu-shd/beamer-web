# Beamer Web

Place a movie in LaTeX. Compile the talk as usual. Run one Mac shortcut to get **one offline HTML file** with inline video, play, pause, volume and scrubbing. Present it in Safari. Keep the PDF as a handout with still images.

[Download the signed Mac shortcut](https://github.com/pu-shd/beamer-web/releases/download/v0.1.0/Beamer.to.HTML.shortcut) · [Try the offline demo](https://github.com/pu-shd/beamer-web/releases/download/v0.1.0/example.slides.html) · [Download the example project](https://github.com/pu-shd/beamer-web/releases/download/v0.1.0/example.zip)

Open the downloaded HTML in a browser. Click the wave to play, press K to pause, then press → to advance. No installation is needed to view it. The eight-second example contains two quiet tones.

## Install once on the author’s Mac

1. Open the signed **Beamer to HTML** shortcut and choose **Add Shortcut**. It uses the built-in Shortcuts app, PDFKit and AVFoundation. You can [inspect the converter](beamer-web.js) and its [wrapper](package_shortcut.py) before adding it.
2. This shortcut runs a script. If your Mac blocks it, review [Apple’s script settings](https://support.apple.com/guide/shortcuts-mac/advanced-shortcuts-settings-apdfeb05586f/mac). If you trust the code and local policy permits, enable **Shortcuts → Settings → Advanced → Allow Running Scripts**. A command-line option appears below.
3. Keep the PDF and movies together in a writable folder on the Mac. Download any cloud-only files first. Use your own trusted PDFs. The converter includes matching local MP4s in the result, so review the deck before sharing it.

The shortcut is self-contained. No Homebrew, Python, Node, FFmpeg, Keynote, Acrobat or local web server is required. This first release was tested on macOS 27.3 with TeX Live 2026, Beamer 3.78 and system WebKit. The packaged action was tested with a file alias. Finder installation and earlier macOS versions still need field testing.

## Write the talk

Use **pdfLaTeX**. Beamer supplies the `multimedia` package. Put this in the preamble after `\documentclass{beamer}`.

```tex
\usepackage{multimedia}
\newcommand{\clip}[2]{\movie[label=#1]{#2}{#1}}
\setbeamertemplate{navigation symbols}{}
```

Use a still image that matches the movie’s shape. The still determines the position and size of the player. A screenshot of a representative frame works well. Use a single line for the filename with letters, numbers, hyphens, underscores or periods, starting with a letter or number. Avoid spaces and subfolders.

```tex
\begin{frame}{How does a wave travel?}
  \centering
  \clip{wave.mp4}{\includegraphics[width=.75\linewidth]{wave.png}}
\end{frame}
```

For a title, text and video side by side, see [example.tex](example.tex). A clip can sit inside a column or an overlay. Each physical PDF page becomes a separate slide. Use a single overlay for the player if you want to avoid repeating it.

- **[MacTeX](https://tug.org/mactex/)** users can put the TeX source, poster and movie together, then compile normally with pdfLaTeX.
- **[Overleaf](https://www.overleaf.com/learn/how-to/Using_the_Overleaf_project_menu)** users can upload just the TeX source and poster. Choose pdfLaTeX, recompile, and select **Download PDF**. Save the original PDF beside the local MP4. A missing movie warning from `multimedia` is expected if you kept it off Overleaf. Confirm the still is visible. No local TeX installation is needed.

## Export and present

1. In Finder, select one PDF and choose **Quick Actions → Beamer to HTML**. If hidden, open Shortcuts, run **Beamer to HTML** and choose the PDF. Allow access to the folder if asked. Avoid printing or flattening the PDF, which can discard annotations.
2. Open `talk.slides.html` beside `talk.pdf` in Safari. Export again after edits. The converter replaces its prior export only after validating all clips. An older export may remain if a new export fails.
3. Copy just the HTML to the presentation computer. Rehearse offline on that computer. Test start, seek, audio output, advancing and returning. Keep the PDF and original clips as a backup.

| Control | Action |
| --- | --- |
| Click the movie | Start playback and use the browser’s media controls |
| K | Play or pause the focused movie, otherwise the first movie |
| → / ← or Page Down / Page Up | Advance or go back, pausing outgoing movies |
| Home / End | First or last page |
| F | Toggle presentation full screen where supported |

Choose **H.264/AVC in MP4** with optional **AAC** audio. For best portability, use 8-bit 4:2:0, AAC-LC and 720p or 1080p. The exporter checks track codecs but does not transcode. An MP4 extension alone does not identify a codec. For a QuickTime-readable source, this built-in macOS command can make an HD copy. Use a new output name and verify the result by exporting the deck.

```sh
/usr/bin/avconvert --source original.mov --preset Preset1280x720 --output wave.mp4
```

### Terminal option

Save [beamer-web.js](https://raw.githubusercontent.com/pu-shd/beamer-web/v0.1.0/beamer-web.js) and run the following from its folder. The shortcut contains this same code.

```sh
/usr/bin/osascript -l JavaScript beamer-web.js "/path/to/talk.pdf"
```

## What carries over

The converter uses the [Beamer movie annotation](https://github.com/josephwright/beamer/blob/main/base/multimedia/multimedia.sty) as a placement marker. Its label must equal the MP4 filename. It renders page backgrounds at about 1920 pixels wide and positions native browser players over the posters. [Apple recommends H.264 MP4 for static web video](https://developer.apple.com/documentation/webkit/delivering-video-content-for-safari).

- The original PDF remains a handout. PDF 2.0 [deprecated Movie annotations](https://pdfa.org/pdf-2-0-the-worldwide-standard-for-electronic-documents-has-evolved/). Modern [RichMedia](https://pdf-issues.pdfa.org/32000-2-2020/clause13.html) can carry video, but [viewer support varies](https://ctan.org/pkg/media9nf). Browser playback here is independent of PDF multimedia support.
- Use ordinary, unrotated slides. Navigation links, selectable text, presenter notes, interactive PDF objects and movie autoplay or loop options do not transfer. Overlay pages advance individually. For accessibility, keep the source or an accessible handout and use captioned clips.
- The HTML contains all slide images and one copy per distinct movie filename. Base64 adds roughly one third to binary size. Large talks need more memory during export and playback. Prefer short clips. Download attachments before opening them because email previews can disable scripts.

## Development and release

Authors can skip this section. No service, account, environment variables, certificates or secrets are needed to build and test locally. On a fresh checkout use Make, Node.js 22 or newer with npm, and uv 0.13.16. Run `make setup` to install locked development tools and Python 3.14 in the project environment. Run `make check` for formatting, lint, type checks and six portable tests. CI runs those checks on Linux.

On a Mac with Python 3.11+, pdfLaTeX from MacTeX 2026 and Xcode with Swift 6.4, run `make check-mac`. It adds five file conversion tests and one WebKit test. The latter briefly displays a test window. Inspect `build/preview.png`. Run `make example` to regenerate the PDF and HTML locally.

`make shortcut` creates an unsigned file for inspection. For a release, `make sign` sends the generated shortcut code to [Apple for validation](https://support.apple.com/guide/shortcuts-mac/apd455c82f02/mac) and writes the signed shortcut in `build/`. Signing never includes the sample talk or user files. Publish the signed file, sample HTML and an example zip containing only the TeX source, PDF, poster and MP4.
