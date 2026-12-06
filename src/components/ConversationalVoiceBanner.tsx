import React from 'react';
import { ConversationalVoicePhase } from '../utils/voiceConversation';

interface ConversationalVoiceBannerProps {
  phase: ConversationalVoicePhase;
  interimText: string;
  lastTranscript: string;
  lastAiReply: string;
  pauseReason: string | null;
  labelPrefix?: string;
  listeningHint?: string;
  actionBadge?: string | null;
  bottomClass?: string;
  onResume: () => void;
  onStop: () => void;
}

export const ConversationalVoiceBanner: React.FC<ConversationalVoiceBannerProps> = ({
  phase,
  interimText,
  lastTranscript,
  lastAiReply,
  pauseReason,
  labelPrefix = 'Mode conversationnel',
  listeningHint = 'Dictez vos idées en vrac ou donnez une consigne...',
  actionBadge = null,
  bottomClass = 'bottom-20',
  onResume,
  onStop,
}) => {
  if (phase === 'idle') return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed ${bottomClass} left-1/2 -translate-x-1/2 z-50 no-print w-[min(94vw,640px)] rounded-2xl bg-light-surface-container-lowest border-2 border-light-primary shadow-2xl px-4 py-3 flex items-center justify-between gap-3`}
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

        <div className="flex flex-col min-w-0 gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label text-xs text-light-primary uppercase tracking-wide">
              {phase === 'listening' && `${labelPrefix} · À l’écoute`}
              {phase === 'thinking' && `${labelPrefix} · Analyse Gemini...`}
              {phase === 'speaking' && `${labelPrefix} · Réponse vocale`}
              {phase === 'paused' && `${labelPrefix} · En pause`}
            </span>
            {actionBadge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sticky-mint text-[#1E3D34] font-label text-[11px]">
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  check_circle
                </span>
                <span className="truncate max-w-[220px]">{actionBadge}</span>
              </span>
            )}
          </div>

          <p className="font-body text-sm text-light-on-surface line-clamp-2">
            {phase === 'listening' && (interimText || listeningHint)}
            {phase === 'thinking' &&
              (lastTranscript ? `« ${lastTranscript} »` : 'Traitement en cours...')}
            {phase === 'speaking' &&
              (lastAiReply ? `« ${lastAiReply} »` : 'Lecture vocale de la réponse...')}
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
