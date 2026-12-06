import React from 'react';
import { ConversationalVoicePhase } from '../utils/voiceConversation';

interface ConversationalVoiceBannerProps {
  phase: ConversationalVoicePhase;
  interimText: string;
  lastTranscript: string;
  lastAiReply: string;
  pauseReason: string | null;
  onResume: () => void;
  onStop: () => void;
}

export const ConversationalVoiceBanner: React.FC<ConversationalVoiceBannerProps> = ({
  phase,
  interimText,
  lastTranscript,
  lastAiReply,
  pauseReason,
  onResume,
  onStop,
}) => {
  if (phase === 'idle') return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 no-print w-[min(94vw,620px)] rounded-2xl bg-light-surface-container-lowest border-2 border-light-primary shadow-2xl px-4 py-3 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {phase === 'listening' && (
          <div className="w-9 h-9 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shrink-0 animate-pulse">
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              mic
            </span>
          </div>
        )}
        {phase === 'thinking' && (
          <div className="w-9 h-9 rounded-full bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
            <span className="w-4 h-4 rounded-full border-2 border-light-primary/30 border-t-light-primary animate-spin" />
          </div>
        )}
        {phase === 'speaking' && (
          <div className="w-9 h-9 rounded-full bg-[#2F5D50] text-white flex items-center justify-center shrink-0 animate-pulse">
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              record_voice_over
            </span>
          </div>
        )}
        {phase === 'paused' && (
          <div className="w-9 h-9 rounded-full bg-light-surface-container-high text-light-on-surface-variant flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              pause_circle
            </span>
          </div>
        )}

        <div className="flex flex-col min-w-0">
          <span className="font-label text-xs text-light-primary uppercase tracking-wide">
            {phase === 'listening' && 'Mode conversationnel · À l’écoute'}
            {phase === 'thinking' && 'Mode conversationnel · Rédaction Gemini...'}
            {phase === 'speaking' && 'Mode conversationnel · L’assistant vous répond'}
            {phase === 'paused' && 'Mode conversationnel · En pause'}
          </span>

          <p className="font-body text-sm text-light-on-surface truncate">
            {phase === 'listening' &&
              (interimText || 'Dictez vos idées en vrac ou donnez une consigne...')}
            {phase === 'thinking' &&
              (lastTranscript ? `« ${lastTranscript} »` : 'Mise au propre en cours...')}
            {phase === 'speaking' &&
              (lastAiReply ? `« ${lastAiReply} »` : 'Lecture vocale de la confirmation...')}
            {phase === 'paused' && (pauseReason || 'Micro en pause.')}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {phase === 'paused' && (
          <button
            type="button"
            onClick={onResume}
            className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-xs transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              mic
            </span>
            <span>Reprendre</span>
          </button>
        )}

        <button
          type="button"
          onClick={onStop}
          aria-label="Arrêter le mode conversationnel"
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-light-error text-light-on-error hover:opacity-90 font-label text-xs shadow-xs transition-opacity"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            stop_circle
          </span>
          <span>Stop</span>
        </button>
      </div>
    </div>
  );
};
