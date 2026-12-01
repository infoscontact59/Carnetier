import React, { useEffect, useRef, useState } from 'react';
import {
  ChecklistItem,
  Notebook,
  NotebookMode,
  NotePage,
  PaperType,
  StrokePath,
  StylusTool,
} from '../types';

interface NoteEditorViewProps {
  notebook: Notebook;
  page: NotePage;
  onBackToShelf: () => void;
  onSwitchMode: (mode: NotebookMode) => void;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onUpdatePage: (updatedPage: NotePage) => void;
  onOpenBackupModal: () => void;
}

const PAPER_LABELS: Record<Exclude<PaperType, 'canvas'>, { label: string; icon: string }> = {
  dotted: { label: 'Pointillé', icon: 'grid_on' },
  lined: { label: 'Ligné', icon: 'notes' },
  blank: { label: 'Vierge', icon: 'crop_portrait' },
};

const PEN_COLORS = [
  { hex: '#98391D', label: 'Terre cuite' },
  { hex: '#2F5D50', label: 'Vert sauge' },
  { hex: '#00616B', label: 'Bleu pétrole' },
  { hex: '#241916', label: 'Encre brune' },
];

export const NoteEditorView: React.FC<NoteEditorViewProps> = ({
  notebook,
  page,
  onBackToShelf,
  onSwitchMode,
  onSelectPage,
  onAddPage,
  onUpdatePage,
  onOpenBackupModal,
}) => {
  const [activeTool, setActiveTool] = useState<StylusTool>('text');
  const [penColor, setPenColor] = useState<string>('#98391D');
  const [newTag, setNewTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [draftPath, setDraftPath] = useState<string | null>(null);
  const [redoStrokes, setRedoStrokes] = useState<StrokePath[]>([]);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const isDrawingRef = useRef(false);

  // Auto-resize body textarea
  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.style.height = 'auto';
      bodyRef.current.style.height = `${bodyRef.current.scrollHeight}px`;
    }
  }, [page.body, page.id]);

  // Reset redo stack when changing page
  useEffect(() => {
    setRedoStrokes([]);
  }, [page.id]);

  const sortedPages = [...notebook.pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const currentIdx = sortedPages.findIndex((p) => p.id === page.id);
  const prevPage = currentIdx > 0 ? sortedPages[currentIdx - 1] : null;
  const nextPage =
    currentIdx >= 0 && currentIdx < sortedPages.length - 1
      ? sortedPages[currentIdx + 1]
      : null;

  const cyclePaperType = () => {
    const order: Array<Exclude<PaperType, 'canvas'>> = ['dotted', 'lined', 'blank'];
    const idx = order.indexOf(page.paperType);
    const next = order[(idx + 1) % order.length];
    onUpdatePage({ ...page, paperType: next });
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onUpdatePage({
      ...page,
      tags: page.tags.filter((t) => t !== tagToRemove),
    });
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTag.trim().replace(/^#/, '').toLowerCase();
    if (cleaned && !page.tags.includes(cleaned)) {
      onUpdatePage({
        ...page,
        tags: [...page.tags, cleaned],
      });
    }
    setNewTag('');
    setAddingTag(false);
  };

  const handleToggleChecklist = (itemId: string) => {
    onUpdatePage({
      ...page,
      checklist: page.checklist.map((item) =>
        item.id === itemId ? { ...item, checked: !item.checked } : item
      ),
    });
  };

  const handleEditChecklistText = (itemId: string, text: string) => {
    onUpdatePage({
      ...page,
      checklist: page.checklist.map((item) =>
        item.id === itemId ? { ...item, text } : item
      ),
    });
  };

  const handleRemoveChecklistItem = (itemId: string) => {
    onUpdatePage({
      ...page,
      checklist: page.checklist.filter((item) => item.id !== itemId),
    });
  };

  const handleAddChecklistItem = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = newChecklistText.trim();
    if (!text) return;
    const item: ChecklistItem = {
      id: `chk-${Date.now()}`,
      text,
      checked: false,
    };
    onUpdatePage({
      ...page,
      checklist: [...page.checklist, item],
    });
    setNewChecklistText('');
  };

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 180;
    const y = ((e.clientY - rect.top) / rect.height) * 120;
    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'text' || activeTool === 'eraser') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const { x, y } = getSvgCoords(e);
    setDraftPath(`M${x} ${y}`);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDrawingRef.current || !draftPath) return;
    const { x, y } = getSvgCoords(e);
    setDraftPath((prev) => (prev ? `${prev} L${x} ${y}` : null));
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current || !draftPath) return;
    isDrawingRef.current = false;
    const isHighlighter = activeTool === 'highlighter';
    const newStroke: StrokePath = {
      id: `stroke-${Date.now()}`,
      d: draftPath,
      color: isHighlighter ? '#FDEEA8' : penColor,
      width: isHighlighter ? 10 : 2.2,
      opacity: isHighlighter ? 0.72 : 1,
      isHighlighter,
    };
    setDraftPath(null);
    setRedoStrokes([]);
    onUpdatePage({
      ...page,
      sketchStrokes: [...page.sketchStrokes, newStroke],
    });
  };

  const handleEraseStroke = (strokeId: string) => {
    if (activeTool !== 'eraser') return;
    const target = page.sketchStrokes.find((s) => s.id === strokeId);
    if (!target) return;
    setRedoStrokes((prev) => [...prev, target]);
    onUpdatePage({
      ...page,
      sketchStrokes: page.sketchStrokes.filter((s) => s.id !== strokeId),
    });
  };

  const handleUndo = () => {
    if (page.sketchStrokes.length === 0) return;
    const last = page.sketchStrokes[page.sketchStrokes.length - 1];
    setRedoStrokes((prev) => [...prev, last]);
    onUpdatePage({
      ...page,
      sketchStrokes: page.sketchStrokes.slice(0, -1),
    });
  };

  const handleRedo = () => {
    if (redoStrokes.length === 0) return;
    const restored = redoStrokes[redoStrokes.length - 1];
    setRedoStrokes((prev) => prev.slice(0, -1));
    onUpdatePage({
      ...page,
      sketchStrokes: [...page.sketchStrokes, restored],
    });
  };

  const handleShareNote = async () => {
    const text = `${page.title}\n\n${page.body}`;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedNotice(true);
        setTimeout(() => setCopiedNotice(false), 2200);
        return;
      }
    } catch {
      // Fallback to opening backup/export modal
    }
    onOpenBackupModal();
  };

  const paperMeta = PAPER_LABELS[page.paperType];

  return (
    <div className="min-h-screen flex flex-col bg-light-surface-container text-light-on-surface">
      {/* Contextual Editor Top Bar */}
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant px-4 sm:px-6 py-3 no-print">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToShelf}
              aria-label="Retour à l'étagère"
              className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-all shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </button>

            <div className="flex flex-col min-w-0">
              <h1 className="font-headline text-title-lg text-light-on-surface truncate">
                {notebook.title}
              </h1>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!prevPage}
                  onClick={() => prevPage && onSelectPage(prevPage.id)}
                  aria-label="Page précédente"
                  className="inline-flex items-center justify-center w-5 h-5 rounded hover:bg-light-surface-container disabled:opacity-30 text-light-on-surface-variant"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    chevron_left
                  </span>
                </button>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                  Page {page.pageNumber} sur {notebook.pages.length}
                </span>
                <button
                  type="button"
                  disabled={!nextPage}
                  onClick={() => nextPage && onSelectPage(nextPage.id)}
                  aria-label="Page suivante"
                  className="inline-flex items-center justify-center w-5 h-5 rounded hover:bg-light-surface-container disabled:opacity-30 text-light-on-surface-variant"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    chevron_right
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onAddPage}
                  title="Nouvelle page"
                  aria-label="Ajouter une page"
                  className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-light-surface-container-high hover:bg-light-primary hover:text-light-on-primary text-light-on-surface-variant transition-colors ml-0.5"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                </button>
              </div>
            </div>
          </div>

          {/* Mode Switcher (Page vs Tableau libre) */}
          <div
            className="inline-flex items-center p-1 rounded-full bg-light-surface-container-high border border-light-outline-variant"
            role="tablist"
            aria-label="Mode du carnet"
          >
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className="min-h-[36px] px-4 py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface shadow-sm font-label text-label-lg whitespace-nowrap"
            >
              Page
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="false"
              onClick={() => onSwitchMode('canvas')}
              className="inline-flex items-center min-h-[36px] px-4 py-1.5 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-lg transition-colors whitespace-nowrap"
            >
              Tableau libre
            </button>
          </div>

          {/* Contextual Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cyclePaperType}
              title="Changer le style de papier"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-colors"
            >
              <span
                className="material-symbols-outlined text-[18px] text-light-tertiary"
                aria-hidden="true"
              >
                {paperMeta.icon}
              </span>
              <span className="font-label text-label-sm whitespace-nowrap">
                {paperMeta.label}
              </span>
            </button>

            <button
              type="button"
              onClick={handleShareNote}
              aria-label="Copier ou exporter la page"
              className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-colors relative"
            >
              <span className="material-symbols-outlined text-[20px]">
                {copiedNotice ? 'check' : 'share'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Paper Writing Surface */}
      <main className="flex-1 px-4 sm:px-6 py-6 sm:py-8 pb-28">
        <article
          className={`max-w-3xl mx-auto rounded-lg bg-light-surface-container-lowest border border-light-outline-variant shadow-sm p-6 sm:p-10 flex flex-col gap-6 ${
            page.paperType === 'dotted'
              ? 'dot-paper'
              : page.paperType === 'lined'
                ? 'lined-paper'
                : ''
          }`}
        >
          {/* Metadata & Tags */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant pb-4">
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {page.timestampLabel}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {page.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 min-h-[32px] pl-3 pr-1.5 py-1 rounded-full bg-light-surface-container text-light-on-surface border border-light-outline-variant"
                >
                  <span className="font-label text-label-sm">#{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={`Retirer le tag ${tag}`}
                    className="inline-flex items-center justify-center w-5 h-5 rounded-full hover:bg-light-surface-container-highest text-light-on-surface-variant"
                  >
                    <span className="material-symbols-outlined text-[14px]">close</span>
                  </button>
                </span>
              ))}

              {addingTag ? (
                <form onSubmit={handleAddTag} className="inline-flex items-center">
                  <input
                    type="text"
                    autoFocus
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onBlur={() => {
                      if (!newTag.trim()) setAddingTag(false);
                    }}
                    placeholder="nouveau tag..."
                    className="h-8 w-28 px-3 rounded-full bg-light-surface-container-low border border-light-primary font-label text-label-sm text-light-on-surface focus:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingTag(true)}
                  className="inline-flex items-center gap-1 min-h-[32px] px-3 py-1 rounded-full border border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary font-label text-label-sm transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                  <span>Tag</span>
                </button>
              )}
            </div>
          </div>

          {/* Editable Note Title & Intro */}
          <div className="flex flex-col gap-3">
            <input
              ref={titleRef}
              type="text"
              value={page.title}
              onChange={(e) => onUpdatePage({ ...page, title: e.target.value })}
              aria-label="Titre de la note"
              className="w-full bg-transparent border-0 p-0 font-display text-display-lg-mobile sm:text-display-lg text-light-on-surface focus:outline-none focus:ring-0"
            />
            <textarea
              ref={bodyRef}
              rows={2}
              value={page.body}
              onChange={(e) => onUpdatePage({ ...page, body: e.target.value })}
              aria-label="Contenu de la note"
              placeholder="Commencez à écrire sur la feuille..."
              className="w-full resize-none bg-transparent border-0 p-0 font-body text-body-lg text-light-on-surface-variant max-w-prose focus:outline-none focus:ring-0"
            />
          </div>

          {/* Interactive Checklist Section */}
          <section
            aria-label="Liste à cocher"
            className="flex flex-col gap-3 bg-light-surface-container-low p-5 rounded-md border border-light-outline-variant"
          >
            <input
              type="text"
              value={page.checklistTitle || 'Ingrédients'}
              onChange={(e) =>
                onUpdatePage({ ...page, checklistTitle: e.target.value })
              }
              aria-label="Titre de la liste"
              className="bg-transparent border-0 p-0 font-title text-title-md text-light-on-surface focus:outline-none focus:ring-0"
            />

            <ul className="flex flex-col gap-2.5">
              {page.checklist.map((item) => (
                <li key={item.id} className="group flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleToggleChecklist(item.id)}
                    aria-label={
                      item.checked ? 'Décocher élément' : 'Cocher élément'
                    }
                    className="inline-flex items-center justify-center shrink-0"
                  >
                    <span
                      className={`material-symbols-outlined text-[22px] ${
                        item.checked
                          ? 'material-symbols-filled text-light-primary'
                          : 'text-light-on-surface-variant hover:text-light-primary'
                      }`}
                    >
                      {item.checked ? 'check_box' : 'check_box_outline_blank'}
                    </span>
                  </button>
                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) =>
                      handleEditChecklistText(item.id, e.target.value)
                    }
                    className={`flex-1 bg-transparent border-0 p-0 font-body text-body-lg focus:outline-none focus:ring-0 ${
                      item.checked
                        ? 'text-light-on-surface-variant line-through'
                        : 'text-light-on-surface'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveChecklistItem(item.id)}
                    aria-label="Supprimer l'élément"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:bg-light-surface-container-highest transition-opacity no-print"
                  >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                </li>
              ))}
            </ul>

            <form
              onSubmit={handleAddChecklistItem}
              className="flex items-center gap-2 pt-1 no-print"
            >
              <span className="material-symbols-outlined text-[20px] text-light-outline">
                add
              </span>
              <input
                type="text"
                value={newChecklistText}
                onChange={(e) => setNewChecklistText(e.target.value)}
                placeholder="Ajouter un élément à cocher..."
                className="flex-1 bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-0"
              />
              {newChecklistText.trim() && (
                <button
                  type="submit"
                  className="px-3 py-1 rounded-full bg-light-surface-container-high text-light-on-surface font-label text-label-sm hover:bg-light-surface-variant"
                >
                  Ajouter
                </button>
              )}
            </form>
          </section>

          {/* Inline Stylus Sketch Block */}
          <figure className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 p-5 rounded-md bg-light-surface-container-low border border-light-outline-variant">
            <div className="flex flex-col gap-2 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-tertiary">
                  Croquis au stylet
                </span>
                {activeTool !== 'text' && (
                  <div className="flex items-center gap-1.5 no-print">
                    {activeTool === 'pen' &&
                      PEN_COLORS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setPenColor(c.hex)}
                          aria-label={c.label}
                          className={`w-4 h-4 rounded-full border border-light-outline-variant ${
                            penColor === c.hex
                              ? 'ring-2 ring-light-primary ring-offset-1'
                              : ''
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    <span className="font-mono text-mono-sm text-light-primary ml-1">
                      {activeTool === 'pen'
                        ? 'Tracé actif'
                        : activeTool === 'highlighter'
                          ? 'Surligneur'
                          : 'Gomme (cliquer un trait)'}
                    </span>
                  </div>
                )}
              </div>

              <textarea
                rows={2}
                value={page.sketchCaption || ''}
                onChange={(e) =>
                  onUpdatePage({ ...page, sketchCaption: e.target.value })
                }
                placeholder="Légende du croquis..."
                className="w-full resize-none bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface focus:outline-none focus:ring-0"
              />
            </div>

            {/* Interactive SVG Botanical / Freehand Sketch Canvas */}
            <div
              className={`relative rounded-md bg-light-surface-container-lowest border shrink-0 overflow-hidden ${
                activeTool !== 'text'
                  ? 'border-light-primary ring-2 ring-light-primary/20'
                  : 'border-light-outline-variant'
              }`}
            >
              <svg
                ref={svgRef}
                viewBox="0 0 180 120"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className={`w-56 h-36 sm:w-48 sm:h-32 touch-none select-none ${
                  activeTool === 'pen' || activeTool === 'highlighter'
                    ? 'cursor-crosshair'
                    : activeTool === 'eraser'
                      ? 'cursor-pointer'
                      : 'cursor-default'
                }`}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-label="Zone de croquis au stylet"
              >
                {page.sketchStrokes.map((stroke) => (
                  <path
                    key={stroke.id}
                    d={stroke.d}
                    stroke={stroke.color}
                    strokeWidth={stroke.width}
                    strokeOpacity={stroke.opacity ?? 1}
                    onClick={() => handleEraseStroke(stroke.id)}
                    className={
                      activeTool === 'eraser'
                        ? 'hover:opacity-35 transition-opacity'
                        : ''
                    }
                  />
                ))}
                {draftPath && (
                  <path
                    d={draftPath}
                    stroke={activeTool === 'highlighter' ? '#FDEEA8' : penColor}
                    strokeWidth={activeTool === 'highlighter' ? 10 : 2.2}
                    strokeOpacity={activeTool === 'highlighter' ? 0.72 : 1}
                  />
                )}
              </svg>
              {page.sketchStrokes.length === 0 && !draftPath && (
                <button
                  type="button"
                  onClick={() => setActiveTool('pen')}
                  className="absolute inset-0 flex items-center justify-center font-mono text-mono-sm text-light-outline hover:text-light-primary transition-colors"
                >
                  Dessiner ici
                </button>
              )}
            </div>
          </figure>
        </article>
      </main>

      {/* Floating Stylus & Formatting Dock */}
      <div className="sticky bottom-6 z-20 flex justify-center px-6 pointer-events-none no-print">
        <div className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-lg">
          <button
            type="button"
            onClick={() => {
              setActiveTool('text');
              bodyRef.current?.focus();
            }}
            aria-label="Mode texte"
            title="Mode texte"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
              activeTool === 'text'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">title</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('pen')}
            aria-label="Stylo"
            title="Stylo"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
              activeTool === 'pen'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">edit</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('highlighter')}
            aria-label="Surligneur"
            title="Surligneur"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
              activeTool === 'highlighter'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">
              ink_highlighter
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('eraser')}
            aria-label="Gomme"
            title="Gomme"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
              activeTool === 'eraser'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">ink_eraser</span>
          </button>

          <div className="w-px h-6 bg-light-outline-variant mx-1" />

          <button
            type="button"
            onClick={() => {
              const item: ChecklistItem = {
                id: `chk-${Date.now()}`,
                text: 'Nouvel élément',
                checked: false,
              };
              onUpdatePage({
                ...page,
                checklist: [...page.checklist, item],
              });
            }}
            aria-label="Ajouter une case à cocher"
            title="Ajouter une case à cocher"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full text-light-on-surface hover:bg-light-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">check_box</span>
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={page.sketchStrokes.length === 0}
            aria-label="Annuler le dernier trait"
            title="Annuler le dernier trait"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full text-light-on-surface-variant hover:bg-light-surface-container disabled:opacity-35 transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">undo</span>
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStrokes.length === 0}
            aria-label="Rétablir le trait"
            title="Rétablir le trait"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full text-light-on-surface-variant hover:bg-light-surface-container disabled:opacity-35 transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">redo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
