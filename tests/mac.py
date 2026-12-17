"""Check the exact AppleScript action and its failure paths on a local Mac."""

import base64
import plistlib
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
