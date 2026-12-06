import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function useVoiceReader() {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const cancelledRef = useRef(false);
  const supported = isSpeechSynthesisSupported();

  const stop = useCallback(() => {
    cancelledRef.current = true;
    if (!supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
    setIsSpeaking(false);
  }, [supported]);

  const speak = useCallback(
    (text: string, onComplete?: () => void): boolean => {
      if (!supported) return false;
      const clean = text.replace(/\s+/g, ' ').trim();
      if (!clean) return false;

      try {
        cancelledRef.current = false;
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.lang = 'fr-FR';
        utterance.rate = 1;
        utterance.pitch = 1;

        const voices = window.speechSynthesis.getVoices();
        const frVoice =
          voices.find((v) => v.lang.toLowerCase().startsWith('fr') && v.localService) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('fr'));
        if (frVoice) {
          utterance.voice = frVoice;
        }

        let completed = false;
        const finishOnce = () => {
          if (completed) return;
          completed = true;
          setIsSpeaking(false);
          if (!cancelledRef.current) {
            onComplete?.();
          }
        };

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = finishOnce;
        utterance.onerror = finishOnce;

        setIsSpeaking(true);
        window.speechSynthesis.speak(utterance);
        return true;
      } catch {
        setIsSpeaking(false);
        return false;
      }
    },
    [supported]
  );

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (supported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore unmount cancel error
        }
      }
    };
  }, [supported]);

  return { supported, isSpeaking, speak, stop };
}

export function useVoiceDictation(
  onFinalTranscript: (transcript: string) => void,
  onErrorNotice?: (message: string) => void
) {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const finalCallbackRef = useRef(onFinalTranscript);
  finalCallbackRef.current = onFinalTranscript;
  const errorCallbackRef = useRef(onErrorNotice);
  errorCallbackRef.current = onErrorNotice;

  const supported = isSpeechRecognitionSupported();

  const stop = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    setIsListening(false);
    setInterimText('');
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      errorCallbackRef.current?.(
        'Dictée vocale non prise en charge par ce navigateur (essayez Chrome ou Edge).'
      );
      return;
    }

    if (recognitionRef.current) {
      stop();
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'fr-FR';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let interim = '';
        let finalized = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';
          if (res.isFinal) {
            finalized += text;
          } else {
            interim += text;
          }
        }
        setInterimText(interim.trim());
        if (finalized.trim()) {
          finalCallbackRef.current(finalized.trim());
        }
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          errorCallbackRef.current?.(
            'Accès au microphone refusé. Autorisez le micro dans votre navigateur.'
          );
        } else if (event.error === 'no-speech') {
          errorCallbackRef.current?.('Aucune voix détectée.');
        } else if (event.error !== 'aborted') {
          errorCallbackRef.current?.('La dictée vocale s’est arrêtée.');
        }
        recognitionRef.current = null;
        setIsListening(false);
        setInterimText('');
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setIsListening(false);
        setInterimText('');
      };

      recognitionRef.current = rec;
      setIsListening(true);
      setInterimText('');
      rec.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      errorCallbackRef.current?.('Impossible de démarrer la dictée vocale.');
    }
  }, [stop]);

  const toggle = useCallback(() => {
    if (isListening) {
      stop();
    } else {
      start();
    }
  }, [isListening, start, stop]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore unmount abort
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  return { supported, isListening, interimText, start, stop, toggle };
}
