import React, { useEffect, useState } from 'react';
import { ImportedDocumentRecord, SynthesisCoverData } from '../types';
import {
  PreparedImportFile,
  requestDocumentSynthesis,
} from '../utils/documentSynthesis';

interface DocumentImportModalProps {
  notebookTitle: string;
  files: PreparedImportFile[];
  existingDocuments: ImportedDocumentRecord[];
  onClose: () => void;
  onConfirmSynthesis: (payload: {
    synthesis: SynthesisCoverData;
    extractedDocs: ImportedDocumentRecord[];
    files: PreparedImportFile[];
    appendTextPages: boolean;
  }) => void;
  onImportWithoutAi?: (textFiles: PreparedImportFile[]) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export const DocumentImportModal: React.FC<DocumentImportModalProps> = ({
  notebookTitle,
  files,
  existingDocuments,
  onClose,
  onConfirmSynthesis,
  onImportWithoutAi,
}) => {
  const [appendTextPages, setAppendTextPages] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const textFiles = files.filter((f) => !f.isPdf);
  const hasOnlyTextFiles = textFiles.length === files.length;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isGenerating, onClose]);

  const handleGenerate = async () => {
    if (isGenerating || files.length === 0) return;
    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const { synthesis, extractedDocs } = await requestDocumentSynthesis(
        notebookTitle,
        files,
        existingDocuments
      );

      const nowLabel = new Date().toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

      const mergedRecords: ImportedDocumentRecord[] = files.map((file) => {
        const matched = extractedDocs.find(
          (ex) => ex.id === file.id || ex.name === file.name
        );
        return {
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          addedAtLabel: nowLabel,
          extractedText:
            (matched?.extractedText || file.plain || '').trim() ||
            `Document importé : ${file.name}`,
        };
      });

      onConfirmSynthesis({
        synthesis,
        extractedDocs: mergedRecords,
        files,
        appendTextPages,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Impossible de générer la page de garde de synthèse.'
      );
      setIsGenerating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 bg-light-surface-dim/80 backdrop-blur-xs no-print overflow-y-auto"
      onClick={() => {
        if (!isGenerating) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="doc-import-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-2xl p-6 flex flex-col gap-4 my-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                auto_awesome
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <h2
                id="doc-import-modal-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                Importer et synthétiser {files.length} document
                {files.length > 1 ? 's' : ''}
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant">
                Créez automatiquement une fiche cartonnée au début de «{' '}
                {notebookTitle} » avec 3 points clés, les dates importantes, un
                questions-réponses et un mini-chat dédié.
              </p>
            </div>
          </div>

          {!isGenerating && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          )}
        </div>

        {/* File list */}
        <ul className="rounded-lg bg-light-surface-container-low border border-light-outline-variant divide-y divide-light-outline-variant/60 max-h-48 overflow-y-auto">
          {files.map((file) => (
            <li
              key={file.id}
              className="px-3.5 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase shrink-0 ${
                    file.isPdf
                      ? 'bg-[#98391D]/15 text-[#98391D]'
                      : 'bg-[#2F5D50]/15 text-[#2F5D50]'
                  }`}
                >
                  {file.isPdf ? 'PDF' : 'Texte'}
                </span>
                <span className="font-body text-sm text-light-on-surface truncate">
                  {file.name}
                </span>
              </div>
              <span className="font-mono text-xs text-light-on-surface-variant shrink-0">
                {formatFileSize(file.sizeBytes)}
              </span>
            </li>
          ))}
        </ul>

        {existingDocuments.length > 0 && (
          <p className="rounded-lg bg-light-surface-container px-3 py-2 font-body text-xs text-light-on-surface-variant">
            Ce carnet contient déjà {existingDocuments.length} document
            {existingDocuments.length > 1 ? 's' : ''} : la page de garde sera mise
            à jour en combinant les anciens et les nouveaux documents.
          </p>
        )}

        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={appendTextPages}
            disabled={isGenerating}
            onChange={(e) => setAppendTextPages(e.target.checked)}
            className="w-4 h-4 accent-light-primary rounded"
          />
          <span className="font-body text-sm text-light-on-surface">
            Ajouter aussi le contenu texte extrait dans les pages suivantes
          </span>
        </label>

        {errorMessage && (
          <p className="rounded-lg bg-light-error-container/60 border border-light-error/30 px-3 py-2 font-body text-sm text-light-error">
            {errorMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-light-outline-variant/60">
          {!isGenerating && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant font-label text-label-sm"
            >
              Annuler
            </button>
          )}

          {hasOnlyTextFiles && onImportWithoutAi && !isGenerating && (
            <button
              type="button"
              onClick={() => onImportWithoutAi(textFiles)}
              className="min-h-[40px] px-4 py-2 rounded-full bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm"
            >
              Importer sans synthèse IA
            </button>
          )}

          <button
            type="button"
            disabled={isGenerating}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 min-h-[40px] px-5 py-2 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 font-label text-label-sm transition-colors"
          >
            {isGenerating ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                <span>Synthèse Gemini en cours...</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  auto_awesome
                </span>
                <span>Générer la page de garde de synthèse</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
