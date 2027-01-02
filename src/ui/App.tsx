import { useEffect, useRef, useState, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, motion, AnimatePresence } from "framer-motion";
import { Loader2 } from "lucide-react";
import { Sidebar as HUDSidebar } from "./hud/Sidebar";
import { TopBar as HUDTopBar } from "./hud/TopBar";
import { Stage } from "./hud/Stage";
import { Composer } from "./hud/Composer";
import { RightPanel as HUDRightPanel } from "./hud/RightPanel";
import {
  Orb,
  Button,
  Input,
  Textarea,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ScrollArea,
  Separator,
  Badge,
  SettingsDialog,
  ConversationsPanel,
  VoiceMode,
} from "./components";
import "../ui.css";
import { useVoice } from "./useVoice";
import { useWakeWord } from "./useWakeWord";
import { cn, formatTime, generateId } from "@/shared/utils";
import type { OrbState, RuntimeStatus, Message, ToolActivity, AgentState, SystemMetrics, Event } from "@/shared/types";
import type { Settings } from "@/shared/settings";
import { DEFAULT_SETTINGS } from "@/shared/settings";

type Provider = "openai" | "anthropic" | "google" | "groq" | "ollama";

interface ConversationMetadata {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
}

interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: unknown[];
}

declare global {
  interface Window {
    jarvis: {
      ask: (text: string, conversationId?: string) => Promise<{ success: boolean; conversationId?: string }>;
      stop: () => Promise<{ success: boolean }>;
      onEvent: (cb: (e: Event) => void) => () => void;
      settings: {
        getApiKey: (provider: Provider) => Promise<{ success: boolean; hasKey?: boolean; error?: string }>;
        setApiKey: (provider: Provider, key: string) => Promise<{ success: boolean; error?: string }>;
        deleteApiKey: (provider: Provider) => Promise<{ success: boolean; error?: string }>;
        getConfig: () => Promise<{ success: boolean; config?: Record<Provider, { hasKey: boolean }>; error?: string }>;
        update: (settings: { provider?: string; model?: string; allowedFolders?: string[]; wakeWordEnabled?: boolean }) => Promise<{ success: boolean; error?: string }>;
        get: () => Promise<{ success: boolean; settings: { provider: Provider; model: string; allowedFolders: string[]; wakeWordEnabled: boolean } }>;
        getAutomation: () => Promise<{ success: boolean; disabled: boolean }>;
        setAutomation: (disabled: boolean) => Promise<{ success: boolean }>;
        allowedFolders: () => Promise<{ success: boolean; settings: { provider: Provider; model: string; allowedFolders: string[]; wakeWordEnabled: boolean } }>;
        addAllowedFolder: () => Promise<{ success: boolean; canceled?: boolean; folder?: string; error?: string }>;
        removeAllowedFolder: (folder: string) => Promise<{ success: boolean; error?: string }>;
        getWakeWord: () => Promise<{ success: boolean; enabled: boolean }>;
        setWakeWord: (enabled: boolean) => Promise<{ success: boolean; error?: string }>;
      };
      voice: {
        transcribe: (audioBase64: string, filename?: string) => Promise<{ success: boolean; text?: string; error?: string }>;
        speak: (text: string) => Promise<{ success: boolean; audioBase64?: string; contentType?: string; error?: string }>;
      };
      approval: {
        respond: (id: string, decision: "allow" | "deny" | "always") => Promise<{ success: boolean }>;
      };
      conversations: {
        list: () => Promise<{ success: boolean; conversations?: ConversationMetadata[]; error?: string }>;
        create: (title: string) => Promise<{ success: boolean; conversation?: ConversationMetadata; error?: string }>;
        get: (sessionId: string) => Promise<{ success: boolean; conversation?: Conversation; error?: string }>;
        update: (sessionId: string, updates: { title?: string }) => Promise<{ success: boolean; conversation?: Conversation; error?: string }>;
        delete: (sessionId: string) => Promise<{ success: boolean; error?: string }>;
      };
      realtime: {
        getClientSecret: (model?: string) => Promise<{ success: boolean; clientSecret?: string; expiresAt?: number; error?: string }>;
      };
    };
  }
}

function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [toolActivity, setToolActivity] = useState<ToolActivity[]>([]);
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus>("disconnected");
  const [systemMetrics, setSystemMetrics] = useState<SystemMetrics | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [activeTab, setActiveTab] = useState("dashboard");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [showConversations, setShowConversations] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [voiceModeActive, setVoiceModeActive] = useState(false);
  const [voiceModeModel, setVoiceModeModel] = useState<string>("gpt-realtime-2.1-mini");
  const idleResolverRef = useRef<(() => void) | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [conversationLoaded, setConversationLoaded] = useState<string | null>(null);
  const runTextRef = useRef("");
  const speakReqRef = useRef(0);
  const runActiveRef = useRef(false);
  const runIdRef = useRef(0);
  const stoppedRef = useRef(false);
  const [pendingApprovals, setPendingApprovals] = useState<Array<{ id: string; tool: string; args: unknown; message?: string }>>([]);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const pendingApproval = pendingApprovals[0] ?? null;

  const { recording, startRecording, stopRecording } = useVoice();
  const voiceInitiatedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const handleWakeWordRef = useRef<() => Promise<void>>();

  const { isActive: wakeWordActive, error: wakeWordError } = useWakeWord({
    enabled: settings.wakeWordEnabled,
    onWakeWord: () => handleWakeWordRef.current?.(),
  });

  const agentState: AgentState = {
    currentAgent: "JARVIS Orchestrator",
    currentTask: orbState === "idle" ? "Awaiting command…" : orbState === "processing" ? "Processing request…" : "Executing tools…",
    isActive: orbState !== "idle",
  };

  const busy = orbState !== "idle";

  // A new chat has no ID until ask() resolves, so early events must not be filtered out.
  const convRef = useRef(activeConversationId);
  convRef.current = activeConversationId;

  // Determine voice status for TopBar
  const voiceStatus = recording
    ? "recording"
    : transcribing
    ? "transcribing"
    : orbState === "speaking"
    ? "speaking"
    : "idle";

  useEffect(() => {
    const cleanup = window.jarvis.onEvent((e: Event) => {
      // Ignore events for other conversations
      if ("conversationId" in e && e.conversationId && convRef.current && e.conversationId !== convRef.current) {
        return;
      }
      switch (e.type) {
        case "approval-request": {
          setPendingApprovals((prev) =>
            prev.some((p) => p.id === e.id) ? prev : [...prev, { id: e.id, tool: e.toolName, args: e.args, message: (e as any).message }]
          );
          break;
        }
        case "approval-closed": {
          setPendingApprovals((prev) => prev.filter((p) => p.id !== e.id));
          break;
        }
        case "screenshot-preview": {
          setScreenshotPreview(e.imageBase64);
          break;
        }
        case "text-delta": {
          if (stoppedRef.current) break;
          runTextRef.current += e.textDelta;
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last?.role === "assistant") {
              return [...prev.slice(0, -1), { ...last, content: last.content + e.textDelta }];
            }
            return [...prev, { id: generateId(), role: "assistant", content: e.textDelta, timestamp: Date.now() }];
          });
          if (orbState === "processing") setOrbState("processing");
          break;
        }
        case "tool-started": {
          const id = generateId();
          setToolActivity((prev) => [...prev, { id, name: e.toolName, status: "running", startTime: Date.now() }]);
          setOrbState("executing");
          break;
        }
        case "tool-completed": {
          setToolActivity((prev) =>
            prev.map((t) =>
              t.name === e.toolName && t.status === "running"
                ? { ...t, status: e.isError ? "failed" : "completed", endTime: Date.now(), error: e.isError ? "Tool error" : undefined }
                : t
            )
          );
          if (!e.isError) setOrbState("processing");
          break;
        }
        case "run-failed": {
          voiceInitiatedRef.current = false;
          runTextRef.current = "";
          runActiveRef.current = false;
          stoppedRef.current = true;
          runIdRef.current++;
          setMessages((prev) => [...prev, { id: generateId(), role: "error", content: e.error, timestamp: Date.now() }]);
          setOrbState("error");
          setRuntimeStatus("error");
          break;
        }
        case "idle": {
          setOrbState("idle");
          setRuntimeStatus("connected");
          runActiveRef.current = false;
          if (idleResolverRef.current) { idleResolverRef.current(); idleResolverRef.current = null; }
          if (voiceInitiatedRef.current) {
            voiceInitiatedRef.current = false;
            const text = runTextRef.current.trim();
            runTextRef.current = "";
            if (text) {
              const req = ++speakReqRef.current;
              const spoken = text.slice(0, 4000);
              window.jarvis.voice.speak(spoken).then((r: any) => {
                if (req !== speakReqRef.current) return;
                if (!r?.success) { setMessages((p) => [...p, { id: generateId(), role: "error", content: r?.error || "Speech failed", timestamp: Date.now() }]); return; }
                if (r.audioBase64) {
                  const audio = new Audio(`data:${r.contentType || "audio/mp3"};base64,${r.audioBase64}`);
                  audioRef.current = audio;
                  setOrbState("speaking");
                  audio.onended = () => { setOrbState("idle"); audioRef.current = null; };
                  audio.play().catch(() => { setOrbState("idle"); });
                }
              }).catch((e: any) => { if (req === speakReqRef.current) setMessages((p) => [...p, { id: generateId(), role: "error", content: e?.message || "Speech failed", timestamp: Date.now() }]); });
            }
          }
          break;
        }
        case "system-metrics": {
          setSystemMetrics(e.metrics);
          break;
        }
        case "runtime-status": {
          setRuntimeStatus(e.status);
          break;
        }
      }
    });

    setRuntimeStatus("connected");
    return cleanup;
  }, [orbState, activeConversationId]);

  // Load settings on startup
  useEffect(() => {
    window.jarvis.settings.get().then((result) => {
      if (result.success && result.settings) {
        setSettings(result.settings);
      }
    });
  }, []);

  const send = async (text: string) => {
    if (runActiveRef.current) return;
    runActiveRef.current = true;
    setInputValue("");
    runIdRef.current++;
    stoppedRef.current = false;
    setMessages((prev) => [...prev, { id: generateId(), role: "user", content: text, timestamp: Date.now() }]);
    setOrbState("processing");
    setToolActivity([]);
    const result = await window.jarvis.ask(text, activeConversationId || undefined);
    if (!result.success) {
      runActiveRef.current = false;
      stoppedRef.current = true;
      setOrbState("error");
      setMessages((p) => [...p, { id: generateId(), role: "error", content: (result as any).error || "Request failed", timestamp: Date.now() }]);
      return;
    }
    if (result.success && result.conversationId && result.conversationId !== activeConversationId) {
      setActiveConversationId(result.conversationId);
      setConversationLoaded(result.conversationId);
    }
  };

  const stop = () => {
    window.jarvis.stop();
    setOrbState("idle");
    speakReqRef.current++;
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    speakReqRef.current++;
    voiceInitiatedRef.current = false;
    runTextRef.current = "";
    runActiveRef.current = false;
    stoppedRef.current = true;
    runIdRef.current++;
  };

  const handleInputChange = (value: string) => {
    setInputValue(value);
  };

  const handleMic = async () => {
    // Always stop audio first
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    speakReqRef.current++;
    if (recording) { stopRecording(); return; }
    if (transcribing) return;
    if (runActiveRef.current) {
      stop();
      await new Promise<void>((resolve) => { idleResolverRef.current = resolve; });
    }
    const consent = localStorage.getItem("jarvis-mic-consent");
    if (!consent) {
      const ok = window.confirm("Audio will be sent to OpenAI for transcription. Continue?");
      if (!ok) return;
      localStorage.setItem("jarvis-mic-consent", "1");
    }
    try {
      const base64 = await startRecording();
      if (!base64) return;
      setTranscribing(true);
      const res = await window.jarvis.voice.transcribe(base64, "audio.webm");
      if (!res.success || !res.text) { setMessages((p) => [...p, { id: generateId(), role: "error", content: res.error || "Transcription failed", timestamp: Date.now() }]); return; }
      voiceInitiatedRef.current = true;
      runTextRef.current = "";
      send(res.text);
    } catch (e: any) {
      setMessages((p) => [...p, { id: generateId(), role: "error", content: e?.message || "Mic error", timestamp: Date.now() }]);
    } finally {
      setTranscribing(false);
    }
  };

  const handleWakeWord = async () => {
    handleWakeWordRef.current = handleWakeWord;
    // If JARVIS is currently speaking, interrupt it
    if (orbState === "speaking" && audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      speakReqRef.current++;
      setOrbState("idle");
    }
    // If a run is active, stop it first
    if (runActiveRef.current) {
      stop();
      await new Promise<void>((resolve) => { idleResolverRef.current = resolve; });
    }
    // Check mic consent
    const consent = localStorage.getItem("jarvis-mic-consent");
    if (!consent) {
      const ok = window.confirm("Audio will be sent to OpenAI for transcription. Continue?");
      if (!ok) return;
      localStorage.setItem("jarvis-mic-consent", "1");
    }
    try {
      const base64 = await startRecording();
      if (!base64) return;
      setTranscribing(true);
      const res = await window.jarvis.voice.transcribe(base64, "audio.webm");
      if (!res.success || !res.text) { setMessages((p) => [...p, { id: generateId(), role: "error", content: res.error || "Transcription failed", timestamp: Date.now() }]); return; }
      voiceInitiatedRef.current = true;
      runTextRef.current = "";
      send(res.text);
    } catch (e: any) {
      setMessages((p) => [...p, { id: generateId(), role: "error", content: e?.message || "Mic error", timestamp: Date.now() }]);
    } finally {
      setTranscribing(false);
    }
  };

  const handleVoiceModeError = useCallback((error: string) => {
    setMessages((p) => [...p, { id: generateId(), role: "error", content: error, timestamp: Date.now() }]);
  }, []);

  const toggleVoiceMode = useCallback(() => {
    if (voiceModeActive) {
      setVoiceModeActive(false);
    } else {
      if (busy) {
        stop();
      }
      if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
      speakReqRef.current++;
      setVoiceModeActive(true);
    }
  }, [voiceModeActive, busy, stop]);

  const handleSaveSettings = async (newSettings: Settings) => {
    setSettings({ ...newSettings, allowedFolders: settings.allowedFolders });
    setShowSettings(false);
    try {
      await window.jarvis.settings.update({ provider: newSettings.provider, model: newSettings.model, allowedFolders: newSettings.allowedFolders, wakeWordEnabled: newSettings.wakeWordEnabled });
      const keyResult = await window.jarvis.settings.getApiKey(newSettings.provider);
      if (keyResult.success && keyResult.hasKey) {
        // The runtime will get the key via its own getApiKeyForRuntime
      }
    } catch (err) {
      console.error("Failed to update settings:", err);
    }
  };

  const handleSelectConversation = async (id: string) => {
    if (busy) {
      stop();
      await new Promise<void>((resolve) => { idleResolverRef.current = resolve; });
    }
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    speakReqRef.current++;
    setActiveConversationId(id || null);
    setShowConversations(false);
    if (id && id !== conversationLoaded) {
      try {
        const result = await window.jarvis.conversations.get(id);
        if (result.success && result.conversation) {
          const msgs: Message[] = [];
          for (const msg of result.conversation.messages || []) {
            const m = msg as { role: string; content: string; timestamp?: number };
            if (m.role === "user" || m.role === "assistant" || m.role === "error") {
              msgs.push({ id: generateId(), role: m.role, content: m.content, timestamp: m.timestamp || Date.now() });
            }
          }
          setMessages(msgs);
          setConversationLoaded(id);
        }
      } catch (err) {
        console.error("Failed to load conversation:", err);
      }
    } else if (!id) {
      setMessages([]);
      setConversationLoaded(null);
    }
  };

  const handleNewConversation = () => {
    // Handled by ConversationsPanel
  };

  const handleQuickAction = async (tool: string) => {
    if (busy) return;
    const prompts: Record<string, string> = {
      get_system_info: "Get system info",
      list_folder: "List files in allowed folders",
      search_files: "Search for files",
      list_windows: "List open windows",
      capture_screenshot: "Take a screenshot",
      open_application: "Open an application",
    };
    send(prompts[tool] || `Run ${tool}`);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="grid h-screen w-screen grid-cols-[280px_minmax(0,1fr)_360px] grid-rows-[72px_1fr_80px] bg-background">
        {/* Sidebar - full height */}
        <HUDSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onSettingsClick={() => setShowSettings(true)}
          runtimeStatus={runtimeStatus}
          voiceModeActive={voiceModeActive}
          onVoiceModeToggle={toggleVoiceMode}
        />

        {/* Top Bar - full width */}
        <HUDTopBar
          runtimeStatus={runtimeStatus}
          systemMetrics={systemMetrics}
          voiceStatus={voiceStatus}
        />

        {/* Center Stage */}
        <Stage
          messages={messages}
          orbState={orbState}
          recording={recording}
          transcribing={transcribing}
        />

        {/* Composer */}
        <Composer
          inputValue={inputValue}
          onInputChange={handleInputChange}
          onSend={send}
          onStop={stop}
          onMic={handleMic}
          recording={recording}
          transcribing={transcribing}
          busy={busy}
          orbState={orbState}
        />

        {/* Right Panel */}
        <HUDRightPanel
          agentState={agentState}
          toolActivity={toolActivity}
          messages={messages}
          onQuickAction={handleQuickAction}
        />

        {/* Settings Dialog */}
        <SettingsDialog
          isOpen={showSettings}
          onClose={() => setShowSettings(false)}
          currentSettings={settings}
          onSave={handleSaveSettings}
        />

        {/* Conversations Drawer */}
        <ConversationsDrawer
          isOpen={showConversations}
          onClose={() => setShowConversations(false)}
          activeConversationId={activeConversationId}
          onSelectConversation={handleSelectConversation}
          onNewConversation={handleNewConversation}
        />

        {/* Approval Dialog - stays above everything, Deny focused */}
        {pendingApproval && (
          <ApprovalDialog
            approval={pendingApproval}
            onRespond={(decision) => {
              window.jarvis.approval.respond(pendingApproval.id, decision);
              setPendingApprovals((prev) => prev.filter((p) => p.id !== pendingApproval.id));
            }}
          />
        )}

        {/* Screenshot Preview */}
        {screenshotPreview && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80" onClick={() => setScreenshotPreview(null)}>
            <div className="w-[640px] rounded-xl border border-border bg-raised p-4" onClick={(e) => e.stopPropagation()}>
              <p className="text-sm text-muted mb-2">Screenshot preview (not saved or sent)</p>
              <img src={`data:image/png;base64,${screenshotPreview}`} alt="screenshot" className="w-full rounded" />
              <div className="flex justify-end mt-2">
                <Button variant="ghost" onClick={() => setScreenshotPreview(null)}>Close</Button>
              </div>
            </div>
          </div>
        )}

        {/* Voice Mode */}
        <VoiceMode
          isActive={voiceModeActive}
          onClose={() => setVoiceModeActive(false)}
          onError={handleVoiceModeError}
          model={voiceModeModel}
        />
      </div>
    </MotionConfig>
  );
}

// Conversations Drawer Component
function ConversationsDrawer({
  isOpen,
  onClose,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
}: {
  isOpen: boolean;
  onClose: () => void;
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
}) {
  if (!isOpen) return null;

  return (
    <motion.div
      initial={{ x: 360 }}
      animate={{ x: 0 }}
      exit={{ x: 360 }}
      transition={{ type: "spring", damping: 25, stiffness: 300 }}
      className="fixed inset-0 z-50"
    >
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="absolute right-0 top-0 bottom-0 w-96 bg-surface border-l border-border flex flex-col">
        <div className="flex h-16 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/20">
              <svg className="h-5 w-5 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <span className="font-semibold text-text">Conversations</span>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-raised transition-colors" aria-label="Close conversations">
            <svg className="h-5 w-5 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-hidden">
          <ConversationsPanel
            activeConversationId={activeConversationId}
            onSelectConversation={onSelectConversation}
            onNewConversation={onNewConversation}
          />
        </div>
      </div>
    </motion.div>
  );
}

// Approval Dialog Component - stays above everything, Deny focused
function ApprovalDialog({
  approval,
  onRespond,
}: {
  approval: { id: string; tool: string; args: unknown; message?: string };
  onRespond: (decision: "allow" | "deny" | "always") => void;
}) {
  const denyButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Focus Deny button on mount
    denyButtonRef.current?.focus();
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={() => onRespond("deny")}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="approval-title"
    >
      <motion.div
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: "spring", damping: 25, stiffness: 300 }}
        className="w-full max-w-md mx-4 rounded-xl border border-primary/30 bg-raised p-5 text-text shadow-[0_0_40px_rgba(255,0,110,0.3)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 mb-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-warning/20">
            <svg className="h-5 w-5 text-warning" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>
          <h2 id="approval-title" className="font-semibold text-text">Permission needed</h2>
        </div>
        <div className="space-y-2 text-sm mb-4">
          <div className="flex items-center gap-2 text-muted">
            <span className="font-mono text-primary">Tool:</span>
            <span className="font-medium text-text">{approval.tool}</span>
          </div>
          <div className="flex items-center gap-2 text-muted">
            <span className="font-mono text-primary">Arguments:</span>
            <span className="font-mono text-xs text-muted truncate">{JSON.stringify(approval.args)}</span>
          </div>
          {approval.message && (
            <div className="rounded-lg bg-warning/10 border border-warning/30 p-2 text-warning text-xs">
              {approval.message}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button
            ref={denyButtonRef}
            variant="destructive"
            onClick={() => onRespond("deny")}
            className="flex items-center gap-2"
            autoFocus
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
            Deny
          </Button>
          {!/terminal|powershell|delete/.test(approval.tool) && (
            <Button variant="ghost" onClick={() => onRespond("always")}>
              Always allow
            </Button>
          )}
          <Button
            variant="default"
            onClick={() => onRespond("allow")}
            className="flex items-center gap-2 bg-gradient-to-r from-primary to-primary-hover"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Allow once
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
