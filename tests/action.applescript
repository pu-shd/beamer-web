-- Invoke the exact Shortcut action with Finder-style alias input.
on run argv
    set converter to load script (POSIX file (item 1 of argv))
    set sourcePDF to (POSIX file (item 2 of argv)) as alias
    return run script converter with parameters {{sourcePDF}, {}}
end run
