import React, { useEffect, useRef, useState } from 'react';
import {
  DocumentChatMessage,
  ImportedDocumentRecord,
  SynthesisCoverData,
} from '../types';
import { requestDocumentChatReply } from '../utils/documentSynthesis';

interface SynthesisCoverCardProps {
  notebookTitle: string;
  synthesis: SynthesisCoverData;
  importedDocuments: ImportedDocumentRecord[];
  chatHistory: DocumentChatMessage[];
  onAppendChatMessages: (
    messages: DocumentChatMessage[],
    replaceAll?: boolean
  ) => void;
  onRequestAddDocuments: () => void;
}

const SUGGESTED_QUESTIONS = [
  'Quelles sont les échéances ou dates clés ?',
  'Résume les obligations ou points d’action.',
  'Quels chiffres, noms ou références sont cités ?',
];

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SynthesisCoverCard: React.FC<SynthesisCoverCardProps> = ({
  notebookTitle,
  synthesis,
  importedDocuments,
  chatHistory,
  onAppendChatMessages,
  onRequestAddDocuments,
}) => {
  const [question, setQuestion] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatHistory.length, isSending]);

  const submitQuestion = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || isSending) return;
    if (importedDocuments.length === 0) {
      setChatError('Aucun document indexé dans ce carnet pour répondre.');
      return;
    }

    setChatError(null);
    const userMsg: DocumentChatMessage = {
      id: `dchat-u-${Date.now()}`,
      role: 'user',
      text: clean,
      timestampLabel: nowTimeLabel(),
    };
    const nextHistory = [...chatHistory, userMsg];
    onAppendChatMessages([userMsg]);
    setQuestion('');
    setIsSending(true);

    try {
      const replyText = await requestDocumentChatReply(
        notebookTitle,
        importedDocuments,
        nextHistory,
        clean
      );
      const botMsg: DocumentChatMessage = {
        id: `dchat-a-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        timestampLabel: nowTimeLabel(),
      };
      onAppendChatMessages([botMsg]);
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : 'Impossible de joindre l’assistant documentaire.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section
      aria-label="Page de garde de synthèse — Fiche cartonnée"
      className="relative rounded-xl bg-[#FAF3E6] border-2 border-[#CBB295] shadow-[0_6px_18px_-6px_rgba(58,39,24,0.2)] overflow-hidden flex flex-col"
    >
      {/* Cardstock top archival red/terracotta double ruling */}
      <div className="h-2 bg-[#98391D]/85" aria-hidden="true" />
      <div className="h-[2px] bg-[#98391D]/30 mt-[3px]" aria-hidden="true" />

      <div className="p-5 sm:p-7 flex flex-col gap-5">
        {/* Cardstock Stamp Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D7C2AA] pb-4">
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#98391D] text-white font-mono text-[11px] tracking-wider uppercase">
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  inventory_2
                </span>
                Fiche cartonnée · Synthèse
              </span>
              {synthesis.generatedAtLabel && (
                <span className="font-mono text-[11px] text-[#6D5A4B]">
                  {synthesis.generatedAtLabel}
                </span>
              )}
            </div>
            <h2 className="font-headline text-headline-md text-[#241916]">
              Page de garde documentaire
            </h2>
          </div>

          <button
            type="button"
            onClick={onRequestAddDocuments}
            className="no-print inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-white/85 text-[#98391D] border border-[#CBB295] hover:border-[#98391D] hover:bg-white font-label text-xs transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              add_circle
            </span>
            <span>Ajouter un document</span>
          </button>
        </div>

        {/* Source Documents Chips */}
        {synthesis.documentNames.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] text-[#6D5A4B] mr-1">
              Sources ({synthesis.documentNames.length}) :
            </span>
            {synthesis.documentNames.map((name, idx) => (
              <span
                key={`${name}-${idx}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/75 border border-[#D7C2AA] font-mono text-[11px] text-[#3E2F26] max-w-[240px]"
                title={name}
              >
                <span
                  className="material-symbols-outlined text-[13px] text-[#98391D] shrink-0"
                  aria-hidden="true"
                >
                  description
                </span>
                <span className="truncate">{name}</span>
              </span>
            ))}
          </div>
        )}

        {/* Section 1: 3 Key Points */}
        <div className="rounded-lg bg-white/70 border border-[#DFCCB6] p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-[19px] text-[#98391D]"
              aria-hidden="true"
            >
              fact_check
            </span>
            <h3 className="font-headline text-title-md text-[#241916]">
              3 points clés à retenir
            </h3>
          </div>
          <ol className="flex flex-col gap-2.5">
            {synthesis.keyPoints.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#98391D] text-white font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <p className="font-body text-[15px] leading-relaxed text-[#241916]">
                  {point}
                </p>
              </li>
            ))}
          </ol>
        </div>

        {/* Section 2 & 3 Grid: Dates + Quick Q&A */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Important Dates */}
          <div className="rounded-lg bg-white/70 border border-[#DFCCB6] p-4 flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <span
                className="material-symbols-outlined text-[18px] text-[#2F5D50]"
                aria-hidden="true"
              >
                event
              </span>
              <h3 className="font-headline text-title-md text-[#241916]">
                Dates importantes
              </h3>
            </div>

            {synthesis.importantDates.length === 0 ? (
              <p className="font-body text-sm text-[#6D5A4B] italic">
                Aucune date précise relevée dans ces documents.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {synthesis.importantDates.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex flex-col gap-0.5 pb-2 border-b border-[#EAE0D2] last:border-b-0 last:pb-0"
                  >
                    <span className="inline-block self-start px-2 py-0.5 rounded bg-[#E6EFEA] text-[#2F5D50] font-mono text-[11px] font-semibold">
                      {item.date}
                    </span>
                    <span className="font-body text-sm text-[#241916] leading-snug">
                      {item.event}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Quick Q&A */}
          <div className="rounded-lg bg-white/70 border border-[#DFCCB6] p-4 flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <span
                className="material-symbols-outlined text-[18px] text-[#00616B]"
                aria-hidden="true"
              >
                quiz
              </span>
              <h3 className="font-headline text-title-md text-[#241916]">
                Questions-réponses rapides
              </h3>
            </div>

            {synthesis.quickQa.length === 0 ? (
              <p className="font-body text-sm text-[#6D5A4B] italic">
                Aucune question-réponse générée.
              </p>
            ) : (
              <dl className="flex flex-col gap-2.5">
                {synthesis.quickQa.map((qa, idx) => (
                  <div
                    key={idx}
                    className="pb-2.5 border-b border-[#EAE0D2] last:border-b-0 last:pb-0 flex flex-col gap-0.5"
                  >
                    <dt className="font-label text-xs font-semibold text-[#00616B] leading-snug">
                      {qa.question}
                    </dt>
                    <dd className="font-body text-sm text-[#241916] leading-snug">
                      {qa.answer}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>

        {/* Section 4: Grounded Document-Only Mini-Chat */}
        <div className="no-print rounded-lg bg-[#F5EBDC] border border-[#CBB295] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-[#98391D] text-white flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  forum
                </span>
              </div>
              <div className="flex flex-col">
                <h3 className="font-headline text-title-md text-[#241916] leading-tight">
                  Mini-chat sur vos documents
                </h3>
                <span className="font-mono text-[11px] text-[#6D5A4B]">
                  Répond uniquement d’après les {importedDocuments.length} document
                  {importedDocuments.length > 1 ? 's' : ''} importé
                  {importedDocuments.length > 1 ? 's' : ''} de ce carnet
                </span>
              </div>
            </div>

            {chatHistory.length > 0 && (
              <button
                type="button"
                onClick={() => onAppendChatMessages([], true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/75 border border-[#D7C2AA] text-[#6D5A4B] hover:text-[#98391D] hover:border-[#98391D] font-label text-xs transition-colors"
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  delete_sweep
                </span>
                <span>Effacer</span>
              </button>
            )}
          </div>

          {chatHistory.length === 0 ? (
            <div className="flex flex-col gap-2">
              <p className="font-body text-xs text-[#6D5A4B]">
                Posez une question précise sur le contenu de vos documents importés :
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_QUESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={isSending || importedDocuments.length === 0}
                    onClick={() => void submitQuestion(suggestion)}
                    className="px-3 py-1.5 rounded-full bg-white/85 border border-[#D7C2AA] hover:border-[#98391D] text-left font-body text-xs text-[#241916] transition-colors disabled:opacity-45"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div
              ref={chatScrollRef}
              className="max-h-64 overflow-y-auto flex flex-col gap-2 pr-1"
            >
              {chatHistory.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-0.5 max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'self-end bg-[#98391D] text-white'
                      : 'self-start bg-white border border-[#DFCCB6] text-[#241916]'
                  }`}
                >
                  <span className="font-body whitespace-pre-wrap">{msg.text}</span>
                  <span
                    className={`font-mono text-[10px] self-end ${
                      msg.role === 'user' ? 'text-white/75' : 'text-[#8C7A6B]'
                    }`}
                  >
                    {msg.timestampLabel}
                  </span>
                </div>
              ))}
              {isSending && (
                <div className="self-start inline-flex items-center gap-2 rounded-xl bg-white border border-[#DFCCB6] px-3.5 py-2 text-xs text-[#6D5A4B]">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-[#98391D]/30 border-t-[#98391D] animate-spin" />
                  <span>Recherche dans vos documents...</span>
                </div>
              )}
            </div>
          )}

          {chatError && (
            <p className="rounded-md bg-light-error-container/60 border border-light-error/30 px-3 py-2 font-body text-xs text-light-error">
              {chatError}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={isSending || importedDocuments.length === 0}
              placeholder="Poser une question sur les documents de ce carnet..."
              aria-label="Poser une question sur les documents importés"
              className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-white border border-[#CBB295] focus:border-[#98391D] focus:outline-none font-body text-sm text-[#241916] placeholder:text-[#8C7A6B] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!question.trim() || isSending || importedDocuments.length === 0}
              aria-label="Envoyer la question"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#98391D] text-white hover:bg-[#7E2D15] disabled:opacity-40 transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                send
              </span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};
