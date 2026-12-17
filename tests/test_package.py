"""Regression checks for packaging the JavaScript in the signed Finder action."""

import json
import plistlib
import unittest

from package_shortcut import ROOT, workflow


class PackageTests(unittest.TestCase):
    def test_preserves_code(self) -> None:
        """Backslashes and newlines must survive both plist and AppleScript escaping."""
        doc = plistlib.loads(plistlib.dumps(workflow(), fmt=plistlib.FMT_BINARY))
        action = doc["WFWorkflowActions"][0]["WFWorkflowActionParameters"]
        line = next(
            line for line in action["Script"].splitlines() if "set jsSource to" in line
        )
        self.assertEqual(
            json.loads(line.split(" to ", 1)[1]), (ROOT / "beamer-web.js").read_text()
        )
        self.assertEqual(action["Input"]["Value"]["Type"], "ExtensionInput")

    def test_only_pdf(self) -> None:
        """The Quick Action should appear for PDFs without accepting arbitrary URLs."""
        doc = workflow()
        self.assertEqual(doc["WFWorkflowInputContentItemClasses"], ["WFPDFContentItem"])
        self.assertEqual(doc["WFQuickActionSurfaces"], ["Finder"])
        self.assertEqual(len(doc["WFWorkflowActions"]), 1)
