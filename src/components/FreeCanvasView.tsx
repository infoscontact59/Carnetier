import React, { useRef, useState } from 'react';
import {
  BoardCard,
  Notebook,
  NotebookMode,
  StickyColor,
  StrokePath,
} from '../types';

interface FreeCanvasViewProps {
  notebook: Notebook;
  onBackToShelf: () => void;
  onSwitchMode: (mode: NotebookMode) => void;
  onUpdateNotebook: (updated: Notebook) => void;
  onOpenBackupModal: () => void;
}

type CanvasTool = 'move' | 'pen' | 'highlighter' | 'eraser';

const STICKY_BG: Record<StickyColor, string> = {
  butter: 'bg-sticky-butter',
  mint: 'bg-sticky-mint',
  blush: 'bg-sticky-blush',
};

export const FreeCanvasView: React.FC<FreeCanvasViewProps> = ({
  notebook,
  onBackToShelf,
  onSwitchMode,
  onUpdateNotebook,
  onOpenBackupModal,
}) => {
  const [zoom, setZoom] = useState<number>(100);
  const [tool, setTool] = useState<CanvasTool>('move');
  const [draftBoardPath, setDraftBoardPath] = useState<string | null>(null);
  const [draftSketchPath, setDraftSketchPath] = useState<string | null>(null);
  const [activeSketchCardId, setActiveSketchCardId] = useState<string | null>(null);
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);

  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const boardSvgRef = useRef<SVGSVGElement | null>(null);
  const sketchSvgRef = useRef<SVGSVGElement | null>(null);
  const isDrawingBoardRef = useRef(false);
  const isDrawingSketchRef = useRef(false);

  const leftCards = notebook.boardCards.filter((c) => c.column === 'left');
  const rightCards = notebook.boardCards.filter((c) => c.column === 'right');

  const updateCard = (cardId: string, updater: (c: BoardCard) => BoardCard) => {
    onUpdateNotebook({
      ...notebook,
      boardCards: notebook.boardCards.map((c) =>
        c.id === cardId ? updater(c) : c
      ),
    });
  };

  const handleToggleCardChecklist = (cardId: string, itemId: string) => {
    updateCard(cardId, (card) => ({
      ...card,
      checklist: (card.checklist || []).map((it) =>
        it.id === itemId ? { ...it, checked: !it.checked } : it
      ),
    }));
  };

  const handleAddSticky = () => {
    const colors: StickyColor[] = ['butter', 'mint', 'blush'];
    const nextColor = colors[notebook.boardCards.length % colors.length];
    const nextCol: 'left' | 'right' =
      leftCards.length <= rightCards.length ? 'left' : 'right';
    const newCard: BoardCard = {
      id: `sticky-${Date.now()}`,
      kind: 'sticky',
      title: 'Nouveau post-it',
      color: nextColor,
      rotation: nextCol === 'left' ? -1 : 1,
      pinned: false,
      body: 'Écrivez une idée rapide ici...',
      x: 0,
      y: 0,
      column: nextCol,
    };
    setTool('move');
    onUpdateNotebook({
      ...notebook,
      boardCards: [...notebook.boardCards, newCard],
    });
  };

  const handleAddTextCard = () => {
    const nextCol: 'left' | 'right' =
      rightCards.length <= leftCards.length ? 'right' : 'left';
    const newCard: BoardCard = {
      id: `text-${Date.now()}`,
      kind: 'text',
      title: 'Bloc de note libre',
      body: 'Note structurée posée sur le tableau.',
      x: 0,
      y: 0,
      column: nextCol,
    };
    setTool('move');
    onUpdateNotebook({
      ...notebook,
      boardCards: [...notebook.boardCards, newCard],
    });
  };

  const handleDeleteCard = (cardId: string) => {
    onUpdateNotebook({
      ...notebook,
      boardCards: notebook.boardCards.filter((c) => c.id !== cardId),
    });
  };

  const handleResetView = () => {
    setZoom(100);
    setTool('move');
    onUpdateNotebook({
      ...notebook,
      boardCards: notebook.boardCards.map((c) => ({ ...c, x: 0, y: 0 })),
    });
  };

  // Dragging cards when tool === 'move'
  const startDragCard = (e: React.PointerEvent, card: BoardCard) => {
    if (tool !== 'move') return;
    const tag = (e.target as HTMLElement).tagName.toLowerCase();
    if (['input', 'textarea', 'button', 'svg', 'path'].includes(tag)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingCardId(card.id);
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: card.x,
      origY: card.y,
    };
  };

  const moveDragCard = (e: React.PointerEvent, cardId: string) => {
    if (draggingCardId !== cardId || !dragOriginRef.current) return;
    const scale = zoom / 100;
    const dx = (e.clientX - dragOriginRef.current.startX) / scale;
    const dy = (e.clientY - dragOriginRef.current.startY) / scale;
    const { origX, origY } = dragOriginRef.current;
    updateCard(cardId, (c) => ({
      ...c,
      x: Math.round(origX + dx),
      y: Math.round(origY + dy),
    }));
  };

  const endDragCard = () => {
    setDraggingCardId(null);
    dragOriginRef.current = null;
  };

  // Board-level stylus drawing
  const getBoardCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = boardSvgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * 1000),
      y: Math.round(((e.clientY - rect.top) / rect.height) * 650),
    };
  };

  const handleBoardPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === 'move' || tool === 'eraser') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingBoardRef.current = true;
    const { x, y } = getBoardCoords(e);
    setDraftBoardPath(`M${x} ${y}`);
  };

  const handleBoardPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDrawingBoardRef.current || !draftBoardPath) return;
    const { x, y } = getBoardCoords(e);
    setDraftBoardPath((prev) => (prev ? `${prev} L${x} ${y}` : null));
  };

  const handleBoardPointerUp = () => {
    if (!isDrawingBoardRef.current || !draftBoardPath) return;
    isDrawingBoardRef.current = false;
    const isHL = tool === 'highlighter';
    const stroke: StrokePath = {
      id: `bs-${Date.now()}`,
      d: draftBoardPath,
      color: isHL ? '#FDEEA8' : '#98391D',
      width: isHL ? 14 : 3,
      opacity: isHL ? 0.72 : 1,
      isHighlighter: isHL,
    };
    setDraftBoardPath(null);
    onUpdateNotebook({
      ...notebook,
      boardStrokes: [...notebook.boardStrokes, stroke],
    });
  };

  // Sketch-card drawing
  const getSketchCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = sketchSvgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * 360),
      y: Math.round(((e.clientY - rect.top) / rect.height) * 170),
    };
  };

  const renderCard = (card: BoardCard) => {
    const styleTransform = {
      transform: `translate(${card.x}px, ${card.y}px)`,
    };

    if (card.kind === 'sketch') {
      return (
        <article
          key={card.id}
          onPointerDown={(e) => startDragCard(e, card)}
          onPointerMove={(e) => moveDragCard(e, card.id)}
          onPointerUp={endDragCard}
          style={styleTransform}
          className={`p-6 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant shadow-md flex flex-col gap-4 ${
            tool === 'move' ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <header className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={card.title}
                onChange={(e) =>
                  updateCard(card.id, (c) => ({ ...c, title: e.target.value }))
                }
                className="w-full bg-transparent border-0 p-0 font-headline text-title-lg text-light-on-surface focus:outline-none"
              />
              {card.subtitle !== undefined && (
                <input
                  type="text"
                  value={card.subtitle}
                  onChange={(e) =>
                    updateCard(card.id, (c) => ({
                      ...c,
                      subtitle: e.target.value,
                    }))
                  }
                  className="w-full bg-transparent border-0 p-0 font-mono text-mono-sm text-light-on-surface-variant tabular-nums focus:outline-none"
                />
              )}
            </div>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-light-surface-container text-light-tertiary font-label text-label-sm shrink-0">
              {card.badge || 'Croquis stylet'}
            </span>
          </header>

          <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant p-4 flex items-center justify-center">
            <svg
              ref={sketchSvgRef}
              viewBox="0 0 360 170"
              onPointerDown={(e) => {
                if (tool === 'move' || tool === 'eraser') return;
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                isDrawingSketchRef.current = true;
                setActiveSketchCardId(card.id);
                const { x, y } = getSketchCoords(e);
                setDraftSketchPath(`M${x} ${y}`);
              }}
              onPointerMove={(e) => {
                if (
                  !isDrawingSketchRef.current ||
                  activeSketchCardId !== card.id ||
                  !draftSketchPath
                )
                  return;
                const { x, y } = getSketchCoords(e);
                setDraftSketchPath((prev) => (prev ? `${prev} L${x} ${y}` : null));
              }}
              onPointerUp={() => {
                if (
                  !isDrawingSketchRef.current ||
                  activeSketchCardId !== card.id ||
                  !draftSketchPath
                )
                  return;
                isDrawingSketchRef.current = false;
                const isHL = tool === 'highlighter';
                const newStroke: StrokePath = {
                  id: `sk-${Date.now()}`,
                  d: draftSketchPath,
                  color: isHL ? '#FDEEA8' : '#98391D',
                  width: isHL ? 12 : 2.5,
                  opacity: isHL ? 0.72 : 1,
                };
                setDraftSketchPath(null);
                setActiveSketchCardId(null);
                updateCard(card.id, (c) => ({
                  ...c,
                  sketchStrokes: [...(c.sketchStrokes || []), newStroke],
                }));
              }}
              className={`w-full h-44 text-light-on-surface touch-none ${
                tool === 'pen' || tool === 'highlighter'
                  ? 'cursor-crosshair'
                  : ''
              }`}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-label={card.title}
            >
              {(card.sketchStrokes || []).map((s) => (
                <path
                  key={s.id}
                  d={s.d}
                  stroke={s.color}
                  strokeWidth={s.width}
                  strokeOpacity={s.opacity ?? 1}
                  onClick={() => {
                    if (tool !== 'eraser') return;
                    updateCard(card.id, (c) => ({
                      ...c,
                      sketchStrokes: (c.sketchStrokes || []).filter(
                        (st) => st.id !== s.id
                      ),
                    }));
                  }}
                />
              ))}
              {activeSketchCardId === card.id && draftSketchPath && (
                <path
                  d={draftSketchPath}
                  stroke={tool === 'highlighter' ? '#FDEEA8' : '#98391D'}
                  strokeWidth={tool === 'highlighter' ? 12 : 2.5}
                  strokeOpacity={tool === 'highlighter' ? 0.72 : 1}
                />
              )}
            </svg>
          </div>
        </article>
      );
    }

    if (card.kind === 'text') {
      return (
        <div
          key={card.id}
          onPointerDown={(e) => startDragCard(e, card)}
          onPointerMove={(e) => moveDragCard(e, card.id)}
          onPointerUp={endDragCard}
          style={styleTransform}
          className={`group w-full p-5 rounded-lg bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant shadow-md flex flex-col gap-2 ${
            tool === 'move' ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <header className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={card.title}
              onChange={(e) =>
                updateCard(card.id, (c) => ({ ...c, title: e.target.value }))
              }
              className="flex-1 bg-transparent border-0 p-0 font-headline text-title-md text-light-on-surface focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleDeleteCard(card.id)}
              aria-label="Supprimer le bloc"
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container transition-opacity"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </header>
          <textarea
            rows={3}
            value={card.body || ''}
            onChange={(e) =>
              updateCard(card.id, (c) => ({ ...c, body: e.target.value }))
            }
            className="w-full resize-none bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface-variant focus:outline-none"
          />
        </div>
      );
    }

    // Sticky note card
    const bgClass = STICKY_BG[card.color || 'butter'];
    const tiltClass =
      card.rotation && card.rotation > 0
        ? 'rotate-1 hover:rotate-0'
        : '-rotate-1 hover:rotate-0';
    const isCompactRight = card.id === 'crq-card-4' || (card.checklist && card.column === 'right');

    return (
      <div
        key={card.id}
        onPointerDown={(e) => startDragCard(e, card)}
        onPointerMove={(e) => moveDragCard(e, card.id)}
        onPointerUp={endDragCard}
        style={styleTransform}
        className={`group ${
          isCompactRight ? 'w-full sm:w-72 self-end' : 'w-full'
        } p-5 rounded-md ${bgClass} text-light-on-surface border border-light-outline-variant shadow-md ${tiltClass} transition-transform duration-150 flex flex-col gap-2.5 ${
          tool === 'move' ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <header className="flex items-center justify-between gap-2">
          <input
            type="text"
            value={card.title}
            onChange={(e) =>
              updateCard(card.id, (c) => ({ ...c, title: e.target.value }))
            }
            className="flex-1 bg-transparent border-0 p-0 font-headline text-title-md text-light-on-surface focus:outline-none"
          />
          <div className="flex items-center gap-1 shrink-0">
            {card.pinned && (
              <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant">
                push_pin
              </span>
            )}
            {card.checklist && !card.pinned && (
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {card.checklist.length} tâches
              </span>
            )}
            <button
              type="button"
              onClick={() => handleDeleteCard(card.id)}
              aria-label="Supprimer le post-it"
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-6 h-6 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-black/10 transition-opacity"
            >
              <span className="material-symbols-outlined text-[15px]">close</span>
            </button>
          </div>
        </header>

        {card.bullets && (
          <ul className="flex flex-col gap-1.5 font-body text-body-md text-light-on-surface">
            {card.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span>•</span>
                <input
                  type="text"
                  value={b}
                  onChange={(e) =>
                    updateCard(card.id, (c) => ({
                      ...c,
                      bullets: (c.bullets || []).map((item, idx) =>
                        idx === i ? e.target.value : item
                      ),
                    }))
                  }
                  className="flex-1 bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface focus:outline-none"
                />
              </li>
            ))}
          </ul>
        )}

        {card.body !== undefined && (
          <textarea
            rows={3}
            value={card.body}
            onChange={(e) =>
              updateCard(card.id, (c) => ({ ...c, body: e.target.value }))
            }
            className="w-full resize-none bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface focus:outline-none"
          />
        )}

        {card.swatches && (
          <div className="flex items-center gap-2 pt-1">
            {card.swatches.map((hex) => (
              <span
                key={hex}
                className="w-6 h-6 rounded-full border border-light-outline-variant"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        )}

        {card.checklist && (
          <div className="flex flex-col gap-1.5 font-body text-body-md text-light-on-surface">
            {card.checklist.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => handleToggleCardChecklist(card.id, task.id)}
                className="flex items-center gap-2 text-left"
              >
                <span
                  className={`material-symbols-outlined text-[18px] text-light-primary ${
                    task.checked ? 'material-symbols-filled' : ''
                  }`}
                >
                  {task.checked ? 'check_box' : 'check_box_outline_blank'}
                </span>
                <span className={task.checked ? 'line-through opacity-70' : ''}>
                  {task.text}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-surface-container-low text-light-on-surface canvas-dots">
      {/* Contextual Canvas Top Bar */}
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant px-4 sm:px-6 py-3">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToShelf}
              aria-label="Retour à l'étagère"
              className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high active:scale-95 transition-all"
            >
              <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            </button>

            <div className="flex flex-col">
              <h1 className="font-headline text-title-lg text-light-on-surface">
                {notebook.title}
              </h1>
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {notebook.boardTitle}
              </span>
            </div>
          </div>

          {/* Mode Switcher */}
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
              className="inline-flex items-center min-h-[36px] px-4 py-1.5 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-lg transition-colors whitespace-nowrap"
            >
              Page
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className="min-h-[36px] px-4 py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface shadow-sm font-label text-label-lg whitespace-nowrap"
            >
              Tableau libre
            </button>
          </div>

          {/* Zoom & Share */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center min-h-[40px] px-2 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(75, z - 10))}
                aria-label="Dézoomer"
                className="w-6 h-6 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container"
              >
                -
              </button>
              <span className="px-1.5">{zoom}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(130, z + 10))}
                aria-label="Zoomer"
                className="w-6 h-6 inline-flex items-center justify-center rounded-full hover:bg-light-surface-container"
              >
                +
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenBackupModal}
              aria-label="Exporter la planche"
              className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">share</span>
            </button>
          </div>
        </div>
      </header>

      {/* Freeform Spatial Board */}
      <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 pb-28 overflow-x-hidden">
        <div
          className="relative max-w-4xl mx-auto transition-transform duration-150 origin-top"
          style={{ transform: `scale(${zoom / 100})` }}
        >
          {/* Optional Board Freehand Annotation Layer */}
          <svg
            ref={boardSvgRef}
            viewBox="0 0 1000 650"
            onPointerDown={handleBoardPointerDown}
            onPointerMove={handleBoardPointerMove}
            onPointerUp={handleBoardPointerUp}
            onPointerLeave={handleBoardPointerUp}
            className={`absolute inset-0 w-full h-full z-10 touch-none ${
              tool === 'pen' || tool === 'highlighter'
                ? 'pointer-events-auto cursor-crosshair'
                : tool === 'eraser'
                  ? 'pointer-events-auto cursor-pointer'
                  : 'pointer-events-none'
            }`}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {notebook.boardStrokes.map((s) => (
              <path
                key={s.id}
                d={s.d}
                stroke={s.color}
                strokeWidth={s.width}
                strokeOpacity={s.opacity ?? 1}
                onClick={() => {
                  if (tool !== 'eraser') return;
                  onUpdateNotebook({
                    ...notebook,
                    boardStrokes: notebook.boardStrokes.filter(
                      (st) => st.id !== s.id
                    ),
                  });
                }}
              />
            ))}
            {draftBoardPath && (
              <path
                d={draftBoardPath}
                stroke={tool === 'highlighter' ? '#FDEEA8' : '#98391D'}
                strokeWidth={tool === 'highlighter' ? 14 : 3}
                strokeOpacity={tool === 'highlighter' ? 0.72 : 1}
              />
            )}
          </svg>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Left Column: Sticky Notes */}
            <div className="md:col-span-5 flex flex-col gap-6 pt-2 sm:pt-4">
              {leftCards.map(renderCard)}
            </div>

            {/* Right Column: Sketch Card & Blush Note */}
            <div className="md:col-span-7 flex flex-col gap-6">
              {rightCards.map(renderCard)}
            </div>
          </div>
        </div>
      </main>

      {/* Floating Freeform Canvas Dock */}
      <div className="sticky bottom-6 z-20 flex justify-center px-4 sm:px-6 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-lg">
          <button
            type="button"
            onClick={handleAddSticky}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              sticky_note_2
            </span>
            <span className="font-label text-label-lg">Post-it</span>
          </button>

          <button
            type="button"
            onClick={() => setTool((t) => (t === 'pen' ? 'move' : 'pen'))}
            aria-label="Dessiner au stylet"
            title="Dessiner au stylet"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
              tool === 'pen'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">draw</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setTool((t) => (t === 'highlighter' ? 'move' : 'highlighter'))
            }
            aria-label="Surligneur"
            title="Surligneur"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
              tool === 'highlighter'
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
            onClick={() => setTool((t) => (t === 'eraser' ? 'move' : 'eraser'))}
            aria-label="Gomme"
            title="Gomme"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full transition-colors ${
              tool === 'eraser'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">ink_eraser</span>
          </button>

          <button
            type="button"
            onClick={handleAddTextCard}
            aria-label="Ajouter du texte"
            title="Ajouter du texte"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full text-light-on-surface hover:bg-light-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">title</span>
          </button>

          <div className="w-px h-6 bg-light-outline-variant mx-1" />

          <button
            type="button"
            onClick={handleResetView}
            aria-label="Recentrer le tableau"
            title="Recentrer le tableau"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">
              center_focus_strong
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
