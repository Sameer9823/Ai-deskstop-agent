# JARVIS: audit and design

## SamAI SDK audit (samai-sdk 0.3.8, source read; signatures partly sampled)
- Available: `defineAgent` (with `handoffs`, `guardrails`), `defineTool` (`requiresApproval`, `timeoutMs`), `runAgentStream` (events, `signal`, `onApprovalRequest`, checkpoints), `createClient`.
- Providers: OpenAI, Anthropic, Google, Groq, Mistral, Ollama, Azure, Bedrock.
- Also exported: MCP client, file/Redis/SQLite session stores, vector stores, embeddings, retrieval tool, tracing, TTS, transcription, realtime session, `samai-sdk/voice`.
- Gaps (build as adapters): wake word, desktop/browser/file tools, permission policy, scheduler, persistent long-term memory records. Voice internals and MCP are not yet verified in depth.

## Architecture
Renderer (sandboxed) -> preload allowlist -> main -> utilityProcess (SamAI runtime + tools).
A utilityProcess replaces the requested local WebSocket/REST gateway: no open port to secure. Add one only if another client needs it.

## Folders
Now: `src/{main,preload,runtime,ui}`. As they arrive: `src/agents`, `src/tools/<area>`, `src/voice`, `src/security`, `src/memory`.

## Dependencies
Now: samai-sdk, zod, react, framer-motion, Electron, Vite, Tailwind, TypeScript, esbuild.
Later: Playwright, nut.js (check its current distribution terms first), a wake-word engine, pdf/docx/xlsx readers, electron-builder.

## Agents and tools
One JARVIS orchestrator hands off to Desktop, Browser, File, Coding, Vision, System and Assistant agents. Each tool has a zod input, output type, timeout, permission level and audit log entry.

## Voice
Local wake word -> VAD -> SamAI STT/realtime (only after consent) -> agent -> TTS. Speech during playback aborts it. Push-to-talk fallback.

## Security
Level 1 read: runs. Level 2 write: allowlisted apps/folders. Level 3: `requiresApproval` with a UI prompt (the SDK rejects when no handler exists). No free-form shell. Web and document text is untrusted: after reading it, writes need approval. Keys stay in the runtime (later Windows DPAPI via `safeStorage`). Global stop.

## Milestones
1 shell and runtime; 2 providers, settings, sessions; 3 voice; 4 desktop tools and approvals; 5 browser, files, terminal, handoffs; 6 vision, memory, RAG; 7 monitoring, integrations; 8 security tests, installer.
