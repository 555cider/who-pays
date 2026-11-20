#!/usr/bin/env bash
# macOS: double-click to run the app (Finder opens .command files in Terminal; .sh files open in an editor)
exec bash "$(dirname "$0")/start.sh"
