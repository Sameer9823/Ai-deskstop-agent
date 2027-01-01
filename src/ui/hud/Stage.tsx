import bg from "../../ui/assests/background.png";
import robot from "../../ui/assests/robot.png";
import { motion } from "framer-motion";
import { Mic, Send, X, Volume2 } from "lucide-react";
import { cn } from "@/shared/utils";
import type { Message } from "@/shared/types";

interface WaveformBarProps {
  isActive: boolean;
  className?: string;
}

function WaveformBars({ isActive, className }: WaveformBarProps) {
  const delays = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.4, 0.3, 0.2, 0.1];
  return (
    <div className={cn("flex items-end gap-1 h-12", className)}>
      {delays.map((delay, i) => (
        <motion.div
          key={i}
          className="waveform-bar w-1.5 rounded-full bg-gradient-to-t from-primary via-secondary to-accent"
          style={{ animationDelay: `${delay}s` }}
          animate={isActive ? { height: [4, 24, 4] } : { height: 4 }}
          transition={{ duration: 0.6, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

export function Stage({ messages, orbState, recording, transcribing }: {
  messages: Message[];
  orbState: "idle" | "processing" | "executing" | "error" | "speaking";
  recording: boolean;
  transcribing: boolean;
}) {
  const showRobot = messages.length === 0;
  const isActive = orbState !== "idle" || recording || transcribing;
  const voiceState = recording ? "recording" : transcribing ? "transcribing" : orbState === "speaking" ? "speaking" : "idle";

  const statusText = {
    idle: "Ready for commands",
    processing: "Thinking…",
    executing: "Running tools…",
    speaking: "Speaking…",
    error: "An error occurred",
    recording: "Listening…",
    transcribing: "Transcribing…",
  }[voiceState];

  return (
    <main className="col-start-2 row-start-2 relative overflow-hidden bg-background">
      {/* Background image */}
      <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-background/40" />
      <div className="absolute inset-0 bg-radial-primary" />
      <div className="absolute inset-0 bg-radial-secondary" />

      {/* Robot on glowing platform with rings */}
      <div className="absolute left-1/2 top-1/2 z-0 h-96 w-96 -translate-x-1/2 -translate-y-1/2">
        {/* Outer glow rings */}
        <div className="absolute inset-0 rounded-full border border-primary/40 animate-pulse-ring" />
        <div className="absolute inset-6 rounded-full border border-primary/25 animate-pulse-ring" style={{ animationDelay: "0.5s" }} />
        <div className="absolute inset-12 rounded-full border border-primary/15 animate-pulse-ring" style={{ animationDelay: "1s" }} />
        <div className="absolute inset-20 rounded-full border border-secondary/10 animate-pulse-ring" style={{ animationDelay: "1.5s" }} />
        
        {/* Glowing platform */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 h-32 w-80 rounded-full bg-gradient-to-t from-primary/20 via-transparent to-transparent blur-2xl" />
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 h-16 w-60 rounded-full bg-primary/10 blur-xl" />
        
        {/* Robot image */}
        <img
          src={robot}
          alt="JARVIS"
          className={`absolute left-1/2 bottom-8 -translate-x-1/2 h-72 w-72 object-contain drop-shadow-[0_0_40px_rgba(255,0,110,0.5)] transition-all duration-500 ${
            showRobot ? "opacity-100 animate-float" : "opacity-20 scale-90"
          }`}
        />
      </div>

      {/* Central glow orb */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-b from-primary/20 to-secondary/20 blur-2xl" />

      {/* Content area */}
      <div className="relative z-10 flex h-full flex-col items-center justify-center">
        <div className={`w-full max-w-3xl px-4 ${showRobot ? "mt-10" : "mt-6"}`}>
          {/* Greeting bubble when no messages */}
          {showRobot && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
              className="relative mx-auto mb-8 max-w-xl"
              role="status"
              aria-label="JARVIS ready"
            >
              <div className="absolute inset-0 rounded-full bg-primary/20 blur-3xl" />
              <div className="relative rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 to-secondary/5 p-6 text-center glow-card">
                <div className="flex items-center justify-center gap-2 mb-3">
                  <div className="flex h-2 w-2 rounded-full bg-success animate-pulse" />
                  <span className="text-xs font-medium text-primary uppercase tracking-wider">JARVIS Online</span>
                </div>
                <p className="text-lg font-medium text-text mb-2">"Good evening, Sir."</p>
                <p className="text-sm text-muted">How can I assist you today?</p>
              </div>
            </motion.div>
          )}

          {/* Scrolling chat over dimmed robot */}
          {!showRobot && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-3 max-h-[calc(100vh-320px)] overflow-y-auto pr-2"
              role="log"
              aria-live="polite"
            >
              {messages.slice(-12).map((m) => (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cn("flex gap-3", m.role === "user" && "flex-row-reverse")}
                >
                  {m.role !== "user" && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/20">
                      <svg className="h-4 w-4 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M12 2a10 10 0 0 0-10 10c0 4.9 3.5 9 8 9.5V21l3-3 3 3v-1.5c4.5-.5 8-4.6 8-9.5a10 10 0 0 0-10-10z" />
                      </svg>
                    </div>
                  )}
                  <div
                    className={cn(
                      "max-w-[80%] rounded-2xl px-4 py-2.5",
                      m.role === "user"
                        ? "bg-primary text-white rounded-tr-sm"
                        : m.role === "error"
                        ? "bg-error/20 text-error border border-error/30 rounded-tl-sm"
                        : "bg-raised text-text border border-border rounded-tl-sm"
                    )}
                  >
                    <p className="whitespace-pre-wrap text-sm">{m.content}</p>
                  </div>
                  {m.role === "user" && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary">
                      <svg className="h-4 w-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <rect x="2" y="3" width="20" height="14" rx="2" />
                        <path d="M8 21h8M12 17v4" />
                      </svg>
                    </div>
                  )}
                </motion.div>
              ))}
            </motion.div>
          )}

          {/* Voice status indicator */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: showRobot ? 0.5 : 0 }}
            className="mt-4 flex items-center justify-center gap-3"
          >
            <div className="flex items-center gap-2">
              <WaveformBars isActive={isActive && (recording || transcribing || orbState === "speaking")} />
              <span className="text-sm font-mono text-primary/80 min-w-[140px] text-center">{statusText}</span>
            </div>
            
            {/* Voice mode badge */}
            {(recording || transcribing) && (
              <motion.span
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex items-center gap-1 rounded-full bg-primary/20 border border-primary/30 px-3 py-1 text-xs font-medium text-primary"
              >
                <Mic className="h-3 w-3 animate-pulse" />
                {recording ? "Recording" : "Transcribing"}
              </motion.span>
            )}
          </motion.div>
        </div>
        <div className="absolute left-1/2 bottom-[10%] h-[32rem] w-[32rem] -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />
        <div className="absolute bottom-0 left-1/2 h-24 w-[80%] -translate-x-1/2 rounded-t-full bg-primary/30 blur-md" />
      </div>
      <img src={robot} alt="JARVIS" aria-hidden="true" className={`pointer-events-none absolute left-1/2 bottom-[10%] z-0 h-[85%] max-h-[560px] w-auto -translate-x-1/2 object-contain ${hasMessages ? "opacity-20" : "opacity-90"}`} />

      <div className="relative z-10 flex h-full flex-col">
        {hasMessages ? (
          <div className="flex-1 overflow-y-auto space-y-2 p-4">
            {messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "text-right" : "text-left"}>
                <p className={`inline-block max-w-[85%] rounded-md px-3 py-2 text-sm ${m.role === "user" ? "bg-primary text-white" : "bg-raised/90 text-text"}`}>{m.content}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4">
            <div className="inline-block max-w-[85%] rounded-md bg-raised/90 px-3 py-2 text-sm text-text">Hello Sir, how can I help you today?</div>
          </div>
        )}
      </div>
    </main>
  );
}