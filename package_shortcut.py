"""Build the unsigned Finder shortcut from the reviewed converter source."""

import plistlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BUILD = ROOT / "build"


def action_script() -> str:
    """Use an argument array so the selected path never enters a shell."""
    source = (ROOT / "beamer-web.js").read_text()
    # AppleScript normalizes literal newlines to CR. Preserve JS line breaks.
    literal = source.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")
    return f'''use framework "Foundation"
use scripting additions
on run {{input, parameters}}
    if (count of input) is not 1 then error "Choose one Beamer PDF."
    set pdfPath to POSIX path of (item 1 of input as alias)
    set jsSource to "{literal}"
    set job to current application's NSTask's alloc()'s init()
    job's setLaunchPath:"/usr/bin/osascript"
    job's setArguments:{{"-l", "JavaScript", "-e", jsSource, pdfPath}}
    set outputPipe to current application's NSPipe's pipe()
    job's setStandardOutput:outputPipe
    job's setStandardError:outputPipe
    job's |launch|()
    set payload to outputPipe's fileHandleForReading()'s readDataToEndOfFile()
    job's waitUntilExit()
    set resultText to (current application's NSString's alloc()'s initWithData:payload encoding:4) as text
    if (job's terminationStatus() as integer) is not 0 then error resultText
    return resultText
end run'''


def workflow() -> dict:
    """Use the standard Shortcut Input variable for both Finder and file pickers."""
    return {
        "WFWorkflowName": "Beamer to HTML",
        "WFWorkflowIcon": {
            "WFWorkflowIconStartColor": 946986751,
            "WFWorkflowIconGlyphNumber": 61440,
        },
        "WFWorkflowTypes": ["QuickActions", "ActionExtension"],
        "WFQuickActionSurfaces": ["Finder"],
        "WFWorkflowInputContentItemClasses": ["WFPDFContentItem"],
        "WFWorkflowNoInputBehavior": {
            "Name": "WFWorkflowNoInputBehaviorAskForInput",
            "Parameters": {"ItemClass": "WFGenericFileContentItem"},
        },
        "WFWorkflowActions": [
            {
                "WFWorkflowActionIdentifier": "is.workflow.actions.runapplescript",
                "WFWorkflowActionParameters": {
                    "Input": {
                        "Value": {"Type": "ExtensionInput"},
                        "WFSerializationType": "WFTextTokenAttachment",
                    },
                    "Script": action_script(),
                    "UUID": "7F8C15EC-2BF2-4772-A3F8-D2588A48C543",
                },
            }
        ],
    }


if __name__ == "__main__":
    BUILD.mkdir(exist_ok=True)
    (BUILD / "unsigned.shortcut").write_bytes(
        plistlib.dumps(workflow(), fmt=plistlib.FMT_BINARY)
    )
