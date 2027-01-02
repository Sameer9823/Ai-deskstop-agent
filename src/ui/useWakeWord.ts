import { useEffect, useRef, useCallback, useState } from "react";

interface WakeWordOptions {
  enabled: boolean;
  onWakeWord: () => void;
  wakeWord?: string;
}

export function useWakeWord({ enabled, onWakeWord, wakeWord = "hey jarvis" }: WakeWordOptions) {
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const isListeningRef = useRef(false);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      stopListening();
      return;
    }

    // Check for SpeechRecognition support
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      setError("Wake word not supported in this browser");
      return;
    }

    startListening();

    return () => {
      stopListening();
    };
  }, [enabled, wakeWord]);

  const startListening = useCallback(() => {
    if (isListeningRef.current) return;

    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isListeningRef.current = true;
      setIsActive(true);
      setError(null);
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      // Ignore common non-fatal errors
      if (event.error === "no-speech" || event.error === "audio-capture") {
        return;
      }
      setError(`Wake word recognition error: ${event.error}`);
      // Attempt to restart after a delay
      if (isListeningRef.current) {
        setTimeout(() => {
          if (enabled) startListening();
        }, 1000);
      }
    };

    recognition.onend = () => {
      isListeningRef.current = false;
      // Auto-restart if still enabled
      if (enabled) {
        setTimeout(() => {
          if (enabled) startListening();
        }, 100);
      }
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const transcript = result[0].transcript.toLowerCase().trim();
          if (transcript.includes(wakeWord.toLowerCase())) {
            onWakeWord();
            // Brief pause after detection to avoid re-triggering
            stopListening();
            setTimeout(() => {
              if (enabled) startListening();
            }, 2000);
            break;
          }
        }
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (e) {
      setError("Failed to start wake word recognition");
    }
  }, [enabled, wakeWord, onWakeWord]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current && isListeningRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {
        // Ignore
      }
    }
    isListeningRef.current = false;
    setIsActive(false);
  }, []);

  return { isActive, error };
}

// Type definitions for Web Speech API
interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message: string;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionResultList {
  length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onstart: ((this: SpeechRecognition, ev: Event) => any) | null;
  onend: ((this: SpeechRecognition, ev: Event) => any) | null;
  onerror: ((this: SpeechRecognition, ev: SpeechRecognitionErrorEvent) => any) | null;
  onresult: ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => any) | null;
}

declare global {
  interface Window {
    SpeechRecognition: {
      new (): SpeechRecognition;
    };
    webkitSpeechRecognition: {
      new (): SpeechRecognition;
    };
  }
}
