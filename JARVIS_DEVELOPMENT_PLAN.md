# JARVIS — Next-Generation Desktop AI Voice Agent
## Complete Development Plan Based on SamAI SDK v0.3.8

---

## 1. SAMAI SDK CAPABILITY AUDIT

### 1.1 Core Architecture (What We Have)

| Component | API | Status |
|-----------|-----|--------|
| **Client** | `createClient({ provider, inputGuardrails?, outputGuardrails? })` | ✅ Ready |
| **Providers** | `openai()`, `anthropic()`, `google()`, `groq()`, `mistral()`, `ollama()`, `azureOpenAI()`, `bedrock()` | ✅ 8 providers |
| **Agents** | `defineAgent({ name, instructions, model, tools?, handoffs?, outputSchema?, guardrails?, maxTurns? })` | ✅ Ready |
| **Execution** | `runAgent(client, agent, input, options?)`, `runAgentStream()` | ✅ Full tool loop, handoffs, sessions, checkpoints |
| **Tools** | `defineTool({ name, description, parameters: zod, execute, requiresApproval?, timeoutMs?, rawJsonSchema? })` | ✅ Type-safe with validation |
| **Handoffs** | `buildHandoffTools(agents[])`, synthetic `handoff_to__<name>` tools | ✅ Loop prevention built-in |
| **Sessions** | `createSession(id, store, { maxMessages? })`, `InMemorySessionStore`, `FileSessionStore`, `RedisSessionStore`, `SqliteSessionStore` | ✅ Persistent history |
| **Checkpoints** | `FileCheckpointStore`, `InMemoryCheckpointStore`, `resumeAgent()`, `resumeAgentStream()` | ✅ Resumable runs |
| **Tracing** | `RunTrace`, `recordEvent()`, `renderTraceHTML()`, `exportRunTraceToOtel()` | ✅ Full observability |
| **Guardrails** | PII (block/redact), Prompt Injection, Schema validation, Budget (tokens/cost), Dangerous tools | ✅ Input/Output/Tool stages |
| **Resilience** | `createResilientProvider([providers], { timeout, retry, fallback })`, `withConcurrencyLimit`, `withRateLimit` | ✅ Production-grade |
| **MCP** | `createMCPClient({ transport: stdio|http|sse, toolPrefix?, requiresApproval? })` | ✅ Local & remote servers |
| **Sandbox** | `createSandbox({ dir?, timeoutMs?, maxOutputBytes?, env? })` → `runCode({ language, code })` | ✅ JS/Python/Bash isolation |
| **Code Tools** | `createCodeExecutionTool()`, `createSandboxTools()` (execute_code, write_file, read_file, list_files) | ✅ Long-horizon coding |
| **Web Search** | `createWebSearchTool({ provider: tavily|brave, apiKey?, maxResults? })` | ✅ Real search APIs |
| **RAG/Vector** | `InMemoryVectorStore`, `PineconeVectorStore`, `createRetrievalTool({ embeddings, store })`, `embedChunks()` | ✅ Full RAG pipeline |
| **Embeddings** | `openaiEmbeddings({ model: text-embedding-3-small, apiKey?, baseURL? })` | ✅ OpenAI-compatible |
| **Graph Memory** | `enableGraphMemory({ driver, userId })`, `createFeedEngine()`, self-correction, fact lifecycle | ✅ Neo4j-based long-term memory |
| **Voice (Pipeline)** | `pipelineVoice({ stt, llm, tts })`, `ConversationEngine` (barge-in), `useVoiceAgent()` React hook | ✅ Composable pipeline |
| **Voice (Realtime)** | `createRealtimeSession({ model, voice, instructions, tools?, apiKey?, baseURL? })` → WebSocket | ✅ OpenAI Realtime API |
| **Voice (TTS/STT)** | `generateSpeech({ input, voice, model, format, speed })`, `transcribeAudio({ audio, model, language })` | ✅ OpenAI audio endpoints |
| **Testing** | `createMockProvider()`, `MockProvider` | ✅ Unit test support |

### 1.2 Gaps for JARVIS Requirements

| Requirement | SDK Coverage | Gap | Adapter Strategy |
|-------------|--------------|-----|------------------|
| **Wake-word detection** | ❌ Not in SDK | Need Porcupine/Picovoice or custom | External library + IPC to SamAI runtime |
| **Windows desktop automation** | ❌ Not in SDK | Need nut.js, Windows APIs, PowerShell | Build as SamAI tools (modular) |
| **Browser automation (Playwright)** | ❌ Not in SDK | Need Playwright integration | Build as SamAI tools + MCP server option |
| **File system operations (OS-level)** | ⚠️ Sandbox only | Sandbox is isolated temp dir | Build OS file tools with permission gates |
| **Screen capture / OCR / Vision** | ❌ Not in SDK | Need screenshot + vision model | Build as SamAI tools + vision-capable provider |
| **System monitoring (CPU, RAM, GPU)** | ❌ Not in SDK | Need native Node.js modules | Build as SamAI tools |
| **Application control (open/close/switch)** | ❌ Not in SDK | Need Windows APIs | Build as SamAI tools |
| **Global hotkeys / Push-to-talk** | ❌ Not in SDK | Need Electron globalShortcut | Electron main process → IPC to runtime |
| **Audio device management** | ❌ Not in SDK | Need microphone selection, VAD | Electron + WebRTC / native modules |
| **Windows installer / packaging** | ❌ Not in SDK | Need electron-builder | Standard Electron packaging |
| **Secure IPC (renderer ↔ main ↔ runtime)** | ❌ Not in SDK | Need custom architecture | Electron preload + contextBridge + WebSocket |

### 1.3 SDK Version Lock
- **Target**: `samai-sdk@0.3.8` (current latest)
- **Peer dependencies to install**: `openai`, `@anthropic-ai/sdk`, `@google/generative-ai`, `zod`, `@modelcontextprotocol/sdk`, `better-sqlite3`, `ioredis`, `ws`, `neo4j-driver`, `@deepgram/sdk`, `elevenlabs`
- **Upgrade strategy**: Pin exact version, test against CHANGELOG before upgrading

---

## 2. PROPOSED TECHNICAL ARCHITECTURE

### 2.1 High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        ELECTRON DESKTOP APPLICATION                          │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────────────────────┐  │
│  │  RENDERER    │    │   PRELOAD    │    │         MAIN PROCESS          │  │
│  │  (React UI)  │◄───│  (contextBridge)     │  │  JARVIS GATEWAY      │   │  │
│  │              │    │  Secure IPC  │    │  │  (Node.js Service)   │   │  │
│  │  - Orb UI    │    │  Allowlist   │    │  │                      │   │  │
│  │  - Chat      │    │              │    │  │  ┌────────────────┐  │   │  │
│  │  - Settings  │    │              │    │  │  │ SamAI SDK        │  │   │  │
│  │  - History   │    │              │    │  │  │ Runtime          │  │   │  │
│  │  - Voice     │    │              │    │  │  │                  │  │   │  │
│  └──────────────┘    └──────────────┘    │  │  │  - Client        │  │   │  │
│         │                   │             │  │  │  - Agents        │  │   │  │
│         │                   │             │  │  │  - Tools         │  │   │  │
│         ▼                   ▼             │  │  │  - Sessions      │  │   │  │
│  ┌─────────────────────────────────────┐  │  │  │  - Memory        │  │   │  │
│  │       WEBSOCKET / IPC BRIDGE        │  │  │  │  - Voice         │  │   │  │
│  │   (Typed events, request/response)  │  │  │  │  - Tracing       │  │   │  │
│  └─────────────────────────────────────┘  │  │  │  - Guardrails    │  │   │  │
│                                           │  │  └────────┬─────────┘  │   │  │
│                                           │  │           │            │   │  │
│                                           │  │  ┌────────▼────────┐  │   │  │
│                                           │  │  │ TOOL REGISTRY   │  │   │  │
│                                           │  │  │ (Desktop Tools) │  │   │  │
│                                           │  │  │                 │  │   │  │
│                                           │  │  │ - App Control   │  │   │  │
│                                           │  │  │ - Mouse/Keyboard│  │   │  │
│                                           │  │  │ - Screen/Vision │  │   │  │
│                                           │  │  │ - Browser       │  │   │  │
│                                           │  │  │ - Files         │  │   │  │
│                                           │  │  │ - Terminal      │  │   │  │
│                                           │  │  │ - System        │  │   │  │
│                                           │  │  └────────┬────────┘  │   │  │
│                                           │  │           │            │   │  │
│                                           │  │  ┌────────▼────────┐  │   │  │
│                                           │  │  │ AUTOMATION      │  │   │  │

### 2.2 Process Separation & Security Model

| Process | Responsibilities | OS Access | SamAI Access |
|---------|------------------|-----------|--------------|
| **Renderer** | UI only (React, Orb, Chat, Settings) | **NONE** | Via IPC only |
| **Preload** | Secure bridge (contextBridge, typed IPC) | **NONE** | Validates all messages |
| **Main** | Window lifecycle, global shortcuts, tray, audio devices, IPC router | Limited (audio, shortcuts) | Routes to Gateway |
| **Gateway (Node Service)** | SamAI SDK runtime, tool execution, voice pipeline, automation services | **FULL** (sandboxed per tool) | **Direct** - owns SDK instance |

**Security Principles:**
- Renderer **never** receives `require('electron')`, `node:fs`, `node:child_process`, or raw API keys
- All tool execution happens in Gateway with permission checks
- Tool inputs validated by zod schemas **before** execution
- Approval gates (`requiresApproval`) enforced at tool-loop level
- File system access restricted to user-configured allowed directories
- Command execution via allowlisted PowerShell scripts only

### 2.3 Communication Layer

```
Renderer (React)          Preload (contextBridge)         Main (IPC Router)         Gateway (WebSocket)
     │                          │                              │                          │
     ├─ jarvis:chat:send ──────►│                              │                          │
     │                          ├─ ipcMain.handle ────────────►│                          │
     │                          │                              ├─ WS.send({type, payload})►│
     │                          │                              │                          │
     │                          │                              │◄─ WS.on('event') ────────┤
     │                          │                              │                          │
     │◄─ jarvis:event:receive ──┤                              │                          │
     │                          │                              │                          │
```

**Event Types:**
- `chat:user_message` / `chat:assistant_delta` / `chat:assistant_complete`
- `tool:started` / `tool:completed` / `tool:approval_requested`
- `agent:handoff` / `agent:thinking` / `agent:error`
- `voice:listening` / `voice:processing` / `voice:speaking` / `voice:interrupted`
- `system:metrics` / `system:notification`
- `settings:update` / `settings:get`

---

## 3. PROJECT FOLDER STRUCTURE (Part 1)

```
d:\ai-deskstop\
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── release.yml
├── docs/
│   ├── architecture.md
│   ├── api-reference.md
│   └── security-model.md
├── scripts/
│   ├── build.js
│   ├── dev.js
│   └── package-windows.js
├── src/
│   ├── main/                          # Electron Main Process
│   │   ├── index.ts                   # Entry point
│   │   ├── window.ts                  # Window management
│   │   ├── ipc/
│   │   │   ├── handlers.ts            # IPC handlers (renderer ↔ main)
│   │   │   ├── channels.ts            # Channel definitions (typed)
│   │   │   └── gateway-client.ts      # WebSocket client to Gateway
│   │   ├── shortcuts.ts               # Global shortcuts (wake word, PTT)
│   │   ├── tray.ts                    # System tray
│   │   ├── audio/
│   │   │   ├── devices.ts             # Microphone/speaker enumeration
│   │   │   └── capture.ts             # Audio capture for STT
│   │   └── preload/
│   │       └── index.ts               # contextBridge exports
│                                           │  │  │ SERVICES        │  │   │  │

### 3. PROJECT FOLDER STRUCTURE (Part 2 - Gateway)

```
│   ├── gateway/                       # JARVIS Gateway (Node.js Service)
│   │   ├── index.ts                   # Entry point (WebSocket server)
│   │   ├── samai/
│   │   │   ├── client.ts              # SamAI Client factory
│   │   │   ├── providers.ts           # Provider configuration & selection
│   │   │   ├── agents/
│   │   │   │   ├── index.ts           # Agent registry
│   │   │   │   ├── orchestrator.ts    # Main JARVIS Orchestrator Agent
│   │   │   │   ├── desktop.ts         # Desktop Agent
│   │   │   │   ├── browser.ts         # Browser Agent
│   │   │   │   ├── files.ts           # File Management Agent
│   │   │   │   ├── coding.ts          # Coding Agent
│   │   │   │   ├── vision.ts          # Vision Agent
│   │   │   │   ├── system.ts          # System Agent
│   │   │   │   └── personal.ts        # Personal Assistant Agent
│   │   │   ├── tools/
│   │   │   │   ├── index.ts           # Tool registry
│   │   │   │   ├── desktop/
│   │   │   │   │   ├── applications.ts
│   │   │   │   │   ├── mouse-keyboard.ts
│   │   │   │   │   ├── screen.ts
│   │   │   │   │   └── windows.ts
│   │   │   │   ├── browser/
│   │   │   │   │   ├── playwright.ts
│   │   │   │   │   ├── navigation.ts
│   │   │   │   │   ├── extraction.ts
│   │   │   │   │   └── forms.ts
│   │   │   │   ├── files/
│   │   │   │   │   ├── search.ts
│   │   │   │   │   ├── read.ts
│   │   │   │   │   ├── write.ts
│   │   │   │   │   ├── organize.ts
│   │   │   │   │   └── pdf.ts
│   │   │   │   ├── terminal/
│   │   │   │   │   ├── powershell.ts
│   │   │   │   │   └── command.ts
│   │   │   │   ├── system/
│   │   │   │   │   ├── monitoring.ts
│   │   │   │   │   └── processes.ts
│   │   │   │   └── vision/
│   │   │   │       ├── screenshot.ts
│   │   │   │       ├── ocr.ts
│   │   │   │       └── analysis.ts
│                                           │  │  │ (Native Node)   │  │   │  │
│                                           │  │  │                 │  │   │  │
│                                           │  │  │ - nut.js        │  │   │  │

### 3. PROJECT FOLDER STRUCTURE (Part 3 - Gateway continued)

```
│   │   │   ├── sessions/
│   │   │   │   ├── store.ts           # FileSessionStore wrapper
│   │   │   │   └── manager.ts         # Session lifecycle
│   │   │   ├── memory/
│   │   │   │   ├── vector.ts          # InMemoryVectorStore + persistence
│   │   │   │   ├── graph.ts           # Neo4j GraphMemory (optional)
│   │   │   │   └── retrieval.ts       # RAG pipeline
│   │   │   ├── voice/
│   │   │   │   ├── pipeline.ts        # pipelineVoice + ConversationEngine
│   │   │   │   ├── realtime.ts        # createRealtimeSession
│   │   │   │   ├── stt.ts             # Deepgram / OpenAI transcription
│   │   │   │   ├── tts.ts             # OpenAI / ElevenLabs TTS
│   │   │   │   └── vad.ts             # Voice Activity Detection
│   │   │   ├── guardrails/
│   │   │   │   ├── permissions.ts     # Permission level enforcement
│   │   │   │   ├── approval.ts        # Human approval gates
│   │   │   │   └── safety.ts          # PII, prompt injection, dangerous tools
│   │   │   ├── tracing/
│   │   │   │   ├── collector.ts       # RunTrace collection
│   │   │   │   └── exporter.ts        # HTML / OpenTelemetry
│   │   │   └── checkpoints/
│   │   │       └── store.ts           # FileCheckpointStore
│   │   ├── automation/
│   │   │   ├── desktop/
│   │   │   │   ├── nutjs.ts           # nut.js wrapper
│   │   │   │   ├── windows-api.ts     # Native Windows APIs (ffi-napi)
│   │   │   │   └── powershell.ts      # PowerShell execution
│   │   │   ├── browser/
│   │   │   │   └── playwright.ts      # Playwright manager
│   │   │   ├── files/
│   │   │   │   └── filesystem.ts      # Safe file operations
│   │   │   └── vision/
│   │   │       ├── screenshot.ts      # Sharp / screenshot-desktop
│   │   │       └── ocr.ts             # Tesseract.js
│   │   ├── config/
│   │   │   ├── schema.ts              # Zod config schema
│   │   │   ├── loader.ts              # Load/validate config
│   │   │   └── defaults.ts            # Default configuration
│   │   ├── permissions/
│   │   │   ├── manager.ts             # Permission requests & grants
│   │   │   ├── levels.ts              # Level 1/2/3 definitions
│   │   │   └── audit.ts               # Audit logging
│   │   └── utils/
│   │       ├── logger.ts
│   │       ├── errors.ts
│   │       └── ipc.ts
│                                           │  │  │ - Playwright    │  │   │  │
│                                           │  │  │ - PowerShell    │  │   │  │
│                                           │  │  │ - FFmpeg/Sharp  │  │   │  │
│                                           │  │  │ - System APIs   │  │   │  │
│                                           │  │  └────────────────┘  │   │  │

### 3. PROJECT FOLDER STRUCTURE (Part 4 - Renderer & Shared)

```
│   ├── renderer/                      # React Frontend
│   │   ├── index.html
│   │   ├── main.tsx                   # React entry
│   │   ├── App.tsx
│   │   ├── styles/
│   │   │   ├── globals.css
│   │   │   ├── variables.css
│   │   │   └── tailwind.css
│   │   ├── components/
│   │   │   ├── ui/                    # shadcn/ui components
│   │   │   ├── orb/
│   │   │   │   ├── JarvisOrb.tsx      # Central animated orb
│   │   │   │   ├── OrbStates.ts       # State definitions
│   │   │   │   └── animations/        # Framer Motion variants
│   │   │   ├── sidebar/
│   │   │   │   ├── Sidebar.tsx
│   │   │   │   ├── Navigation.tsx
│   │   │   │   └── sections/
│   │   │   ├── chat/
│   │   │   │   ├── ChatArea.tsx
│   │   │   │   ├── MessageList.tsx
│   │   │   │   ├── MessageBubble.tsx
│   │   │   │   ├── InputBar.tsx
│   │   │   │   └── ToolCallDisplay.tsx
│   │   │   ├── voice/
│   │   │   │   ├── VoiceControls.tsx
│   │   │   │   ├── Waveform.tsx
│   │   │   │   └── WakeWordIndicator.tsx
│   │   │   ├── panels/
│   │   │   │   ├── ActiveAgent.tsx
│   │   │   │   ├── CurrentTask.tsx
│   │   │   │   ├── ExecutionSteps.tsx
│   │   │   │   ├── ToolActivity.tsx
│   │   │   │   └── SystemNotifications.tsx
│   │   │   ├── topbar/
│   │   │   │   ├── TopBar.tsx
│   │   │   │   ├── SystemMetrics.tsx
│   │   │   │   ├── ConnectionStatus.tsx
│   │   │   │   └── MicrophoneStatus.tsx
│   │   │   └── settings/
│   │   │       ├── SettingsModal.tsx
│   │   │       ├── tabs/
│   │   │       └── forms/
│   │   ├── hooks/
│   │   │   ├── useJarvisSocket.ts
│   │   │   ├── useChat.ts
│   │   │   ├── useVoice.ts
│   │   │   ├── useSettings.ts
│   │   │   └── useSystemMetrics.ts
│   │   ├── stores/
│   │   │   ├── chatStore.ts           # Zustand
│   │   │   ├── settingsStore.ts
│   │   │   ├── voiceStore.ts
│   │   │   └── systemStore.ts
│   │   ├── types/
│   │   │   ├── ipc.ts                 # Shared IPC types
│   │   │   ├── chat.ts
│   │   │   ├── voice.ts
│   │   │   └── settings.ts
│   │   └── utils/
│   │       ├── cn.ts                  # classnames helper
│   │       ├── format.ts
│   │       └── animations.ts
│   │
│   ├── shared/                        # Shared types & utilities
│   │   ├── types/
│   │   │   ├── tools.ts
│   │   │   ├── agents.ts
│   │   │   ├── config.ts
│   │   │   └── events.ts
│   │   ├── schemas/
│   │   │   ├── tool-schemas.ts        # Zod schemas for all tools
│   │   │   └── config-schema.ts
│   │   └── constants.ts
│   │
│   └── test/

---

## 4. DEPENDENCY LIST

### 4.1 Production Dependencies

```json
{
  "dependencies": {
    // Core Framework
    "electron": "^30.0.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0",
    
    // SamAI SDK (Pinned)
    "samai-sdk": "0.3.8",
    
    // SamAI Peer Dependencies (install as needed)
    "openai": "^4.60.0",
    "@anthropic-ai/sdk": "^0.30.0",
    "@google/generative-ai": "^0.21.0",
    "zod": "^3.23.8",
    "@modelcontextprotocol/sdk": "^1.0.0",
    "better-sqlite3": "^11.10.0",
    "ioredis": "^5.4.0",
    "ws": "^8.18.0",
    "neo4j-driver": "^5.24.0",
    "@deepgram/sdk": "^3.0.0",
    "elevenlabs": "^1.0.0",
    
    // Desktop Automation
    "@nut-tree-fork/nut-js": "^4.2.0",
    "playwright": "^1.47.0",
    "ffi-napi": "^4.0.3",
    "ref-napi": "^3.0.3",
    "screenshot-desktop": "^1.15.0",
    "sharp": "^0.33.0",
    "tesseract.js": "^5.1.0",
    
    // System & Utilities
    "systeminformation": "^5.23.0",
    "node-pty": "^1.0.0",
    "which": "^5.0.0",
    "execa": "^9.0.0",
    
    // State Management
    "zustand": "^4.5.0",
    
    // UI & Styling
    "tailwindcss": "^3.4.0",
    "framer-motion": "^11.0.0",
    "lucide-react": "^0.440.0",
    "clsx": "^2.1.0",
    "tailwind-merge": "^2.5.0",
    "class-variance-authority": "^0.7.0",
    
    // Voice & Audio
    "@ricky0123/vad-web": "^0.0.15",
    "opus-media-recorder": "^0.1.0",

### 4.2 Development Dependencies

```json
{
  "devDependencies": {
    // Build & TypeScript
    "typescript": "^5.5.0",
    "vite": "^5.4.0",
    "@vitejs/plugin-react": "^4.3.0",
    "electron-builder": "^25.0.0",
    "tsup": "^8.2.0",
    "tsx": "^4.19.0",
    
    // Type Definitions
    "@types/node": "^22.5.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@types/uuid": "^10.0.0",
    "@types/lodash-es": "^4.17.12",
    "@types/better-sqlite3": "^7.6.0",
    
    // Testing
    "vitest": "^2.0.0",
    "@testing-library/react": "^16.0.0",
    "@testing-library/jest-dom": "^6.4.0",
    "playwright": "^1.47.0",
    "happy-dom": "^15.0.0",
    
    // Linting & Formatting
    "eslint": "^9.0.0",
    "@typescript-eslint/eslint-plugin": "^8.0.0",
    "@typescript-eslint/parser": "^8.0.0",
    "eslint-plugin-react": "^7.35.0",
    "eslint-plugin-react-hooks": "^4.6.0",
    "prettier": "^3.3.0",
    "prettier-plugin-tailwindcss": "^0.6.0",
    
    // Electron Development
    "electron-reload": "^2.0.0",

---

## 5. AGENT AND TOOL ARCHITECTURE

### 5.1 Agent Hierarchy

```
JARVIS Orchestrator (Root Agent)
│
├── Desktop Agent
│   ├── Tools: open_application, close_application, switch_window, 
│   │          click, type_text, scroll, shortcut, screenshot
│   └── Handoffs: → Browser Agent, → File Agent, → Vision Agent
│
├── Browser Agent
│   ├── Tools: browser_open, browser_search, browser_navigate, 
│   │          browser_click, browser_type, browser_extract, 
│   │          browser_download, browser_tabs
│   └── Handoffs: → File Agent, → Coding Agent
│
├── File Management Agent
│   ├── Tools: search_files, read_file, create_file, create_folder,
│   │          rename_file, organize_folder, summarize_pdf, read_docx, read_xlsx
│   └── Handoffs: → Coding Agent, → Desktop Agent
│
├── Coding Agent
│   ├── Tools: execute_code, write_file, read_file, list_files, 
│   │          open_vscode, run_tests, lint_code
│   └── Handoffs: → File Agent, → Terminal Agent
│
├── Vision Agent
│   ├── Tools: capture_screenshot, analyze_screen, extract_text, 
│   │          identify_elements, detect_errors
│   └── Handoffs: → Desktop Agent, → Browser Agent
│
├── System Agent
│   ├── Tools: get_cpu, get_ram, get_disk, get_processes, 
│   │          get_battery, get_network, get_gpu
│   └── Handoffs: (none - leaf agent)

### 5.2 Tool Registration Pattern

```typescript
// src/gateway/samai/tools/desktop/applications.ts
import { defineTool } from 'samai-sdk';
import { z } from 'zod';
import { openApplication, closeApplication, getRunningApplications } from '@/automation/desktop/applications';

export const desktopApplicationTools = [
  defineTool({
    name: 'open_application',
    description: 'Opens a desktop application by name or executable path',
    parameters: z.object({
      name: z.string().describe('Application name (e.g., "vscode", "chrome", "notepad") or full executable path'),
      args: z.array(z.string()).optional().describe('Command line arguments'),
      waitForReady: z.boolean().default(true).describe('Wait for application window to appear'),
    }),
    execute: async ({ name, args, waitForReady }) => {
      return await openApplication(name, args, waitForReady);
    },
    timeoutMs: 15000,
    requiresApproval: false, // Level 1 - Read/Control
  }),
  
  defineTool({
    name: 'close_application',
    description: 'Closes a running application gracefully',
    parameters: z.object({
      name: z.string().describe('Application name or process name'),
      force: z.boolean().default(false).describe('Force kill if not responding'),
    }),
    execute: async ({ name, force }) => {
      return await closeApplication(name, force);
    },
    timeoutMs: 10000,
    requiresApproval: (args) => args.force === true, // Force close = Level 2
  }),
  
  defineTool({

### 5.3 Permission-Gated Tool Execution

```typescript
// src/gateway/samai/guardrails/permissions.ts
import { ToolGuardrail, ToolGuardrailContext } from 'samai-sdk';
import { PermissionLevel, getToolPermissionLevel, checkPermission } from '@/permissions/levels';

export function createPermissionGuardrail(userLevel: PermissionLevel): ToolGuardrail {
  return async (ctx: ToolGuardrailContext) => {
    const toolLevel = getToolPermissionLevel(ctx.toolName);
    
    if (toolLevel > userLevel) {
      return {
        allowed: false,
        reason: `Tool "${ctx.toolName}" requires permission level ${toolLevel}, current: ${userLevel}`,
      };
    }
    
    // Additional context-aware checks
    const allowed = await checkPermission(ctx.toolName, ctx.args);
    if (!allowed) {
      return {
        allowed: false,
        reason: `Permission denied for "${ctx.toolName}" with these arguments`,
      };
    }
    
    return { allowed: true };
  };
}

// Permission Levels
export enum PermissionLevel {
  READ = 1,           // Level 1: Read files, inspect screenshots, search web, read system info
  CONTROLLED_WRITE = 2, // Level 2: Create files, open apps, type text, organize approved folders
  SENSITIVE = 3,      // Level 3: Delete files, send emails, install apps, run privileged commands
}
```

### 5.4 Agent Definitions (SamAI SDK Style)

```typescript
// src/gateway/samai/agents/orchestrator.ts
import { defineAgent, Agent } from 'samai-sdk';
import { desktopAgent } from './desktop';
import { browserAgent } from './browser';
import { fileAgent } from './files';
import { codingAgent } from './coding';
import { visionAgent } from './vision';
import { systemAgent } from './system';
import { personalAgent } from './personal';
import { orchestratorTools } from '../tools/orchestrator';

export const jarvisOrchestrator: Agent = defineAgent({
  name: 'jarvis_orchestrator',
  instructions: `You are JARVIS, an advanced AI desktop assistant. You understand natural language 
    commands and delegate tasks to specialized agents. Your role is to:
    
    1. ANALYZE the user's request and identify their true intention

---

## 6. VOICE ARCHITECTURE

### 6.1 Voice Pipeline Options

| Approach | Latency | Quality | Complexity | Use Case |
|----------|---------|---------|------------|----------|
| **Pipeline (STT → LLM → TTS)** | ~800-1500ms | High (best models) | Medium | Default, configurable providers |
| **OpenAI Realtime (WebSocket)** | ~300-500ms | High (GPT-4o) | Low | Premium, low-latency |
| **Local (Whisper.cpp + Ollama + Piper)** | ~1000-2000ms | Medium | High | Privacy, offline |

### 6.2 Pipeline Architecture (SamAI SDK)

```typescript
// src/gateway/samai/voice/pipeline.ts
import { pipelineVoice, ConversationEngine, createRealtimeSession } from 'samai-sdk';
import { createClient, anthropic, openai } from 'samai-sdk';
import { DeepgramSTT } from './stt/deepgram';
import { OpenAITTS, ElevenLabsTTS } from './tts';
import { VadWeb } from './vad';

export async function createVoicePipeline(config: VoiceConfig) {
  const client = createClient({
    provider: config.provider === 'anthropic' 
      ? anthropic({ apiKey: config.apiKey })
      : openai({ apiKey: config.apiKey }),
  });

  const stt = new DeepgramSTT({ apiKey: config.deepgramKey });
  const tts = config.ttsProvider === 'elevenlabs'
    ? new ElevenLabsTTS({ apiKey: config.elevenlabsKey, voiceId: config.voiceId })
    : new OpenAITTS({ apiKey: config.apiKey, voice: config.voice });

  const vad = new VadWeb({ 
    threshold: 0.5, 
    minSpeechFrames: 3,
    minSilenceFrames: 10 
  });

  const engine = new ConversationEngine({
    stt,
    llm: async (messages) => {
      const result = await client.generate({
        model: config.model,
        messages,
        tools: config.tools,
      });
      return result.text;
    },
    tts,
    vad,
    // Barge-in: interrupt TTS when user starts speaking
    onInterruption: () => {
      tts.stop();
      // Notify renderer
      emit('voice:interrupted');
    },
  });

  return { engine, stt, tts, vad };
}
```

### 6.3 Realtime Architecture (OpenAI Realtime API)

```typescript
// src/gateway/samai/voice/realtime.ts
import { createRealtimeSession, RealtimeSession, RealtimeEvent } from 'samai-sdk';
import { defineTool } from 'samai-sdk';
import { z } from 'zod';

export async function createRealtimeVoiceSession(config: RealtimeVoiceConfig) {
  // Convert our desktop tools to OpenAI Realtime format
  const realtimeTools = config.tools.map(tool => ({
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters, // Already JSON Schema compatible
  }));

  const session = await createRealtimeSession({
    model: 'gpt-4o-realtime-preview',
    voice: config.voice || 'nova',
    instructions: config.instructions,
    tools: realtimeTools,
    apiKey: config.openaiKey,
    // Turn detection for natural conversation
    turnDetection: {
      type: 'server_vad',
      threshold: 0.5,
      prefixPaddingMs: 300,
      silenceDurationMs: 500,
    },
    // Audio format
    inputAudioFormat: 'pcm16',
    outputAudioFormat: 'pcm16',
    sampleRate: 24000,
  });

  // Forward events to renderer via WebSocket
  session.on((event: RealtimeEvent) => {
    switch (event.type) {
      case 'audio.delta':
        emit('voice:audio_out', { audio: event.delta });
        break;
      case 'conversation.item.created':
        if (event.item.role === 'assistant') {
          emit('voice:transcript', { text: event.item.content[0]?.text });
        }
        break;
      case 'response.audio_transcript.delta':
        emit('voice:transcript_delta', { delta: event.delta });
        break;
      case 'error':
        emit('voice:error', { error: event.error });
        break;
    }
  });

---

## 7. SECURITY ARCHITECTURE

### 7.1 Permission Levels (Detailed)

| Level | Name | Capabilities | Approval Required | Examples |
|-------|------|--------------|-------------------|----------|
| **1** | **READ** | Read-only operations, inspection | Never | `search_files`, `read_file`, `get_running_applications`, `capture_screenshot`, `browser_search`, `browser_extract`, `get_cpu_usage`, `get_ram_usage` |
| **2** | **CONTROLLED WRITE** | Create/modify within approved scope | Conditional (destructive args) | `open_application`, `create_file`, `create_folder`, `keyboard_type`, `mouse_click`, `browser_click`, `browser_type`, `organize_folder` (approved dirs) |
| **3** | **SENSITIVE** | Destructive, external, privileged | Always (explicit user confirmation) | `close_application` (force), `delete_file`, `send_email`, `install_application`, `run_privileged_command`, `purchase_product`, `change_system_settings` |

### 7.2 Permission Enforcement Flow

```
User Request
     │
     ▼
Intent Understanding (Orchestrator)
     │
     ▼
Tool Selection (Agent picks tools)
     │
     ▼
Permission Check (Guardrail)
     │
     ├─ Level 1 → Execute immediately
     │
     ├─ Level 2 → Check args for destructive patterns
     │            ├─ Safe args → Execute
     │            └─ Destructive args → Request approval
     │
     └─ Level 3 → Request explicit user confirmation
                  ├─ Approved → Execute
                  └─ Denied → Return error to model
```

  return session;
}

### 7.3 Approval UI (Renderer)

```typescript
// src/renderer/components/panels/ApprovalDialog.tsx
interface ApprovalRequest {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  riskLevel: 'medium' | 'high';
  description: string;
  timestamp: number;
}

export function ApprovalDialog() {
  const [pending, setPending] = useState<ApprovalRequest[]>([]);
  
  useEffect(() => {
    const unsubscribe = ipcRenderer.on('approval:request', (request) => {
      setPending(p => [...p, request]);
    });
    return unsubscribe;
  }, []);

  const handleApprove = (id: string, approved: boolean) => {
    ipcRenderer.send('approval:response', { id, approved });
    setPending(p => p.filter(r => r.id !== id));
  };

  return (
    <AnimatePresence>
      {pending.map(req => (
        <motion.div key={req.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <AlertDialog>
            <AlertDialogContent className="jarvis-approval-dialog">
              <AlertDialogTitle>Permission Required</AlertDialogTitle>
              <AlertDialogDescription>
                <strong>{req.toolName}</strong> wants to execute with:
                <pre>{JSON.stringify(req.args, null, 2)}</pre>
                <p className="risk-badge">{req.riskLevel.toUpperCase()} RISK</p>
              </AlertDialogDescription>
              <AlertDialogAction onClick={() => handleApprove(req.id, true)}>
                Allow
              </AlertDialogAction>
              <AlertDialogCancel onClick={() => handleApprove(req.id, false)}>
                Deny
              </AlertDialogCancel>
            </AlertDialogContent>
          </AlertDialog>
        </motion.div>
      ))}
    </AnimatePresence>
  );
}
```

### 7.4 Secure IPC Design

```typescript
// src/main/ipc/channels.ts
export const IPC_CHANNELS = {
  // Renderer → Main
  CHAT_SEND: 'jarvis:chat:send',
  CHAT_CANCEL: 'jarvis:chat:cancel',
  VOICE_START: 'jarvis:voice:start',
  VOICE_STOP: 'jarvis:voice:stop',
  VOICE_PTT: 'jarvis:voice:push_to_talk',
  SETTINGS_GET: 'jarvis:settings:get',
  SETTINGS_SET: 'jarvis:settings:set',
  APPROVAL_RESPONSE: 'jarvis:approval:response',
  TOOL_CANCEL: 'jarvis:tool:cancel',
  
  // Main → Renderer (via WebSocket from Gateway)
  CHAT_DELTA: 'jarvis:chat:delta',
  CHAT_COMPLETE: 'jarvis:chat:complete',
  TOOL_STARTED: 'jarvis:tool:started',
  TOOL_COMPLETED: 'jarvis:tool:completed',
  APPROVAL_REQUEST: 'jarvis:approval:request',
  AGENT_HANDOFF: 'jarvis:agent:handoff',
  VOICE_STATE: 'jarvis:voice:state',

---

## 8. DEVELOPMENT MILESTONES

### Phase 1: Foundation (Weeks 1-3) ✅ **START HERE**

| Task | Description | Deliverable |
|------|-------------|-------------|
| 1.1 | Initialize Electron + React + TypeScript + Vite | Working dev environment |
| 1.2 | Set up Tailwind + shadcn/ui + Framer Motion | UI component library ready |
| 1.3 | Create secure IPC layer (preload, channels, types) | Typed renderer↔main communication |
| 1.4 | Build JARVIS Gateway (Node service + WebSocket server) | Independent SamAI runtime |
| 1.5 | Integrate SamAI SDK (client, providers, basic agent) | `runAgent` working end-to-end |
| 1.6 | Build futuristic dashboard (Orb, Sidebar, Chat, Panels) | Complete UI shell |
| 1.7 | Implement settings system (providers, models, API keys) | Persistent configuration |
| 1.8 | Add session persistence (FileSessionStore) | Conversation history survives restart |
| 1.9 | Add tracing (RunTrace + HTML viewer) | Debugging visibility |
| 1.10 | Unit tests for IPC, Gateway connection, basic agent | Test coverage > 80% |

**Phase 1 Success Criteria:**
- Electron app launches with JARVIS UI
- Text chat works with SamAI agent
- Settings persist API keys securely
- Gateway runs independently, communicates via WebSocket
- Trace viewer shows model calls, tool calls, handoffs

---

### Phase 2: Core Intelligence (Weeks 4-5)

| Task | Description | Deliverable |
|------|-------------|-------------|
| 2.1 | Build Main JARVIS Orchestrator Agent | Intent understanding, planning, delegation |
| 2.2 | Implement all 7 Specialist Agents | Desktop, Browser, File, Coding, Vision, System, Personal |
| 2.3 | Configure multi-provider support (8 providers) | User-selectable AI provider |
| 2.4 | Implement handoffs between agents | Seamless agent delegation |
| 2.5 | Add guardrails (PII, prompt injection, budget) | Safety layer |
| 2.6 | Add approval gates for Level 2/3 tools | Permission enforcement |
| 2.7 | Implement conversation memory (sessions + checkpoints) | Resumable runs |
| 2.8 | Text command interface (slash commands, history) | Power-user features |

**Phase 2 Success Criteria:**
- Complex multi-step tasks execute via agent handoffs
- All 8 providers work interchangeably
- Guardrails block PII/prompt injection
- Approval dialogs appear for sensitive operations
- Checkpoint resume works after process kill

---

### Phase 3: Voice Pipeline (Weeks 6-7)

| Task | Description | Deliverable |
|------|-------------|-------------|
| 3.1 | Implement STT (Deepgram + OpenAI fallback) | Speech-to-text |
| 3.2 | Implement TTS (OpenAI + ElevenLabs) | Text-to-speech |
| 3.3 | Build pipelineVoice + ConversationEngine | Streaming voice conversation |
| 3.4 | Add Voice Activity Detection (VAD) | Automatic turn detection |
| 3.5 | Implement wake word ("Hey JARVIS") with Porcupine | Hands-free activation |
| 3.6 | Add push-to-talk fallback | Manual activation |
| 3.7 | Implement interruption handling (barge-in) | Natural conversation |
| 3.8 | Add OpenAI Realtime API support (optional) | Ultra-low latency |
| 3.9 | Voice UI (waveform, orb states, transcript) | Visual feedback |
| 3.10 | Microphone permission management | Privacy compliance |

**Phase 3 Success Criteria:**
- "Hey JARVIS" activates assistant
- Natural voice conversation works end-to-end
- Interruption stops TTS immediately
- Wake word / PTT both functional
- Visual feedback matches voice state

---

### Phase 4: Desktop Automation (Weeks 8-10)

| Task | Description | Deliverable |
|------|-------------|-------------|
| 4.1 | Integrate nut.js for mouse/keyboard/window control | Core desktop automation |
| 4.2 | Implement application tools (open, close, switch, list) | App management |
| 4.3 | Implement mouse/keyboard tools (click, type, scroll, shortcut) | Input simulation |
| 4.4 | Implement screen tools (screenshot, OCR, text extraction) | Vision foundation |
| 4.5 | Add Windows native APIs (ffi-napi) for advanced control | Window enumeration, focus |
| 4.6 | Build Desktop Agent with all tools | `desktop_agent` ready |
| 4.7 | Add permission gates per tool | Security enforcement |
| 4.8 | Implement execution verification (did it actually work?) | Reliability |
| 4.9 | Add tool timeout and retry logic | Resilience |
| 4.10 | Integration tests for desktop automation | Verified functionality |

**Phase 4 Success Criteria:**
- "Open VS Code and open my project" works
- Mouse/keyboard automation reliable
- Screenshots captured and analyzed
- All tools respect permission levels
- Verification confirms actual execution
  VOICE_TRANSCRIPT: 'jarvis:voice:transcript',
  VOICE_AUDIO: 'jarvis:voice:audio',
  SYSTEM_METRICS: 'jarvis:system:metrics',
  NOTIFICATION: 'jarvis:notification',

---

### Phase 5: Browser & File Automation (Weeks 11-13)

| Task | Description | Deliverable |
|------|-------------|-------------|
| 5.1 | Integrate Playwright for browser automation | Browser control |
| 5.2 | Implement browser tools (open, search, navigate, click, type, extract) | Web automation |
| 5.3 | Add tab management and download handling | Multi-tab workflows |
| 5.4 | Build Browser Agent | `browser_agent` ready |
| 5.5 | Implement file tools (search, read PDF/DOCX/XLSX, create, organize) | File management |
| 5.6 | Add document summarization (via LLM) | Content understanding |
| 5.7 | Build File Management Agent | `file_agent` ready |
| 5.8 | Implement terminal tools (PowerShell, command execution) | System access |
| 5.9 | Add Coding Agent (VS Code, sandbox execution) | `coding_agent` ready |
| 5.10 | Multi-agent workflows (research → file → presentation) | Complex automation |

**Phase 5 Success Criteria:**
- "Research 5 AI platforms and create comparison PPT" works
- Browser automation handles dynamic sites
- File operations respect allowed directories
- Code execution in sandbox is safe
- Multi-agent handoffs seamless

---

### Phase 6: Vision & Memory (Weeks 14-15)

| Task | Description | Deliverable |
|------|-------------|-------------|
| 6.1 | Implement Vision Agent (screenshot + GPT-4o vision) | Screen understanding |
| 6.2 | Add OCR (Tesseract.js) for text extraction | Text from images |
| 6.3 | Implement UI element detection | Clickable element finding |
| 6.4 | Build persistent vector memory (InMemoryVectorStore + disk) | Semantic search |
| 6.5 | Add RAG pipeline (embeddings + retrieval tool) | Knowledge grounding |
| 6.6 | Implement project-specific memory | Context isolation |
| 6.7 | Add Neo4j Graph Memory (optional) | Long-term relationships |
| 6.8 | Memory management UI (view, edit, delete) | User control |
| 6.9 | Memory guardrails (no auto-save sensitive data) | Privacy |

**Phase 6 Success Criteria:**
- "What's on my screen?" works accurately
- Document search finds relevant content
- Project context persists across sessions
- User can inspect/delete memories
- No sensitive data leaked to memory

---

### Phase 7: System & Proactive (Weeks 16-17)

| Task | Description | Deliverable |
|------|-------------|-------------|
| 7.1 | Implement System Agent (CPU, RAM, disk, GPU, battery, network) | Monitoring |
| 7.2 | Add real-time metrics to TopBar | Live dashboard |
| 7.3 | Implement proactive notifications (threshold alerts) | Background awareness |
| 7.4 | Add background task execution (scheduled, triggered) | Async automation |
| 7.5 | Implement Personal Assistant (reminders, tasks, briefings) | Productivity |
| 7.6 | Add email/calendar integration (OAuth, user consent) | External services |
| 7.7 | Implement task scheduling and recurring workflows | Automation rules |

**Phase 7 Success Criteria:**
- System metrics visible in UI
- Alerts fire on abnormal usage
- Background tasks execute reliably
- Reminders/briefings work
- Email/calendar require explicit auth

---

### Phase 8: Production Hardening (Weeks 18-20)

| Task | Description | Deliverable |
|------|-------------|-------------|
| 8.1 | Security audit (IPC, permissions, API keys) | Hardened attack surface |
| 8.2 | Performance optimization (lazy loading, memory leaks) | <200MB RAM idle |
| 8.3 | Error boundaries and graceful degradation | Never crash silently |
| 8.4 | Comprehensive logging (Pino, structured) | Debuggability |
| 8.5 | Electron-builder Windows installer (NSIS) | Distributable .exe |
| 8.6 | Auto-update mechanism | Seamless updates |
| 8.7 | E2E test suite (Playwright) | Regression prevention |
| 8.8 | Documentation (user guide, developer guide) | Onboarding |
| 8.9 | Beta testing program | Real-world validation |
| 8.10 | Release v1.0 | **SHIP IT** |

**Phase 8 Success Criteria:**
- Windows installer works on clean VM
- Auto-update functional
- All critical paths tested
- Performance targets met
- Security review passed
} as const;

// Type-safe payload definitions
export interface ChatSendPayload {
  message: string;
  sessionId?: string;
  attachments?: Attachment[];
}

---

## 9. IMMEDIATE NEXT STEPS (Phase 1 Implementation)

### Step 1: Project Initialization
```bash
cd d:\ai-deskstop
npm init -y
# Install all dependencies from Section 4
# Configure TypeScript (3 tsconfigs: main, renderer, gateway)
# Configure Vite for React renderer
# Configure electron-builder
```

### Step 2: Electron Main + Preload + Renderer Scaffold
- `src/main/index.ts` - App entry, window creation, IPC setup
- `src/main/preload/index.ts` - contextBridge with typed channels
- `src/renderer/main.tsx` - React root, providers (Zustand, React Query)
- `src/renderer/App.tsx` - Layout (Sidebar, Center, RightPanel, TopBar)

### Step 3: JARVIS Gateway Service
- `src/gateway/index.ts` - WebSocket server (ws library)
- `src/gateway/samai/client.ts` - SamAI Client factory with provider selection
- `src/gateway/samai/agents/orchestrator.ts` - Basic orchestrator (no tools yet)
- `src/gateway/ipc/gateway-client.ts` - Main process WebSocket client

### Step 4: Secure IPC Implementation
- Define all channels in `src/main/ipc/channels.ts`
- Implement handlers in `src/main/ipc/handlers.ts`
- Connect Main ↔ Gateway via WebSocket
- Connect Renderer ↔ Main via contextBridge

### Step 5: Futuristic UI Components
- `JarvisOrb` with Framer Motion states (idle, listening, processing, speaking, error)
- `Sidebar` with navigation (Dashboard, Conversations, Projects, Agents, History, Memory, Settings)
- `ChatArea` with message bubbles, tool call display, streaming text
- `TopBar` with time, system metrics, connection status, mic status
- `RightPanel` with active agent, current task, execution steps, tool activity

### Step 6: Settings & Configuration
- `conf` for persistent config storage
- Provider selection (dropdown with 8 options)
- API key inputs (masked, stored securely)
- Voice settings (provider, voice, wake word toggle)
- Automation settings (permission level, allowed dirs/apps)
- Appearance settings (theme, animations, orb style)

### Step 7: Session & Tracing Integration
- `FileSessionStore` in Gateway for conversation persistence

---

## 10. CONFIGURATION SCHEMA (Zod)

```typescript
// src/shared/schemas/config-schema.ts
import { z } from 'zod';

export const ProviderConfigSchema = z.object({
  name: z.enum(['openai', 'anthropic', 'google', 'groq', 'mistral', 'ollama', 'azure', 'bedrock']),
  apiKey: z.string().optional(),
  baseURL: z.string().url().optional(),
  model: z.string(),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().positive().optional(),
});

export const VoiceConfigSchema = z.object({
  enabled: z.boolean().default(true),
  sttProvider: z.enum(['deepgram', 'openai', 'local']).default('deepgram'),
  ttsProvider: z.enum(['openai', 'elevenlabs', 'local']).default('openai'),
  voice: z.string().default('nova'),
  speed: z.number().min(0.25).max(4).default(1.0),
  wakeWord: z.boolean().default(true),
  wakeWordModel: z.string().default('hey-jarvis'),
  pushToTalk: z.boolean().default(false),
  vadThreshold: z.number().min(0).max(1).default(0.5),
});

export const AutomationConfigSchema = z.object({
  permissionLevel: z.enum(['read', 'controlled_write', 'sensitive']).default('controlled_write'),
  allowedDirectories: z.array(z.string()).default([]),
  allowedApplications: z.array(z.string()).default([]),
  browserEngine: z.enum(['chromium', 'firefox', 'webkit']).default('chromium'),
  commandAllowlist: z.array(z.string()).default([]),
  requireApprovalFor: z.array(z.string()).default([]),
});

export const MemoryConfigSchema = z.object({
  enabled: z.boolean().default(true),
  vectorStore: z.enum(['memory', 'pinecone', 'sqlite']).default('memory'),
  maxMessages: z.number().positive().default(100),
  projectContext: z.boolean().default(true),
  graphMemory: z.boolean().default(false),
  neo4jUri: z.string().url().optional(),
});

export const AppearanceConfigSchema = z.object({
  theme: z.enum(['dark', 'light', 'system']).default('dark'),
  animations: z.boolean().default(true),
  orbStyle: z.enum(['classic', 'minimal', 'holographic']).default('holographic'),
  density: z.enum(['compact', 'comfortable', 'spacious']).default('comfortable'),
  accentColor: z.string().default('#00d4ff'),
});

export const AppConfigSchema = z.object({
  version: z.string(),
  provider: ProviderConfigSchema,
  voice: VoiceConfigSchema,

---

## 11. RISK ASSESSMENT & MITIGATION

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| **SamAI SDK breaking changes** | Medium | High | Pin exact version, comprehensive tests, adapter layer |
| **Desktop automation flakiness** | High | High | Retry logic, verification steps, fallback methods |
| **Voice pipeline latency** | Medium | Medium | Multiple provider options, local fallback |
| **Security vulnerabilities (IPC, tools)** | Medium | Critical | Audit, least privilege, approval gates, sandboxing |
| **Playwright/native module issues** | Medium | High | Version pinning, CI testing on Windows |
| **Memory leaks (Electron + Node)** | Medium | High | Profiling, weak refs, explicit cleanup |
| **Wake word false positives** | Medium | Low | Sensitivity tuning, confirmation step |
| **API key exposure** | Low | Critical | Never in renderer, encrypted storage, keyring |
| **Cross-platform compatibility** | Low | Medium | Windows-first, abstract OS-specific code |

---

## 12. SUCCESS METRICS

| Metric | Target |
|--------|--------|
| **Cold start time** | < 3 seconds |
| **Idle memory usage** | < 200 MB |
| **Voice response latency (pipeline)** | < 1.5 seconds |
| **Voice response latency (realtime)** | < 500 ms |
| **Tool execution success rate** | > 95% |
| **Task completion rate (multi-step)** | > 90% |
| **Wake word accuracy** | > 95% (precision), < 1% false positive/hour |
| **Crash-free sessions** | > 99.9% |
| **Installer size** | < 150 MB |
| **Update success rate** | > 99% |

---

## 13. APPENDIX: KEY SAMAI SDK PATTERNS TO REUSE

### 13.1 Agent Definition Pattern
```typescript
const agent = defineAgent({
  name: 'unique_name',
  instructions: 'System prompt...',
  model: 'claude-sonnet-4-6',
  tools: [tool1, tool2],
  handoffs: [otherAgent],
  outputSchema: z.object({ ... }).optional(),
  guardrails: { input: [], output: [], tool: [] },
  maxTurns: 10,
});
```

### 13.2 Tool Definition Pattern
```typescript
const tool = defineTool({
  name: 'tool_name',
  description: 'What it does',
  parameters: z.object({ arg: z.string() }),
  execute: async ({ arg }) => { /* implementation */ },
  requiresApproval: false, // or (args) => boolean
  timeoutMs: 30000,
});
```

### 13.3 Running an Agent
```typescript
const result = await runAgent(client, agent, userInput, {
  session: mySession,
  maxHandoffs: 5,
  defaultToolTimeoutMs: 30000,
  onApprovalRequest: async ({ toolName, args }) => {
    // Show UI dialog, return true/false
  },
  checkpoint: { store: fileCheckpointStore, runId: 'run-123' },
  metadata: { userId: 'user-1', sessionId: 'sess-1' },
});
```

### 13.4 Streaming with Events
```typescript
for await (const event of runAgentStream(client, agent, input, options)) {
  switch (event.type) {
    case 'text-delta': updateUI(event.textDelta); break;
    case 'tool-started': showToolStart(event.toolName); break;
    case 'tool-completed': showToolResult(event.toolName, event.result); break;
    case 'handoff-started': showHandoff(event.fromAgent, event.toAgent); break;
    case 'run-completed': showFinalResult(event.output); break;
  }
}
```

### 13.5 Resilient Provider
```typescript
const provider = createResilientProvider(
  [anthropic({ apiKey }), openai({ apiKey })],
  { 
    timeout: { timeoutMs: 30000 },
    retry: { maxRetries: 2, baseDelayMs: 1000 },
    fallback: { maxRetries: 1 }
  }
);
```

### 13.6 Voice Pipeline
```typescript
const { engine } = await pipelineVoice({
  stt: deepgramSTT,
  llm: async (messages) => (await client.generate({ model, messages })).text,
  tts: openaiTTS,
  vad: vadWeb,
});
engine.start(); // Begin listening
```

---

**Document Version**: 1.0  
**Created**: 2024-12-31  
**SamAI SDK Version**: 0.3.8  
**Status**: Ready for Phase 1 Implementation

---

**Next Action**: Begin Phase 1 implementation starting with project initialization and Electron + React + TypeScript scaffold.
  automation: AutomationConfigSchema,
  memory: MemoryConfigSchema,
  appearance: AppearanceConfigSchema,
  updatedAt: z.number(),
});

export type AppConfig = z.infer<typeof AppConfigSchema>;
```
- `FileCheckpointStore` for resumable runs
- `RunTrace` collection per agent run
- Trace viewer route (HTML export via `renderTraceHTML`)

### Step 8: Testing & Validation
- Unit tests for IPC channels, Gateway connection, SamAI client
- Integration test: Renderer → Main → Gateway → SamAI → Response
- Manual test: Text chat works end-to-end with tool calls

export interface ApprovalRequestPayload {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  riskLevel: 'medium' | 'high';
  description: string;
}
```

### 7.5 Preload Script (Context Bridge)

```typescript
// src/main/preload/index.ts
import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, ChatSendPayload, ApprovalRequestPayload } from '../ipc/channels';

contextBridge.exposeInMainWorld('jarvis', {
  chat: {
    send: (payload: ChatSendPayload) => 
      ipcRenderer.invoke(IPC_CHANNELS.CHAT_SEND, payload),
    cancel: (sessionId: string) => 
      ipcRenderer.invoke(IPC_CHANNELS.CHAT_CANCEL, sessionId),
  },
  
  voice: {
    start: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_START),
    stop: () => ipcRenderer.invoke(IPC_CHANNELS.VOICE_STOP),
    pushToTalk: (active: boolean) => 
      ipcRenderer.invoke(IPC_CHANNELS.VOICE_PTT, active),
  },
  
  settings: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
    set: (key: string, value: unknown) => 
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_SET, { key, value }),
  },
  
  approval: {
    respond: (id: string, approved: boolean) => 
      ipcRenderer.send(IPC_CHANNELS.APPROVAL_RESPONSE, { id, approved }),
  },
  
  on: (channel: string, callback: (...args: unknown[]) => void) => {
    const validChannels = Object.values(IPC_CHANNELS);
    if (!validChannels.includes(channel)) {
      throw new Error(`Invalid IPC channel: ${channel}`);
    }
    ipcRenderer.on(channel, (_event, ...args) => callback(...args));
  },
  
  off: (channel: string, callback: (...args: unknown[]) => void) => {
    ipcRenderer.off(channel, callback);
  },
});

// Type declaration for renderer
declare global {
  interface Window {
    jarvis: typeof jarvisAPI;
  }
}
```
```

### 6.4 Wake Word Detection

```typescript
// src/main/audio/wake-word.ts
import { Porcupine } from '@picovoice/porcupine-node';
import { AudioCapture } from './capture';

export class WakeWordDetector {
  private porcupine: Porcupine | null = null;
  private audioCapture: AudioCapture;
  private isActive = false;
  private onWakeWord: () => void;

  constructor(onWakeWord: () => void) {
    this.onWakeWord = onWakeWord;
    this.audioCapture = new AudioCapture();
  }

  async initialize(modelPath: string, sensitivity = 0.5) {
    this.porcupine = await Porcupine.create({
      accessKey: process.env.PORCUPINE_ACCESS_KEY,
      keywordPaths: [modelPath], // "Hey JARVIS" model
      sensitivities: [sensitivity],
    });
  }

  async start() {
    if (this.isActive) return;
    this.isActive = true;
    
    this.audioCapture.onData = (pcmData: Int16Array) => {
      if (!this.porcupine) return;
      
      const keywordIndex = this.porcupine.process(pcmData);
      if (keywordIndex >= 0) {
        this.onWakeWord();
      }
    };
    
    await this.audioCapture.start(this.porcupine.frameLength, this.porcupine.sampleRate);
  }

  async stop() {
    this.isActive = false;
    await this.audioCapture.stop();
  }
}
```

### 6.5 Voice State Machine (Renderer)

```typescript
// src/renderer/stores/voiceStore.ts
import { create } from 'zustand';

type VoiceState = 
  | 'idle'           // Not listening, not speaking
  | 'wake_word'      // Waiting for "Hey JARVIS"
  | 'listening'      // Actively recording user speech
  | 'processing'     // STT → LLM → TTS pipeline
  | 'speaking'       // Playing TTS audio
  | 'interrupted';   // User barged in

interface VoiceStore {
  state: VoiceState;
  transcript: string;
  isWakeWordEnabled: boolean;
  setState: (state: VoiceState) => void;
  setTranscript: (text: string) => void;
  toggleWakeWord: () => void;
}

export const useVoiceStore = create<VoiceStore>((set) => ({
  state: 'idle',
  transcript: '',
  isWakeWordEnabled: true,
  setState: (state) => set({ state }),
  setTranscript: (transcript) => set({ transcript }),
  toggleWakeWord: () => set((s) => ({ isWakeWordEnabled: !s.isWakeWordEnabled })),
}));
```
    2. PLAN the sequence of operations needed
    3. DELEGATE to the appropriate specialist agent(s) via handoffs
    4. MONITOR execution progress and verify results
    5. REPORT back to the user in natural, conversational language
    
    Available specialist agents:
    - desktop_agent: Application control, mouse/keyboard, window management, screenshots
    - browser_agent: Web search, navigation, extraction, form filling, downloads
    - file_agent: File search, reading (PDF, DOCX, XLSX), creation, organization
    - coding_agent: VS Code, code execution, testing, debugging, project inspection
    - vision_agent: Screen capture, OCR, UI analysis, error detection
    - system_agent: System monitoring (CPU, RAM, disk, processes, battery, network)
    - personal_agent: Reminders, tasks, daily briefings, email/calendar (when authorized)
    
    Handoff guidelines:
    - Use desktop_agent for OS-level operations
    - Use browser_agent for web-based research and automation
    - Use file_agent for document processing and file management
    - Use coding_agent for development tasks
    - Use vision_agent when you need to "see" what's on screen
    - Use system_agent for performance queries
    - Use personal_agent for productivity tasks
    
    Always verify completion before reporting success. If a tool fails, retry with 
    adjusted parameters or escalate to the user for guidance.`,
  model: 'claude-sonnet-4-6', // Configurable via settings
  tools: orchestratorTools,
  handoffs: [
    desktopAgent,
    browserAgent,
    fileAgent,
    codingAgent,
    visionAgent,
    systemAgent,
    personalAgent,
  ],
  maxTurns: 20,
  guardrails: {
    tool: [createPermissionGuardrail(currentPermissionLevel)],
  },
});
```
    name: 'get_running_applications',
    description: 'Lists all currently running applications with window info',
    parameters: z.object({}),
    execute: async () => {
      return await getRunningApplications();
    },
    timeoutMs: 5000,
    requiresApproval: false, // Level 1 - Read
  }),
];
```
│
└── Personal Assistant Agent
    ├── Tools: create_reminder, list_reminders, create_task, 
    │          daily_briefing, email_summary, calendar_events
    └── Handoffs: → Browser Agent, → File Agent
```
    "concurrently": "^8.2.0",
    "wait-on": "^7.2.0",
    
    // Native Module Rebuilding
    "@electron/rebuild": "^3.6.0"
  }
}
```

### 4.3 Optional Dependencies (Feature Flags)

| Feature | Dependencies | Install Command |
|---------|--------------|-----------------|
| **Neo4j Graph Memory** | `neo4j-driver` | `npm install neo4j-driver` |
| **Redis Sessions** | `ioredis` | `npm install ioredis` |
| **Deepgram STT** | `@deepgram/sdk` | `npm install @deepgram/sdk` |
| **ElevenLabs TTS** | `elevenlabs` | `npm install elevenlabs` |
| **Porcupine Wake Word** | `@picovoice/porcupine-node` | `npm install @picovoice/porcupine-node` |
| **OpenTelemetry** | `@opentelemetry/api`, `@opentelemetry/sdk-trace-base` | `npm install @opentelemetry/api @opentelemetry/sdk-trace-base` |
    "wav-encoder": "^1.3.0",
    
    // Configuration & Validation
    "dotenv": "^16.4.0",
    "conf": "^13.0.0",
    
    // Logging
    "pino": "^9.0.0",
    "pino-pretty": "^11.0.0",
    
    // Utilities
    "uuid": "^10.0.0",
    "date-fns": "^3.6.0",
    "lodash-es": "^4.17.21"
  }
}
```
│       ├── unit/
│       ├── integration/
│       └── e2e/
│
├── resources/
│   ├── icons/
│   │   ├── icon.ico
│   │   ├── icon.png
│   │   └── tray/
│   ├── sounds/
│   │   ├── activation.wav
│   │   ├── deactivation.wav
│   │   └── notification.wav
│   └── models/
│       └── porcupine/                 # Wake word models
│
├── package.json
├── tsconfig.json
├── tsconfig.main.json
├── tsconfig.renderer.json
├── tsconfig.gateway.json
├── vite.config.ts
├── tailwind.config.ts
├── electron-builder.yml
├── .env.example
├── .gitignore
├── README.md
└── CHANGELOG.md
```
│                                           │  └────────────────────┘   │  │
│                                           └──────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```