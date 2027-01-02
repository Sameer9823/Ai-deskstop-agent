# JARVIS (Phase 1)

A Windows 10/11 desktop AI voice assistant built with Electron, React, TypeScript, and the SamAI SDK.

## Quick Start

### Prerequisites
- Node.js 20+
- Windows 10/11
- An API key from one of the supported providers

### Installation

```powershell
# Clone and install
git clone <repo-url>
cd ai-deskstop
npm install

# Configure environment (choose one provider)
# Option 1: OpenAI
$env:JARVIS_PROVIDER="openai"
$env:JARVIS_MODEL="gpt-4o"
$env:OPENAI_API_KEY="sk-..."

# Option 2: Anthropic
$env:JARVIS_PROVIDER="anthropic"
$env:JARVIS_MODEL="claude-sonnet-4-6"
$env:ANTHROPIC_API_KEY="sk-ant-..."

# Option 3: Google Gemini
$env:JARVIS_PROVIDER="google"
$env:JARVIS_MODEL="gemini-1.5-pro"
$env:GOOGLE_API_KEY="..."

# Option 4: Groq
$env:JARVIS_PROVIDER="groq"
$env:JARVIS_MODEL="llama-3.1-70b-versatile"
$env:GROQ_API_KEY="gsk_..."

# Option 5: Ollama (local, no API key needed)
$env:JARVIS_PROVIDER="ollama"
$env:JARVIS_MODEL="llama3.1"
# Optional: $env:OLLAMA_BASE_URL="http://localhost:11434/v1"

# Start the app
npm start
```

### Development

```powershell
# Run with hot reload
npm run dev

# Type check
npm run typecheck

# Run tests
npm test

# Build for production
npm run build
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `JARVIS_PROVIDER` | Yes | Provider: `openai`, `anthropic`, `google`, `groq`, `ollama` |
| `JARVIS_MODEL` | Yes | Model ID for the chosen provider |
| `OPENAI_API_KEY` | For OpenAI | OpenAI API key |
| `ANTHROPIC_API_KEY` | For Anthropic | Anthropic API key |
| `GOOGLE_API_KEY` | For Google | Google AI Studio API key |
| `GROQ_API_KEY` | For Groq | Groq API key |
| `OLLAMA_BASE_URL` | No | Custom Ollama endpoint (default: http://localhost:11434/v1) |

## Architecture

```
Renderer (React, sandboxed) → Preload (contextBridge) → Main (Electron) → UtilityProcess (SamAI Runtime)
```

- **Renderer**: UI only, no Node.js access, strict CSP
- **Preload**: Typed IPC allowlist via `contextBridge`
- **Main**: Window lifecycle, global shortcuts, IPC router
- **Runtime**: SamAI SDK, API keys, tool execution, sessions

## Features (Phase 1)

- ✅ Futuristic dashboard with sidebar, orb, chat, activity panel, top bar
- ✅ Dark navy/electric blue/cyan theme with reduced motion support
- ✅ Animated orb states: idle, processing, executing, error
- ✅ Streaming chat with SamAI SDK agent
- ✅ Persistent sessions (FileSessionStore)
- ✅ Stop button to cancel running replies
- ✅ Provider/model via environment variables (5 providers)
- ✅ One read-only tool: `get_system_info` (RAM, CPU, uptime)
- ✅ System metrics in top bar (CPU, RAM, network)
- ✅ Runtime status indicator
- ✅ Microphone toggle (UI only, voice in Phase 3)
- ✅ TypeScript strict mode, full type safety

## Coming Later (Phase 2+)

- Voice pipeline (wake word, STT, TTS, realtime)
- Desktop automation (nut.js, app control, mouse/keyboard)
- Browser automation (Playwright)
- File operations (read/write/search/organize)
- Vision (screenshot, OCR, screen analysis)
- Memory/RAG (vector store, graph memory)
- Multi-agent handoffs
- Approval gates for sensitive tools
- Windows installer (electron-builder)

## Project Structure

```
src/
├── main.ts           # Electron main process
├── preload.ts        # Secure IPC bridge
├── runtime.ts        # SamAI runtime (utilityProcess)
├── ui.tsx            # React entry point
├── App.tsx           # Main dashboard component
├── ui.css            # Tailwind + custom styles
├── shared/
│   ├── types.ts      # Shared TypeScript types
│   └── utils.ts      # Utility functions
└── ui/components/    # shadcn/ui-style components
```

## Testing

Tests run the compiled runtime in a simulated utilityProcess:

```bash
npm test
```

Covers:
- Missing `JARVIS_MODEL` environment variable
- Unreachable provider (invalid API key)

## License

MIT