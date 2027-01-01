import bg from "../../../assets/background.jpg";
import robot from "../../../assets/robot.png";

export function Stage({ messages }: { messages: import("@/shared/types").Message[] }) {
  const hasMessages = messages.length > 0;
  return (
    <main className="col-start-2 row-start-2 relative overflow-hidden bg-background">
      <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-background/70" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 bottom-[12%] h-[85%] w-[85%] -translate-x-1/2">
          <div className="absolute inset-0 rounded-full border border-primary/40" />
          <div className="absolute inset-6 rounded-full border border-primary/25" />
          <div className="absolute inset-16 rounded-full border border-primary/15" />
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