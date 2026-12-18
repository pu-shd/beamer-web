"""Check the exact AppleScript action and its failure paths on a local Mac."""

import base64
import plistlib
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

BUILD = Path("build").resolve()
ACTION = BUILD / "action.scpt"


def setUpModule() -> None:
    doc = plistlib.loads((BUILD / "unsigned.shortcut").read_bytes())
    script = doc["WFWorkflowActions"][0]["WFWorkflowActionParameters"]["Script"]
    source = BUILD / "action.applescript"
    source.write_text(script)
    subprocess.run(["osacompile", "-o", ACTION, source], check=True)


class ExportTests(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory(dir=BUILD)
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.pdf = root / "Author's $talk.pdf"
        self.clip = root / "wave.mp4"
        self.out = self.pdf.with_suffix(".slides.html")
        shutil.copy("example.pdf", self.pdf)

    def export(self, failure: str = "") -> None:
        result = subprocess.run(
            ["osascript", "tests/action.applescript", ACTION, self.pdf],
            check=False,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if failure:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(failure, result.stderr)
        else:
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_reexport(self) -> None:
        """Rebuilding after edits must replace the previous deck without a sidecar."""
        shutil.copy("wave.mp4", self.clip)
        self.export()
        self.export()
        data = self.out.read_bytes()
        self.assertEqual(data.count(b"<section "), 2)
        self.assertEqual(data.count(base64.b64encode(self.clip.read_bytes())), 1)
        self.assertNotIn(str(self.pdf.parent).encode(), data)
        isolated = BUILD / "isolated"
        isolated.mkdir(exist_ok=True)
        (isolated / "example.slides.html").write_bytes(data)

    def test_overlay(self) -> None:
        """A covered movie after a pause can leak onto earlier pages. Verify the documented only pattern."""
        folder = self.pdf.parent
        shutil.copy("wave.mp4", self.clip)
        shutil.copy("wave.png", folder / "wave.png")
        (folder / "talk.tex").write_text(
            r"""\documentclass{beamer}
\usetheme{Madrid}
\usepackage{multimedia}
\newcommand{\clip}[2]{\movie[label=#1]{#2}{#1}}
\begin{document}
\begin{frame}{A travelling wave}
  \begin{block}{Displacement}
    $y=A\sin(kx-\omega t)$
  \end{block}
  \begin{overlayarea}{\linewidth}{4cm}
    \centering
    \only<2>{\clip{wave.mp4}{\includegraphics[width=.55\linewidth]{wave.png}}}
  \end{overlayarea}
\end{frame}
\end{document}
"""
        )
        subprocess.run(
            [
                "pdflatex",
                "-no-shell-escape",
                "-interaction=batchmode",
                "-halt-on-error",
                "talk.tex",
            ],
            cwd=folder,
            check=True,
            timeout=30,
        )
        (folder / "talk.pdf").rename(self.pdf)
        self.export()
        pages = re.findall(r"<section .*?</section>", self.out.read_text(), re.DOTALL)
        self.assertEqual([p.count("<video ") for p in pages], [0, 1])
        for page in pages:
            self.assertIn("aspect-ratio:1.333", page)

    def test_theme_symbols(self) -> None:
        """A sidebar, footer or appendix can move or split the same printed controls."""
        folder = self.pdf.parent
        shutil.copy("wave.mp4", self.clip)
        shutil.copy("wave.png", folder / "wave.png")
        for theme, aspect, appendix in [
            ("Berkeley", "169", False),
            ("Warsaw", "43", True),
            ("Frankfurt", "169", True),
        ]:
            with self.subTest(theme=theme):
                source = r"""\documentclass[aspectratio=ASPECT]{beamer}
\usetheme{THEME}
\usepackage{multimedia}
\begin{document}
\section{Waves}
\begin{frame}{Motion}
\movie[label=wave.mp4]{\includegraphics[width=.45\linewidth]{wave.png}}{wave.mp4}
\end{frame}
APPENDIX
\begin{frame}{Result}
The dot moves vertically.
\end{frame}
\end{document}
"""
                source = source.replace("ASPECT", aspect).replace("THEME", theme)
                (folder / "symbols.tex").write_text(
                    source.replace("APPENDIX", r"\appendix" if appendix else "")
                )
                for _ in range(2):
                    subprocess.run(
                        [
                            "pdflatex",
                            "-no-shell-escape",
                            "-interaction=batchmode",
                            "-halt-on-error",
                            "symbols.tex",
                        ],
                        cwd=folder,
                        check=True,
                        timeout=30,
                        capture_output=True,
                    )
                (folder / "symbols.pdf").replace(self.pdf)
                self.export()
                pages = re.findall(
                    r"<section .*?</section>", self.out.read_text(), re.DOTALL
                )
                self.assertEqual(len(pages), 2)
                for page in pages:
                    self.assertEqual(
                        page.count('class="jump symbol"'), 22 if appendix else 20
                    )
                    self.assertEqual(
                        page.count('data-side="start"'), 5 if appendix else 4
                    )
                    self.assertEqual(
                        page.count('data-side="end"'), 5 if appendix else 4
                    )

    def test_vector_links(self) -> None:
        """Keep TOC and author links even when the symbol strip is hidden. Omit external actions."""
        folder = self.pdf.parent
        shutil.copy("wave.mp4", self.clip)
        shutil.copy("wave.png", folder / "wave.png")
        (folder / "contents.tex").write_text(r"""\documentclass{beamer}
\usetheme{Madrid}
\usepackage{multimedia}
\setbeamertemplate{navigation symbols}{}
\begin{document}
\begin{frame}{Agenda}
\tableofcontents
\end{frame}
\section{Theory}
\begin{frame}{Theory}
\hyperlink{sample}{\beamergotobutton{View clip}}
\href{https://example.invalid/test-untrusted}{External}
\end{frame}
\section{Demonstration}
\begin{frame}[label=sample]{Clip}
\movie[label=wave.mp4]{\includegraphics[width=.5\linewidth]{wave.png}}{wave.mp4}
\end{frame}
\end{document}
""")
        # The first pass writes destinations, the second resolves the TOC.
        for _ in range(2):
            subprocess.run(
                [
                    "pdflatex",
                    "-no-shell-escape",
                    "-interaction=batchmode",
                    "-halt-on-error",
                    "contents.tex",
                ],
                cwd=folder,
                check=True,
                timeout=30,
            )
        (folder / "contents.pdf").rename(self.pdf)
        self.export()
        html = self.out.read_text()
        pages = re.findall(r"<section .*?</section>", html, re.DOTALL)
        self.assertEqual(len(pages), 3)
        self.assertIn('data-action="page-2"', pages[0])
        self.assertIn('data-action="page-3"', pages[0])
        self.assertIn('data-action="page-3"', pages[1])
        self.assertNotIn('class="jump symbol"', html)
        self.assertNotIn("test-untrusted", html)
        for page in pages:
            pdf = base64.b64decode(
                page.split("data:application/pdf;base64,")[1].split('"')[0]
            )
            self.assertTrue(pdf.startswith(b"%PDF"))
            self.assertIn(b"/Font", pdf)
            self.assertNotIn(b"/Annots", pdf)
            self.assertNotIn(b"test-untrusted", pdf)
            self.assertIn("data:image/png;base64,", page)

    def compile(self, source: str) -> None:
        """Typeset source beside the test PDF and replace the PDF with the result."""
        folder = self.pdf.parent
        (folder / "deck.tex").write_text(source)
        subprocess.run(
            [
                "pdflatex",
                "-no-shell-escape",
                "-interaction=batchmode",
                "-halt-on-error",
                "deck.tex",
            ],
            cwd=folder,
            check=True,
            timeout=60,
            capture_output=True,
        )
        (folder / "deck.pdf").replace(self.pdf)

    SUBFOLDERS = r"""\documentclass{beamer}
\usepackage{multimedia}
\newcommand{\clip}[2]{\movie[label=#1]{#2}{#1}}
\begin{document}
\begin{frame}{First}
\clip{sims/a/zt.mp4}{\includegraphics[width=.5\linewidth]{wave.png}}
\end{frame}
\begin{frame}{Second}
\clip{sims/b/zt.mp4}{\includegraphics[width=.5\linewidth]{wave.png}}
\end{frame}
\end{document}
"""

    def test_subfolders(self) -> None:
        """Movies kept in per-simulation folders often share one basename."""
        folder = self.pdf.parent
        shutil.copy("wave.png", folder / "wave.png")
        for sub, data in [("a", Path("wave.mp4").read_bytes()), ("b", b"")]:
            (folder / "sims" / sub).mkdir(parents=True)
            target = folder / "sims" / sub / "zt.mp4"
            # Distinct bytes prove each slide embeds its own folder's movie.
            if data:
                target.write_bytes(data)
            else:
                subprocess.run(
                    [
                        "/usr/bin/avconvert",
                        "--source",
                        "wave.mp4",
                        "--preset",
                        "Preset640x480",
                        "--output",
                        target,
                    ],
                    check=True,
                    capture_output=True,
                    timeout=60,
                )
        self.compile(self.SUBFOLDERS)
        self.export()
        html = self.out.read_text()
        for sub in "ab":
            movie = (folder / "sims" / sub / "zt.mp4").read_bytes()
            self.assertEqual(html.count(base64.b64encode(movie).decode()), 1)
        self.assertIn('aria-label="sims/b/zt.mp4"', html)

    def test_symlinked_folder(self) -> None:
        """A label path must not escape the talk folder through a linked directory."""
        folder = self.pdf.parent
        shutil.copy("wave.png", folder / "wave.png")
        outside = tempfile.TemporaryDirectory(dir=BUILD)
        self.addCleanup(outside.cleanup)
        for sub in "ab":
            (Path(outside.name) / sub).mkdir()
            shutil.copy("wave.mp4", Path(outside.name) / sub / "zt.mp4")
        (folder / "sims").symlink_to(outside.name)
        self.compile(self.SUBFOLDERS)
        self.export("Expected a local MP4 at sims/a/zt.mp4")
        self.assertFalse(self.out.exists())

    def test_missing(self) -> None:
        """An incomplete download must not silently produce a blank video."""
        self.export("Expected a local MP4")
        self.assertFalse(self.out.exists())

    def test_symlink(self) -> None:
        """Movie labels must not pull in a symlink target outside the talk folder."""
        self.clip.symlink_to(Path("wave.mp4").resolve())
        self.export("Expected a local MP4")

    def test_unrelated(self) -> None:
        """Do not overwrite unrelated HTML even if the output filename matches."""
        self.out.write_text("keep")
        self.export("unrelated")
        self.assertEqual(self.out.read_text(), "keep")

    def test_invalid(self) -> None:
        """A renamed non-video must leave an earlier successful export intact."""
        shutil.copy("wave.mp4", self.clip)
        self.export()
        original = self.out.read_bytes()
        self.clip.write_bytes(b"not a movie")
        self.export("cannot play")
        self.assertEqual(self.out.read_bytes(), original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
