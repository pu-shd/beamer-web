.PHONY: check setup shortcut example check-mac sign

setup:
	uv sync --locked --python 3.14
	npm ci --ignore-scripts --no-fund --no-audit

check:
	.venv/bin/ruff check package_shortcut.py tests
	.venv/bin/ruff format --check package_shortcut.py tests
	.venv/bin/mypy package_shortcut.py tests
	.venv/bin/python -m unittest discover -s tests -v
	npm run check

shortcut:
	python3 package_shortcut.py

example:
	mkdir -p build
	pdflatex -halt-on-error -no-shell-escape -interaction=batchmode -output-directory=build example.tex
	pdflatex -halt-on-error -no-shell-escape -interaction=batchmode -output-directory=build example.tex
	cp build/example.pdf example.pdf
	/usr/bin/osascript -l JavaScript beamer-web.js example.pdf

check-mac: check shortcut example
	python3 tests/mac.py
	xcrun swift-format lint --strict tests/WebKitCheck.swift
	xcrun swiftc -swift-version 6 tests/WebKitCheck.swift -o build/check
	build/check build/isolated/example.slides.html build/preview.png

sign: shortcut
	shortcuts sign --mode anyone --input build/unsigned.shortcut --output "build/Beamer to HTML.shortcut"
