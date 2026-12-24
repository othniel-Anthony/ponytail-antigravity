---
name: ponytail-panel
description: Companion skill for the Ponytail Panel Antigravity plugin. Use when the user asks to open the Ponytail side-pane panel, check current Antigravity session usage (turns, tokens, tool calls, elapsed time), check remaining Antigravity account quota via agy CLI, or persist their default Ponytail mode across conversations. Works alongside the upstream ponytail plugin.
---

# Ponytail Panel

Companion interface for [Ponytail](https://github.com/DietrichGebert/ponytail) in Google Antigravity.

**Prerequisite:** Install upstream [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) first — this plugin does **not** include `rules/AGENTS.md` or the `/ponytail*` skills.

## Tools (MCP server: `panel`)

- `open_panel` — Opens the side-pane UI with mode/command buttons, remaining quota, current conversation stats, and optional Claude Code ledger totals.
- `get_board` — Refreshes session stats, forces a fresh `agy usage --json` quota fetch (bypasses the 30s cache), and reads local CSV ledgers in `~/.config/ponytail/band/`.
- `set_mode` — Persists `defaultMode` (`lite`, `full`, `ultra`, or `off`) to Ponytail's `config.json` so `SessionStart` applies it to every new conversation.

## Default Mode Resolution

1. `PONYTAIL_DEFAULT_MODE` environment variable
2. `%APPDATA%\ponytail\config.json` (Windows) or `$XDG_CONFIG_HOME/ponytail/config.json` / `~/.config/ponytail/config.json`
3. Fallback: `full`

Typing `/ponytail <mode>` in chat only changes the current conversation; use the panel's mode buttons or `set_mode` to persist it.

## Usage & Quota Sources

- **Remaining quota:** `agy usage --json` (optional; requires Antigravity CLI signed in with a plan login, not a raw Gemini API key).
- **This conversation:** tracked in `active-session.json` by `hooks/session-start.mjs` and `hooks/track-session.mjs`, reading the conversation's `transcript_full.jsonl` (or latest `transcript.jsonl` under `~/.gemini/antigravity/brain`).
- **Total breakdown / Recent sessions:** reads Claude Code CSV ledgers from `~/.config/ponytail/band/`.

## Working with Upstream Ponytail

Install this plugin alongside `DietrichGebert/ponytail` (which provides `rules/AGENTS.md` and the `/ponytail*` skills). If you previously patched upstream `ponytail` with an inline panel/hook, remove those edits so Antigravity doesn't open duplicate panels.
