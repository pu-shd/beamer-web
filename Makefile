.PHONY: check setup shortcut cli example check-mac check-tex sign

setup:
	uv sync --locked --python 3.14
	npm ci --ignore-scripts --no-fund --no-audit

check:
	.venv/bin/ruff check package_shortcut.py package_cli.py tests
	.venv/bin/ruff format --check package_shortcut.py package_cli.py tests
	.venv/bin/mypy package_shortcut.py package_cli.py tests
	zsh -n install.sh cli/beamer-web
	.venv/bin/python -m unittest discover -s tests -v
	npm run check

shortcut:
	python3 package_shortcut.py

# Release files for the command line in build/cli: tarball, checksum,
# installer and the Homebrew formula for pu-shd/homebrew-beamer-web.
cli:
	python3 package_cli.py

example:
	mkdir -p build
	pdflatex -halt-on-error -no-shell-escape -interaction=batchmode -output-directory=build example.tex
	pdflatex -halt-on-error -no-shell-escape -interaction=batchmode -output-directory=build example.tex
	cp build/example.pdf example.pdf
	/usr/bin/osascript -l JavaScript beamer-web.js example.pdf

# Fail early with a fix instead of midway through the conversion tests.
check-tex:
	@command -v pdflatex >/dev/null || { echo "pdflatex not found. Install MacTeX 2026 or add /Library/TeX/texbin to PATH." >&2; exit 1; }
	@kpsewhich animate.sty >/dev/null || { echo "The animate package is missing. Run: sudo tlmgr install animate" >&2; exit 1; }

example: check-tex
check-mac: check-tex check shortcut example
	python3 tests/mac.py
	xcrun swift-format lint --strict tests/WebKitCheck.swift
	xcrun swiftc -swift-version 6 tests/WebKitCheck.swift -o build/check
	build/check build/isolated/example.slides.html build/preview.png

sign: shortcut
	shortcuts sign --mode anyone --input build/unsigned.shortcut --output "build/Beamer to HTML.shortcut"
