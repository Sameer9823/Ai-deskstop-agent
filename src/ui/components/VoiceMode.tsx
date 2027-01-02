import { useEffect, useRef, useState, useCallback } from "react";
import { Mic, MicOff, X, Volume2, VolumeX, Loader2, AlertTriangle } from "lucide-react";
import { cn } from "@/shared/utils";
import { Orb } from "./Orb";

interface VoiceModeProps {
  isActive: boolean;
  onClose: () => void;
  onError: (error: string) => void;
  model?: string;
}

type VoiceState = "connecting" | "listening" | "thinking" | "speaking" | "error" | "disconnected";

interface SessionEvent {
  type: "session.created" | "session.started" | "session.closed" | "session.error";
  session?: { id: string };
  error?: { message: string };
}

interface ConversationItemEvent {
  type: "conversation.item.created";
  item: {
    type: "function_call";
    call_id: string;
    name: string;
    arguments: string;
  };
}

interface ResponseEvent {
  type: "response.done";
  response?: { status: string };
}

interface ErrorEvent {
  type: "error";
  error?: { message: string };
}

type RealtimeEvent = SessionEvent | ConversationItemEvent | ResponseEvent | ErrorEvent | { type: string; [key: string]: unknown };

export function VoiceMode({ isActive, onClose, onError, model }: VoiceModeProps) {
  const [state, setState] = useState<VoiceState>("disconnected");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);

  const peerRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const animationRef = useRef<number>();
  const clientSecretRef = useRef<string | null>(null);
  const conversationIdRef = useRef<string | null>(null);
  const pendingToolCallsRef = useRef<Map<string, { name: string; args: unknown }>>(new Map());
  const attemptRef = useRef(0); // bumped on cleanup so an abandoned connect stops

  const updateMicLevel = useCallback(() => {
    if (!micAnalyserRef.current) return;
    const data = new Uint8Array(micAnalyserRef.current.frequencyBinCount);
    micAnalyserRef.current.getByteFrequencyData(data);
    const avg = data.reduce((a, b) => a + b, 0) / data.length;
    setMicLevel(Math.min(avg / 128, 1));
    animationRef.current = requestAnimationFrame(updateMicLevel);
  }, []);

  const updateOutputLevel = useCallback(() => {
    if (!outputAnalyserRef.current) return;
    const data = new Uint8Array(outputAnalyserRef.current.frequencyBinCount);
    outputAnalyserRef.current.getByteFrequencyData(data);
    const avg = data.reduce((a, b) => a + b, 0) / data.length;
    setOutputLevel(Math.min(avg / 128, 1));
    animationRef.current = requestAnimationFrame(updateOutputLevel);
  }, []);

  const cleanup = useCallback(() => {
    attemptRef.current++;
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    micStreamRef.current?.getTracks().forEach(t => t.stop());
    micStreamRef.current = null;
    dataChannelRef.current?.close();
    dataChannelRef.current = null;
    peerRef.current?.close();
    peerRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
      audioRef.current = null;
    }
    micAnalyserRef.current = null;
    outputAnalyserRef.current = null;
    clientSecretRef.current = null;
    conversationIdRef.current = null;
    pendingToolCallsRef.current.clear();
    setMicLevel(0);
    setOutputLevel(0);
  }, []);

  const handleDataChannelMessage = useCallback((event: MessageEvent) => {
    try {
      const msg = JSON.parse(event.data) as RealtimeEvent;
      
      switch (msg.type) {
        case "session.created":
        case "session.started":
          setState("listening");
          break;
          
        case "session.closed":
          cleanup();
          setState("disconnected");
          onClose();
          break;
          
        case "session.error": {
          const errorMsg = msg as SessionEvent;
          const err = errorMsg.error?.message || "Session error";
          setError(err);
          onError(err);
          setState("error");
          break;
        }
          
        case "response.audio.delta":
          // Audio is played via the media track, not data channel
          break;
          
        case "response.function_call_arguments.done": {
          const call = msg as unknown as { call_id: string; name: string; arguments: string };
          handleFunctionCall(call.call_id, call.name, JSON.parse(call.arguments || "{}"));
          break;
        }
          
        // Barge-in: the server stops the reply when you speak; these keep the screen in step.
        case "input_audio_buffer.speech_started":
        case "output_audio_buffer.stopped":
        case "output_audio_buffer.cleared":
          setState("listening");
          break;
          
        case "input_audio_buffer.speech_stopped":
          setState("thinking");
          break;
          
        case "output_audio_buffer.started":
          setState("speaking");
          break;
          
        case "error": {
          const errorMsg = msg as ErrorEvent;
          const err = errorMsg.error?.message || "Unknown error";
          setError(err);
          onError(err);
          setState("error");
          break;
        }
      }
    } catch (e) {
      console.error("Failed to parse realtime event:", e);
    }
  }, [cleanup, onClose, onError]);

  const handleFunctionCall = useCallback(async (callId: string, name: string, args: unknown) => {
    if (name !== "ask_jarvis") {
      sendFunctionResult(callId, { success: false, error: `Unknown function: ${name}` });
      return;
    }
    
    try {
      const request = args as { request: string };
      if (!request?.request) {
        sendFunctionResult(callId, { success: false, error: "Missing request parameter" });
        return;
      }
      
      setState("thinking");
      
      // Collect JARVIS's answer so the voice can say what really happened.
      let reply = "";
      let stop = () => {};
      const finished = new Promise<void>((resolve) => {
        const off = window.jarvis.onEvent((e) => {
          if (e.type === "text-delta") reply += e.textDelta;
          else if (e.type === "run-failed") reply = `Failed: ${e.error}`;
          else if (e.type === "idle") stop();
        });
        const timer = setTimeout(() => stop(), 120000);
        stop = () => { off(); clearTimeout(timer); resolve(); };
      });

      const result = await window.jarvis.ask(request.request, conversationIdRef.current || undefined);
      
      if (!result.success) {
        stop();
        sendFunctionResult(callId, { success: false, error: (result as any).error || "Request failed" });
        return;
      }
      
      if (result.conversationId) {
        conversationIdRef.current = result.conversationId;
      }
      
      await finished;
      sendFunctionResult(callId, { success: true, result: reply.slice(0, 2000) || "No result yet. Check the screen." });
    } catch (e) {
      sendFunctionResult(callId, { success: false, error: e instanceof Error ? e.message : "Function call failed" });
    }
  }, []);

  const sendFunctionResult = useCallback((callId: string, result: { success: boolean; result?: string; error?: string }) => {
    if (!dataChannelRef.current || dataChannelRef.current.readyState !== "open") return;
    dataChannelRef.current.send(JSON.stringify({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: callId,
        output: JSON.stringify(result)
      }
    }));
    
    dataChannelRef.current.send(JSON.stringify({ type: "response.create" }));
  }, []);

  const connect = useCallback(async () => {
    const attempt = ++attemptRef.current;
    const stale = () => attempt !== attemptRef.current;
    setState("connecting");
    setError(null);

    try {
      const secretResult = await window.jarvis.realtime.getClientSecret(model);
      if (stale()) return;
      if (!secretResult.success || !secretResult.clientSecret) {
        throw new Error(secretResult.error || "Failed to get client secret");
      }
      clientSecretRef.current = secretResult.clientSecret;

      const pc = new RTCPeerConnection({
        iceServers: [],
        bundlePolicy: "max-bundle"
      });
      peerRef.current = pc;

      pc.addEventListener("track", (event) => {
        if (!audioRef.current) {
          audioRef.current = new Audio();
          audioRef.current.autoplay = true;
        }
        if (event.streams[0]) {
          audioRef.current.srcObject = event.streams[0];
          
          const audioCtx = new AudioContext();
          const source = audioCtx.createMediaStreamSource(event.streams[0]);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.8;
          source.connect(analyser);
          outputAnalyserRef.current = analyser;
          updateOutputLevel();
          
          audioRef.current.play().catch(() => {});
        }
      });

      pc.addEventListener("connectionstatechange", () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          if (state !== "disconnected") {
            setError("Connection lost");
            onError("Connection lost");
            setState("error");
          }
        }
      });

      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      if (stale()) return micStream.getTracks().forEach(t => t.stop());
      micStreamRef.current = micStream;

      for (const track of micStream.getAudioTracks()) {
        pc.addTrack(track, micStream);
      }

      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(micStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(analyser);
      micAnalyserRef.current = analyser;
      updateMicLevel();

      const sessionConfig = {
        type: "realtime",
        audio: {
          input: {
            noise_reduction: { type: "far_field" },
            turn_detection: { type: "semantic_vad", create_response: true, interrupt_response: true }
          },
          output: {
            voice: "marin"
          }
        },
        instructions: "You are JARVIS, a concise voice assistant for desktop control. Keep responses short and natural. If the user interrupts, answer what they just said and do not restart your earlier reply unless asked. Reply in the language the user speaks. Never claim an action succeeded unless the tool result confirms it. Use the ask_jarvis tool for any desktop actions like file operations, system control, web browsing, or memory management.",
        tools: [
          {
            type: "function",
            name: "ask_jarvis",
            description: "Send a request to the JARVIS desktop assistant runtime for desktop actions like file operations, system control, web browsing, memory management, etc.",
            parameters: {
              type: "object",
              properties: {
                request: {
                  type: "string",
                  description: "The request to send to JARVIS"
                }
              },
              required: ["request"]
            }
          }
        ],
        tool_choice: "auto"
      };

      const dc = pc.createDataChannel("oai-events");
      dataChannelRef.current = dc;

      dc.addEventListener("open", () => {
        dc.send(JSON.stringify({ type: "session.update", session: sessionConfig }));
      });

      dc.addEventListener("message", handleDataChannelMessage);

      dc.addEventListener("close", () => {
        console.log("Data channel closed");
      });

      dc.addEventListener("error", (e) => {
        console.error("Data channel error:", e);
      });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (pc.iceGatheringState !== "complete") {
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("ICE gathering timeout")), 10000);
          const onState = () => {
            if (pc.iceGatheringState === "complete") {
              clearTimeout(timeout);
              pc.removeEventListener("icegatheringstatechange", onState);
              resolve();
            }
          };
          pc.addEventListener("icegatheringstatechange", onState);
          onState();
        });
      }

      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error("Missing local SDP");

      const response = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${secretResult.clientSecret}`,
          "Content-Type": "application/sdp",
        },
        body: sdp
      });

      if (stale()) return;
      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Failed to create session: ${response.status} ${errText}`);
      }

      const answerSdp = await response.text();
      if (stale()) return;
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
    } catch (e) {
      if (stale()) return;
      const errMsg = e instanceof Error ? e.message : "Connection failed";
      setError(errMsg);
      onError(errMsg);
      setState("error");
      cleanup();
    }
  }, [model, handleDataChannelMessage, updateMicLevel, updateOutputLevel, onError, cleanup]);

  const disconnect = useCallback(() => {
    if (dataChannelRef.current?.readyState === "open") {
      dataChannelRef.current.send(JSON.stringify({ type: "session.close" }));
    }
    cleanup();
    setState("disconnected");
    onClose();
  }, [cleanup, onClose]);

  const toggleMute = useCallback(() => {
    const newMuted = !muted;
    setMuted(newMuted);
    micStreamRef.current?.getAudioTracks().forEach(t => { t.enabled = !newMuted; });
  }, [muted]);

// Only opening or closing voice mode may restart the connection. The callbacks change on
  // every App render, so listing them here tore the connection down mid-setup.
  useEffect(() => {
    if (!isActive) return;
    connect();
    return cleanup;
  }, [isActive]);

  const stateColors: Record<VoiceState, string> = {
    connecting: "text-primary",
    listening: "text-green-400",
    thinking: "text-yellow-400",
    speaking: "text-primary",
    error: "text-red-400",
    disconnected: "text-muted"
  };

  const stateLabels: Record<VoiceState, string> = {
    connecting: "Connecting…",
    listening: "Listening",
    thinking: "Thinking…",
    speaking: "Speaking",
    error: "Error",
    disconnected: "Disconnected"
  };

  if (!isActive) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background p-4">
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
        <button
          onClick={toggleMute}
          className={cn(
            "p-3 rounded-xl bg-surface border border-border text-text transition-colors",
            "hover:bg-raised disabled:opacity-50"
          )}
          aria-label={muted ? "Unmute" : "Mute"}
        >
          {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>
        <button
          onClick={disconnect}
          className="p-3 rounded-xl bg-surface border border-border text-text transition-colors hover:bg-raised"
          aria-label="End conversation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex flex-col items-center gap-8 w-full max-w-md">
        <div className="relative w-64 h-64">
          <Orb 
            size={256} 
            state={state === "speaking" ? "speaking" : state === "thinking" ? "processing" : state === "error" ? "error" : "idle"} 
          />
          
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="relative w-full h-full">
              <canvas
                className="absolute inset-0 w-full h-full"
                width={256}
                height={256}
                ref={(canvas) => {
                  if (canvas) drawWaveform(canvas, micLevel, outputLevel);
                }}
              />
            </div>
          </div>
        </div>

        <div className="text-center">
          <p className={cn("text-2xl font-medium tracking-tight", stateColors[state])}>
            {stateLabels[state]}
          </p>
          {error && (
            <div className="mt-4 p-4 rounded-xl bg-red-500/20 border border-red-500/30 text-red-300 text-sm">
              <AlertTriangle className="h-4 w-4 inline-block mr-2" />
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center gap-4 text-sm text-muted">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4" />
            <span>Mic: {Math.round(micLevel * 100)}%</span>
          </div>
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4" />
            <span>Out: {Math.round(outputLevel * 100)}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function drawWaveform(canvas: HTMLCanvasElement, micLevel: number, outputLevel: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  
  const centerY = height / 2;
  const radius = Math.min(width, height) / 2 - 20;
  
  ctx.save();
  ctx.translate(width / 2, centerY);
  
  const bars = 64;
  const barWidth = (Math.PI * 2) / bars;
  
  for (let i = 0; i < bars; i++) {
    const angle = i * barWidth - Math.PI / 2;
    const level = i < bars / 2 ? micLevel : outputLevel;
    const barHeight = radius * 0.3 + radius * 0.7 * level;
    
    const x1 = Math.cos(angle) * (radius * 0.4);
    const y1 = Math.sin(angle) * (radius * 0.4);
    const x2 = Math.cos(angle) * (radius * 0.4 + barHeight);
    const y2 = Math.sin(angle) * (radius * 0.4 + barHeight);
    
    const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
    if (i < bars / 2) {
      gradient.addColorStop(0, "#ff006e");
      gradient.addColorStop(1, "#ff006e80");
    } else {
      gradient.addColorStop(0, "#00d4ff");
      gradient.addColorStop(1, "#00d4ff80");
    }
    
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  
  ctx.restore();
}