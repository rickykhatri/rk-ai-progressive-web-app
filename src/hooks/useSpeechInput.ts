import { useCallback, useEffect, useRef, useState } from "react";
import { autoCorrectSpeechTranscript } from "../utils/speechCorrector";

interface SpeechRecognitionResultEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [subIndex: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useSpeechInput(onTranscript: (text: string) => void) {
  const [isSupported] = useState(() => getSpeechCtor() !== null);
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore stop errors when already ended
    }
    setIsListening(false);
    setInterimText("");
  }, []);

  const toggle = useCallback(() => {
    if (isListening) {
      stop();
      return;
    }

    const Ctor = getSpeechCtor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-US";

    let finalAccumulator = "";

    recognition.onresult = (event: SpeechRecognitionResultEventLike) => {
      let interim = "";
      let finalChunk = "";

      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res?.[0]?.transcript ?? "";
        if (res.isFinal) {
          finalChunk += `${transcript} `;
        } else {
          interim += transcript;
        }
      }

      if (finalChunk.trim()) {
        finalAccumulator += `${finalChunk} `;
        const cleaned = autoCorrectSpeechTranscript(finalAccumulator);
        onTranscriptRef.current(cleaned);
        finalAccumulator = "";
      }

      setInterimText(interim.trim());
    };

    recognition.onerror = () => {
      setIsListening(false);
      setInterimText("");
    };

    recognition.onend = () => {
      if (finalAccumulator.trim()) {
        const cleaned = autoCorrectSpeechTranscript(finalAccumulator);
        onTranscriptRef.current(cleaned);
      }
      setIsListening(false);
      setInterimText("");
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    setInterimText("");
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setInterimText("");
    }
  }, [isListening, stop]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  return { isSupported, isListening, interimText, toggle, stop };
}
