import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion, MotionConfig } from "framer-motion";
import "./ui.css";

declare global { interface Window { jarvis: { ask(t: string): void; stop(): void; onEvent(cb: (e: any) => void): () => void } } }
type Msg = { who: "You" | "JARVIS" | "Error"; text: string };

function App() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [state, setState] = useState("Idle");
  const [text, setText] = useState("");
  const busy = state !== "Idle";

  useEffect(() => window.jarvis.onEvent((e) => {
    if (e.type === "text-delta") setMsgs((m) => {
      const last = m[m.length - 1];
      return last?.who === "JARVIS" ? [...m.slice(0, -1), { who: "JARVIS", text: last.text + e.textDelta }] : [...m, { who: "JARVIS", text: e.textDelta }];
    });
    if (e.type === "tool-started") { setState("Executing"); setLog((l) => [...l, `Running ${e.toolName}`]); }
    if (e.type === "tool-completed") { setState("Processing"); setLog((l) => [...l, `${e.toolName}: ${e.isError ? "failed" : "done"}`]); }
    if (e.type === "run-failed") setMsgs((m) => [...m, { who: "Error", text: e.error }]);
    if (e.type === "idle") setState("Idle");
  }), []);

  const send = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (busy || !text.trim()) return;
    setMsgs((m) => [...m, { who: "You", text }]);
    setState("Processing");
    window.jarvis.ask(text);
    setText("");
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="grid h-screen grid-cols-[1fr_16rem] gap-4 p-4">
        <section className="flex min-h-0 flex-col items-center gap-4">
          <motion.div aria-hidden className="size-36 shrink-0 rounded-full bg-radial from-cyan-200 via-blue-600 to-transparent"
            animate={{ scale: busy ? [1, 1.15, 1] : [1, 1.03, 1] }} transition={{ repeat: Infinity, duration: busy ? 1 : 4 }} />
          <p role="status">{state}</p>
          <div aria-live="polite" className="w-full flex-1 space-y-2 overflow-y-auto">
            {msgs.map((m, i) => <p key={i} className="whitespace-pre-wrap"><b className="text-cyan-300">{m.who}: </b>{m.text}</p>)}
          </div>
          <form onSubmit={send} className="flex w-full gap-2">
            <input aria-label="Command" value={text} maxLength={8000} onChange={(e) => setText(e.target.value)} placeholder="Ask JARVIS"
              className="flex-1 rounded-lg border border-cyan-800 bg-white/5 px-3 py-2" />
            {busy ? <button type="button" onClick={() => window.jarvis.stop()} className="rounded-lg bg-red-700 px-4">Stop</button>
              : <button className="rounded-lg bg-blue-600 px-4">Send</button>}
          </form>
        </section>
        <aside className="overflow-y-auto rounded-xl border border-cyan-900 bg-white/5 p-3 text-sm">
          <h2 className="mb-2 text-cyan-300">Tool activity</h2>
          {log.length ? log.map((l, i) => <p key={i}>{l}</p>) : <p>No tools run yet.</p>}
        </aside>
      </main>
    </MotionConfig>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
