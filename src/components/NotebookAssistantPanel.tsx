import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Notebook,
  NotebookDetectedTheme,
  NotebookPersonalityId,
} from '../types';
import {
  NOTEBOOK_PERSONALITIES,
  NotebookAssistantAction,
  NotebookAssistantAnalysis,
  getPersonalityMeta,
  requestNotebookAnalysis,
} from '../utils/notebookAssistant';

interface NotebookAssistantPanelProps {
  isOpen: boolean;
  notebook: Notebook;
  onClose: () => void;
  onUpdateNotebookMeta: (updates: {
    personalityId?: NotebookPersonalityId;
    customInstruction?: string;
    detectedThemes?: NotebookDetectedTheme[];
    assistantMemorySummary?: string;
  }) => void;
  onApplyAction: (action: NotebookAssistantAction) => void;
}

export const NotebookAssistantPanel: React.FC<NotebookAssistantPanelProps> = ({
  isOpen,
  notebook,
  onClose,
  onUpdateNotebookMeta,
  onApplyAction,
}) => {
  const personalityMeta = getPersonalityMeta(notebook.personalityId);

  const [showRoleEditor, setShowRoleEditor] = useState(false);
  const [question, setQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<NotebookAssistantAnalysis | null>(null);
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const autoAnalyzedNotebookIdRef = useRef<string | null>(null);

  const runAnalysis = async (customQuery?: string) => {
    if (isLoading) return;
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const result = await requestNotebookAnalysis(
        notebook,
        customQuery !== undefined ? customQuery : question
      );
      setAnalysis(result);
      setAppliedIds([]);
      onUpdateNotebookMeta({
        detectedThemes: result.detectedThemes,
        assistantMemorySummary: result.memorySummary,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible d'analyser ce carnet pour le moment."
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (autoAnalyzedNotebookIdRef.current !== notebook.id && !analysis) {
      autoAnalyzedNotebookIdRef.current = notebook.id;
      void runAnalysis('');
    }
  }, [isOpen, notebook.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setAnalysis(null);
    setAppliedIds([]);
    setErrorMsg(null);
    autoAnalyzedNotebookIdRef.current = null;
  }, [notebook.id]);

  const displayedThemes =
    analysis?.detectedThemes || notebook.detectedThemes || [];
  const displayedMemory =
    analysis?.memorySummary || notebook.assistantMemorySummary || '';

  const handleApply = (action: NotebookAssistantAction) => {
    onApplyAction(action);
    setAppliedIds((prev) => (prev.includes(action.id) ? prev : [...prev, action.id]));
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Subtle backdrop on mobile/tablet */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-light-surface-dim/35 lg:bg-transparent lg:pointer-events-none"
          />

          <motion.aside
            aria-label="Assistant du carnet"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-md bg-light-surface-container-lowest border-l border-light-outline-variant shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white shrink-0 shadow-xs"
                  style={{ backgroundColor: personalityMeta.accentHex }}
                >
                  <span className="material-symbols-outlined text-[19px]">
                    {personalityMeta.icon}
                  </span>
                </div>
                <div className="min-w-0">
                  <h2 className="font-headline text-title-md text-light-on-surface truncate">
                    Assistant du carnet
                  </h2>
                  <p className="font-mono text-[11px] text-light-on-surface-variant truncate">
                    {personalityMeta.label} · {notebook.pages.length}{' '}
                    {notebook.pages.length > 1 ? 'pages' : 'page'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowRoleEditor((v) => !v)}
                  aria-expanded={showRoleEditor}
                  title="Personnalité et consigne de ce carnet"
                  className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-full font-label text-xs border transition-colors ${
                    showRoleEditor
                      ? 'bg-light-inverse-surface text-light-inverse-on-surface border-light-inverse-surface'
                      : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant hover:border-light-primary hover:text-light-primary'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">
                    tune
                  </span>
                  <span>Rôle</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer l'assistant du carnet"
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-primary"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    close
                  </span>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
              {/* Collapsible Role & Custom Instruction Editor */}
              {showRoleEditor && (
                <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col gap-2.5">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Personnalité de ce carnet
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {NOTEBOOK_PERSONALITIES.map((role) => {
                      const selected =
                        (notebook.personalityId || 'classic') === role.id;
                      return (
                        <button
                          key={role.id}
                          type="button"
                          onClick={() =>
                            onUpdateNotebookMeta({ personalityId: role.id })
                          }
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                            selected
                              ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                              : 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary'
                          }`}
                        >
                          <span
                            className="material-symbols-outlined text-[15px] shrink-0"
                            style={{
                              color: selected ? undefined : role.accentHex,
                            }}
                          >
                            {role.icon}
                          </span>
                          <span className="font-label text-[11px] truncate">
                            {role.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    rows={2}
                    value={notebook.customInstruction || ''}
                    onChange={(e) =>
                      onUpdateNotebookMeta({
                        customInstruction: e.target.value,
                      })
                    }
                    placeholder={personalityMeta.placeholderInstruction}
                    aria-label="Instruction personnalisée du carnet"
                    className="w-full px-2.5 py-1.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-xs text-light-on-surface placeholder:text-light-outline focus:outline-none focus:border-light-primary resize-none"
                  />
                </div>
              )}

              {/* Prompt / Trigger Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAnalysis(question);
                }}
                className="flex flex-col gap-2"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Question ou demande précise (facultatif)..."
                    aria-label="Question pour l'assistant du carnet"
                    className="flex-1 h-9 px-3 rounded-full bg-light-surface-container-low border border-light-outline-variant font-body text-xs sm:text-sm text-light-on-surface placeholder:text-light-outline focus:outline-none focus:border-light-primary"
                  />
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 font-label text-xs shrink-0 transition-colors"
                  >
                    <span
                      className={`material-symbols-outlined text-[16px] ${
                        isLoading ? 'animate-spin' : ''
                      }`}
                    >
                      {isLoading ? 'progress_activity' : 'auto_awesome'}
                    </span>
                    <span>{isLoading ? 'Analyse...' : 'Analyser'}</span>
                  </button>
                </div>
              </form>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg bg-light-error-container text-light-on-error-container px-3.5 py-2.5 font-body text-xs flex items-start gap-2"
                >
                  <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5">
                    error
                  </span>
                  <div className="flex-1 flex flex-col gap-1.5">
                    <span>{errorMsg}</span>
                    <button
                      type="button"
                      onClick={() => void runAnalysis()}
                      className="self-start underline font-label text-xs"
                    >
                      Réessayer
                    </button>
                  </div>
                </div>
              )}

              {/* Loading Skeleton */}
              {isLoading && (
                <div className="rounded-xl border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-2.5 animate-pulse">
                  <div className="h-3.5 w-32 rounded bg-light-outline-variant/50" />
                  <div className="h-3 w-full rounded bg-light-outline-variant/40" />
                  <div className="h-3 w-5/6 rounded bg-light-outline-variant/40" />
                </div>
              )}

              {/* Memory Summary & Tone */}
              {!isLoading && displayedMemory && (
                <section className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm text-light-primary inline-flex items-center gap-1">
                      <span className="material-symbols-outlined text-[16px]">
                        memory
                      </span>
                      <span>Mémoire du carnet</span>
                    </span>
                  </div>
                  <p className="font-body text-xs sm:text-sm text-light-on-surface leading-relaxed">
                    {displayedMemory}
                  </p>
                  {analysis?.moodOrTone && (
                    <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant/80 font-body text-xs text-light-on-surface-variant flex items-start gap-1.5">
                      <span
                        className="material-symbols-outlined text-[15px] shrink-0 mt-0.5"
                        style={{ color: personalityMeta.accentHex }}
                      >
                        insights
                      </span>
                      <span>{analysis.moodOrTone}</span>
                    </div>
                  )}
                </section>
              )}

              {/* Detected Themes -> Bookshelf Colored Bookmarks */}
              {displayedThemes.length > 0 && (
                <section className="flex flex-col gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Thèmes détectés (marque-pages sur l&apos;étagère)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {displayedThemes.map((theme, idx) => (
                      <span
                        key={`${theme.label}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-[11px] text-light-on-surface"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: theme.colorHex }}
                        />
                        <span>{theme.label}</span>
                      </span>
                    ))}
                  </div>
                </section>
              )}

              {/* Contextual Actions */}
              {!isLoading &&
                analysis &&
                analysis.contextualActions.length > 0 && (
                  <section className="flex flex-col gap-2.5">
                    <span className="font-label text-label-sm text-light-on-surface">
                      Actions proposées pour ce rôle
                    </span>

                    {analysis.contextualActions.map((action) => {
                      const isApplied = appliedIds.includes(action.id);
                      const actionButtonLabel =
                        action.kind === 'checklist'
                          ? 'Ajouter en liste à cocher'
                          : action.kind === 'new_page'
                            ? 'Créer une nouvelle page'
                            : 'Ajouter à cette fiche';
                      const actionIcon =
                        action.kind === 'checklist'
                          ? 'checklist'
                          : action.kind === 'new_page'
                            ? 'note_add'
                            : 'post_add';

                      return (
                        <article
                          key={action.id}
                          className="rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-3.5 shadow-xs flex flex-col gap-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-headline text-title-md text-light-on-surface">
                              {action.title}
                            </h3>
                          </div>
                          {action.description && (
                            <p className="font-body text-xs text-light-on-surface-variant">
                              {action.description}
                            </p>
                          )}

                          {action.kind === 'checklist' &&
                            action.items.length > 0 && (
                              <ul className="flex flex-col gap-1 bg-light-surface-container-low rounded-lg p-2.5 border border-light-outline-variant/60">
                                {action.items.slice(0, 6).map((item, i) => (
                                  <li
                                    key={i}
                                    className="font-body text-xs text-light-on-surface flex items-start gap-1.5"
                                  >
                                    <span className="material-symbols-outlined text-[14px] text-light-primary mt-0.5 shrink-0">
                                      check_box_outline_blank
                                    </span>
                                    <span>{item}</span>
                                  </li>
                                ))}
                                {action.items.length > 6 && (
                                  <li className="font-mono text-[11px] text-light-on-surface-variant pl-5">
                                    + {action.items.length - 6} autres éléments
                                  </li>
                                )}
                              </ul>
                            )}

                          {action.kind !== 'checklist' && action.content && (
                            <p className="font-body text-xs text-light-on-surface-variant bg-light-surface-container-low rounded-lg p-2.5 border border-light-outline-variant/60 whitespace-pre-line line-clamp-4">
                              {action.content}
                            </p>
                          )}

                          <button
                            type="button"
                            disabled={isApplied}
                            onClick={() => handleApply(action)}
                            className={`self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label text-xs transition-colors ${
                              isApplied
                                ? 'bg-notebook-sage text-white'
                                : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[15px]">
                              {isApplied ? 'check' : actionIcon}
                            </span>
                            <span>
                              {isApplied ? 'Ajouté au carnet' : actionButtonLabel}
                            </span>
                          </button>
                        </article>
                      );
                    })}
                  </section>
                )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
