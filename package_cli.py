"""Build the command-line release: tarball, checksum and Homebrew formula.

The tarball holds the same beamer-web.js as the shortcut, so every way of
running the converter shares one copy of the conversion logic.
"""

import gzip
import hashlib
import io
import shutil
import tarfile
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / "build"
REPO = "https://github.com/pu-shd/beamer-web"


def project_version() -> str:
    with (ROOT / "pyproject.toml").open("rb") as f:
        return str(tomllib.load(f)["project"]["version"])


def files(version: str) -> list[tuple[str, bytes, int]]:
    """Archive members as (path, contents, mode), in a fixed order."""
    cli = (ROOT / "cli" / "beamer-web").read_text()
    if "@VERSION@" not in cli:
        raise ValueError("cli/beamer-web lacks the @VERSION@ placeholder")
    return [
        ("beamer-web/VERSION", f"{version}\n".encode(), 0o644),
        (
            "beamer-web/bin/beamer-web",
            cli.replace("@VERSION@", version).encode(),
            0o755,
        ),
        ("beamer-web/install.sh", (ROOT / "install.sh").read_bytes(), 0o755),
        (
            "beamer-web/libexec/beamer-web.js",
            (ROOT / "beamer-web.js").read_bytes(),
            0o644,
        ),
    ]


def tarball(version: str) -> bytes:
    """Identical inputs give identical bytes, so a checksum can be reproduced."""
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.PAX_FORMAT) as tar:
        for name, data, mode in files(version):
            info = tarfile.TarInfo(name)
            info.size = len(data)
            info.mode = mode
            info.mtime = 0
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            tar.addfile(info, io.BytesIO(data))
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb", mtime=0, filename="") as gz:
        gz.write(raw.getvalue())
    return out.getvalue()


def formula(version: str, sha256: str) -> str:
    """Formula for the pu-shd/homebrew-beamer-web tap."""
    return f'''class BeamerWeb < Formula
  desc "Turn a Beamer PDF and its movies into one offline HTML presentation"
  homepage "{REPO}"
  url "{REPO}/releases/download/v{version}/beamer-web.tar.gz"
  version "{version}"
  sha256 "{sha256}"

  depends_on :macos

  def install
    bin.install "bin/beamer-web"
    libexec.install "libexec/beamer-web.js"
  end

  def caveats
    <<~EOS
      Export a compiled talk with:
        beamer-web talk.pdf
      Update and remove with brew upgrade and brew uninstall.
    EOS
  end

  test do
    assert_match version.to_s, shell_output("#{{bin}}/beamer-web --version")
    assert_match "Homebrew", shell_output("#{{bin}}/beamer-web update 2>&1", 1)
  end
end
'''


def build(version: str, out: Path) -> str:
    """Write the release files to out and return the tarball checksum."""
    out.mkdir(parents=True, exist_ok=True)
    data = tarball(version)
    digest = hashlib.sha256(data).hexdigest()
    (out / "beamer-web.tar.gz").write_bytes(data)
    (out / "beamer-web.tar.gz.sha256").write_text(f"{digest}  beamer-web.tar.gz\n")
    shutil.copyfile(ROOT / "install.sh", out / "install.sh")
    (out / "beamer-web.rb").write_text(formula(version, digest))
    return digest


if __name__ == "__main__":
    version = project_version()
    print(build(version, BUILD / "cli"), version)
