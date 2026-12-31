"use client";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/shared/utils";

interface OrbProps extends Omit<HTMLMotionProps<"div">, "animate" | "transition"> {
  state: "idle" | "processing" | "executing" | "error" | "speaking";
  size?: number;
  className?: string;
}

const stateVariants = {
  idle: {
    scale: [1, 1.02, 1],
    opacity: [0.6, 0.8, 0.6],
    borderColor: "rgba(34, 211, 238, 0.4)",
    boxShadow: "0 0 30px rgba(34, 211, 238, 0.2), 0 0 60px rgba(34, 211, 238, 0.1)",
  },
  processing: {
    scale: [1, 1.08, 1],
    opacity: [0.8, 1, 0.8],
    borderColor: "rgba(59, 130, 246, 0.6)",
    boxShadow: "0 0 40px rgba(59, 130, 246, 0.4), 0 0 80px rgba(59, 130, 246, 0.2)",
  },
  executing: {
    scale: [1, 1.12, 1],
    opacity: [0.9, 1, 0.9],
    borderColor: "rgba(168, 85, 247, 0.6)",
    boxShadow: "0 0 50px rgba(168, 85, 247, 0.5), 0 0 100px rgba(168, 85, 247, 0.25)",
  },
  error: {
    scale: [1, 1.05, 1],
    opacity: [0.8, 1, 0.8],
    borderColor: "rgba(239, 68, 68, 0.6)",
    boxShadow: "0 0 40px rgba(239, 68, 68, 0.4), 0 0 80px rgba(239, 68, 68, 0.2)",
  },
  speaking: {
    scale: [1, 1.06, 1],
    opacity: [0.8, 1, 0.8],
    borderColor: "rgba(34, 197, 94, 0.6)",
    boxShadow: "0 0 40px rgba(34, 197, 94, 0.4), 0 0 80px rgba(34, 197, 94, 0.2)",
  },
};

const stateTransitions = {
  idle: { duration: 4, repeat: Infinity, ease: "easeInOut" },
  processing: { duration: 1.2, repeat: Infinity, ease: "easeInOut" },
  executing: { duration: 0.8, repeat: Infinity, ease: "easeInOut" },
  error: { duration: 0.6, repeat: Infinity, ease: "easeInOut" },
  speaking: { duration: 1.0, repeat: Infinity, ease: "easeInOut" },
};

export function Orb({ state, size = 144, className, style, ...props }: OrbProps) {
  const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  
  return (
    <motion.div
      className={cn("relative flex items-center justify-center rounded-full bg-radial from-cyan-200/10 via-blue-600/5 to-transparent", className)}
      style={{
        width: size,
        height: size,
        ...style,
      }}
      animate={reducedMotion ? {} : stateVariants[state]}
      transition={reducedMotion ? {} : stateTransitions[state]}
      role="status"
      aria-label={`JARVIS is ${state}`}
      {...props}
    >
      <div
        className="absolute inset-0 rounded-full bg-gradient-to-br from-cyan-400/20 via-blue-500/10 to-purple-500/20"
        aria-hidden="true"
      />
      <div className="relative z-10 flex items-center justify-center">
        <motion.div
          className="absolute inset-0 rounded-full border"
          style={{ borderWidth: 2 }}
          animate={reducedMotion ? {} : { borderColor: stateVariants[state].borderColor, boxShadow: stateVariants[state].boxShadow }}
          transition={reducedMotion ? {} : stateTransitions[state]}
          aria-hidden="true"
        />
        <div className="relative z-10" aria-hidden="true">
          {state === "processing" && (
            <svg className="w-16 h-16 text-cyan-300 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
              <path d="M12 2a10 10 0 0 1 10 10" strokeOpacity="1" strokeLinecap="round" />
            </svg>
          )}
          {state === "executing" && (
            <svg className="w-16 h-16 text-purple-300 animate-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <path d="M8 21h8M12 17v4" />
            </svg>
          )}
          {state === "error" && (
            <svg className="w-16 h-16 text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          )}
          {state === "idle" && (
            <svg className="w-16 h-16 text-cyan-400/60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 2a10 10 0 0 0-10 10c0 4.9 3.5 9 8 9.5V21l3-3 3 3v-1.5c4.5-.5 8-4.6 8-9.5a10 10 0 0 0-10-10z" />
            </svg>
          )}
        </div>
      </div>
      <motion.div
        className="absolute -inset-4 rounded-full border border-cyan-400/20"
        animate={reducedMotion ? {} : { scale: [1, 1.15, 1], opacity: [0.3, 0.1, 0.3] }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        aria-hidden="true"
      />
    </motion.div>
  );
}