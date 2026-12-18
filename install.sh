#!/bin/zsh
# Install, update or remove the Beamer Web command for one user, without sudo.
#
#   curl -fsSL https://github.com/pu-shd/beamer-web/releases/latest/download/install.sh | zsh
#   curl -fsSL .../install.sh | zsh -s -- --version 0.4.1 --dry-run
#
# Options:
#   --version X   Install release X instead of the latest
#   --home DIR    Keep versions here (default ~/.local/share/beamer-web)
#   --bin DIR     Link the command here (default ~/.local/bin)
#   --uninstall   Remove the command and every installed version
#   --dry-run     Print each change without writing anything
#
# Safe to rerun. Each version lives in its own folder. The command link
# switches only after the download is verified and unpacked.
set -euo pipefail

RELEASES="${BEAMER_WEB_RELEASES:-https://github.com/pu-shd/beamer-web/releases}"
home="${BEAMER_WEB_HOME:-$HOME/.local/share/beamer-web}"
bindir="${BEAMER_WEB_BIN:-$HOME/.local/bin}"
version=latest
action=install
dry=0

die() {
  print -u2 -- "beamer-web install: $*"
  exit 1
}

while (( $# )); do
  case "$1" in
    --version) (( $# > 1 )) || die "--version needs a value"; version="$2"; shift ;;
    --home) (( $# > 1 )) || die "--home needs a folder"; home="$2"; shift ;;
    --bin) (( $# > 1 )) || die "--bin needs a folder"; bindir="$2"; shift ;;
    --uninstall) action=uninstall ;;
    --dry-run) dry=1 ;;
    -h | --help)
      print "Usage: install.sh [--version X] [--home DIR] [--bin DIR] [--uninstall] [--dry-run]"
      exit 0 ;;
    *) die "unknown option $1" ;;
  esac
  shift
done

[[ $version == latest || $version =~ '^[0-9]+\.[0-9]+\.[0-9]+$' ]] ||
  die "a version looks like 0.4.1, not $version"
# Resolve symlinks, such as /var to /private/var on macOS, so paths written
# at install time match the paths the command later reports for itself.
home="${home:A}"
bindir="${bindir:A}"
link="$bindir/beamer-web"

# Print a change in dry-run mode, otherwise make it.
run() {
  if (( dry )); then
    print -r -- "would run: ${(j: :)${(q-)@}}"
  else
    "$@"
  fi
}

# True when the command link exists and points into this installation.
ours() {
  [[ -L $link ]] || return 1
  local target
  target="$(readlink "$link")"
  [[ ${target:A} == "$home"/* ]]
}

sha256() {
  if command -v shasum >/dev/null; then
    shasum -a 256 -- "$1" | cut -d ' ' -f 1
  else
    sha256sum -- "$1" | cut -d ' ' -f 1
  fi
}

uninstall() {
  if [[ -e $link || -L $link ]]; then
    ours || die "$link was not installed by this script. Leaving it alone."
    run rm -f -- "$link"
  fi
  if [[ -d $home ]]; then
    # Never delete a folder this script did not create.
    [[ -f $home/receipt ]] || die "$home has no install receipt. Leaving it alone."
    run rm -rf -- "$home"
  fi
  print "Beamer Web was removed."
}

install() {
  [[ $(uname -s) == Darwin || -n ${BEAMER_WEB_ANY_OS:-} ]] ||
    die "Beamer Web exports on macOS only"
  if [[ -e $link || -L $link ]] && ! ours; then
    die "$link already exists and was not installed by this script. Remove it or pass --bin."
  fi

  local base="$RELEASES/latest/download"
  [[ $version == latest ]] || base="$RELEASES/download/v$version"
  # Script-level, because the EXIT trap runs after this function returns.
  tmp="$(mktemp -d)"
  trap 'rm -rf -- "${tmp:-}"' EXIT

  # Download and verify into a private folder even in dry-run mode, so a
  # dry run reports the version it would install.
  curl -fsSL -o "$tmp/beamer-web.tar.gz" -- "$base/beamer-web.tar.gz" ||
    die "could not download $base/beamer-web.tar.gz"
  curl -fsSL -o "$tmp/beamer-web.tar.gz.sha256" -- "$base/beamer-web.tar.gz.sha256" ||
    die "could not download the checksum"
  local expected actual
  expected="$(cut -d ' ' -f 1 <"$tmp/beamer-web.tar.gz.sha256")"
  actual="$(sha256 "$tmp/beamer-web.tar.gz")"
  [[ -n $expected && $expected == "$actual" ]] || die "checksum mismatch. Nothing was changed."

  # Accept only plain relative paths inside the beamer-web folder.
  local entry
  for entry in "${(@f)$(tar -tzf "$tmp/beamer-web.tar.gz")}"; do
    [[ $entry == beamer-web/* && $entry != *..* && $entry != /* ]] ||
      die "unexpected path $entry in the download. Nothing was changed."
  done
  mkdir "$tmp/unpacked"
  tar -xzf "$tmp/beamer-web.tar.gz" -C "$tmp/unpacked"
  local unpacked="$tmp/unpacked/beamer-web" got
  got="$(<"$unpacked/VERSION")"
  [[ $got =~ '^[0-9]+\.[0-9]+\.[0-9]+$' ]] || die "the download has no valid VERSION"
  [[ $version == latest || $got == "$version" ]] || die "asked for $version but received $got"
  for f in bin/beamer-web libexec/beamer-web.js install.sh; do
    [[ -f $unpacked/$f ]] || die "the download is missing $f"
  done

  local target="$home/versions/$got"
  run mkdir -p -- "$home/versions" "$bindir"
  run rm -rf -- "$target.partial"
  run cp -R -- "$unpacked" "$target.partial"
  run rm -rf -- "$target"
  run mv -- "$target.partial" "$target"
  if (( dry )); then
    print -r -- "would write $home/receipt"
  else
    print -r -- "bin=$bindir" >"$home/receipt"
  fi
  run ln -sfn -- "$target/bin/beamer-web" "$link"

  # Keep only the version just installed.
  local old
  for old in "$home"/versions/*(N/); do
    [[ $old == "$target" ]] || run rm -rf -- "$old"
  done

  print "Beamer Web $got is installed at $link"
  if [[ ":$PATH:" != *":$bindir:"* ]]; then
    print "Add $bindir to your PATH, for example:"
    print "  echo 'export PATH=\"$bindir:\$PATH\"' >> ~/.zprofile"
  fi
  print "Update with: beamer-web update. Remove with: beamer-web uninstall."
}

"$action"
