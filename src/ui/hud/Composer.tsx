import { Mic, Send, Square } from "lucide-react";

export function Composer({ inputValue, onInputChange, onSend, onStop, onMic, recording, transcribing, busy }: {
  inputValue: string;
  onInputChange: (v: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onMic: () => void;
  recording: boolean;
  transcribing: boolean;
  busy: boolean;
}) {
  return (
    <div className="col-start-2 row-start-3 flex items-center gap-2 border-t border-border bg-surface px-3 py-2">
      <button onClick={onMic} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${recording ? "border-success text-success" : "border-primary text-text"}`} aria-label="Click mic">
        <Mic className="h-5 w-5" aria-hidden="true" />
      </button>
      <input value={inputValue} onChange={(e) => onInputChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") onSend(inputValue); }} placeholder={transcribing ? "Listening…" : busy ? "Processing…" : "Click mic or type…"} className="min-h-11 flex-1 rounded-md border border-border bg-raised px-3 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
      <button onClick={() => onSend(inputValue)} disabled={!inputValue.trim()} className="flex h-11 items-center gap-1 rounded-md bg-primary px-3 text-sm text-white disabled:opacity-50">
        <Send className="h-4 w-4" aria-hidden="true" /> Send
      </button>
      {busy && <button onClick={onStop} className="flex h-11 items-center gap-1 rounded-md border border-border px-3 text-sm text-text"><Square className="h-4 w-4" aria-hidden="true" /> Stop</button>}
    </div>
  );
}