import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Notebook, NotebookMode, NotePage } from '../types';
import {
  buildNoteExportHtml,
  exportPageAsDoc,
  htmlToPlainText,
} from '../utils/storage';

interface DocumentEditorViewProps {
  notebook: Notebook;
  page: NotePage;
  onBackToShelf: () => void;
  onSwitchMode: (mode: NotebookMode) => void;
  onSelectPage: (pageId: string) => void;
  onRenameNotebook: (title: string) => void;
  onUpdatePage: (updatedPage: NotePage) => void;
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
  onOpenBackupModal,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastPageIdRef = useRef<string>('');
  const lastUndoPushRef = useRef<number>(0);

  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showShareMenu, setShowShareMenu] = useState(false);

  // Inline notebook rename state
  const [editingNbTitle, setEditingNbTitle] = useState(false);
  const [nbTitleDraft, setNbTitleDraft] = useState(notebook.title);

  useEffect(() => {
    setNbTitleDraft(notebook.title);
  }, [notebook.title]);

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 2600);
  };

  // Initialize documentHtml automatically from note content when opening Courrier mode
  useEffect(() => {
    if (lastPageIdRef.current !== page.id) {
      lastPageIdRef.current = page.id;
      setUndoStack([]);
      setRedoStack([]);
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

  const handleExportPdf = () => {
    setShowShareMenu(false);
    setTimeout(() => window.print(), 120);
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

  return (
    <div className="min-h-screen flex flex-col bg-light-surface-container text-light-on-surface">
      {/* Unified Sticky Top Header + Word Processor Ribbon */}
      <div className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant shadow-xs no-print">
        <header className="px-4 sm:px-6 py-3 border-b border-light-outline-variant/60">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onBackToShelf}
                aria-label="Retour à l'étagère"
                className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-all shrink-0"
              >
                <span className="material-symbols-outlined text-[20px]">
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
                    <h1 className="font-headline text-title-lg text-light-on-surface truncate">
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
                <div className="flex items-center gap-1.5">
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
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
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

            {/* 3-Mode Switcher */}
            <div
              className="inline-flex items-center p-1 rounded-full bg-light-surface-container-high border border-light-outline-variant"
              role="tablist"
              aria-label="Mode du carnet"
            >
              <button
                type="button"
                role="tab"
                aria-selected="false"
                onClick={() => onSwitchMode('page')}
                className="inline-flex items-center min-h-[34px] px-3 sm:px-4 py-1 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-sm sm:text-label-lg whitespace-nowrap"
              >
                Page
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="true"
                className="inline-flex items-center min-h-[34px] px-3 sm:px-4 py-1 rounded-full bg-light-surface-container-lowest text-light-on-surface shadow-sm font-label text-label-sm sm:text-label-lg whitespace-nowrap"
              >
                Courrier
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="false"
                onClick={() => onSwitchMode('canvas')}
                className="inline-flex items-center min-h-[34px] px-3 sm:px-4 py-1 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-sm sm:text-label-lg whitespace-nowrap"
              >
                Tableau libre
              </button>
            </div>

            {/* Direct Document Export & Share Actions */}
            <div className="relative flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportDoc}
                title="Télécharger au format Word (.doc)"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm transition-colors whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[17px]">
                  description
                </span>
                <span>.doc</span>
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                title="Exporter en PDF ou imprimer"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm transition-colors whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[17px] text-light-primary">
                  picture_as_pdf
                </span>
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setShowShareMenu((v) => !v)}
                aria-expanded={showShareMenu}
                aria-label="Partager ou envoyer par mail"
                className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high font-label text-label-sm transition-colors whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[17px]">mail</span>
                <span className="hidden sm:inline">Envoyer</span>
              </button>

              {showShareMenu && (
                <div
                  className="absolute right-0 top-12 z-50 w-64 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-2 flex flex-col gap-1"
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
                    onClick={handleExportDoc}
                    className="w-full px-3 py-2.5 rounded-lg text-left hover:bg-light-surface-container flex items-center gap-2.5 font-body text-body-md text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-[19px] text-light-tertiary">
                      description
                    </span>
                    <span>Télécharger en .doc (Word)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="w-full px-3 py-2.5 rounded-lg text-left hover:bg-light-surface-container flex items-center gap-2.5 font-body text-body-md text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-[19px] text-light-primary">
                      picture_as_pdf
                    </span>
                    <span>Enregistrer en PDF</span>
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

        {/* Word Processor Formatting Ribbon (Always Sticky) */}
        <div className="bg-light-surface-container-low px-4 sm:px-6 py-2">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Heading / Block Style */}
            <select
              aria-label="Style de paragraphe"
              defaultValue="p"
              onChange={(e) => applyCmd('formatBlock', e.target.value)}
              className="h-8 px-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface focus:outline-none"
            >
              <option value="p">Paragraphe</option>
              <option value="h1">Grand titre</option>
              <option value="h2">Sous-titre</option>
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
              className="h-8 px-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface focus:outline-none"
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
              className="h-8 px-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface focus:outline-none"
            >
              {DOC_SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>

            <div className="w-px h-5 bg-light-outline-variant mx-0.5 hidden sm:block" />

            {/* Inline formatting */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('bold')}
              title="Gras"
              aria-label="Gras"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">format_bold</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('italic')}
              title="Italique"
              aria-label="Italique"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">format_italic</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('underline')}
              title="Souligner"
              aria-label="Souligner"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">
                format_underlined
              </span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('hiliteColor', '#FDEEA8')}
              title="Surligner"
              aria-label="Surligner"
              className="w-8 h-8 rounded bg-sticky-butter border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">
                ink_highlighter
              </span>
            </button>

            <div className="w-px h-5 bg-light-outline-variant mx-0.5 hidden sm:block" />

            {/* Alignment */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('justifyLeft')}
              title="Aligner à gauche"
              aria-label="Aligner à gauche"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">
                format_align_left
              </span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('justifyCenter')}
              title="Centrer"
              aria-label="Centrer"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">
                format_align_center
              </span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('justifyRight')}
              title="Aligner à droite"
              aria-label="Aligner à droite"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">
                format_align_right
              </span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('justifyFull')}
              title="Justifier"
              aria-label="Justifier"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">
                format_align_justify
              </span>
            </button>

            {/* Lists & Indent */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('insertUnorderedList')}
              title="Liste à puces"
              aria-label="Liste à puces"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">
                format_list_bulleted
              </span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCmd('insertOrderedList')}
              title="Liste numérotée"
              aria-label="Liste numérotée"
              className="w-8 h-8 rounded bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary inline-flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[18px]">
                format_list_numbered
              </span>
            </button>

            {/* Colors */}
            <div className="flex items-center gap-1 px-1">
              {DOC_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyCmd('foreColor', c.hex)}
                  aria-label={c.label}
                  title={c.label}
                  className="w-5 h-5 rounded-full border border-light-outline-variant hover:scale-110 transition-transform"
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>

            {/* Letter template & reimport */}
            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={handleInsertLetterTemplate}
                title="Ajouter en-tête et formule de politesse de courrier"
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-primary whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[15px]">
                  mark_email_read
                </span>
                <span>Modèle courrier</span>
              </button>
              <button
                type="button"
                onClick={handleReimportFromNote}
                title="Réimporter le texte actuel de la feuille de notes"
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-on-surface-variant whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[15px]">sync</span>
                <span className="hidden md:inline">Réimporter notes</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {statusNotice && (
        <div className="fixed top-28 right-4 z-50 px-4 py-2.5 rounded-full bg-light-inverse-surface text-light-inverse-on-surface shadow-lg font-label text-label-sm flex items-center gap-2 no-print">
          <span className="material-symbols-outlined text-[17px] text-sticky-mint">
            check_circle
          </span>
          <span>{statusNotice}</span>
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
        </article>
      </main>

      {/* Bottom Quick-Format Dock (Prevents scrolling back up from bottom of page) */}
      <div className="sticky bottom-5 z-30 flex justify-center px-3 pointer-events-none no-print">
        <div className="pointer-events-auto inline-flex items-center gap-1 px-3 py-2 rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyCmd('bold')}
            aria-label="Gras"
            title="Gras"
            className="w-10 h-10 rounded-full hover:bg-light-surface-container inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">format_bold</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyCmd('italic')}
            aria-label="Italique"
            title="Italique"
            className="w-10 h-10 rounded-full hover:bg-light-surface-container inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">format_italic</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyCmd('underline')}
            aria-label="Souligner"
            title="Souligner"
            className="w-10 h-10 rounded-full hover:bg-light-surface-container inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">
              format_underlined
            </span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyCmd('hiliteColor', '#FDEEA8')}
            aria-label="Surligner"
            title="Surligner"
            className="w-10 h-10 rounded-full hover:bg-sticky-butter inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">
              ink_highlighter
            </span>
          </button>

          <div className="w-px h-6 bg-light-outline-variant mx-1 shrink-0" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Annuler"
            title="Annuler"
            className="w-10 h-10 rounded-full hover:bg-light-surface-container disabled:opacity-35 inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">undo</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Rétablir"
            title="Rétablir"
            className="w-10 h-10 rounded-full hover:bg-light-surface-container disabled:opacity-35 inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">redo</span>
          </button>

          <div className="w-px h-6 bg-light-outline-variant mx-1 shrink-0" />

          <button
            type="button"
            onClick={handleExportDoc}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]">download</span>
            <span>.doc</span>
          </button>
        </div>
      </div>
    </div>
  );
};
