import { useEffect, useRef, useState, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, motion, AnimatePresence } from "framer-motion";
import {
  Send,
  MicOff,
  Cpu,
  HardDrive,
  Activity,
  Shield,
  Settings as SettingsIcon,
  Home,
  MessageSquare,
  LayoutDashboard,
  FileText,
  BrainCircuit,
  Database,
  History,
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  AlertCircle,
  Loader2,
  Terminal,
  Zap,
  Monitor,
  Sparkles,
  MoreHorizontal,
} from "lucide-react";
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
  Avatar,
  AvatarFallback,
  SettingsDialog,
  ConversationsPanel,
} from "./components";
import "../ui.css";
import { useVoice } from "./useVoice";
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
        update: (settings: { provider?: string; model?: string; allowedFolders?: string[] }) => Promise<{ success: boolean; error?: string }>;
        get: () => Promise<{ success: boolean; settings: { provider: Provider; model: string; allowedFolders: string[] } }>;
        getAutomation: () => Promise<{ success: boolean; disabled: boolean }>;
        setAutomation: (disabled: boolean) => Promise<{ success: boolean }>;
        allowedFolders: () => Promise<{ success: boolean; settings: { provider: Provider; model: string; allowedFolders: string[] } }>;
        addAllowedFolder: () => Promise<{ success: boolean; canceled?: boolean; folder?: string; error?: string }>;
        removeAllowedFolder: (folder: string) => Promise<{ success: boolean; error?: string }>;
      };
      voice: {
      transcribe: (audioBase64: string, filename?: string) => Promise<{ success: boolean; text?: string; error?: string }>;
      speak: (text: string) => Promise<{ success: boolean; audioBase64?: string; contentType?: string; error?: string }>;
    };
    approval: {
      respond: (id: string, decision: "allow" | "deny") => Promise<{ success: boolean }>;
    };
    conversations: {
        list: () => Promise<{ success: boolean; conversations?: ConversationMetadata[]; error?: string }>;
        create: (title: string) => Promise<{ success: boolean; conversation?: ConversationMetadata; error?: string }>;
        get: (sessionId: string) => Promise<{ success: boolean; conversation?: Conversation; error?: string }>;
        update: (sessionId: string, updates: { title?: string }) => Promise<{ success: boolean; conversation?: Conversation; error?: string }>;
        delete: (sessionId: string) => Promise<{ success: boolean; error?: string }>;
      };
    };
  }
}

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, comingSoon: false },
  { id: "conversations", label: "Conversations", icon: MessageSquare, comingSoon: false },
  { id: "agents", label: "Agents", icon: BrainCircuit, comingSoon: true },
  { id: "tools", label: "Tools", icon: Terminal, comingSoon: true },
  { id: "memory", label: "Memory", icon: Database, comingSoon: true },
  { id: "history", label: "History", icon: History, comingSoon: true },
  { id: "settings", label: "Settings", icon: SettingsIcon, comingSoon: false },
];

const SYSTEM_TOOLS = [
  { name: "get_system_info", description: "Read system RAM, CPU cores, and uptime", status: "available" as const },
  { name: "file_read", description: "Read files from allowed directories", status: "coming" as const },
  { name: "file_write", description: "Write files to allowed directories", status: "coming" as const },
  { name: "browser_search", description: "Search the web", status: "coming" as const },
  { name: "browser_navigate", description: "Navigate and extract web content", status: "coming" as const },
  { name: "app_control", description: "Open/close/switch applications", status: "coming" as const },
  { name: "screen_capture", description: "Capture and analyze screen", status: "coming" as const },
  { name: "terminal_exec", description: "Execute PowerShell commands", status: "coming" as const },
];

function Sidebar({ activeTab, onTabChange, onSettingsClick }: { activeTab: string; onTabChange: (tab: string) => void; onSettingsClick: () => void }) {
  return (
    <aside className="flex h-full flex-col border-r border-cyan-900 bg-white/3 backdrop-blur-sm">
      <div className="flex h-16 items-center justify-between border-b border-cyan-900 px-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <span className="font-semibold text-lg text-cyan-100">JARVIS</span>
        </div>
      </div>
      <ScrollArea className="flex-1 py-3 px-2">
        <nav className="space-y-1" role="navigation" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                if (item.id === "settings") {
                  onSettingsClick();
                } else if (!item.comingSoon) {
                  onTabChange(item.id);
                }
              }}
              disabled={item.comingSoon && item.id !== "settings"}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#030817]",
                activeTab === item.id
                  ? "bg-cyan-900/50 text-cyan-100"
                  : item.comingSoon && item.id !== "settings"
                  ? "text-cyan-700/50 cursor-not-allowed hover:bg-transparent"
                  : "text-cyan-400 hover:text-cyan-100 hover:bg-cyan-900/30"
              )}
              title={item.comingSoon && item.id !== "settings" ? "Coming later" : undefined}
            >
              <item.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
              {item.comingSoon && item.id !== "settings" && (
                <Badge variant="outline" className="ml-auto text-xs">Soon</Badge>
              )}
            </button>
          ))}
        </nav>
      </ScrollArea>
      <div className="border-t border-cyan-900 p-3">
        <div className="flex items-center gap-3 rounded-lg bg-white/5 p-3 text-xs text-cyan-500">
          <Shield className="h-4 w-4 shrink-0" />
          <span>Privacy-first • Local-first</span>
        </div>
      </div>
    </aside>
  );
}

function TopBar({ runtimeStatus, systemMetrics }: {
  runtimeStatus: RuntimeStatus;
  systemMetrics: SystemMetrics | null;
}) {
  const [time, setTime] = useState(() => formatTime());

  useEffect(() => {
    const id = setInterval(() => setTime(formatTime()), 1000);
    return () => clearInterval(id);
  }, []);

  const statusConfig: Record<RuntimeStatus, { color: string; icon: React.ReactNode; label: string }> = {
    connected: { color: "text-green-400", icon: <CheckCircle className="h-4 w-4" />, label: "Connected" },
    connecting: { color: "text-yellow-400", icon: <Loader2 className="h-4 w-4 animate-spin" />, label: "Connecting" },
    disconnected: { color: "text-cyan-600", icon: <Activity className="h-4 w-4" />, label: "Disconnected" },
    error: { color: "text-red-400", icon: <AlertCircle className="h-4 w-4" />, label: "Error" },
  };

  const config = statusConfig[runtimeStatus];

  return (
    <header className="flex h-14 items-center justify-between border-b border-cyan-900 bg-white/3 backdrop-blur-sm px-4">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 text-sm font-mono text-cyan-300">
          {time}
        </div>
        <div className="hidden md:flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-900/30">
          <span className={cn("flex h-2 w-2 rounded-full", config.color)} aria-hidden="true" />
          <span className={cn("text-xs font-medium", config.color)}>{config.label}</span>
        </div>
      </div>

<div className="flex flex-1 items-center justify-center gap-6">
        {systemMetrics && (
          <>
            <div className="flex items-center gap-2 text-xs text-cyan-500">
              <Cpu className="h-3.5 w-3.5" />
              <span>{systemMetrics.cpuPercent.toFixed(0)}% CPU</span>
            </div>
            <Separator orientation="vertical" className="h-5" />
            <div className="flex items-center gap-2 text-xs text-cyan-500">
              <HardDrive className="h-3.5 w-3.5" />
              <span>{systemMetrics.ramUsedGB.toFixed(1)} / {systemMetrics.ramTotalGB.toFixed(0)} GB RAM</span>
            </div>
          </>
        )}
      </div>


      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          disabled
          aria-label="Microphone (Coming later)"
          title="Coming later"
        >
          <MicOff className="h-5 w-5 text-cyan-600" />
        </Button>
        <Badge variant={runtimeStatus === "connected" ? "success" : runtimeStatus === "error" ? "destructive" : "outline"}>
          {runtimeStatus}
        </Badge>
      </div>
    </header>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  const isError = message.role === "error";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("flex gap-3", isUser && "flex-row-reverse")}
    >
      {!isUser && (
        <Avatar className="h-8 w-8 shrink-0 bg-cyan-900/50">
          <AvatarFallback>
            <Zap className="h-4 w-4 text-cyan-400" />
          </AvatarFallback>
        </Avatar>
      )}
      <div
        className={cn(
          "max-w-[70%] rounded-2xl px-4 py-2.5",
          isUser
            ? "bg-blue-600 text-white rounded-tr-sm"
            : isError
            ? "bg-red-900/50 text-red-100 border border-red-800 rounded-tl-sm"
            : "bg-white/5 text-cyan-100 border border-cyan-800 rounded-tl-sm"
        )}
      >
        <p className="whitespace-pre-wrap text-sm">{message.content}</p>
      </div>
      {isUser && (
        <Avatar className="h-8 w-8 shrink-0 bg-blue-600">
          <AvatarFallback>
            <Monitor className="h-4 w-4 text-white" />
          </AvatarFallback>
        </Avatar>
      )}
    </motion.div>
  );
}

function ChatArea({ messages, orbState, onSend, onStop, disabled, inputValue, onInputChange, onMic, recording, transcribing }: {
  messages: Message[];
  orbState: OrbState;
  onSend: (text: string) => void;
  onStop: () => void;
  disabled: boolean;
  inputValue: string;
  onInputChange: (value: string) => void;
  onMic: () => void;
  recording: boolean;
  transcribing: boolean;
}) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    scrollAreaRef.current?.scrollTo({ top: scrollAreaRef.current.scrollHeight, behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || !inputValue.trim()) return;
    onSend(inputValue.trim());
    onInputChange("");
  };

  return (
    <section className="flex flex-1 flex-col min-h-0">
      <div className="flex h-16 items-center justify-center gap-4 border-b border-cyan-900 px-4">
        <Orb state={orbState} size={72} />
        <div className="text-center">
          <p className="text-sm font-medium text-cyan-300 capitalize">{orbState}</p>
          <p className="text-xs text-cyan-600">
            {orbState === "idle" && !recording && !transcribing && "Ready for commands"}
            {recording && "Listening…"}
            {transcribing && "Transcribing…"}
            {orbState === "speaking" && "Speaking…"}
            {orbState === "processing" && "Thinking…"}
            {orbState === "executing" && "Running tools…"}
            {orbState === "error" && "An error occurred"}
          </p>
        </div>
      </div>

      <ScrollArea ref={scrollAreaRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        <AnimatePresence mode="popLayout">
          {messages.map((msg) => (
            <MessageBubble key={msg.id} message={msg} />
          ))}
        </AnimatePresence>
        <div ref={messagesEndRef} />
      </ScrollArea>

      <form onSubmit={handleSubmit} className="border-t border-cyan-900 p-4">
        <div className="flex gap-2 items-end">
          <Textarea
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e as unknown as React.FormEvent);
              }
            }}
            placeholder={disabled ? (orbState === "processing" ? "JARVIS is thinking…" : "JARVIS is executing…") : "Ask JARVIS…"}
            disabled={disabled}
            maxLength={8000}
            aria-label="Command input"
            rows={3}
            className="flex-1 min-h-[60px] max-h-[160px]"
          />
          <Button type="button" variant={recording ? "destructive" : "outline"} onClick={onMic} className="shrink-0">
            {recording ? "Stop" : "Mic"}
          </Button>
          {disabled ? (
            <Button type="button" variant="destructive" onClick={onStop} disabled={orbState === "idle"} className="shrink-0">
              <X className="h-4 w-4 mr-1" />
              Stop
            </Button>
          ) : (
            <Button type="submit" size="lg" className="shrink-0">
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </Button>
)}
        
      </div>
        <p className="mt-2 text-xs text-cyan-600 text-center">
          Press <kbd className="px-1.5 py-0.5 rounded bg-white/5 border border-cyan-800">Enter</kbd> to send • <kbd className="px-1.5 py-0.5 rounded bg-white/5 border border-cyan-800">Shift+Enter</kbd> for new line
        </p>
      </form>
    </section>
  );
}

function RightPanel({ agentState, toolActivity, messages }: {
  agentState: AgentState;
  toolActivity: ToolActivity[];
  messages: Message[];
}) {
  const lastTool = toolActivity[toolActivity.length - 1];
  const hasTools = toolActivity.length > 0;

  return (
    <aside className="flex h-full flex-col border-l border-cyan-900 bg-white/3 backdrop-blur-sm">
      <div className="flex h-14 items-center justify-between border-b border-cyan-900 px-4">
        <CardTitle className="text-base">Activity</CardTitle>
        <Badge variant={agentState.isActive ? "success" : "outline"}>
          {agentState.isActive ? "Active" : "Idle"}
        </Badge>
      </div>

      <ScrollArea className="flex-1 p-3 space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Current Agent</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center gap-2">
              <BrainCircuit className="h-5 w-5 text-cyan-400" />
              <span className="font-medium text-cyan-100">{agentState.currentAgent}</span>
            </div>
            <p className="text-sm text-cyan-500 pl-7">{agentState.currentTask || "Awaiting task…"}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Activity className="h-4 w-4" />
              Tool Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {hasTools ? (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {toolActivity.slice().reverse().map((tool) => (
                  <div key={tool.id} className="flex items-start gap-2 text-sm">
                    <Badge
                      variant={
                        tool.status === "running" ? "default" :
                        tool.status === "completed" ? "success" : "destructive"
                      }
                      className="shrink-0 mt-0.5"
                    >
                      {tool.status === "running" && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                      {tool.status === "completed" && <CheckCircle className="h-3 w-3 mr-1" />}
                      {tool.status === "failed" && <AlertCircle className="h-3 w-3 mr-1" />}
                      {tool.name}
                    </Badge>
                    <div className="flex-1 min-w-0 text-cyan-500 truncate">
                      {tool.status === "running" ? "Running…" : tool.status === "completed" ? "Completed" : `Failed: ${tool.error || "Unknown error"}`}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-cyan-600 text-center py-4">No tools run yet</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Available Tools</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {SYSTEM_TOOLS.map((tool) => (
                <div key={tool.name} className="flex items-center justify-between text-xs">
                  <span className="text-cyan-400 font-mono">{tool.name}</span>
                  <Badge
                    variant={
                      tool.status === "available" ? "success" :
                      tool.status === "coming" ? "outline" : "destructive"
                    }
                  >
                    {tool.status}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </ScrollArea>
    </aside>
  );
}

function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [toolActivity, setToolActivity] = useState<ToolActivity[]>([]);
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus>("disconnected");
  const [systemMetrics, setSystemMetrics] = useState<SystemMetrics | null>(null);
  const [inputValue, setInputValue] = useState("");
  const [activeTab, setActiveTab] = useState("dashboard");
  const [showConversations, setShowConversations] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
const idleResolverRef = useRef<(() => void) | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [conversationLoaded, setConversationLoaded] = useState<string | null>(null);
  const runTextRef = useRef("");
  const speakReqRef = useRef(0);
  const runActiveRef = useRef(false);
  const runIdRef = useRef(0);
  const stoppedRef = useRef(false);
  const [pendingApprovals, setPendingApprovals] = useState<Array<{ id: string; tool: string; args: unknown }>>([]);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const pendingApproval = pendingApprovals[0] ?? null;
  
  const { recording, startRecording, stopRecording } = useVoice();
  const voiceInitiatedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const agentState: AgentState = {
    currentAgent: "JARVIS Orchestrator",
    currentTask: orbState === "idle" ? "Awaiting command…" : orbState === "processing" ? "Processing request…" : "Executing tools…",
    isActive: orbState !== "idle",
  };

  const busy = orbState !== "idle";

  useEffect(() => {
    const cleanup = window.jarvis.onEvent((e: Event) => {
      // Ignore events for other conversations
      if ("conversationId" in e && e.conversationId && e.conversationId !== activeConversationId) {
        return;
      }
      switch (e.type) {
        case "approval-request": {
          setPendingApprovals((prev) => prev.some((p) => p.id === e.id) ? prev : [...prev, { id: e.id, tool: e.toolName, args: e.args }]);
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

  const handleSaveSettings = async (newSettings: Settings) => {
    setSettings({ ...newSettings, allowedFolders: settings.allowedFolders });
    setShowSettings(false);
    try {
      await window.jarvis.settings.update({ provider: newSettings.provider, model: newSettings.model });
      // Send API key to runtime
      const keyResult = await window.jarvis.settings.getApiKey(newSettings.provider);
      if (keyResult.success && keyResult.hasKey) {
        // The runtime will get the key via its own getApiKeyForRuntime
        // We just need to ensure the runtime has the updated provider/model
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
    if (id && id !== conversationLoaded) {
      // Load conversation messages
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
    // The ConversationsPanel handles creation
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="grid h-screen w-screen grid-cols-[200px_minmax(0,1fr)_320px] grid-rows-[72px_1fr_80px] bg-background text-text">
        <HUDSidebar activeTab={activeTab} onTabChange={(t) => { if (t === "conversations") setShowConversations(true); else setActiveTab(t); }} onSettingsClick={() => setShowSettings(true)} runtimeStatus={runtimeStatus} />
        <HUDTopBar runtimeStatus={runtimeStatus} systemMetrics={systemMetrics} />
        <Stage messages={messages} />
        <Composer inputValue={inputValue} onInputChange={handleInputChange} onSend={send} onStop={stop} onMic={handleMic} recording={recording} transcribing={transcribing} busy={busy} />
        <HUDRightPanel agentState={agentState} toolActivity={toolActivity} messages={messages} />
        <SettingsDialog
          isOpen={showSettings}
          onClose={() => setShowSettings(false)}
          currentSettings={settings}
          onSave={handleSaveSettings}
        />
        {pendingApproval && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
            <div className="w-[420px] rounded-xl border border-cyan-800 bg-[#0a1526] p-5 text-cyan-100">
              <p className="text-sm font-semibold mb-2">Permission needed</p>
              <p className="text-xs text-cyan-400 mb-1">Tool: {pendingApproval.tool}</p>
              <p className="text-xs text-cyan-400 mb-4">Arguments: {JSON.stringify(pendingApproval.args)}</p>
              {(pendingApproval as any).message && <p className="text-xs text-amber-300 mb-4">{(pendingApproval as any).message}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="destructive" onClick={() => { window.jarvis.approval.respond(pendingApproval.id, "deny"); setPendingApprovals((prev) => prev.filter((p) => p.id !== pendingApproval.id)); }}>Deny</Button>
                <Button variant="default" onClick={() => { window.jarvis.approval.respond(pendingApproval.id, "allow"); setPendingApprovals((prev) => prev.filter((p) => p.id !== pendingApproval.id)); }}>Allow once</Button>
              </div>
            </div>
          </div>
        )}
        {screenshotPreview && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80" onClick={() => setScreenshotPreview(null)}>
            <div className="w-[640px] rounded-xl border border-cyan-800 bg-[#0a1526] p-4" onClick={(e) => e.stopPropagation()}>
              <p className="text-sm text-cyan-200 mb-2">Screenshot preview (not saved or sent)</p>
              <img src={`data:image/png;base64,${screenshotPreview}`} alt="screenshot" className="w-full rounded" />
              <div className="flex justify-end mt-2">
                <Button variant="ghost" onClick={() => setScreenshotPreview(null)}>Close</Button>
              </div>
            </div>
          </div>
        )}
      </div>
      {showConversations && (
        <div className="fixed inset-0 z-40 flex">
          <div className="w-80 border-r border-border bg-surface">
            <ConversationsPanel
              activeConversationId={activeConversationId}
              onSelectConversation={(id) => { handleSelectConversation(id); setShowConversations(false); }}
              onNewConversation={handleNewConversation}
            />
          </div>
          <div className="flex-1" onClick={() => setShowConversations(false)} />
        </div>
      )}
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(<App />);