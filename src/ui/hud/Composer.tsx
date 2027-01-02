import { Mic, Send, Square, Volume2, X } from "lucide-react";
import { Button } from "../components";
import { cn } from "@/shared/utils";

interface ComposerProps {
  inputValue: string;
  onInputChange: (v: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onMic: () => void;
  recording: boolean;
  transcribing: boolean;
  busy: boolean;
  orbState: "idle" | "processing" | "executing" | "error" | "speaking";
}

export function Composer({
  inputValue,
  onInputChange,
  onSend,
  onStop,
  onMic,
  recording,
  transcribing,
  busy,
  orbState,
}: ComposerProps) {
  const isVoiceActive = recording || transcribing;
  const placeholder = transcribing
    ? "Transcribing…"
    : recording
    ? "Listening…"
    : busy
    ? orbState === "processing"
      ? "JARVIS is thinking…"
      : orbState === "executing"
      ? "JARVIS is executing…"
      : "Processing…"
    : "Ask JARVIS…";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || busy) return;
    onSend(inputValue.trim());
  };

  return (
    <form onSubmit={handleSubmit} className="col-start-2 row-start-3 flex h-20 items-center gap-3 border-t border-border bg-surface/80 backdrop-blur-sm px-4">
      {/* Mic button - pill style when active */}
      <button
        type="button"
        onClick={onMic}
        disabled={busy && !isVoiceActive}
        className={cn(
          "flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-all duration-300",
          isVoiceActive
            ? "bg-primary/20 border-2 border-primary text-primary shadow-[0_0_20px_rgba(255,0,110,0.3)]"
            : "bg-raised border border-border text-text hover:border-primary/50 hover:text-primary"
        )}
        aria-label={recording ? "Stop recording" : transcribing ? "Transcribing…" : "Start voice input"}
      >
        {recording ? (
          <Volume2 className="h-6 w-6 animate-pulse" />
        ) : transcribing ? (
          <svg className="h-6 w-6 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
            <path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1" strokeLinecap="round" />
          </svg>
        ) : (
          <Mic className="h-5 w-5" />
        )}
      </button>

      {/* Input field */}
      <input
        value={inputValue}
        onChange={(e) => onInputChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSubmit(e);
          }
        }}
        placeholder={placeholder}
        disabled={busy}
        maxLength={8000}
        className={cn(
          "min-h-12 flex-1 rounded-xl border bg-raised px-4 text-sm text-text",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          "placeholder:text-muted transition-all",
          busy ? "border-border/50 cursor-not-allowed" : "border-border hover:border-primary/30"
        )}
        aria-label="Command input"
      />

      {/* Send/Stop pill button */}
      {busy ? (
        <Button
          type="button"
          variant="destructive"
          onClick={onStop}
          disabled={orbState === "idle"}
          className="flex h-12 shrink-0 items-center gap-2 rounded-xl border border-error/30 bg-error/10 px-5 text-sm font-medium text-error hover:bg-error/20"
        >
          <X className="h-4 w-4" />
          Stop
        </Button>
      ) : (
        <Button
          type="submit"
          disabled={!inputValue.trim()}
          className="flex h-12 shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-primary to-primary-hover px-5 text-sm font-medium text-white shadow-[0_0_20px_rgba(255,0,110,0.3)] hover:shadow-[0_0_30px_rgba(255,0,110,0.5)] disabled:opacity-50 disabled:shadow-none"
        >
          <Send className="h-4 w-4" />
          Send
        </Button>
      )}

      {/* Keyboard hint */}
      <p className="hidden lg:flex items-center gap-1 text-[11px] text-muted px-2">
        <kbd className="px-1.5 py-0.5 rounded bg-raised border border-border font-mono">Enter</kbd>
        <span>to send</span>
        <kbd className="px-1.5 py-0.5 rounded bg-raised border border-border font-mono">Shift+Enter</kbd>
        <span>for new line</span>
      </p>
    </form>
  );
}