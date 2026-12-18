"""Check the command-line installer, updater and uninstaller without a network.

A local folder stands in for GitHub releases through file:// URLs. The
installer refuses non-macOS systems, so BEAMER_WEB_ANY_OS lets these
checks run on the Linux CI runner. Exporting itself is covered in mac.py.
"""

import hashlib
import io
import os
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path

from package_cli import ROOT, build, formula, tarball

ZSH = shutil.which("zsh")


def snapshot(folder: Path) -> dict[str, bytes | str]:
    """Every path below folder with its contents or link target."""
    state: dict[str, bytes | str] = {}
    for path in sorted(folder.rglob("*")):
        key = str(path.relative_to(folder))
        if path.is_symlink():
            state[key] = "-> " + os.readlink(path)
        elif path.is_file():
            state[key] = path.read_bytes()
        else:
            state[key] = "dir"
    return state


@unittest.skipUnless(ZSH, "zsh is required")
class InstallerTests(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.tmp = Path(folder.name)
        self.home = self.tmp / "home"
        self.home.mkdir()
        self.releases = self.tmp / "releases"
        for version in ["0.4.1", "0.4.2"]:
            build(version, self.releases / "download" / f"v{version}")
        shutil.copytree(
            self.releases / "download" / "v0.4.2", self.releases / "latest" / "download"
        )
        self.env = {
            "HOME": str(self.home),
            "PATH": os.environ["PATH"],
            "BEAMER_WEB_RELEASES": self.releases.as_uri(),
            "BEAMER_WEB_ANY_OS": "1",
        }
        self.command = self.home / ".local" / "bin" / "beamer-web"
        self.versions = self.home / ".local" / "share" / "beamer-web" / "versions"

    def run_script(
        self, *args: str, ok: bool = True
    ) -> subprocess.CompletedProcess[str]:
        result = subprocess.run(
            [str(ZSH), *args],
            check=False,
            env=self.env,
            cwd=self.tmp,
            capture_output=True,
            text=True,
            timeout=60,
        )
        if ok:
            self.assertEqual(result.returncode, 0, result.stderr)
        else:
            self.assertNotEqual(result.returncode, 0, result.stdout)
        return result

    def install(self, *args: str, ok: bool = True) -> subprocess.CompletedProcess[str]:
        return self.run_script(str(ROOT / "install.sh"), *args, ok=ok)

    def cli(self, *args: str, ok: bool = True) -> subprocess.CompletedProcess[str]:
        return self.run_script(str(self.command), *args, ok=ok)

    def test_install_update_and_uninstall(self) -> None:
        """The one-line path: install, update from the command, then remove."""
        self.install("--version", "0.4.1")
        self.assertEqual(self.cli("--version").stdout.strip(), "beamer-web 0.4.1")
        self.cli("update")
        self.assertEqual(self.cli("--version").stdout.strip(), "beamer-web 0.4.2")
        # Older versions are removed so the folder does not grow per update.
        self.assertEqual([p.name for p in self.versions.iterdir()], ["0.4.2"])
        self.cli("update", "--version", "0.4.1")
        self.assertEqual(self.cli("--version").stdout.strip(), "beamer-web 0.4.1")
        self.cli("uninstall")
        self.assertFalse(self.command.exists() or self.command.is_symlink())
        self.assertFalse(self.versions.parent.exists())

    def test_rerun(self) -> None:
        """Running the one-liner again must leave one working copy."""
        self.install()
        self.install()
        self.assertEqual(self.cli("--version").stdout.strip(), "beamer-web 0.4.2")
        self.assertEqual([p.name for p in self.versions.iterdir()], ["0.4.2"])

    def test_dry_run_writes_nothing(self) -> None:
        """Every --dry-run must report its changes and leave HOME untouched."""
        before = snapshot(self.home)
        out = self.install("--dry-run").stdout
        self.assertIn("would run: ln -sfn", out)
        self.assertEqual(snapshot(self.home), before)
        self.install("--version", "0.4.1")
        before = snapshot(self.home)
        self.assertIn("would run:", self.cli("update", "--dry-run").stdout)
        self.assertIn("would run: rm -rf", self.cli("uninstall", "--dry-run").stdout)
        self.assertEqual(snapshot(self.home), before)

    def test_checksum_mismatch_keeps_existing_copy(self) -> None:
        """A corrupt or tampered download must not replace a working install."""
        self.install("--version", "0.4.1")
        (self.releases / "latest" / "download" / "beamer-web.tar.gz.sha256").write_text(
            "0" * 64 + "  beamer-web.tar.gz\n"
        )
        before = snapshot(self.home)
        self.assertIn("checksum mismatch", self.cli("update", ok=False).stderr)
        self.assertEqual(snapshot(self.home), before)
        self.assertEqual(self.cli("--version").stdout.strip(), "beamer-web 0.4.1")

    def test_rejects_paths_outside_the_package(self) -> None:
        """An archive entry such as ../x must not be unpacked anywhere."""
        raw = io.BytesIO()
        with tarfile.open(fileobj=raw, mode="w:gz") as tar:
            info = tarfile.TarInfo("beamer-web/../../escape")
            info.size = 1
            tar.addfile(info, io.BytesIO(b"x"))
        latest = self.releases / "latest" / "download"
        (latest / "beamer-web.tar.gz").write_bytes(raw.getvalue())
        digest = hashlib.sha256(raw.getvalue()).hexdigest()
        (latest / "beamer-web.tar.gz.sha256").write_text(
            f"{digest}  beamer-web.tar.gz\n"
        )
        self.assertIn("unexpected path", self.install(ok=False).stderr)
        self.assertFalse((self.tmp / "escape").exists())
        self.assertFalse(self.command.exists())

    def test_leaves_a_foreign_command_alone(self) -> None:
        """Never overwrite or delete a beamer-web this script did not install."""
        self.command.parent.mkdir(parents=True)
        self.command.write_text("#!/bin/sh\necho mine\n")
        self.assertIn("not installed by this script", self.install(ok=False).stderr)
        self.assertIn(
            "not installed by this script", self.install("--uninstall", ok=False).stderr
        )
        self.assertEqual(self.command.read_text(), "#!/bin/sh\necho mine\n")

    def test_uninstall_requires_a_receipt(self) -> None:
        """--home pointing at an unrelated folder must not be deleted."""
        other = self.home / "Documents"
        other.mkdir()
        (other / "talk.tex").write_text("keep")
        self.assertIn(
            "no install receipt",
            self.install("--uninstall", "--home", str(other), ok=False).stderr,
        )
        self.assertEqual((other / "talk.tex").read_text(), "keep")

    def test_homebrew_copy_defers_to_brew(self) -> None:
        """brew owns its files. update and uninstall must point there instead."""
        cellar = self.tmp / "Cellar" / "beamer-web" / "0.4.2" / "bin"
        cellar.mkdir(parents=True)
        with tarfile.open(
            self.releases / "latest" / "download" / "beamer-web.tar.gz"
        ) as tar:
            member = tar.extractfile("beamer-web/bin/beamer-web")
            assert member
            (cellar / "beamer-web").write_bytes(member.read())
        for command, brew in [
            ("update", "brew upgrade"),
            ("uninstall", "brew uninstall"),
        ]:
            result = self.run_script(str(cellar / "beamer-web"), command, ok=False)
            self.assertIn(brew, result.stderr)

    def test_rejects_malformed_version(self) -> None:
        """A version is interpolated into a URL and a folder name."""
        self.assertIn(
            "looks like", self.install("--version", "../0.4.1", ok=False).stderr
        )


class PackageTests(unittest.TestCase):
    def test_reproducible(self) -> None:
        """A published checksum must be reproducible from the tagged source."""
        self.assertEqual(tarball("0.4.1"), tarball("0.4.1"))
        self.assertNotEqual(tarball("0.4.1"), tarball("0.4.2"))

    def test_shares_the_converter(self) -> None:
        """The CLI must ship the exact converter the shortcut embeds."""
        with tarfile.open(fileobj=io.BytesIO(tarball("0.4.1"))) as tar:
            member = tar.extractfile("beamer-web/libexec/beamer-web.js")
            assert member
            self.assertEqual(member.read(), (ROOT / "beamer-web.js").read_bytes())
            names = tar.getnames()
        self.assertEqual(
            names,
            [
                "beamer-web/VERSION",
                "beamer-web/bin/beamer-web",
                "beamer-web/install.sh",
                "beamer-web/libexec/beamer-web.js",
            ],
        )

    def test_formula_pins_release(self) -> None:
        text = formula("0.4.1", "a" * 64)
        self.assertIn("releases/download/v0.4.1/beamer-web.tar.gz", text)
        self.assertIn('sha256 "' + "a" * 64 + '"', text)
        # brew audit --strict rejects a version that the URL already gives.
        self.assertNotIn('version "', text)


if __name__ == "__main__":
    unittest.main(verbosity=2)
