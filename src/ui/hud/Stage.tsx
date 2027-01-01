import bg from "../../../assets/background.jpg";
import robot from "../../../assets/robot.png";

export function Stage({ messages }: { messages: import("@/shared/types").Message[] }) {
  const showRobot = messages.length === 0;
  return (
    <main className="col-start-2 row-start-2 relative overflow-hidden bg-background">
      <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-background/40" />
      <img src={robot} alt="JARVIS" className={`absolute left-1/2 top-1/2 z-0 h-48 w-48 -translate-x-1/2 -translate-y-1/2 object-contain ${showRobot ? "opacity-100" : "opacity-20"}`} />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-96 w-96 -translate-x-1/2 -translate-y-1/2">
        <div className="absolute inset-0 rounded-full border border-primary/40" />
        <div className="absolute inset-6 rounded-full border border-primary/25" />
        <div className="absolute inset-16 rounded-full border border-primary/15" />
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-b from-blue-500/20 to-purple-500/20 blur-2xl" />
      <div className="relative z-10 flex h-full flex-col items-center justify-center">
        <div className={`w-full max-w-2xl px-4 ${showRobot ? "mt-10" : "mt-6"}`}>
          {showRobot ? (
            <div className="relative mx-auto h-40 w-40" role="status" aria-label="JARVIS ready">
              <div className="absolute inset-0 rounded-full bg-glow/30 blur-3xl" />
              <div className="absolute inset-8 rounded-full border border-primary/70 bg-raised" />
            </div>
          ) : (
            <div className="space-y-2">
              {messages.slice(-8).map((m) => (
                <div key={m.id} className={m.role === "user" ? "text-right" : "text-left"}>
                  <p className={`inline-block max-w-[85%] rounded-md px-3 py-2 text-sm ${m.role === "user" ? "bg-primary text-white" : "bg-raised text-text"}`}>{m.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}