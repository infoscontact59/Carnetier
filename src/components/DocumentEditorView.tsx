import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ImportedDocumentRecord,
  Notebook,
  NotebookDetectedTheme,
  NotebookMode,
  NotebookPersonalityId,
  NotePage,
  SynthesisCoverData,
} from '../types';
import {
  buildNoteExportHtml,
  exportPageAsDoc,
  exportPageAsPdf,
  htmlToPlainText,
} from '../utils/storage';
import {
  MAX_IMPORT_FILES,
  prepareImportableDocuments,
  PreparedImportFile,
} from '../utils/documentSynthesis';
import {
  ActiveEditorFormats,
  INITIAL_EDITOR_FORMATS,
  readActiveEditorFormats,
} from '../utils/editorFormats';
import { NotebookAssistantAction } from '../utils/notebookAssistant';
import { NotebookAssistantPanel } from './NotebookAssistantPanel';
import { DocumentImportModal } from './DocumentImportModal';
import { useMovablePanel } from '../hooks/useMovablePanel';
import { useVoiceDictation, useVoiceReader } from '../utils/speech';
import {
  plainTextToEditableHtml,
  useConversationalVoiceWriter,
} from '../utils/voiceConversation';
import { ConversationalVoiceBanner } from './ConversationalVoiceBanner';
import { WebSourcesFooter } from './WebSourcesFooter';
import {
  APP_BG_PRESETS,
  loadAppBackground,
  resolveBackgroundStyle,
} from '../utils/backgrounds';

interface DocumentEditorViewProps {
  notebook: Notebook;
  page: NotePage;
  onBackToShelf: () => void;
  onSwitchMode: (mode: NotebookMode) => void;
  onSelectPage: (pageId: string) => void;
  onRenameNotebook: (title: string) => void;
  onUpdatePage: (updatedPage: NotePage) => void;
  onUpdateNotebookMeta: (updates: {
    personalityId?: NotebookPersonalityId;
    customInstruction?: string;
    detectedThemes?: NotebookDetectedTheme[];
    assistantMemorySummary?: string;
  }) => void;
  onApplyAssistantAction: (action: NotebookAssistantAction) => void;
  onOpenInWordProcessor: (title: string, content: string) => void;
  onApplyDocumentSynthesis: (payload: {
    synthesis: SynthesisCoverData;
    extractedDocs: ImportedDocumentRecord[];
    files: PreparedImportFile[];
    appendTextPages: boolean;
  }) => void;
  onOpenBackupModal: () => void;
}

const DOC_FONTS = [
  { id: 'serif', label: 'Classique (Serif)', css: 'var(--font-display)' },
  { id: 'sans', label: 'Moderne (Sans)', css: 'var(--font-body)' },
  { id: 'mono', label: 'Machine à écrire', css: 'var(--font-mono)' },
  { id: 'hand', label: 'Manuscrit', css: 'var(--font-hand)' },
];

const DOC_SIZES = [
  { id: '2', label: '11 pt' },
  { id: '3', label: '12 pt' },
  { id: '4', label: '14 pt' },
  { id: '5', label: '18 pt' },
  { id: '6', label: '24 pt' },
];

const DOC_COLORS = [
  { hex: '#241916', label: 'Noir encre' },
  { hex: '#374B63', label: 'Bleu ardoise' },
  { hex: '#98391D', label: 'Terre cuite' },
  { hex: '#2F5D50', label: 'Vert sauge' },
  { hex: '#00616B', label: 'Bleu pétrole' },
];

export const DocumentEditorView: React.FC<DocumentEditorViewProps> = ({
  notebook,
  page,
  onBackToShelf,
  onSwitchMode,
  onSelectPage,
  onRenameNotebook,
  onUpdatePage,
  onUpdateNotebookMeta,
  onApplyAssistantAction,
  onOpenInWordProcessor,
  onApplyDocumentSynthesis,
  onOpenBackupModal,
}) => {
  const [showAssistant, setShowAssistant] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastPageIdRef = useRef<string>('');
  const lastUndoPushRef = useRef<number>(0);

  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [activeFormats, setActiveFormats] = useState<ActiveEditorFormats>(
    INITIAL_EDITOR_FORMATS
  );
  const [pendingSynthesisFiles, setPendingSynthesisFiles] = useState<
    PreparedImportFile[] | null
  >(null);
  const [pendingImportDoc, setPendingImportDoc] = useState<{
    title: string;
    html: string;
    plain: string;
  } | null>(null);

  const ribbonPanel = useMovablePanel('carnetier_pos_doc_ribbon_v1');
  const dockPanel = useMovablePanel('carnetier_pos_doc_dock_v1');

  // Inline notebook rename state
  const [editingNbTitle, setEditingNbTitle] = useState(false);
  const [nbTitleDraft, setNbTitleDraft] = useState(notebook.title);

  const pageRef = useRef(page);
  pageRef.current = page;

  useEffect(() => {
    setNbTitleDraft(notebook.title);
  }, [notebook.title]);

  const showToast = useCallback((msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 2600);
  }, []);

  const voiceReader = useVoiceReader();

  const insertDictatedText = useCallback(
    (spoken: string) => {
      const el = editorRef.current;
      const clean = spoken.trim();
      if (!el || !clean) return;
      el.focus();
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const ok = document.execCommand('insertText', false, `${clean} `);
        if (!ok) {
          el.append(`${clean} `);
        }
      } else {
        const existing = (el.innerText || '').trim();
        el.append(`${existing ? ' ' : ''}${clean} `);
      }
      const nextHtml = el.innerHTML;
      const now = Date.now();
      const shouldPush = now - lastUndoPushRef.current > 900;
      if (shouldPush) {
        lastUndoPushRef.current = now;
        const current =
          pageRef.current.documentHtml ?? buildNoteExportHtml(pageRef.current);
        setUndoStack((prev) => [...prev.slice(-39), current]);
        setRedoStack([]);
      }
      onUpdatePage({ ...pageRef.current, documentHtml: nextHtml });
    },
    [onUpdatePage]
  );

  const voiceDictation = useVoiceDictation(insertDictatedText, showToast);

  const conversationalVoice = useConversationalVoiceWriter({
    getContext: () => ({
      currentText: htmlToPlainText(
        editorRef.current?.innerHTML ||
          pageRef.current.documentHtml ||
          buildNoteExportHtml(pageRef.current)
      ),
      currentTitle: pageRef.current.title || '',
      mode: 'document',
      notebookTitle: notebook.title,
      personalityId: notebook.personalityId,
      customInstruction: notebook.customInstruction,
    }),
    onApplyUpdatedText: (updatedText, sources) => {
      const targetPage = pageRef.current;
      const previousHtml =
        targetPage.documentHtml ?? buildNoteExportHtml(targetPage);
      const nextHtml = plainTextToEditableHtml(updatedText);
      setUndoStack((prev) => [...prev.slice(-39), previousHtml]);
      setRedoStack([]);
      if (editorRef.current && editorRef.current.innerHTML !== nextHtml) {
        editorRef.current.innerHTML = nextHtml;
      }
      const nextSources =
        sources && sources.length > 0
          ? Array.from(
              new Map(
                [...(targetPage.webSources || []), ...sources].map((s) => [
                  s.uri,
                  s,
                ])
              ).values()
            ).slice(0, 6)
          : targetPage.webSources;
      onUpdatePage({
        ...targetPage,
        documentHtml: nextHtml,
        webSources: nextSources,
      });
    },
    onBeforeStart: () => {
      voiceReader.stop();
      voiceDictation.stop();
    },
    onErrorNotice: showToast,
  });

  useEffect(() => {
    voiceReader.stop();
    voiceDictation.stop();
    conversationalVoice.stop();
  }, [page.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleVoiceRead = () => {
    conversationalVoice.stop();
    if (voiceReader.isSpeaking) {
      voiceReader.stop();
      return;
    }
    const text = htmlToPlainText(
      editorRef.current?.innerHTML ||
        page.documentHtml ||
        buildNoteExportHtml(page)
    );
    if (!text.trim()) {
      showToast('Aucun texte à lire dans ce courrier.');
      return;
    }
    const started = voiceReader.speak(text);
    if (!started) {
      showToast('Lecture vocale non disponible sur ce navigateur.');
    }
  };

  const syncActiveFormats = useCallback(() => {
    const next = readActiveEditorFormats(editorRef.current);
    if (next) {
      setActiveFormats(next);
    }
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => {
      syncActiveFormats();
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () =>
      document.removeEventListener('selectionchange', handleSelectionChange);
  }, [syncActiveFormats]);

  // Initialize documentHtml automatically from note content when opening Courrier mode
  useEffect(() => {
    if (lastPageIdRef.current !== page.id) {
      lastPageIdRef.current = page.id;
      setUndoStack([]);
      setRedoStack([]);
      setActiveFormats(INITIAL_EDITOR_FORMATS);
      const initialHtml =
        page.documentHtml && page.documentHtml.trim()
          ? page.documentHtml
          : buildNoteExportHtml(page);

      if (editorRef.current) {
        editorRef.current.innerHTML = initialHtml;
      }
      if (!page.documentHtml) {
        onUpdatePage({ ...page, documentHtml: initialHtml });
      }
    }
  }, [page, onUpdatePage]);

  useEffect(() => {
    if (
      editorRef.current &&
      document.activeElement !== editorRef.current &&
      page.documentHtml !== undefined &&
      editorRef.current.innerHTML !== page.documentHtml
    ) {
      editorRef.current.innerHTML = page.documentHtml;
    }
  }, [page.documentHtml]);

  const syncDomFromHtml = useCallback((html: string) => {
    if (editorRef.current && editorRef.current.innerHTML !== html) {
      editorRef.current.innerHTML = html;
    }
  }, []);

  const commitDocumentHtml = useCallback(
    (nextHtml: string, pushUndo = true) => {
      if (pushUndo) {
        const current = page.documentHtml ?? buildNoteExportHtml(page);
        setUndoStack((prev) => [...prev.slice(-39), current]);
        setRedoStack([]);
      }
      onUpdatePage({ ...page, documentHtml: nextHtml });
    },
    [page, onUpdatePage]
  );

  const handleDocInput = () => {
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    const now = Date.now();
    const shouldPush = now - lastUndoPushRef.current > 900;
    if (shouldPush) lastUndoPushRef.current = now;
    commitDocumentHtml(html, shouldPush);
  };

  const applyCmd = (command: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, value);
    handleDocInput();
    syncActiveFormats();
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    const current = page.documentHtml ?? '';
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, current]);
    syncDomFromHtml(prev);
    onUpdatePage({ ...page, documentHtml: prev });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const current = page.documentHtml ?? '';
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, current]);
    syncDomFromHtml(next);
    onUpdatePage({ ...page, documentHtml: next });
  };

  const handleInsertLetterTemplate = () => {
    const today = new Date().toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const currentHtml =
      editorRef.current?.innerHTML ||
      page.documentHtml ||
      buildNoteExportHtml(page);
    const headerBlock = `<p><strong>Expéditeur :</strong> Votre nom et coordonnées</p><p><strong>À l'attention de :</strong> Nom du destinataire</p><p style="text-align: right;">Fait le ${today}</p><p><strong>Objet :</strong> ${(page.title || 'Courrier').replace(/</g, '&lt;')}</p><p><br></p><p>Madame, Monsieur,</p>`;
    const footerBlock = `<p><br></p><p>Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.</p><p><br></p><p style="text-align: right;"><em>Signature</em></p>`;
    const nextHtml = `${headerBlock}${currentHtml}${footerBlock}`;
    syncDomFromHtml(nextHtml);
    commitDocumentHtml(nextHtml, true);
    showToast('Mise en page courrier appliquée.');
  };

  const handleReimportFromNote = () => {
    const freshHtml = buildNoteExportHtml(page);
    syncDomFromHtml(freshHtml);
    commitDocumentHtml(freshHtml, true);
    showToast('Notes de la feuille réimportées.');
  };

  const getCurrentHtml = () =>
    editorRef.current?.innerHTML ||
    page.documentHtml ||
    buildNoteExportHtml(page);

  const handleExportDoc = () => {
    exportPageAsDoc(page.title || notebook.title, getCurrentHtml());
    setShowShareMenu(false);
    showToast('Fichier Word (.doc) téléchargé.');
  };

  const handleExportPdf = async () => {
    setShowShareMenu(false);
    try {
      await exportPageAsPdf(
        page.title || notebook.title || 'courrier-carnetier',
        getCurrentHtml(),
        page.sketchStrokes
      );
      showToast('Document PDF (.pdf) téléchargé.');
    } catch {
      showToast('Impossible de créer le PDF.');
    }
  };

  const handlePrint = () => {
    setShowShareMenu(false);
    setTimeout(() => window.print(), 100);
  };

  const applyImportedDocument = (
    doc: { title: string; html: string; plain: string },
    mode: 'replace' | 'append'
  ) => {
    const currentHtml = getCurrentHtml();
    const nextHtml =
      mode === 'append' && htmlToPlainText(currentHtml).trim()
        ? `${currentHtml}<hr style="margin:14px 0;border:0;border-top:1px solid #d7c2bc;" />${doc.html}`
        : `<h1>${doc.title.replace(/</g, '&lt;')}</h1>${doc.html}`;
    syncDomFromHtml(nextHtml);
    commitDocumentHtml(nextHtml, true);
    setPendingImportDoc(null);
    showToast('Document importé dans le courrier.');
  };

  const handleImportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;
    try {
      if (fileList.length > MAX_IMPORT_FILES) {
        showToast(`Maximum ${MAX_IMPORT_FILES} documents par import.`);
      }
      const prepared = await prepareImportableDocuments(fileList);
      setPendingSynthesisFiles(prepared);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de lire ce document.'
      );
    }
  };

  const handleFallbackPlainImport = (textFiles: PreparedImportFile[]) => {
    setPendingSynthesisFiles(null);
    if (textFiles.length === 0) return;
    const combined = {
      title:
        textFiles.length === 1
          ? textFiles[0].title
          : `${textFiles.length} documents importés`,
      html: textFiles
        .map((f) => f.html)
        .join('<hr style="margin:14px 0;border:0;border-top:1px solid #d7c2bc;" />'),
      plain: textFiles.map((f) => f.plain).join('\n\n'),
    };
    const hasContent = Boolean(htmlToPlainText(getCurrentHtml()).trim());
    if (hasContent) {
      setPendingImportDoc(combined);
    } else {
      applyImportedDocument(combined, 'replace');
    }
  };

  const handleSendEmail = () => {
    const text = htmlToPlainText(getCurrentHtml());
    const subject = encodeURIComponent(page.title || notebook.title);
    const body = encodeURIComponent(text);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
    setShowShareMenu(false);
  };

  const handleCopyDoc = async () => {
    const text = htmlToPlainText(getCurrentHtml());
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShowShareMenu(false);
        showToast('Courrier copié dans le presse-papiers.');
        return;
      }
    } catch {
      // Ignore clipboard failure
    }
    setShowShareMenu(false);
    onOpenBackupModal();
  };

  const handleSaveNbRename = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nbTitleDraft.trim();
    if (cleaned) {
      onRenameNotebook(cleaned);
    } else {
      setNbTitleDraft(notebook.title);
    }
    setEditingNbTitle(false);
  };

  const sortedPages = [...notebook.pages].sort(
    (a, b) => a.pageNumber - b.pageNumber
  );
  const currentIdx = sortedPages.findIndex((p) => p.id === page.id);
  const prevPage = currentIdx > 0 ? sortedPages[currentIdx - 1] : null;
  const nextPage =
    currentIdx >= 0 && currentIdx < sortedPages.length - 1
      ? sortedPages[currentIdx + 1]
      : null;

  const appBgStyle = loadAppBackground();
  const isDefaultAppBg =
    appBgStyle.mode === 'preset' && appBgStyle.presetId === 'paper-rose';
  const appBgResolved = resolveBackgroundStyle(
    appBgStyle,
    APP_BG_PRESETS,
    'paper-rose'
  );

  return (
    <div
      style={isDefaultAppBg ? undefined : appBgResolved.css}
      className={`min-h-screen flex flex-col text-light-on-surface ${
        isDefaultAppBg ? 'bg-light-surface-container' : ''
      }`}
    >
      {/* Unified Sticky Top Header + Word Processor Ribbon */}
      <div className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant shadow-xs no-print">
        <header className="px-3 sm:px-5 py-2 border-b border-light-outline-variant/60">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBackToShelf}
                aria-label="Retour à l'étagère"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-all shrink-0"
              >
                <span className="material-symbols-outlined text-[19px]">
                  arrow_back
                </span>
              </button>

              <div className="flex flex-col min-w-0">
                {editingNbTitle ? (
                  <form
                    onSubmit={handleSaveNbRename}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={nbTitleDraft}
                      onChange={(e) => setNbTitleDraft(e.target.value)}
                      onBlur={handleSaveNbRename}
                      aria-label="Nom du carnet"
                      className="h-7 px-2 rounded bg-light-surface-container-lowest border border-light-primary font-headline text-title-md text-light-on-surface focus:outline-none w-44 sm:w-56"
                    />
                  </form>
                ) : (
                  <div className="flex items-center gap-1 min-w-0">
                    <h1 className="font-headline text-title-md text-light-on-surface truncate">
                      {notebook.title}
                    </h1>
                    <button
                      type="button"
                      onClick={() => setEditingNbTitle(true)}
                      aria-label="Renommer le carnet"
                      title="Renommer le carnet"
                      className="w-6 h-6 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container shrink-0"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        edit
                      </span>
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!prevPage}
                    onClick={() => prevPage && onSelectPage(prevPage.id)}
                    aria-label="Page précédente"
                    className="w-5 h-5 rounded inline-flex items-center justify-center hover:bg-light-surface-container disabled:opacity-30"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      chevron_left
                    </span>
                  </button>
                  <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    Courrier · Page {page.pageNumber} sur {notebook.pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={!nextPage}
                    onClick={() => nextPage && onSelectPage(nextPage.id)}
                    aria-label="Page suivante"
                    className="w-5 h-5 rounded inline-flex items-center justify-center hover:bg-light-surface-container disabled:opacity-30"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      chevron_right
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* 2-Mode Switcher (Carnet vs Courrier) */}
            <div
              className="inline-flex items-center p-0.5 rounded-full bg-light-surface-container-high border border-light-outline-variant"
              role="tablist"
              aria-label="Mode du carnet"
            >
              <button
                type="button"
                role="tab"
                aria-selected="false"
                onClick={() => onSwitchMode('page')}
                title="Revenir au mode Carnet"
                className="inline-flex items-center gap-1 min-h-[30px] px-3 py-1 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-sm whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  edit_note
                </span>
                <span>Carnet</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="true"
                title="Mode Courrier : traitement de texte A4"
                className="inline-flex items-center gap-1 min-h-[30px] px-3 py-1 rounded-full bg-light-surface-container-lowest text-light-on-surface shadow-xs font-label text-label-sm whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  article
                </span>
                <span>Courrier</span>
              </button>
            </div>

            {/* Icon-Only Document Voice, Import, Export & Share Actions */}
            <div className="relative flex flex-wrap items-center gap-1">
              {voiceReader.supported && (
                <button
                  type="button"
                  onClick={handleToggleVoiceRead}
                  aria-pressed={voiceReader.isSpeaking}
                  aria-label={voiceReader.isSpeaking ? 'Arrêter la lecture' : 'Lire à voix haute'}
                  title={
                    voiceReader.isSpeaking
                      ? 'Arrêter la lecture à voix haute'
                      : 'Lire ce courrier à voix haute'
                  }
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-full border transition-colors shrink-0 ${
                    voiceReader.isSpeaking
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                  }`}
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    {voiceReader.isSpeaking ? 'stop_circle' : 'volume_up'}
                  </span>
                </button>
              )}

              {voiceDictation.supported && (
                <button
                  type="button"
                  onClick={() => {
                    conversationalVoice.stop();
                    voiceDictation.toggle();
                  }}
                  aria-pressed={voiceDictation.isListening}
                  aria-label={voiceDictation.isListening ? 'Arrêter la dictée' : 'Dicter au micro'}
                  title={
                    voiceDictation.isListening
                      ? 'Arrêter la dictée vocale'
                      : 'Dicter au micro pour écrire'
                  }
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-full border transition-colors shrink-0 ${
                    voiceDictation.isListening
                      ? 'bg-light-error text-light-on-error border-light-error animate-pulse'
                      : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                  }`}
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    {voiceDictation.isListening ? 'mic_off' : 'mic'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={conversationalVoice.toggle}
                aria-pressed={conversationalVoice.isActive}
                aria-label={
                  conversationalVoice.isActive
                    ? 'Arrêter le mode conversationnel'
                    : 'Mode Conversationnel mains libres'
                }
                title={
                  conversationalVoice.isActive
                    ? 'Arrêter la rédaction vocale conversationnelle'
                    : 'Mode Conversationnel : dicter et laisser l’IA rédiger + répondre à voix haute'
                }
                className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full border transition-colors shrink-0 ${
                  conversationalVoice.isActive
                    ? 'bg-[#2F5D50] text-white border-[#2F5D50] shadow-xs animate-pulse'
                    : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary hover:text-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {conversationalVoice.isActive ? 'stop_circle' : 'record_voice_over'}
                </span>
                <span className="hidden lg:inline font-label text-xs whitespace-nowrap">
                  {conversationalVoice.isActive ? 'Stop vocal' : 'Mode Conversationnel'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowAssistant((v) => !v)}
                aria-expanded={showAssistant}
                aria-label="Assistant du carnet"
                title="Assistant du carnet (mémoire et actions)"
                className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full border transition-colors shrink-0 ${
                  showAssistant
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant hover:border-light-primary hover:text-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  psychology
                </span>
                <span className="hidden md:inline font-label text-xs">
                  Assistant du carnet
                </span>
              </button>

              <input
                ref={importFileInputRef}
                type="file"
                multiple
                accept=".pdf,.txt,.md,.html,.htm,.doc,.docx,.rtf,application/pdf,text/plain"
                onChange={handleImportFileSelect}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => importFileInputRef.current?.click()}
                aria-label="Importer des documents"
                title="Importer des documents (.pdf, .txt, .docx, .md...)"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[17px] text-light-primary">
                  upload_file
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportDoc}
                aria-label="Télécharger en Word (.doc)"
                title="Télécharger au format Word (.doc)"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[17px]">
                  description
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                aria-label="Télécharger en PDF"
                title="Télécharger en PDF (.pdf)"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[17px] text-light-primary">
                  picture_as_pdf
                </span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                aria-label="Imprimer ce courrier"
                title="Imprimer ce courrier"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[17px]">print</span>
              </button>

              <button
                type="button"
                onClick={() => setShowShareMenu((v) => !v)}
                aria-expanded={showShareMenu}
                aria-label="Envoyer ou exporter"
                title="Envoyer par e-mail, copier ou sauvegarder"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[17px]">mail</span>
              </button>

              {showShareMenu && (
                <div
                  className="absolute right-0 top-12 z-50 w-68 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-2 flex flex-col gap-1"
                  onMouseLeave={() => setShowShareMenu(false)}
                >
                  <button
                    type="button"
                    onClick={handleSendEmail}
                    className="w-full px-3 py-2.5 rounded-lg text-left hover:bg-light-surface-container flex items-center gap-2.5 font-body text-body-md text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-[19px] text-light-primary">
                      mail
                    </span>
                    <span>Envoyer par e-mail</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyDoc}
                    className="w-full px-3 py-2.5 rounded-lg text-left hover:bg-light-surface-container flex items-center gap-2.5 font-body text-body-md text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-[19px] text-light-on-surface-variant">
                      content_copy
                    </span>
                    <span>Copier tout le texte</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowShareMenu(false);
                      onOpenBackupModal();
                    }}
                    className="w-full px-3 py-2.5 rounded-lg text-left hover:bg-light-surface-container flex items-center gap-2.5 font-body text-body-md text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-[19px] text-light-on-surface-variant">
                      folder_zip
                    </span>
                    <span>Sauvegarde du carnet</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Word Processor Formatting Ribbon (Always Sticky & Movable) */}
        <div
          ref={ribbonPanel.panelRef}
          style={
            ribbonPanel.position
              ? {
                  position: 'fixed',
                  left: `${ribbonPanel.position.x}px`,
                  top: `${ribbonPanel.position.y}px`,
                  maxWidth: 'calc(100vw - 16px)',
                  zIndex: 40,
                }
              : undefined
          }
          className={`bg-light-surface-container-low px-3 sm:px-5 py-1.5 transition-shadow ${
            ribbonPanel.position
              ? 'rounded-xl border border-light-primary/60 shadow-2xl w-max'
              : ''
          }`}
        >
          <div
            className={`${
              ribbonPanel.position ? '' : 'max-w-5xl'
            } mx-auto flex flex-wrap items-center gap-1 sm:gap-1.5`}
          >
            {/* Drag Grip for Ribbon */}
            <button
              type="button"
              onPointerDown={ribbonPanel.handleGripPointerDown}
              style={{ touchAction: 'none' }}
              aria-label="Déplacer le ruban de mise en forme"
              title="Glisser pour déplacer ce ruban d'outils"
              className="touch-none w-7 h-7 rounded-md inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container cursor-grab active:cursor-grabbing shrink-0 select-none"
            >
              <span className="material-symbols-outlined text-[17px]">
                drag_indicator
              </span>
            </button>

            {ribbonPanel.position && (
              <button
                type="button"
                onClick={ribbonPanel.resetPosition}
                aria-label="Réancrer le ruban en haut"
                title="Réancrer le ruban en haut"
                className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-primary shrink-0"
              >
                <span className="material-symbols-outlined text-[14px]">anchor</span>
              </button>
            )}

            {/* Heading / Block Style (reflects cursor position) */}
            <select
              aria-label="Style de paragraphe"
              value={activeFormats.blockTag}
              onChange={(e) => applyCmd('formatBlock', e.target.value)}
              className="h-7 px-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface focus:outline-none focus:border-light-primary"
            >
              <option value="p">Paragraphe</option>
              <option value="h1">Grand titre</option>
              <option value="h2">Sous-titre</option>
              <option value="h3">Titre 3</option>
              <option value="blockquote">Citation</option>
            </select>

            {/* Font family */}
            <select
              aria-label="Police"
              defaultValue="serif"
              onChange={(e) => {
                const font = DOC_FONTS.find((f) => f.id === e.target.value);
                if (font) applyCmd('fontName', font.css);
              }}
              className="h-7 px-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface focus:outline-none"
            >
              {DOC_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>

            {/* Font size */}
            <select
              aria-label="Taille"
              defaultValue="3"
              onChange={(e) => applyCmd('fontSize', e.target.value)}
              className="h-7 px-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface focus:outline-none"
            >
              {DOC_SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>

            <div className="w-px h-4 bg-light-outline-variant mx-0.5 hidden sm:block" />

            {/* Inline formatting (with active highlight state) */}
            <button
              type="button"
              aria-pressed={activeFormats.bold}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('bold')}
              title="Gras"
              aria-label="Gras"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.bold
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">format_bold</span>
            </button>
            <button
              type="button"
              aria-pressed={activeFormats.italic}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('italic')}
              title="Italique"
              aria-label="Italique"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.italic
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">format_italic</span>
            </button>
            <button
              type="button"
              aria-pressed={activeFormats.underline}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('underline')}
              title="Souligner"
              aria-label="Souligner"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.underline
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                format_underlined
              </span>
            </button>
            <button
              type="button"
              aria-pressed={activeFormats.highlight}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                applyCmd(
                  'hiliteColor',
                  activeFormats.highlight ? 'transparent' : '#FDEEA8'
                )
              }
              title="Surligner"
              aria-label="Surligner"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.highlight
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-sticky-butter border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                ink_highlighter
              </span>
            </button>

            <div className="w-px h-4 bg-light-outline-variant mx-0.5 hidden sm:block" />

            {/* Alignment */}
            <button
              type="button"
              aria-pressed={activeFormats.align === 'left'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('justifyLeft')}
              title="Aligner à gauche"
              aria-label="Aligner à gauche"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.align === 'left'
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                format_align_left
              </span>
            </button>
            <button
              type="button"
              aria-pressed={activeFormats.align === 'center'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('justifyCenter')}
              title="Centrer"
              aria-label="Centrer"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.align === 'center'
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                format_align_center
              </span>
            </button>
            <button
              type="button"
              aria-pressed={activeFormats.align === 'right'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('justifyRight')}
              title="Aligner à droite"
              aria-label="Aligner à droite"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.align === 'right'
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                format_align_right
              </span>
            </button>
            <button
              type="button"
              aria-pressed={activeFormats.align === 'justify'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('justifyFull')}
              title="Justifier"
              aria-label="Justifier"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.align === 'justify'
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                format_align_justify
              </span>
            </button>

            {/* Lists & Indent */}
            <button
              type="button"
              aria-pressed={activeFormats.unorderedList}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('insertUnorderedList')}
              title="Liste à puces"
              aria-label="Liste à puces"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.unorderedList
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                format_list_bulleted
              </span>
            </button>
            <button
              type="button"
              aria-pressed={activeFormats.orderedList}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('insertOrderedList')}
              title="Liste numérotée"
              aria-label="Liste numérotée"
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded border inline-flex items-center justify-center transition-colors ${
                activeFormats.orderedList
                  ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                  : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                format_list_numbered
              </span>
            </button>

            {/* Colors */}
            <div className="flex items-center gap-1 px-0.5">
              {DOC_COLORS.map((c) => {
                const isColorActive =
                  activeFormats.foreColor === c.hex.toUpperCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    aria-pressed={isColorActive}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyCmd('foreColor', c.hex)}
                    aria-label={c.label}
                    title={c.label}
                    className={`w-5 h-5 rounded-full border border-light-outline-variant transition-transform ${
                      isColorActive
                        ? 'ring-2 ring-light-primary ring-offset-1 scale-110'
                        : 'hover:scale-110'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>

            {/* Letter template & reimport (Icon-Only) */}
            <div className="flex items-center gap-1 ml-auto">
              <button
                type="button"
                onClick={handleInsertLetterTemplate}
                aria-label="Appliquer le modèle courrier"
                title="Ajouter en-tête et formule de politesse de courrier"
                className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-primary shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]">
                  mark_email_read
                </span>
              </button>
              <button
                type="button"
                onClick={handleReimportFromNote}
                aria-label="Réimporter les notes du Carnet"
                title="Réimporter le texte actuel de la fiche du Carnet"
                className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-on-surface-variant shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]">sync</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {statusNotice && (
        <div className="fixed top-24 right-4 z-50 px-3.5 py-2 rounded-full bg-light-inverse-surface text-light-inverse-on-surface shadow-lg font-label text-label-sm flex items-center gap-2 no-print">
          <span className="material-symbols-outlined text-[16px] text-sticky-mint">
            check_circle
          </span>
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Live Voice Dictation Interim Banner */}
      {voiceDictation.isListening && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 no-print px-3.5 py-1.5 rounded-full bg-light-primary text-light-on-primary shadow-lg font-label text-label-sm flex items-center gap-2 max-w-[90vw]">
          <span className="w-2 h-2 rounded-full bg-white animate-ping shrink-0" />
          <span className="truncate">
            {voiceDictation.interimText || 'Dictée vocale en cours — parlez...'}
          </span>
        </div>
      )}

      {/* A4 Paper Sheet Document Surface */}
      <main className="flex-1 px-2 sm:px-6 py-6 sm:py-10 pb-28">
        <article className="print-sheet max-w-[794px] w-full min-h-[920px] mx-auto bg-light-surface-container-lowest border border-light-outline-variant rounded-sm shadow-md p-6 sm:p-14">
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={handleDocInput}
            onKeyUp={syncActiveFormats}
            onMouseUp={syncActiveFormats}
            onFocus={syncActiveFormats}
            role="textbox"
            aria-multiline="true"
            aria-label="Éditeur de courrier et traitement de texte"
            data-placeholder="Rédigez votre courrier ou document ici..."
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '16px',
              lineHeight: 1.65,
              color: '#241916',
            }}
            className="document-prose w-full min-h-[800px] focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-light-outline"
          />
          <WebSourcesFooter sources={page.webSources} className="mt-6" />
        </article>
      </main>

      {/* Bottom Quick-Action Dock (Movable, No Duplicate Formatting Buttons) */}
      <div
        ref={dockPanel.panelRef}
        style={
          dockPanel.position
            ? {
                position: 'fixed',
                left: `${dockPanel.position.x}px`,
                top: `${dockPanel.position.y}px`,
                maxWidth: 'calc(100vw - 16px)',
                zIndex: 40,
              }
            : undefined
        }
        className={`${
          dockPanel.position
            ? 'pointer-events-auto no-print'
            : 'sticky bottom-4 z-30 flex justify-center px-3 pointer-events-none no-print'
        }`}
      >
        <div
          className={`pointer-events-auto inline-flex items-center gap-1 px-2 py-1 rounded-full bg-light-surface-container-lowest border overflow-x-auto max-w-full ${
            dockPanel.position
              ? 'border-light-primary/60 shadow-2xl'
              : 'border-light-outline-variant shadow-lg'
          }`}
        >
          <button
            type="button"
            onPointerDown={dockPanel.handleGripPointerDown}
            style={{ touchAction: 'none' }}
            aria-label="Déplacer la barre flottante"
            title="Glisser pour déplacer cette barre d'outils"
            className="touch-none inline-flex items-center justify-center w-7 h-8 rounded-full text-light-on-surface-variant hover:bg-light-surface-container cursor-grab active:cursor-grabbing shrink-0 select-none"
          >
            <span className="material-symbols-outlined text-[17px]">
              drag_indicator
            </span>
          </button>

          {dockPanel.position && (
            <button
              type="button"
              onClick={dockPanel.resetPosition}
              aria-label="Réancrer la barre en bas"
              title="Réancrer en bas de l'écran"
              className="inline-flex items-center justify-center w-7 h-8 rounded-full text-light-primary hover:bg-light-surface-container shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">anchor</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Annuler"
            title="Annuler"
            className="w-8 h-8 rounded-full hover:bg-light-surface-container disabled:opacity-35 inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">undo</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Rétablir"
            title="Rétablir"
            className="w-8 h-8 rounded-full hover:bg-light-surface-container disabled:opacity-35 inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">redo</span>
          </button>
        </div>
      </div>

      {/* Import Document Choice Modal */}
      {pendingImportDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-light-surface-dim/80 backdrop-blur-xs no-print"
          onClick={() => setPendingImportDoc(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-6 flex flex-col gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">upload_file</span>
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  Importer « {pendingImportDoc.title} »
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Ce courrier contient déjà du texte. Souhaitez-vous remplacer le contenu
                  actuel ou ajouter le document à la suite ?
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingImportDoc(null)}
                className="min-h-[40px] px-4 py-2 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant font-label text-label-sm"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => applyImportedDocument(pendingImportDoc, 'append')}
                className="min-h-[40px] px-4 py-2 rounded-full bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm"
              >
                Ajouter à la suite
              </button>
              <button
                type="button"
                onClick={() => applyImportedDocument(pendingImportDoc, 'replace')}
                className="min-h-[40px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container"
              >
                Remplacer le courrier
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingSynthesisFiles && (
        <DocumentImportModal
          notebookTitle={notebook.title}
          files={pendingSynthesisFiles}
          existingDocuments={notebook.importedDocuments || []}
          onClose={() => setPendingSynthesisFiles(null)}
          onConfirmSynthesis={(payload) => {
            setPendingSynthesisFiles(null);
            onApplyDocumentSynthesis(payload);
          }}
          onImportWithoutAi={handleFallbackPlainImport}
        />
      )}

      <NotebookAssistantPanel
        isOpen={showAssistant}
        notebook={notebook}
        onClose={() => setShowAssistant(false)}
        onUpdateNotebookMeta={onUpdateNotebookMeta}
        onApplyAction={(action) => {
          onApplyAssistantAction(action);
          showToast(`Action appliquée : ${action.title}`);
        }}
        onOpenInWordProcessor={(title, content) => {
          onOpenInWordProcessor(title, content);
          showToast(`Ouvert dans Courrier : ${title}`);
        }}
      />

      <ConversationalVoiceBanner
        phase={conversationalVoice.phase}
        interimText={conversationalVoice.interimText}
        lastTranscript={conversationalVoice.lastTranscript}
        lastAiReply={conversationalVoice.lastAiReply}
        pauseReason={conversationalVoice.pauseReason}
        onResume={conversationalVoice.resume}
        onStop={conversationalVoice.stop}
      />
    </div>
  );
};
