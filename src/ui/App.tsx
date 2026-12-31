import { useEffect, useRef, useState, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, motion, AnimatePresence } from "framer-motion";
import {
  Send,
  Mic,
  MicOff,
  Cpu,
  HardDrive,
  Wifi,
  Activity,
  Shield,
  Settings,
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
import {
  Orb,
  Button,
  Input,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ScrollArea,
  Separator,
  Badge,
  Avatar,
  AvatarFallback,
} from "./components";
import { cn, formatTime, generateId } from "@/shared/utils";
import type { OrbState, RuntimeStatus, Message, ToolActivity, AgentState, SystemMetrics, Event } from "@/shared/types";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, comingSoon: false },
  { id: "chat", label: "Conversations", icon: MessageSquare, comingSoon: false },
  { id: "agents", label: "Agents", icon: BrainCircuit, comingSoon: true },
  { id: "tools", label: "Tools", icon: Terminal, comingSoon: true },
  { id: "memory", label: "Memory", icon: Database, comingSoon: true },
  { id: "history", label: "History", icon: History, comingSoon: true },
  { id: "settings", label: "Settings", icon: Settings, comingSoon: true },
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

function Sidebar({ activeTab, onTabChange }: { activeTab: string; onTabChange: (tab: string) => void }) {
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
              onClick={() => !item.comingSoon && onTabChange(item.id)}
              disabled={item.comingSoon}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#030817]",
                activeTab === item.id
                  ? "bg-cyan-900/50 text-cyan-100"
                  : item.comingSoon
                  ? "text-cyan-700/50 cursor-not-allowed hover:bg-transparent"
                  : "text-cyan-400 hover:text-cyan-100 hover:bg-cyan-900/30"
              )}
              title={item.comingSoon ? "Coming later" : undefined}
            >
              <item.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
              {item.comingSoon && (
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

function TopBar({ runtimeStatus, systemMetrics, microphoneActive, onMicToggle }: {
  runtimeStatus: RuntimeStatus;
  systemMetrics: SystemMetrics | null;
  microphoneActive: boolean;
  onMicToggle: () => void;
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
            <Separator orientation="vertical" className="h-5" />
            <div className="flex items-center gap-2 text-xs text-cyan-500">
              <Wifi className="h-3.5 w-3.5" />
              <span>↑{systemMetrics.networkUpKBps.toFixed(0)} ↓{systemMetrics.networkDownKBps.toFixed(0)} KB/s</span>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onMicToggle}
          aria-label={microphoneActive ? "Disable microphone" : "Enable microphone"}
          aria-pressed={microphoneActive}
          className={cn(microphoneActive && "text-red-400 hover:bg-red-900/30")}
        >
          {microphoneActive ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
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

function ChatArea({ messages, orbState, onSend, onStop, disabled, inputValue, onInputChange }: {
  messages: Message[];
  orbState: OrbState;
  onSend: (text: string) => void;
  onStop: () => void;
  disabled: boolean;
  inputValue: string;
  onInputChange: (value: string) => void;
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
  };

  return (
    <section className="flex flex-1 flex-col min-h-0">
      <div className="flex h-16 items-center justify-center gap-4 border-b border-cyan-900 px-4">
        <Orb state={orbState} size={72} />
        <div className="text-center">
          <p className="text-sm font-medium text-cyan-300 capitalize">{orbState}</p>
          <p className="text-xs text-cyan-600">
            {orbState === "idle" && "Ready for commands"}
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
        <div className="flex gap-2">
          <Input
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder={disabled ? (orbState === "processing" ? "JARVIS is thinking…" : "JARVIS is executing…") : "Ask JARVIS…"}
            disabled={disabled}
            maxLength={8000}
            aria-label="Command input"
          />
          {disabled ? (
            <Button type="button" variant="destructive" onClick={onStop} disabled={orbState === "idle"}>
              <X className="h-4 w-4 mr-1" />
              Stop
            </Button>
          ) : (
            <Button type="submit" size="lg">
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
  const [microphoneActive, setMicrophoneActive] = useState(false);
  
  const agentState: AgentState = {
    currentAgent: "JARVIS Orchestrator",
    currentTask: orbState === "idle" ? "Awaiting command…" : orbState === "processing" ? "Processing request…" : "Executing tools…",
    isActive: orbState !== "idle",
  };

  const busy = orbState !== "idle";

  useEffect(() => {
    const cleanup = window.jarvis.onEvent((e: Event) => {
      switch (e.type) {
        case "text-delta": {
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
          setMessages((prev) => [...prev, { id: generateId(), role: "error", content: e.error, timestamp: Date.now() }]);
          setOrbState("error");
          setRuntimeStatus("error");
          break;
        }
        case "idle": {
          setOrbState("idle");
          setRuntimeStatus("connected");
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
  }, [orbState]);

  const send = (text: string) => {
    setMessages((prev) => [...prev, { id: generateId(), role: "user", content: text, timestamp: Date.now() }]);
    setOrbState("processing");
    setToolActivity([]);
    window.jarvis.ask(text);
  };

  const stop = () => {
    window.jarvis.stop();
    setOrbState("idle");
  };

  const handleInputChange = (value: string) => {
    setInputValue(value);
  };

  const toggleMic = () => {
    setMicrophoneActive((prev) => !prev);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="grid h-screen w-screen grid-cols-[16rem_1fr_20rem] grid-rows-[3.5rem_1fr] bg-[#030817] text-cyan-100">
        <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
        <TopBar
          runtimeStatus={runtimeStatus}
          systemMetrics={systemMetrics}
          microphoneActive={microphoneActive}
          onMicToggle={toggleMic}
        />
        <ChatArea
          messages={messages}
          orbState={orbState}
          onSend={send}
          onStop={stop}
          disabled={busy}
          inputValue={inputValue}
          onInputChange={handleInputChange}
        />
        <RightPanel agentState={agentState} toolActivity={toolActivity} messages={messages} />
      </div>
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(<App />);