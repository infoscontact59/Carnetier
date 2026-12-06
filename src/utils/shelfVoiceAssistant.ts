import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BindingColor,
  Notebook,
  NotebookPersonalityId,
  WebSourceLink,
} from '../types';
import { htmlToPlainText } from './storage';
import {
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  useVoiceReader,
} from './speech';
import { ConversationalVoicePhase } from './voiceConversation';

export type ShelfVoiceActionType =
  | 'utiliser_carnet_existant'
  | 'creer_nouveau_carnet'
  | 'creer_postit'
  | 'repondre_question';

export interface ShelfVoiceAssistantResult {
  action: ShelfVoiceActionType;
  carnet_id: string | null;
  nouveau_carnet_titre?: string;
  nouveau_carnet_role?: NotebookPersonalityId;
  nouveau_carnet_couleur?: BindingColor;
  contenu_note: string;
  reponse_vocale: string;
  sources?: WebSourceLink[];
}

function buildRichShelfCatalog(notebooks: Notebook[]) {
  return notebooks.slice(0, 35).map((nb) => {
    const pageSummaries = nb.pages
      .slice(-3)
      .map((p) => {
        const title = p.title?.trim();
        const rawBody =
          p.body?.trim() || htmlToPlainText(p.bodyHtml || p.documentHtml || '');
        const snippet = rawBody.replace(/\s+/g, ' ').slice(0, 80);
        return title ? (snippet ? `${title} (${snippet})` : title) : snippet;
      })
      .filter(Boolean);

    const tags = Array.from(
      new Set(nb.pages.flatMap((p) => p.tags || []).filter(Boolean))
    ).slice(0, 6);

    const parts = [
      nb.assistantMemorySummary
        ? `Mémoire: ${nb.assistantMemorySummary.slice(0, 140)}`
        : '',
      tags.length > 0 ? `Mots-clés: ${tags.join(', ')}` : '',
      pageSummaries.length > 0 ? `Pages récentes: ${pageSummaries.join(' ; ')}` : '',
    ].filter(Boolean);

    return {
      id: nb.id,
      title: nb.title,
      category: nb.category || '',
      personalityId: nb.personalityId || 'classic',
      description: parts.join(' · ').slice(0, 360),
    };
  });
}

export async function requestShelfVoiceAssistantTurn(
  transcript: string,
  notebooks: Notebook[]
): Promise<ShelfVoiceAssistantResult> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
  let response: Response;
  try {
    response = await fetch('/api/shelf-voice-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript,
        notebooks: buildRichShelfCatalog(notebooks),
      }),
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
    ShelfVoiceAssistantResult
  > & { error?: string };

  if (!response.ok) {
    throw new Error(
      data.error || `Erreur de l'assistant vocal (${response.status}).`
    );
  }

  if (!data.action || !data.reponse_vocale) {
    throw new Error('Réponse incomplète reçue depuis Gemini.');
  }

  const sources: WebSourceLink[] = Array.isArray(data.sources)
    ? data.sources
        .filter(
          (s): s is WebSourceLink =>
            Boolean(s) &&
            typeof s === 'object' &&
            typeof s.uri === 'string' &&
            (s.uri.startsWith('https://') || s.uri.startsWith('http://'))
        )
        .map((s) => ({
          title: typeof s.title === 'string' ? s.title.trim() : '',
          uri: s.uri.trim(),
        }))
        .slice(0, 4)
    : [];

  const rawAction = data.action;
  const action: ShelfVoiceActionType =
    rawAction === 'creer_nouveau_carnet'
      ? 'creer_nouveau_carnet'
      : rawAction === 'creer_postit'
        ? 'creer_postit'
        : rawAction === 'repondre_question'
          ? 'repondre_question'
          : 'utiliser_carnet_existant';

  return {
    action,
    carnet_id:
      typeof data.carnet_id === 'string' && data.carnet_id.trim()
        ? data.carnet_id.trim()
        : null,
    nouveau_carnet_titre:
      typeof data.nouveau_carnet_titre === 'string'
        ? data.nouveau_carnet_titre.trim()
        : undefined,
    nouveau_carnet_role: data.nouveau_carnet_role,
    nouveau_carnet_couleur: data.nouveau_carnet_couleur,
    contenu_note:
      typeof data.contenu_note === 'string' ? data.contenu_note.trim() : '',
    reponse_vocale: data.reponse_vocale.trim(),
    sources,
  };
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

interface UseShelfVoiceAssistantOptions {
  getNotebooks: () => Notebook[];
  onExecuteResult: (result: ShelfVoiceAssistantResult) => string | null;
  onErrorNotice?: (message: string) => void;
}

export function useShelfVoiceAssistant({
  getNotebooks,
  onExecuteResult,
  onErrorNotice,
}: UseShelfVoiceAssistantOptions) {
  const supported = isSpeechRecognitionSupported();
  const voiceReader = useVoiceReader();

  const [phase, setPhase] = useState<ConversationalVoicePhase>('idle');
  const [interimText, setInterimText] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastAiReply, setLastAiReply] = useState('');
  const [lastActionBadge, setLastActionBadge] = useState<string | null>(null);
  const [pauseReason, setPauseReason] = useState<string | null>(null);

  const isActiveRef = useRef(false);
  const sessionTokenRef = useRef(0);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const noSpeechCountRef = useRef(0);

  const getNotebooksRef = useRef(getNotebooks);
  getNotebooksRef.current = getNotebooks;
  const onExecuteRef = useRef(onExecuteResult);
  onExecuteRef.current = onExecuteResult;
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
        const result = await requestShelfVoiceAssistantTurn(
          clean,
          getNotebooksRef.current()
        );

        if (!isActiveRef.current || sessionTokenRef.current !== token) {
          return;
        }

        const badge = onExecuteRef.current(result);
        setLastActionBadge(badge);
        setLastAiReply(result.reponse_vocale);
        setPhase('speaking');

        const resumeListening = () => {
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
          resumeListening
        );

        if (!startedSpeech) {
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
            : "Erreur lors du traitement vocal sur l'étagère.";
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
      onErrorRef.current?.(
        'Assistant vocal non pris en charge sur ce navigateur (utilisez Chrome ou Edge).'
      );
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
          onErrorRef.current?.(
            'Accès au microphone refusé. Autorisez le micro dans votre navigateur.'
          );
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
              'Silence détecté. Cliquez sur Reprendre pour continuer à parler.'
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
        'Assistant vocal non pris en charge sur ce navigateur (essayez Chrome ou Edge).'
      );
      return;
    }
    clearRestartTimer();
    stopRecognitionOnly();
    voiceReader.stop();

    isActiveRef.current = true;
    sessionTokenRef.current += 1;
    noSpeechCountRef.current = 0;
    setLastTranscript('');
    setLastAiReply('');
    setLastActionBadge(null);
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

  const voiceReaderStopRef = useRef(voiceReader.stop);
  voiceReaderStopRef.current = voiceReader.stop;

  useEffect(() => {
    return () => {
      isActiveRef.current = false;
      sessionTokenRef.current += 1;
      clearRestartTimer();
      stopRecognitionOnly();
      voiceReaderStopRef.current();
    };
  }, []);

  return {
    supported,
    isActive: phase !== 'idle',
    phase,
    interimText,
    lastTranscript,
    lastAiReply,
    lastActionBadge,
    pauseReason,
    start,
    resume,
    stop,
    toggle,
  };
}
