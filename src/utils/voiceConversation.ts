import { useCallback, useEffect, useRef, useState } from 'react';
import { NotebookPersonalityId, WebSourceLink } from '../types';
import {
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  useVoiceReader,
} from './speech';

export type ConversationalVoicePhase =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'paused';

export interface VoiceConversationTurnRequest {
  transcript: string;
  currentText: string;
  currentTitle: string;
  mode: 'page' | 'document';
  notebookTitle: string;
  personalityId?: NotebookPersonalityId;
  customInstruction?: string;
}

export interface VoiceConversationTurnResult {
  texte_mis_a_jour: string;
  reponse_vocale: string;
  sources?: WebSourceLink[];
}

function sanitizeSources(raw: unknown): WebSourceLink[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (s): s is WebSourceLink =>
        Boolean(s) &&
        typeof s === 'object' &&
        typeof (s as WebSourceLink).uri === 'string' &&
        ((s as WebSourceLink).uri.startsWith('https://') ||
          (s as WebSourceLink).uri.startsWith('http://'))
    )
    .map((s) => ({
      title: typeof s.title === 'string' ? s.title.trim() : '',
      uri: s.uri.trim(),
    }))
    .slice(0, 4);
}

export async function requestVoiceConversationTurn(
  payload: VoiceConversationTurnRequest
): Promise<VoiceConversationTurnResult> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
  let response: Response;
  try {
    response = await fetch('/api/voice-conversation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'La recherche a pris plus de 45 secondes. Veuillez réessayer.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }

  const data = (await response.json().catch(() => ({}))) as Partial<
    VoiceConversationTurnResult
  > & { error?: string };

  if (!response.ok) {
    throw new Error(
      data.error || `Erreur du mode conversationnel (${response.status}).`
    );
  }

  if (!data.texte_mis_a_jour || !data.reponse_vocale) {
    throw new Error('Réponse incomplète reçue depuis Gemini.');
  }

  return {
    texte_mis_a_jour: data.texte_mis_a_jour.trim(),
    reponse_vocale: data.reponse_vocale.trim(),
    sources: sanitizeSources(data.sources),
  };
}

export function plainTextToEditableHtml(text: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const trimmed = text.trim();
  if (!trimmed) return '';

  return trimmed
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n').map((l) => l.trimEnd());
      const nonEmpty = lines.filter((l) => l.trim().length > 0);
      const isBulletBlock =
        nonEmpty.length > 0 && nonEmpty.every((l) => /^[-•*]\s+/.test(l.trim()));
      if (isBulletBlock) {
        return `<ul>${nonEmpty
          .map((l) => `<li>${esc(l.trim().replace(/^[-•*]\s+/, ''))}</li>`)
          .join('')}</ul>`;
      }
      return `<p>${lines.map(esc).join('<br>')}</p>`;
    })
    .join('');
}

interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: {
    resultIndex: number;
    results: {
      length: number;
      [index: number]: {
        isFinal: boolean;
        0?: { transcript?: string };
      };
    };
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface UseConversationalVoiceWriterOptions {
  getContext: () => Omit<VoiceConversationTurnRequest, 'transcript'>;
  onApplyUpdatedText: (updatedText: string, sources?: WebSourceLink[]) => void;
  onBeforeStart?: () => void;
  onErrorNotice?: (message: string) => void;
}

export function useConversationalVoiceWriter({
  getContext,
  onApplyUpdatedText,
  onBeforeStart,
  onErrorNotice,
}: UseConversationalVoiceWriterOptions) {
  const supported = isSpeechRecognitionSupported();
  const voiceReader = useVoiceReader();

  const [phase, setPhase] = useState<ConversationalVoicePhase>('idle');
  const [interimText, setInterimText] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastAiReply, setLastAiReply] = useState('');
  const [pauseReason, setPauseReason] = useState<string | null>(null);

  const isActiveRef = useRef(false);
  const sessionTokenRef = useRef(0);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const noSpeechCountRef = useRef(0);

  const getContextRef = useRef(getContext);
  getContextRef.current = getContext;
  const onApplyRef = useRef(onApplyUpdatedText);
  onApplyRef.current = onApplyUpdatedText;
  const onBeforeStartRef = useRef(onBeforeStart);
  onBeforeStartRef.current = onBeforeStart;
  const onErrorRef = useRef(onErrorNotice);
  onErrorRef.current = onErrorNotice;

  const clearRestartTimer = () => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  };

  const stopRecognitionOnly = () => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore abort errors
      }
    }
  };

  const stop = useCallback(() => {
    isActiveRef.current = false;
    sessionTokenRef.current += 1;
    clearRestartTimer();
    stopRecognitionOnly();
    voiceReader.stop();
    noSpeechCountRef.current = 0;
    setPhase('idle');
    setInterimText('');
    setPauseReason(null);
  }, [voiceReader]);

  const startListeningTurnRef = useRef<(token: number) => void>(() => {});

  const processTranscriptTurn = useCallback(
    async (spokenText: string, token: number) => {
      const clean = spokenText.trim();
      if (!clean || !isActiveRef.current || sessionTokenRef.current !== token) {
        return;
      }

      setPhase('thinking');
      setInterimText('');
      setLastTranscript(clean);
      setPauseReason(null);

      try {
        const ctx = getContextRef.current();
        const result = await requestVoiceConversationTurn({
          ...ctx,
          transcript: clean,
        });

        if (!isActiveRef.current || sessionTokenRef.current !== token) {
          return;
        }

        onApplyRef.current(result.texte_mis_a_jour, result.sources);
        setLastAiReply(result.reponse_vocale);
        setPhase('speaking');

        const resumeListeningAfterReply = () => {
          if (!isActiveRef.current || sessionTokenRef.current !== token) {
            return;
          }
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            if (isActiveRef.current && sessionTokenRef.current === token) {
              startListeningTurnRef.current(token);
            }
          }, 280);
        };

        const startedSpeech = voiceReader.speak(
          result.reponse_vocale,
          resumeListeningAfterReply
        );

        if (!startedSpeech) {
          // If speech synthesis is unavailable in browser, still resume listening gracefully
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            if (isActiveRef.current && sessionTokenRef.current === token) {
              startListeningTurnRef.current(token);
            }
          }, 900);
        }
      } catch (err) {
        if (!isActiveRef.current || sessionTokenRef.current !== token) {
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Erreur lors du traitement vocal.';
        setPauseReason(msg);
        setPhase('paused');
        onErrorRef.current?.(msg);
      }
    },
    [voiceReader]
  );

  startListeningTurnRef.current = (token: number) => {
    if (!isActiveRef.current || sessionTokenRef.current !== token) return;
    const Ctor = getSpeechRecognitionCtor() as
      | (new () => RecognitionLike)
      | null;
    if (!Ctor) {
      const msg =
        'Mode conversationnel non pris en charge sur ce navigateur (utilisez Chrome ou Edge).';
      onErrorRef.current?.(msg);
      stop();
      return;
    }

    stopRecognitionOnly();
    voiceReader.stop();

    try {
      const rec = new Ctor();
      rec.lang = 'fr-FR';
      rec.continuous = false;
      rec.interimResults = true;

      let finalBuffer = '';
      let submitted = false;

      rec.onresult = (event) => {
        if (!isActiveRef.current || sessionTokenRef.current !== token) return;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const chunk = res[0]?.transcript || '';
          if (res.isFinal) {
            finalBuffer += ` ${chunk}`;
          } else {
            interim += chunk;
          }
        }
        setInterimText(interim.trim());

        const readyText = finalBuffer.trim();
        if (readyText && !submitted) {
          submitted = true;
          noSpeechCountRef.current = 0;
          stopRecognitionOnly();
          void processTranscriptTurn(readyText, token);
        }
      };

      rec.onerror = (event) => {
        if (!isActiveRef.current || sessionTokenRef.current !== token) return;
        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed'
        ) {
          const msg =
            'Accès au microphone refusé. Autorisez le micro dans votre navigateur.';
          onErrorRef.current?.(msg);
          stop();
          return;
        }
        if (event.error === 'no-speech') {
          stopRecognitionOnly();
          noSpeechCountRef.current += 1;
          if (noSpeechCountRef.current >= 2) {
            setPauseReason(
              'Aucune parole détectée pour le moment. Cliquez sur Reprendre ou Stop.'
            );
            setPhase('paused');
            return;
          }
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            if (isActiveRef.current && sessionTokenRef.current === token) {
              startListeningTurnRef.current(token);
            }
          }, 250);
          return;
        }
        if (event.error !== 'aborted') {
          stopRecognitionOnly();
          setPauseReason('Écoute interrompue. Cliquez sur Reprendre ou Stop.');
          setPhase('paused');
        }
      };

      rec.onend = () => {
        if (!isActiveRef.current || sessionTokenRef.current !== token) return;
        if (submitted) return;
        const leftover = finalBuffer.trim();
        recognitionRef.current = null;
        if (leftover) {
          submitted = true;
          noSpeechCountRef.current = 0;
          void processTranscriptTurn(leftover, token);
        } else {
          noSpeechCountRef.current += 1;
          if (noSpeechCountRef.current >= 2) {
            setPauseReason(
              'Silence détecté. Cliquez sur Reprendre pour continuer à dicter.'
            );
            setPhase('paused');
            return;
          }
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            if (isActiveRef.current && sessionTokenRef.current === token) {
              startListeningTurnRef.current(token);
            }
          }, 250);
        }
      };

      recognitionRef.current = rec;
      setPhase('listening');
      setInterimText('');
      setPauseReason(null);
      rec.start();
    } catch {
      setPauseReason('Impossible de démarrer le microphone.');
      setPhase('paused');
    }
  };

  const start = useCallback(() => {
    if (!supported) {
      onErrorRef.current?.(
        'Mode conversationnel non pris en charge par ce navigateur (essayez Chrome ou Edge).'
      );
      return;
    }
    onBeforeStartRef.current?.();
    clearRestartTimer();
    stopRecognitionOnly();
    voiceReader.stop();

    isActiveRef.current = true;
    sessionTokenRef.current += 1;
    noSpeechCountRef.current = 0;
    setLastTranscript('');
    setLastAiReply('');
    setPauseReason(null);

    startListeningTurnRef.current(sessionTokenRef.current);
  }, [supported, voiceReader]);

  const resume = useCallback(() => {
    if (!isActiveRef.current) {
      start();
      return;
    }
    noSpeechCountRef.current = 0;
    setPauseReason(null);
    startListeningTurnRef.current(sessionTokenRef.current);
  }, [start]);

  const toggle = useCallback(() => {
    if (phase === 'idle') {
      start();
    } else {
      stop();
    }
  }, [phase, start, stop]);

  useEffect(() => {
    return () => {
      isActiveRef.current = false;
      sessionTokenRef.current += 1;
      clearRestartTimer();
      stopRecognitionOnly();
    };
  }, []);

  return {
    supported,
    isActive: phase !== 'idle',
    phase,
    interimText,
    lastTranscript,
    lastAiReply,
    pauseReason,
    start,
    resume,
    stop,
    toggle,
  };
}
