# DevMeter

A lightweight menu bar app that monitors your Claude Code context window usage in real-time. Get warned before auto-compact compresses your conversation — save important decisions before they're summarized away.

## Features

- Real-time context window meter in your menu bar (percentage or mini bar)
- Native notifications at configurable thresholds (default 80%, 90%)
- Auto-compact alerts when context is compressed
- Educational info sections explaining context, auto-compact, and what to do
- Dark mode with frosted glass light mode support
- Zero API calls — all data stays local

## How It Works

DevMeter integrates with Claude Code through two mechanisms:

1. **StatusLine** (opt-in) — adds a small config entry to Claude Code that writes context data to a local JSON file after every message
2. **Hooks** (always enabled) — registers a PostCompact hook that alerts when context is compressed

## Tech Stack

- Tauri 2.0 (Rust backend)
- React 19 + TypeScript
- Zustand (state management)
- Tailwind CSS 4
- notify crate (filesystem watching)

## Development

```bash
npm install
npm run tauri dev
```

## Build

```bash
npm run tauri build
```
