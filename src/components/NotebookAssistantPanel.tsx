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
  NotebookQuickActionResponse,
  QuickActionShortcut,
  getPersonalityMeta,
  getQuickActionsForNotebook,
  requestNotebookAnalysis,
  requestNotebookQuickAction,
} from '../utils/notebookAssistant';
import { WebSourcesFooter } from './WebSourcesFooter';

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
  onOpenInWordProcessor: (title: string, content: string) => void;
}

export const NotebookAssistantPanel: React.FC<NotebookAssistantPanelProps> = ({
  isOpen,
  notebook,
  onClose,
  onUpdateNotebookMeta,
  onApplyAction,
  onOpenInWordProcessor,
}) => {
  const personalityMeta = getPersonalityMeta(notebook.personalityId);
  const quickShortcuts = getQuickActionsForNotebook(notebook);

  const [showRoleEditor, setShowRoleEditor] = useState(false);
  const [question, setQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<NotebookAssistantAnalysis | null>(null);
  const [appliedIds, setAppliedIds] = useState<string[]>([]);
  const autoAnalyzedNotebookIdRef = useRef<string | null>(null);

  // Quick-action shortcut state
  const [activeQuickId, setActiveQuickId] = useState<string | null>(null);
  const [isQuickLoading, setIsQuickLoading] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickResult, setQuickResult] =
    useState<NotebookQuickActionResponse | null>(null);
  const [quickInserted, setQuickInserted] = useState(false);
  const [quickCopied, setQuickCopied] = useState(false);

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

  const handleTriggerQuickAction = async (shortcut: QuickActionShortcut) => {
    if (isQuickLoading) return;
    setActiveQuickId(shortcut.id);
    setQuickError(null);
    setQuickResult(null);
    setQuickInserted(false);
    setQuickCopied(false);
    setIsQuickLoading(true);

    try {
      const result = await requestNotebookQuickAction(notebook, shortcut);
      setQuickResult(result);
    } catch (err) {
      setQuickError(
        err instanceof Error
          ? err.message
          : "Impossible d'exécuter ce raccourci pour le moment."
      );
    } finally {
      setIsQuickLoading(false);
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
    setActiveQuickId(null);
    setQuickError(null);
    setQuickResult(null);
    setQuickInserted(false);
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

  const handleInsertQuickResult = () => {
    if (!quickResult) return;
    onApplyAction({
      id: `quick-${Date.now()}`,
      kind: 'note_block',
      title: quickResult.title,
      description: '',
      items: [],
      content: quickResult.answer,
      sources: quickResult.sources,
    });
    setQuickInserted(true);
  };

  const handleOpenQuickResultInWordProcessor = () => {
    if (!quickResult) return;
    onOpenInWordProcessor(quickResult.title, quickResult.answer);
    onClose();
  };

  const handleCopyQuickResult = async () => {
    if (!quickResult || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(
        `${quickResult.title}\n\n${quickResult.answer}`
      );
      setQuickCopied(true);
      setTimeout(() => setQuickCopied(false), 1800);
    } catch {
      // Ignore clipboard failures gracefully
    }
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
              {/* Top Quick Action Shortcut Pills (Adapt to notebook role & content) */}
              <section
                aria-label="Actions rapides suggérées"
                className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface inline-flex items-center gap-1.5">
                    <span
                      className="material-symbols-outlined text-[16px]"
                      style={{ color: personalityMeta.accentHex }}
                      aria-hidden="true"
                    >
                      bolt
                    </span>
                    <span>Actions rapides</span>
                  </span>
                  <span className="font-mono text-[10px] text-light-on-surface-variant">
                    1 clic
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {quickShortcuts.map((shortcut) => {
                    const isThisActive = activeQuickId === shortcut.id;
                    const isThisLoading = isQuickLoading && isThisActive;
                    return (
                      <button
                        key={shortcut.id}
                        type="button"
                        disabled={isQuickLoading}
                        onClick={() => void handleTriggerQuickAction(shortcut)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label text-xs border transition-all disabled:opacity-60 ${
                          isThisActive
                            ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                            : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:border-light-primary hover:text-light-primary'
                        }`}
                      >
                        <span
                          className={`material-symbols-outlined text-[15px] shrink-0 ${
                            isThisLoading ? 'animate-spin' : ''
                          }`}
                          aria-hidden="true"
                        >
                          {isThisLoading ? 'progress_activity' : shortcut.icon}
                        </span>
                        <span>{shortcut.label}</span>
                      </button>
                    );
                  })}
                </div>

                {isQuickLoading && (
                  <div className="mt-1 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-3 flex items-center gap-2 text-xs text-light-on-surface-variant">
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-light-primary/30 border-t-light-primary animate-spin shrink-0" />
                    <span>Gemini prépare votre réponse...</span>
                  </div>
                )}

                {quickError && !isQuickLoading && (
                  <div
                    role="alert"
                    className="mt-1 rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 font-body text-xs flex items-center justify-between gap-2"
                  >
                    <span>{quickError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const found = quickShortcuts.find(
                          (s) => s.id === activeQuickId
                        );
                        if (found) void handleTriggerQuickAction(found);
                      }}
                      className="underline font-label text-xs shrink-0"
                    >
                      Réessayer
                    </button>
                  </div>
                )}

                {quickResult && !isQuickLoading && (
                  <article className="mt-1 rounded-lg bg-light-surface-container-lowest border border-light-primary/35 p-3.5 shadow-xs flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2 border-b border-light-outline-variant/60 pb-2">
                      <h3 className="font-headline text-title-md text-light-on-surface">
                        {quickResult.title}
                      </h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyQuickResult()}
                          title="Copier le résultat"
                          aria-label="Copier le résultat"
                          className="w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-primary"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            {quickCopied ? 'check' : 'content_copy'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickResult(null);
                            setActiveQuickId(null);
                          }}
                          title="Fermer cette réponse"
                          aria-label="Fermer cette réponse"
                          className="w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            close
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="max-h-64 overflow-y-auto pr-1 font-body text-xs sm:text-[13px] text-light-on-surface leading-relaxed whitespace-pre-wrap">
                      {quickResult.answer}
                    </div>

                    <WebSourcesFooter sources={quickResult.sources} compact />

                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-light-outline-variant/60">
                      <button
                        type="button"
                        disabled={quickInserted}
                        onClick={handleInsertQuickResult}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label text-xs transition-colors ${
                          quickInserted
                            ? 'bg-notebook-sage text-white'
                            : 'bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          {quickInserted ? 'check' : 'post_add'}
                        </span>
                        <span>
                          {quickInserted
                            ? 'Inséré dans le carnet'
                            : 'Insérer dans le carnet'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleOpenQuickResultInWordProcessor}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary font-label text-xs transition-colors"
                      >
                        <span className="material-symbols-outlined text-[15px] text-light-primary">
                          article
                        </span>
                        <span>Ouvrir dans le traitement de texte</span>
                      </button>
                    </div>
                  </article>
                )}
              </section>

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
                  <WebSourcesFooter sources={analysis?.sources} compact />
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
