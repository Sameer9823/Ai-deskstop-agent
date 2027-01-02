# JARVIS User Guide

## Overview
JARVIS is a Windows 10/11 desktop AI voice assistant built with Electron, React, TypeScript, and the SamAI SDK. It provides a futuristic red neon themed interface with comprehensive desktop automation capabilities.

## Installation

### System Requirements
- Windows 10 (1909+) or Windows 11
- 4 GB RAM minimum (8 GB recommended)
- 2 GB free disk space
- Internet connection for AI provider APIs

### Installer Options
1. **NSIS Installer** (`JARVIS-Setup-0.1.0.exe`) - Full installation with shortcuts, uninstaller, and customizable install directory
2. **Portable** (`JARVIS-Portable-0.1.0.exe`) - No installation required, runs from any folder

### First Launch
1. Run the installer or portable executable
2. On first launch, you'll be prompted to:
   - Configure allowed folders (Documents, Downloads, Desktop by default)
   - Enter your AI provider API key
   - Grant vision consent for screenshot analysis (optional)

## Interface Guide

### Top Bar
- **Logo** - JARVIS branding
- **System Metrics** - Real-time CPU%, RAM usage
- **Voice Status** - Mic state: idle/listening/processing
- **Time/Date** - Current system time

### Left Sidebar
- **Dashboard** - Main view (default)
- **Conversations** - Chat history management
- **Agents** - Specialist agent configuration
- **Automation** - Desktop/browser automation settings
- **Files** - File operations interface
- **System Monitor** - Detailed system metrics
- **Memory** - Persistent memory management
- **Settings** - Application configuration
- **SamAI Status** - Runtime connection status

### Center Stage
- **Background** - Animated backdrop with robot on glowing platform
- **Greeting Bubble** - Contextual welcome message
- **Chat History** - Scrolling conversation with syntax highlighting
- **Waveform** - Real-time audio visualization

### Composer (Bottom Center)
- **Mic Button** - Push-to-talk voice input
- **Text Input** - Type messages
- **Send/Stop Pill** - Send message or stop generation

### Right Panel
- **Current Task** - Active task description
- **Active Agent** - Currently selected specialist agent
- **Quick Actions** - 6 common actions:
  1. Open Application
  2. Search Files
  3. Web Search
  4. System Info
  5. Take Screenshot
  6. Run Command
- **Recent Activity** - Audit log of recent actions

## Core Features

### Voice Interaction
- **Push-to-Talk** - Hold mic button to speak
- **Wake Word** - "Hey JARVIS" (off by default, enable in Settings)
- **Interruption** - Speak while JARVIS is responding to interrupt
- **Mic Consent** - Required on first use

### Chat & History
- Persistent conversations across restarts
- Rename/delete conversations in drawer
- Tool calls shown inline with results
- Multiple AI providers: OpenAI, Anthropic, Google, Groq, Ollama

### Desktop Automation
- **Apps**: Open/switch/close Notepad, Calculator (allowlisted)
- **Mouse**: Move, click, drag
- **Keyboard**: Type text, send hotkeys (Ctrl+S, Alt+F4, etc.)
- **Screenshots**: Capture with preview
- **Emergency Stop** - Hotkey to cancel all actions

### Browser Automation (Playwright)
- Separate browser profile for isolation
- Search, navigate, click, type, read, screenshot
- **Security**: Blocks file:, localhost, private IPs
- Never types passwords or payment details

### File Operations
- **Allowed Folders** - Configure in Settings
- **Read**: Text files, PDF, Word, Excel, PowerPoint
- **Write**: Create text files, documents, spreadsheets, presentations
- **Delete**: Moves to Recycle Bin (with approval)
- **Search**: Content search with approval

### Terminal
- Allowlisted commands only (git, npm, node, python, etc.)
- Working directory support
- Output captured and displayed

### Memory & Vision
- **Memory**: Facts, preferences, project notes with semantic search
- **Vision**: Screenshot analysis (requires consent)
- **Import/Export** - Backup and restore memory

### System Monitoring
- CPU, RAM, disk, battery, network
- Process list (top 50 by memory)
- Alerts for thresholds (memory >75%, disk >85%, battery <15%)
- Reminders with repeat schedules
- Background tasks with progress/cancel

### Approvals & Security
- **All mutating actions require approval** - Deny button focused by default
- **Audit log** - Every action recorded
- **Automation disable switch** - Instantly blocks all actions
- **Secrets never leave renderer** - API keys stay in main process
- **File/web/screen content untrusted** - Approval required after reading

## Settings

### AI Provider
Select provider and model:
- OpenAI (GPT-4, GPT-3.5)
- Anthropic (Claude 3)
- Google (Gemini)
- Groq (Llama, Mixtral)
- Ollama (local models)

### Allowed Folders
Add/remove folders JARVIS can access for file operations.

### Automation Toggle
Master switch to disable all automation actions.

### Vision Consent
Enable/disable screenshot analysis consent.

### Wake Word
Enable "Hey JARVIS" detection (checks Porcupine license).

## Keyboard Shortcuts
- `Ctrl+Shift+J` - Focus composer
- `Escape` - Stop generation / close dialogs
- `Ctrl+Enter` - Send message
- `Ctrl+K` - Open command palette (coming later)

## Troubleshooting

### "API key not set"
Configure in Settings → AI Provider or enter during first launch.

### "Automation disabled"
Check Settings → Automation toggle.

### "Vision consent not granted"
Enable in Settings → Vision Consent.

### "Outside allowed folders"
Add folder in Settings → Allowed Folders.

### "Command not allowed"
Only allowlisted commands can run. Modify in Settings → Automation.

### High memory usage
Close unused conversations, clear memory, or restart.

## Privacy & Security
- No telemetry or data collection
- API keys stored locally in OS credential store
- File contents only sent to AI provider after explicit approval
- Screenshots never uploaded without consent
- All actions audited locally

## Support
- GitHub: https://github.com/Sameer9823/Ai-deskstop-agent
- Issues: Report bugs and feature requests
- License: MIT

## Changelog

### v0.1.0 (Current)
- Red neon UI with animated robot
- Voice chat with push-to-talk and wake word
- Desktop automation (apps, mouse, keyboard)
- Browser automation (Playwright)
- File operations with approvals
- Terminal with allowlist
- Memory with semantic search
- Vision screenshot analysis
- System monitoring with alerts
- Reminders and background tasks
- Windows installer (NSIS + Portable)