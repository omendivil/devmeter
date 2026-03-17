# DevMeter Context Monitor — Design Spec

**Date:** 2026-03-17
**Status:** Approved
**Author:** Omar + Claude

## Summary

DevMeter is a cross-platform menu bar app that monitors Claude Code's context window usage in real-time. It warns users when auto-compact is approaching so they can save important decisions before conversation context is compressed.

## Problem

When Claude Code's context window fills up, it auto-compacts — summarizing the conversation to free space. Specific details, nuances, and in-progress decisions can be lost. Users have no visibility into how full their context is or when compaction will happen, leading to unexpected loss of conversational context mid-task.

## Solution

A lightweight menu bar app that:
- Displays context window usage as a percentage or mini horizontal bar
- Warns at configurable thresholds (default 80%, 90%) via native notifications
- Alerts when auto-compact fires
- Requires zero API calls — all data is local

## Menu Bar Presence

### Display Modes (user chooses in settings)

**Percentage mode:** Shows `42%` as text in the menu bar, like macOS battery percentage.

**Bar mode:** A small horizontal bar (~40px wide) that fills left-to-right. A thin vertical line marks the 80% threshold.

### Color Coding

| Context Used | Color   | Notes |
|-------------|---------|-------|
| 0–79%       | Teal/green | Safe zone |
| 80–89%      | Amber   | Warning — matches first notification threshold |
| 90%+        | Red     | Critical — matches second notification threshold |
| No session  | Gray (dimmed) | No active Claude Code session detected |

### Visual Style

**Dark mode (default):** Current zinc-900 aesthetic. Clean, minimal, solid colors.

**Light mode:** Frosted glass / glossy look. The meter bar has a subtle glass reflection — a soft shine or highlight that sweeps across the fill. Inspired by macOS Sonoma widget styling. The popover background uses a translucent/frosted effect with backdrop blur.

The app respects system theme preference and switches automatically.

## Popover (Click Menu Bar Icon)

Anchored directly below the tray icon (not floating in screen center).

### Layout

```
┌─────────────────────────────────┐
│  DevMeter              [⚙]     │
│  Claude Code                    │
│                                 │
│  ████████████████░░░░|░░░░░░░  │
│                       ^ 80%     │
│                                 │
│  124k / 1M tokens      87.6%   │
│  Model: Opus 4.6               │
│  Session: 45m                   │
│                                 │
│  (?) What is context?           │
│  (?) What happens at 80%?       │
│  (?) What should I do?          │
│  (?) What is auto-compact?      │
│                                 │
│  ● Connected — updated 3s ago   │
└─────────────────────────────────┘
```

### Info Sections

Collapsed by default with `(?)` toggles. Subtle zinc-700 text.

- **What is context?** — "Claude reads your entire conversation each time it responds. The context window is how much it can hold at once. Opus has a 1M token limit (~750k words)."

- **What happens at 80%?** — "This is DevMeter's warning threshold. After this point, auto-compact can trigger at any time, compressing your conversation into a summary. Specific details, nuances, and in-progress decisions may be lost."

- **What should I do?** — "Before context compresses, save important decisions: ask Claude to write them to CLAUDE.md, commit your work, or use /memory to persist key context."

- **What is auto-compact?** — "When the context window fills up, Claude Code automatically summarizes the conversation to free space. Your CLAUDE.md files are re-read fresh, but anything only discussed in conversation may be simplified or lost."

On first launch, info sections are expanded once, then collapsed for subsequent uses.

## Notifications & Alerts

Cross-platform native notifications via Tauri's notification plugin.

### Threshold Alerts

| Trigger | Message |
|---------|---------|
| ~80% used | "Context at 80% — consider saving important decisions to CLAUDE.md or memory before auto-compact" |
| ~90% used | "Context nearly full — auto-compact imminent. Wrap up current work now." |
| Post-compact | "Context was compressed. Previous conversation details may be summarized." |

### Behavior

- Each threshold fires only once per session (no spam)
- Thresholds are customizable in settings (default: 80%, 90%)
- Notifications can be disabled entirely
- Post-compact notification always fires (separate toggle)

## Data Pipeline

### Architecture

```
Claude Code
    │
    ├── statusLine script ──→ ~/.devmeter/context.json ──→ [file watcher] ──→ Tauri backend
    │   (real-time, opt-in)
    │
    └── PostCompact hook ──→ ~/.devmeter/events.jsonl ──→ [file watcher] ──→ Tauri backend
        (always enabled)
```

### Data Sources

**Status Line (Approach A — opt-in, real-time):**

DevMeter writes a shell script to `~/.devmeter/statusline.sh` and adds a `statusLine` entry to the user's `~/.claude/settings.json`. The script receives a JSON payload from Claude Code after every assistant message and writes it to `~/.devmeter/context.json`.

**Conflict handling:** Before modifying settings, DevMeter checks if a `statusLine` entry already exists. If one is found, DevMeter warns the user and offers to either: (a) wrap the existing script so both run, or (b) skip statusLine setup and fall back to hooks-only mode. DevMeter never silently overwrites an existing statusLine config.

Payload includes:
- `context_window.total_input_tokens`
- `context_window.total_output_tokens`
- `context_window.context_window_size`
- `context_window.used_percentage`
- `context_window.remaining_percentage`
- `context_window.current_usage.input_tokens`
- `context_window.current_usage.output_tokens`
- `context_window.current_usage.cache_creation_input_tokens`
- `context_window.current_usage.cache_read_input_tokens`
- `cost.total_cost_usd`
- `model.id`, `model.display_name`
- `session_id`

**Hooks (Approach B — always enabled):**

Registers a `PostCompact` hook in the user's global `~/.claude/settings.json` (not project-level) so it fires across all projects. The hook writes compaction events to `~/.devmeter/events.jsonl`. Each event includes session ID, timestamp, and trigger type (manual/auto).

**Hook conflict handling:** Claude Code hooks are an array — DevMeter appends its hook entry without removing existing hooks. On uninstall/disable, DevMeter removes only its own entry.

**Fallback (Approach C — if A and B fail):**

Polls `~/.claude/stats-cache.json` for aggregate usage stats. Since this file contains cumulative daily stats rather than per-session context window data, the fallback UI shows "Claude Code session active — enable real-time tracking for context details" instead of attempting to derive a context percentage from aggregate data.

### File Watching

The Rust backend uses the `notify` crate to watch `~/.devmeter/context.json` and `~/.devmeter/events.jsonl` for filesystem change events. No polling loops — event-driven.

## First Launch Setup Flow

1. **Detect Claude Code** — check for `~/.claude/` directory
   - Not found → "Install Claude Code first" screen with link
   - Found → proceed to step 2

2. **Permission prompt** — explain what DevMeter does:
   - "DevMeter can track your context usage in real-time by adding a small config entry to your Claude Code settings. This writes a lightweight JSON file after each message — no data leaves your machine."
   - **[Enable Real-Time Tracking]** → writes statusLine script + adds to Claude settings + registers hooks
   - **[Basic Mode]** → registers hooks only (compaction alerts, less granular)
   - Info text explaining the difference between modes

3. **Confirmation** — "DevMeter is set up. Start a Claude Code session and you'll see your context usage appear."

## Codebase Changes

### Keep (reuse)
- Tauri shell — system tray, popover window, notification plugin, autostart
- `MeterBar` component — repurpose for context bar, add 80% threshold line
- Zustand store pattern
- Tray icon color-shifting logic

### Change
- `types.ts` — replace `UsageData`/`QuotaWindow` with `ContextData`, `CompactEvent`
- `polling.rs` → `watcher.rs` — replace OAuth fetch loop with `notify` file watcher
- `lib.rs` — add setup Tauri commands (write statusline script, modify Claude settings, register hooks)
- `App.tsx` — replace usage meters with context meter + info sections + setup flow
- `stores/usage.ts` → `stores/context.ts` — new store shape for context window data

### Remove
- `keychain.rs` — no OAuth token reading
- `oauth.rs` — no API calls
- `jsonl.rs` — no JSONL parsing
- All OAuth/API-related Cargo dependencies (`reqwest` for OAuth, `security-framework`)

### Add
- `notify` crate — filesystem watching
- `~/.devmeter/` directory — statusline script, context JSON, event log
- Setup flow UI components
- Info section components

## Settings

Accessible via gear icon in popover:
- Display mode: percentage / bar
- Warning threshold: slider (default 80%)
- Critical threshold: slider (default 90%)
- Enable/disable notifications
- Enable/disable post-compact notification
- Re-run setup (switch between real-time and basic mode)

## Future Considerations (Not In Scope)

- API-based usage quota tracking (pending Anthropic approval — see `docs/anthropic-pitch-draft.md`)
- Multiple simultaneous session tracking
- Historical usage graphs over time
- Windows/Linux support (Tauri handles this, but testing is future work)
