# Beamer Web

Place a movie in LaTeX. Compile the talk as usual. Run one Mac shortcut to get **one offline HTML file** with inline video, play, pause, volume and scrubbing. Animations made with the [`animate`](#animations-from-the-animate-package) package play too. Present it in Safari. Keep the PDF as a handout with still images.

[Download the signed Mac shortcut](https://github.com/pu-shd/beamer-web/releases/download/v0.4.0/Beamer.to.HTML.shortcut) · [Try the offline demo](https://github.com/pu-shd/beamer-web/releases/download/v0.4.0/example.slides.html) · [Download the example project](https://github.com/pu-shd/beamer-web/releases/download/v0.4.0/example.zip)

Open the downloaded HTML in a browser. Choose **Full screen** in the top right, click the wave to play, press **K** to pause and press **→** to advance. No installation is needed to view it. The eight-second example contains two quiet tones. Try the navigation symbols in the bottom right and the magnifying glass to find “dot”.

## Install once on the author’s Mac

1. Open the signed **Beamer to HTML** shortcut and choose **Add Shortcut**. It uses the built-in Shortcuts app, PDFKit and AVFoundation. You can [inspect the converter](beamer-web.js) and its [wrapper](package_shortcut.py) before adding it.
2. This shortcut runs a script. If your Mac blocks it, review [Apple’s script settings](https://support.apple.com/guide/shortcuts-mac/advanced-shortcuts-settings-apdfeb05586f/mac). If you trust the code and local policy permits, enable **Shortcuts → Settings → Advanced → Allow Running Scripts**. A command-line option appears below.
3. Keep the PDF and movies together in a writable folder on the Mac. Download any cloud-only files first. Use your own trusted PDFs. The converter includes matching local MP4s in the result, so review the deck before sharing it.

The shortcut is self-contained. No Homebrew, Python, Node, FFmpeg, Keynote, Acrobat or local web server is required. This preview was tested on macOS 27.3 with TeX Live 2026, Beamer 3.78 and system WebKit. The packaged action was tested with a file alias. Finder installation and earlier macOS versions still need field testing.

### Update or remove the shortcut

Shortcuts does not update an installed shortcut by itself. Watch the [releases](https://github.com/pu-shd/beamer-web/releases) for new versions.

1. Download the new signed shortcut and open it. Choose **Add Shortcut**.
2. If Shortcuts offers to replace the existing **Beamer to HTML**, choose **Replace**. If it adds a second copy, such as **Beamer to HTML 2**, delete the old one in the Shortcuts app and rename the new one. Keep one copy, so the Quick Actions menu shows a single entry.
3. Export your talks again. An HTML file keeps the player from the version that created it.

The **Allow Running Scripts** setting stays on across updates. To remove the shortcut, open the Shortcuts app, select **Beamer to HTML** and choose **Edit → Delete**. Your PDFs and exported HTML files are not affected.

## Write the talk

Use **pdfLaTeX**. Beamer supplies the `multimedia` package. Put this in the preamble after `\documentclass{beamer}`.

```tex
\usepackage{multimedia}
\newcommand{\clip}[2]{\movie[label=#1]{#2}{#1}}
```

Keep Beamer’s navigation symbols enabled for clickable controls. If you previously added `\setbeamertemplate{navigation symbols}{}` to hide them, remove that line and recompile. Run pdfLaTeX twice or until internal references resolve. Re-export older decks with the new shortcut.

Use a still image that matches the movie’s shape. The still determines the position and size of the player. A screenshot of a representative frame works well.

The label is the movie’s path relative to the PDF. Keep the movie beside the PDF or in a subfolder below it, such as `sims/run1/zt.mp4`. Separate folders with `/`. Each file or folder name may use letters, numbers, hyphens, underscores and periods, and must start with a letter or number. Spaces, `..`, absolute paths and symbolic links are rejected. Movies with the same name in different folders stay separate.

```tex
\begin{frame}{How does a wave travel?}
  \centering
  \clip{wave.mp4}{\includegraphics[width=.75\linewidth]{wave.png}}
\end{frame}
```

For a title, text and video side by side, see [example.tex](example.tex). A clip can sit inside a column or an overlay. Each physical PDF page becomes a separate slide. To reveal a movie on a specific step, put the **entire** `\clip` inside `\only`. A plain `\pause` can hide the poster while leaving the movie annotation on earlier pages. The player follows that annotation and can appear too soon.

This example reserves space throughout the frame and shows the player on step two. Adjust the height for your poster. Use `\only<2->` to include the player on every step from the second onward.

```tex
\begin{overlayarea}{\linewidth}{4cm}
  \centering
  \only<2>{\clip{wave.mp4}{\includegraphics[width=.55\linewidth]{wave.png}}}
\end{overlayarea}
```

### Animations from the animate package

Frame-by-frame animations made with [`animate`](https://ctan.org/pkg/animate) also play. Keep `\usepackage{animate}` and your `\animategraphics` or `animateinline` code as is, and compile with pdfLaTeX at least twice. The exporter draws each frame from the PDF, encodes the frames as an H.264 movie and places it over the animation. The frame rate, frame-specific rates from `\newframe[rate]`, `loop` and `autoplay` carry over. Animations start muted. animate’s own control buttons are replaced by the browser’s controls. When overlays repeat an animation, the HTML contains it once.

Export takes longer for long animations because every frame is rendered and encoded. Other animate options, such as `palindrome`, `step` or timeline files, play as a simple forward sequence. Check them in the browser.

### Compiling locally or online

- **[MacTeX](https://tug.org/mactex/)** users can put the TeX source, poster and movie together, then compile normally with pdfLaTeX.
- **[Overleaf](https://www.overleaf.com/learn/how-to/Using_the_Overleaf_project_menu)** users can upload just the TeX source and poster. Choose pdfLaTeX, recompile, and select **Download PDF**. Save the original PDF beside the local MP4. A missing movie warning from `multimedia` is expected if you kept it off Overleaf. Confirm the still is visible. No local TeX installation is needed.

## Export and present

1. In Finder, select one PDF and choose **Quick Actions → Beamer to HTML**. If hidden, open Shortcuts, run **Beamer to HTML** and choose the PDF. Allow access to the folder if asked. Avoid printing or flattening the PDF, which can discard annotations.
2. Open `talk.slides.html` beside `talk.pdf` in Safari. Export again after edits. The converter replaces its prior export only after validating all clips. An older export may remain if a new export fails. A failed export lists every missing or unusable movie and animation with its page, so you can fix them all before exporting again.
3. Copy just the HTML to the presentation computer. Rehearse offline on that computer. Test start, seek, audio output, advancing and returning. Keep the PDF and original clips as a backup.

### Presenting from the keyboard

Click **Full screen** at the top right or press **F** to fill the display with the entire slide. The button fades after three seconds of inactivity. Move the pointer or use Tab to find it again. The movie’s own full-screen control enlarges only the movie. If the browser blocks presentation full screen, use its **View** menu.

| Control | Action |
| --- | --- |
| Click the movie | Start playback and use the browser’s media controls |
| K | Play or pause the focused movie, otherwise the first movie |
| →, ↓, Page Down or Space | Advance one PDF page |
| ←, ↑, Page Up or Shift+Space | Go back one PDF page |
| Home / End | First or last page |
| F or the **Full screen** button | Enter or leave whole-slide full screen |
| Esc | Leave full screen using the browser’s standard shortcut |

Leaving a slide pauses its movies. Returning keeps their playback position. When a movie or button has keyboard focus, Space activates that control. Arrow and Page keys still navigate slides. A presenter remote that sends those keys can step through overlays.

### Preparing a movie

Choose **H.264/AVC in MP4** with optional **AAC** audio. For best portability, use 8-bit 4:2:0, AAC-LC and 720p or 1080p. The exporter checks track codecs but does not transcode. An MP4 extension alone does not identify a codec. For a QuickTime-readable source, this built-in macOS command can make an HD copy. Use a new output name and verify the result by exporting the deck.

```sh
/usr/bin/avconvert --source original.mov --preset Preset1280x720 --output wave.mp4
```

### Command line

The `beamer-web` command runs the same converter as the shortcut. It needs no Shortcuts setting, so it also suits Macs where scripts in Shortcuts are blocked. Install it with [Homebrew](https://brew.sh):

```sh
brew install pu-shd/beamer-web/beamer-web
```

Without Homebrew, run this one line. It installs for your user only, with no administrator password, into `~/.local/share/beamer-web` with the command in `~/.local/bin`. It verifies the download's checksum first.

```sh
curl -fsSL https://github.com/pu-shd/beamer-web/releases/latest/download/install.sh | zsh
```

Then export a talk, optionally opening the result in your browser:

```sh
beamer-web talk.pdf
beamer-web --open talk.pdf
```

| Task | Homebrew | One-line install |
| --- | --- | --- |
| Update to the latest release | `brew upgrade beamer-web` | `beamer-web update` |
| Install a specific release | Not offered | `beamer-web update --version 0.4.1` |
| Remove | `brew uninstall beamer-web` | `beamer-web uninstall` |
| Preview changes | Not offered | Add `--dry-run` |
| Show the version | `beamer-web --version` | `beamer-web --version` |

Running the one-line installer again is safe. It replaces the installed version and keeps one copy. It never overwrites a `beamer-web` command it did not install. If you used both methods, remove one so your PATH finds a single copy.

## What carries over from Beamer?

### Vector slides and a fallback

Each slide contains a single-page PDF image with the original typeset graphics and a PNG fallback about 1920 pixels wide. The player uses the PDF image when the browser can decode it, as tested with macOS WebKit. Other browsers can display the PNG. Both are inside the same offline HTML file. This increases file size, especially for decks with repeated photos or many overlays.

Equations, fonts and vector diagrams can stay sharp when enlarged. Photos, bitmap plots and movies retain their own resolution. The slide keeps its aspect ratio and the movie occupies the poster rectangle. PDF images do not provide selectable browser text.

### Clickable controls

The converter reads link rectangles and destinations from the compiled PDF. Buttons follow the original symbols as the slide resizes or enters full screen. Hover or tab to a button to see its target. Press Enter or Space to activate a focused button.

| Beamer control | HTML behavior |
| --- | --- |
| Slide, frame, subsection, section and document arrows | Jump to the PDF page chosen by Beamer |
| Table of contents, theme links and `\hyperlink` buttons | Follow resolved destinations within the talk |
| Center of the slide symbol | Enter a PDF page number, counting overlays |
| Curved arrows | Step back or forward through the pages you visited |
| Magnifying glass | Find the next page containing the entered text, wrapping to the beginning |

**Some symbols have two destinations.** For example, the left half of the stacked frame icon jumps to the first slide of a frame and the right half jumps to the last. The highlight surrounds the whole icon. Its thicker edge indicates which side is active.

### Theme compatibility

Beamer Web uses the PDF’s link positions, so the controls can move with a theme’s sidebar or footer. In macOS WebKit we checked both pages of sample decks in 28 built-in themes at 4∶3 and 16∶9, including default, Berkeley, Frankfurt, Madrid and Warsaw. We also checked Metropolis, which hides navigation symbols by default. To show them, put the second line after the theme selection.

```tex
\usetheme{metropolis}
\setbeamertemplate{navigation symbols}[default]
```

Custom symbols with different link geometry keep their PDF link rectangles. They may have a less precise highlight. If your theme omits the symbols, keyboard navigation still works. Re-export existing HTML files with the updated shortcut to apply the alignment fix.

Search uses text extracted from the PDF. Formulas, scanned pages and unusual font encodings may have little searchable text. Controls vary by theme. The converter creates a button only for a supported link in the source PDF. It ignores external URLs, file launch actions, PDF scripts and unsupported actions. Keep the original PDF for readers who need external links.

**Overlays advance in PDF order.** If a frame with `\pause` or `\only` generates three pages, they appear as three successive steps. A handout PDF that collapses overlays cannot recover those steps. Browser controls handle video playback. PDF transitions, `\movie` autoplay and loop settings, and presenter notes do not transfer.

## Why use HTML for video when modern PDFs can embed it?

PDF 2.0 [deprecated the older Movie and Sound annotations](https://pdfa.org/pdf-2-0-the-worldwide-standard-for-electronic-documents-has-evolved/) and defines [RichMedia annotations for multimedia](https://pdf-issues.pdfa.org/32000-2-2020/clause13.html). Flash-based players in older LaTeX examples are obsolete. Current packages such as [`media9nf`](https://ctan.org/pkg/media9nf) can embed an MP4 directly without Flash.

Playback still depends on the PDF viewer. [The package manual, section 7](https://tug.ctan.org/macros/latex/contrib/media9nf/media9nf-doc.pdf) describes support in Adobe Acrobat Reader and Okular. macOS Preview and common browser PDF viewers show the poster without playing the movie. Opening a PDF in Safari and opening an HTML presentation in Safari use different playback mechanisms.

Beamer Web reads the label and rectangle of [Beamer’s `\movie` annotation](https://github.com/josephwright/beamer/blob/main/base/multimedia/multimedia.sty) during export. The label names a local MP4. The resulting HTML includes the movie bytes and plays them with the browser’s native video element. The original PDF remains a still-image handout. [Apple recommends H.264 MP4 for web video](https://developer.apple.com/documentation/webkit/delivering-video-content-for-safari).

### When a movie or animation is missing

- Content after the first `\end{document}` is not typeset. A slide placed there never reaches the PDF, so it cannot appear in the HTML.
- A `\clip` inside a comment leaves only the space reserved for it. Search the source for `% \clip` or `% include` before exporting.
- Compile at least twice. animate and Beamer’s navigation need the second pass. An extra page that says “Temporary page!” means another pass is needed.
- Long animations make export slower and the HTML larger. A test deck with nine animations and 2,250 frames exported in about 25 seconds on an Apple silicon Mac and produced a 69 MB file.

## Practical limits

- Use ordinary, unrotated slides. For accessibility, keep an accessible handout and use captioned clips.
- The HTML contains all slide images and one copy per distinct movie path. Base64 adds roughly one third to binary size. Large talks need more memory during export and playback. Prefer short clips. Download attachments before opening them because email previews can disable scripts.

## Development and release

Authors can skip this section. No service, account, environment variables, certificates or secrets are needed to build and test locally. On a fresh checkout use Make, Node.js 22 or newer with npm, and uv 0.13.16. Run `make setup` to install locked development tools and Python 3.14 in the project environment. Run `make check` for formatting, lint, type checks and 37 portable tests. The installer tests need zsh. CI runs those checks on Linux.

On a Mac with Python 3.11+, pdfLaTeX from MacTeX 2026 with the animate package and Xcode with Swift 6.4, run `make check-mac`. It first checks that `pdflatex` and `animate.sty` are available and says how to fix them. It then adds thirteen file conversion tests and one WebKit test. The conversion tests take about a minute. The latter briefly displays a test window. Inspect `build/preview.png`. Run `make example` to regenerate the PDF and HTML locally.

`make shortcut` creates an unsigned file for inspection. For a release, `make sign` sends the generated shortcut code to [Apple for validation](https://support.apple.com/guide/shortcuts-mac/apd455c82f02/mac) and writes the signed shortcut in `build/`. Signing never includes the sample talk or user files. Publish the signed file, sample HTML and an example zip containing only the TeX source, PDF, poster and MP4. Run `make cli` to write the command-line release files to `build/cli`. Publish `beamer-web.tar.gz`, `beamer-web.tar.gz.sha256` and `install.sh` with the release. Then copy `build/cli/beamer-web.rb` to `Formula/beamer-web.rb` in [pu-shd/homebrew-beamer-web](https://github.com/pu-shd/homebrew-beamer-web) and run `brew install --build-from-source pu-shd/beamer-web/beamer-web` and `brew test beamer-web`. The tarball is reproducible, so its checksum can be rebuilt from the tagged source.
