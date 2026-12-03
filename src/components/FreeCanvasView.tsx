import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BoardCard,
  Notebook,
  NotebookMode,
  StickyColor,
  StrokePath,
  StrokePoint,
} from '../types';
import {
  buildSmoothPath,
  getNormalizedPointerCoords,
  isPointNearStroke,
} from '../utils/ink';
import { useMovablePanel } from '../hooks/useMovablePanel';

interface FreeCanvasViewProps {
  notebook: Notebook;
  onBackToShelf: () => void;
  onSwitchMode: (mode: NotebookMode) => void;
  onRenameNotebook: (title: string) => void;
  onUpdateNotebook: (updated: Notebook) => void;
  onOpenBackupModal: () => void;
}

type CanvasTool = 'move' | 'drag' | 'pen' | 'highlighter' | 'eraser';

const STICKY_BG: Record<StickyColor, string> = {
  butter: 'bg-sticky-butter',
  mint: 'bg-sticky-mint',
  blush: 'bg-sticky-blush',
};

const PEN_COLORS = [
  { hex: '#98391D', label: 'Terre cuite' },
  { hex: '#2F5D50', label: 'Vert sauge' },
  { hex: '#00616B', label: 'Bleu pétrole' },
  { hex: '#241916', label: 'Encre brune' },
];

const HIGHLIGHTER_COLORS = [
  { hex: '#FDEEA8', label: 'Jaune beurre' },
  { hex: '#D8EFE4', label: 'Vert menthe' },
  { hex: '#FADCD4', label: 'Rose pêche' },
];

export const FreeCanvasView: React.FC<FreeCanvasViewProps> = ({
  notebook,
  onBackToShelf,
  onSwitchMode,
  onRenameNotebook,
  onUpdateNotebook,
  onOpenBackupModal,
}) => {
  const [zoom, setZoom] = useState<number>(100);
  const [tool, setTool] = useState<CanvasTool>('move');
  const [penColor, setPenColor] = useState<string>('#98391D');
  const [highlighterColor, setHighlighterColor] = useState<string>('#FDEEA8');
  const [editingNbTitle, setEditingNbTitle] = useState(false);
  const [nbTitleDraft, setNbTitleDraft] = useState(notebook.title);
  const dockPanel = useMovablePanel('carnetier_pos_canvas_dock_v1');

  const [draftBoardPoints, setDraftBoardPoints] = useState<StrokePoint[]>([]);
  const [draftSketchPoints, setDraftSketchPoints] = useState<StrokePoint[]>([]);
  const [activeSketchCardId, setActiveSketchCardId] = useState<string | null>(null);
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [liveDragOffset, setLiveDragOffset] = useState<{
    cardId: string;
    dx: number;
    dy: number;
  } | null>(null);

  const [undoStack, setUndoStack] = useState<Notebook[]>([]);
  const [redoStack, setRedoStack] = useState<Notebook[]>([]);

  const dragOriginRef = useRef<{
    cardId: string;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
  } | null>(null);
  const boardSvgRef = useRef<SVGSVGElement | null>(null);
  const isDrawingBoardRef = useRef(false);
  const isErasingBoardRef = useRef(false);
  const isDrawingSketchRef = useRef(false);
  const isErasingSketchRef = useRef(false);
  const eraseSnapshotPushedRef = useRef(false);
  const lastNotebookIdRef = useRef<string>(notebook.id);

  useEffect(() => {
    setNbTitleDraft(notebook.title);
  }, [notebook.title]);

  useEffect(() => {
    if (lastNotebookIdRef.current !== notebook.id) {
      lastNotebookIdRef.current = notebook.id;
      setUndoStack([]);
      setRedoStack([]);
    }
  }, [notebook.id]);

  const commitNbRename = () => {
    const clean = nbTitleDraft.trim();
    if (clean && clean !== notebook.title) {
      onRenameNotebook(clean);
    } else {
      setNbTitleDraft(notebook.title);
    }
    setEditingNbTitle(false);
  };

  const commitNotebook = useCallback(
    (next: Notebook, recordUndo = true) => {
      if (recordUndo) {
        setUndoStack((prev) => [...prev.slice(-39), notebook]);
        setRedoStack([]);
      }
      onUpdateNotebook(next);
    },
    [notebook, onUpdateNotebook]
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, notebook]);
    onUpdateNotebook(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, notebook]);
    onUpdateNotebook(next);
  };

  const leftCards = notebook.boardCards.filter((c) => c.column === 'left');
  const rightCards = notebook.boardCards.filter((c) => c.column === 'right');

  const updateCard = (
    cardId: string,
    updater: (c: BoardCard) => BoardCard,
    recordUndo = true
  ) => {
    commitNotebook(
      {
        ...notebook,
        boardCards: notebook.boardCards.map((c) =>
          c.id === cardId ? updater(c) : c
        ),
      },
      recordUndo
    );
  };

  const handleToggleCardChecklist = (cardId: string, itemId: string) => {
    updateCard(cardId, (card) => ({
      ...card,
      checklist: (card.checklist || []).map((it) =>
        it.id === itemId ? { ...it, checked: !it.checked } : it
      ),
    }));
  };

  const handleCycleStickyColor = (cardId: string) => {
    const order: StickyColor[] = ['butter', 'mint', 'blush'];
    updateCard(cardId, (card) => {
      const idx = order.indexOf(card.color || 'butter');
      return { ...card, color: order[(idx + 1) % order.length] };
    });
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
    commitNotebook({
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
    commitNotebook({
      ...notebook,
      boardCards: [...notebook.boardCards, newCard],
    });
  };

  const handleDeleteCard = (cardId: string) => {
    commitNotebook({
      ...notebook,
      boardCards: notebook.boardCards.filter((c) => c.id !== cardId),
    });
  };

  const handleResetView = () => {
    setZoom(100);
    setTool('move');
    commitNotebook({
      ...notebook,
      boardCards: notebook.boardCards.map((c) => ({ ...c, x: 0, y: 0 })),
    });
  };

  // Commit drag helper using latest notebook via ref
  const notebookRef = useRef(notebook);
  notebookRef.current = notebook;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const commitDragResult = useCallback(() => {
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;
    setDraggingCardId(null);
    setLiveDragOffset(null);
    if (!origin || (origin.dx === 0 && origin.dy === 0)) return;
    const currentNb = notebookRef.current;
    commitNotebook(
      {
        ...currentNb,
        boardCards: currentNb.boardCards.map((c) =>
          c.id === origin.cardId
            ? { ...c, x: c.x + origin.dx, y: c.y + origin.dy }
            : c
        ),
      },
      true
    );
  }, [commitNotebook]);

  // Attach window-level move/up/cancel + non-passive touchmove while dragging so mobile browsers never steal the gesture for page scroll
  useEffect(() => {
    if (!draggingCardId) return;

    const handleWinPointerMove = (e: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin) return;
      e.preventDefault();
      const scale = zoomRef.current / 100;
      const dx = Math.round((e.clientX - origin.startX) / scale);
      const dy = Math.round((e.clientY - origin.startY) / scale);
      origin.dx = dx;
      origin.dy = dy;
      setLiveDragOffset({ cardId: origin.cardId, dx, dy });
    };

    const handleWinTouchMove = (e: TouchEvent) => {
      if (dragOriginRef.current) {
        e.preventDefault();
      }
    };

    const handleWinPointerUp = () => {
      commitDragResult();
    };

    window.addEventListener('pointermove', handleWinPointerMove, {
      passive: false,
    });
    window.addEventListener('touchmove', handleWinTouchMove, {
      passive: false,
    });
    window.addEventListener('pointerup', handleWinPointerUp);
    window.addEventListener('pointercancel', handleWinPointerUp);

    return () => {
      window.removeEventListener('pointermove', handleWinPointerMove);
      window.removeEventListener('touchmove', handleWinTouchMove);
      window.removeEventListener('pointerup', handleWinPointerUp);
      window.removeEventListener('pointercancel', handleWinPointerUp);
    };
  }, [draggingCardId, commitDragResult]);

  // Dragging cards smoothly (from dedicated drag handle or anywhere in 'drag' mode)
  const beginCardDrag = (
    e: React.PointerEvent,
    card: BoardCard
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (tool !== 'drag') {
      setTool('move');
    }
    setDraggingCardId(card.id);
    setLiveDragOffset({ cardId: card.id, dx: 0, dy: 0 });
    dragOriginRef.current = {
      cardId: card.id,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
    };
  };

  const startDragFromHandle = (e: React.PointerEvent, card: BoardCard) => {
    beginCardDrag(e, card);
  };

  const startDragCard = (e: React.PointerEvent, card: BoardCard) => {
    if (tool !== 'move' && tool !== 'drag') return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-drag-handle="true"]')) return;
    if (target.closest('button, a')) return;
    if (tool === 'move' && target.closest('input, textarea, svg, path')) return;
    beginCardDrag(e, card);
  };

  // Board-level stylus drawing & erasing (viewBox 0 0 1000 1000, preserveAspectRatio="none")
  const eraseBoardAtPoint = (pt: StrokePoint) => {
    const hit = notebook.boardStrokes.some((s) => isPointNearStroke(pt, s, 26));
    if (!hit) return;
    const recordUndo = !eraseSnapshotPushedRef.current;
    eraseSnapshotPushedRef.current = true;
    commitNotebook(
      {
        ...notebook,
        boardStrokes: notebook.boardStrokes.filter(
          (s) => !isPointNearStroke(pt, s, 26)
        ),
      },
      recordUndo
    );
  };

  const handleBoardPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === 'move' || tool === 'drag') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPointerCoords(
      e.clientX,
      e.clientY,
      e.currentTarget,
      1000,
      1000
    );

    if (tool === 'eraser') {
      isErasingBoardRef.current = true;
      eraseSnapshotPushedRef.current = false;
      eraseBoardAtPoint(pt);
      return;
    }

    isDrawingBoardRef.current = true;
    setDraftBoardPoints([pt]);
  };

  const handleBoardPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === 'eraser' && isErasingBoardRef.current) {
      e.preventDefault();
      const pt = getNormalizedPointerCoords(
        e.clientX,
        e.clientY,
        e.currentTarget,
        1000,
        1000
      );
      eraseBoardAtPoint(pt);
      return;
    }

    if (!isDrawingBoardRef.current) return;
    e.preventDefault();
    const pt = getNormalizedPointerCoords(
      e.clientX,
      e.clientY,
      e.currentTarget,
      1000,
      1000
    );
    setDraftBoardPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1.5) return prev;
      return [...prev, pt];
    });
  };

  const finishBoardStroke = () => {
    isErasingBoardRef.current = false;
    eraseSnapshotPushedRef.current = false;
    if (!isDrawingBoardRef.current) return;
    isDrawingBoardRef.current = false;
    if (draftBoardPoints.length === 0) return;

    const isHL = tool === 'highlighter';
    const stroke: StrokePath = {
      id: `bs-${Date.now()}`,
      d: buildSmoothPath(draftBoardPoints),
      points: draftBoardPoints,
      color: isHL ? highlighterColor : penColor,
      width: isHL ? 18 : 3,
      opacity: isHL ? 0.55 : 1,
      isHighlighter: isHL,
    };
    setDraftBoardPoints([]);
    commitNotebook({
      ...notebook,
      boardStrokes: [...notebook.boardStrokes, stroke],
    });
  };

  const renderCard = (card: BoardCard) => {
    const isDraggingThis = draggingCardId === card.id;
    const offsetX =
      liveDragOffset && liveDragOffset.cardId === card.id
        ? liveDragOffset.dx
        : 0;
    const offsetY =
      liveDragOffset && liveDragOffset.cardId === card.id
        ? liveDragOffset.dy
        : 0;
    const currentX = card.x + offsetX;
    const currentY = card.y + offsetY;
    const tiltDeg =
      card.kind === 'sticky'
        ? card.rotation && card.rotation > 0
          ? 1
          : -1
        : 0;
    const isMoveOrDrag = tool === 'move' || tool === 'drag';
    const isInk = !isMoveOrDrag;
    const styleTransform: React.CSSProperties = {
      transform: `translate3d(${currentX}px, ${currentY}px, 0)${
        tiltDeg ? ` rotate(${isDraggingThis ? 0 : tiltDeg}deg)` : ''
      }`,
      touchAction: tool === 'drag' ? 'none' : 'auto',
    };

    if (card.kind === 'sketch') {
      return (
        <article
          key={card.id}
          onPointerDown={(e) => startDragCard(e, card)}
          style={styleTransform}
          className={`relative p-5 sm:p-6 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4 ${
            isDraggingThis
              ? 'z-30 shadow-xl ring-2 ring-light-primary/40 cursor-grabbing'
              : 'shadow-md'
          } ${isMoveOrDrag && !isDraggingThis ? 'cursor-grab' : ''} ${
            tool === 'drag' ? 'touch-none select-none' : ''
          }`}
        >
          <header className="flex items-start justify-between gap-2">
            <button
              type="button"
              data-drag-handle="true"
              onPointerDown={(e) => startDragFromHandle(e, card)}
              style={{ touchAction: 'none' }}
              aria-label="Déplacer cette fiche"
              title="Glisser pour déplacer"
              className="touch-none shrink-0 w-10 h-10 -ml-1 -mt-1 rounded-md inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container cursor-grab active:cursor-grabbing select-none"
            >
              <span className="material-symbols-outlined text-[20px]">
                drag_indicator
              </span>
            </button>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={card.title}
                onChange={(e) =>
                  updateCard(
                    card.id,
                    (c) => ({ ...c, title: e.target.value }),
                    false
                  )
                }
                className="w-full bg-transparent border-0 p-0 font-headline text-title-lg text-light-on-surface focus:outline-none"
              />
              {card.subtitle !== undefined && (
                <input
                  type="text"
                  value={card.subtitle}
                  onChange={(e) =>
                    updateCard(
                      card.id,
                      (c) => ({ ...c, subtitle: e.target.value }),
                      false
                    )
                  }
                  className="w-full bg-transparent border-0 p-0 font-mono text-mono-sm text-light-on-surface-variant tabular-nums focus:outline-none"
                />
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-light-surface-container text-light-tertiary font-label text-label-sm">
                {card.badge || 'Croquis stylet'}
              </span>
              <button
                type="button"
                onClick={() => handleDeleteCard(card.id)}
                aria-label="Supprimer cette fiche croquis"
                title="Supprimer cette fiche"
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-light-surface-container transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          </header>

          <div
            className={`relative rounded-md bg-light-surface-container-low border p-4 flex items-center justify-center ${
              isInk ? 'border-light-primary z-20' : 'border-light-outline-variant'
            }`}
          >
            <svg
              viewBox="0 0 360 170"
              onPointerDown={(e) => {
                if (tool === 'move') return;
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                const pt = getNormalizedPointerCoords(
                  e.clientX,
                  e.clientY,
                  e.currentTarget,
                  360,
                  170
                );

                if (tool === 'eraser') {
                  isErasingSketchRef.current = true;
                  eraseSnapshotPushedRef.current = false;
                  setActiveSketchCardId(card.id);
                  const strokes = card.sketchStrokes || [];
                  if (strokes.some((s) => isPointNearStroke(pt, s, 14))) {
                    eraseSnapshotPushedRef.current = true;
                    updateCard(card.id, (c) => ({
                      ...c,
                      sketchStrokes: (c.sketchStrokes || []).filter(
                        (s) => !isPointNearStroke(pt, s, 14)
                      ),
                    }));
                  }
                  return;
                }

                isDrawingSketchRef.current = true;
                setActiveSketchCardId(card.id);
                setDraftSketchPoints([pt]);
              }}
              onPointerMove={(e) => {
                if (
                  tool === 'eraser' &&
                  isErasingSketchRef.current &&
                  activeSketchCardId === card.id
                ) {
                  e.preventDefault();
                  const pt = getNormalizedPointerCoords(
                    e.clientX,
                    e.clientY,
                    e.currentTarget,
                    360,
                    170
                  );
                  const strokes = card.sketchStrokes || [];
                  if (strokes.some((s) => isPointNearStroke(pt, s, 14))) {
                    const rec = !eraseSnapshotPushedRef.current;
                    eraseSnapshotPushedRef.current = true;
                    updateCard(
                      card.id,
                      (c) => ({
                        ...c,
                        sketchStrokes: (c.sketchStrokes || []).filter(
                          (s) => !isPointNearStroke(pt, s, 14)
                        ),
                      }),
                      rec
                    );
                  }
                  return;
                }

                if (
                  !isDrawingSketchRef.current ||
                  activeSketchCardId !== card.id
                )
                  return;
                e.preventDefault();
                const pt = getNormalizedPointerCoords(
                  e.clientX,
                  e.clientY,
                  e.currentTarget,
                  360,
                  170
                );
                setDraftSketchPoints((prev) => {
                  const last = prev[prev.length - 1];
                  if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1)
                    return prev;
                  return [...prev, pt];
                });
              }}
              onPointerUp={() => {
                isErasingSketchRef.current = false;
                eraseSnapshotPushedRef.current = false;
                if (
                  !isDrawingSketchRef.current ||
                  activeSketchCardId !== card.id
                )
                  return;
                isDrawingSketchRef.current = false;
                if (draftSketchPoints.length === 0) return;

                const isHL = tool === 'highlighter';
                const newStroke: StrokePath = {
                  id: `sk-${Date.now()}`,
                  d: buildSmoothPath(draftSketchPoints),
                  points: draftSketchPoints,
                  color: isHL ? highlighterColor : penColor,
                  width: isHL ? 14 : 2.5,
                  opacity: isHL ? 0.55 : 1,
                };
                setDraftSketchPoints([]);
                setActiveSketchCardId(null);
                updateCard(card.id, (c) => ({
                  ...c,
                  sketchStrokes: [...(c.sketchStrokes || []), newStroke],
                }));
              }}
              onPointerCancel={() => {
                isDrawingSketchRef.current = false;
                isErasingSketchRef.current = false;
                setDraftSketchPoints([]);
              }}
              style={{ touchAction: isInk ? 'none' : 'auto' }}
              className={`w-full h-44 text-light-on-surface select-none ${
                tool === 'pen' || tool === 'highlighter'
                  ? 'cursor-crosshair touch-none'
                  : tool === 'eraser'
                    ? 'cursor-cell touch-none'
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
                />
              ))}
              {activeSketchCardId === card.id && draftSketchPoints.length > 0 && (
                <path
                  d={buildSmoothPath(draftSketchPoints)}
                  stroke={tool === 'highlighter' ? highlighterColor : penColor}
                  strokeWidth={tool === 'highlighter' ? 14 : 2.5}
                  strokeOpacity={tool === 'highlighter' ? 0.55 : 1}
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
          style={styleTransform}
          className={`relative w-full p-5 rounded-lg bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant flex flex-col gap-2 ${
            isDraggingThis
              ? 'z-30 shadow-xl ring-2 ring-light-primary/40 cursor-grabbing'
              : 'shadow-md'
          } ${isMoveOrDrag && !isDraggingThis ? 'cursor-grab' : ''} ${
            tool === 'drag' ? 'touch-none select-none' : ''
          }`}
        >
          <header className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-drag-handle="true"
              onPointerDown={(e) => startDragFromHandle(e, card)}
              style={{ touchAction: 'none' }}
              aria-label="Déplacer le bloc"
              title="Glisser pour déplacer"
              className="touch-none shrink-0 w-10 h-10 -ml-1 rounded-md inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container cursor-grab active:cursor-grabbing select-none"
            >
              <span className="material-symbols-outlined text-[20px]">
                drag_indicator
              </span>
            </button>
            <input
              type="text"
              value={card.title}
              readOnly={tool === 'drag'}
              onChange={(e) =>
                updateCard(
                  card.id,
                  (c) => ({ ...c, title: e.target.value }),
                  false
                )
              }
              className={`flex-1 bg-transparent border-0 p-0 font-headline text-title-md text-light-on-surface focus:outline-none min-w-0 ${
                tool === 'drag' ? 'pointer-events-none' : ''
              }`}
            />
            <button
              type="button"
              onClick={() => handleDeleteCard(card.id)}
              aria-label="Supprimer le bloc"
              title="Supprimer le bloc"
              className="w-9 h-9 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-light-surface-container transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </header>
          <textarea
            rows={3}
            value={card.body || ''}
            readOnly={tool === 'drag'}
            onChange={(e) =>
              updateCard(
                card.id,
                (c) => ({ ...c, body: e.target.value }),
                false
              )
            }
            className={`w-full resize-none bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface-variant focus:outline-none ${
              tool === 'drag' ? 'pointer-events-none' : ''
            }`}
          />
        </div>
      );
    }

    // Sticky note card
    const bgClass = STICKY_BG[card.color || 'butter'];
    const isCompactRight =
      card.id === 'crq-card-4' || (card.checklist && card.column === 'right');

    return (
      <div
        key={card.id}
        onPointerDown={(e) => startDragCard(e, card)}
        style={styleTransform}
        className={`relative ${
          isCompactRight ? 'w-full sm:w-72 self-end' : 'w-full'
        } p-5 pt-2 rounded-md ${bgClass} text-light-on-surface border border-light-outline-variant flex flex-col gap-2.5 ${
          isDraggingThis
            ? 'z-30 shadow-xl ring-2 ring-light-primary/40 cursor-grabbing'
            : 'shadow-md'
        } ${isMoveOrDrag && !isDraggingThis ? 'cursor-grab' : ''} ${
          tool === 'drag' ? 'touch-none select-none' : ''
        }`}
      >
        {/* Dedicated tactile top drag grip bar for Post-its (>= 44px touch target) */}
        <div
          data-drag-handle="true"
          onPointerDown={(e) => startDragFromHandle(e, card)}
          style={{ touchAction: 'none' }}
          title="Glisser pour déplacer le post-it"
          aria-label="Glisser pour déplacer le post-it"
          className="touch-none min-h-[44px] -mx-3 px-3 rounded bg-black/[0.04] flex items-center justify-between text-light-on-surface-variant hover:bg-black/[0.08] cursor-grab active:cursor-grabbing select-none"
        >
          <span className="inline-flex items-center gap-1.5 font-label text-label-sm">
            <span className="material-symbols-outlined text-[19px]">
              drag_indicator
            </span>
            <span>Déplacer</span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {card.pinned && (
              <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant">
                push_pin
              </span>
            )}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => handleCycleStickyColor(card.id)}
              aria-label="Changer la couleur du post-it"
              title="Changer la couleur"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-black/10 transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">
                palette
              </span>
            </button>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => handleDeleteCard(card.id)}
              aria-label="Supprimer le post-it"
              title="Supprimer le post-it"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-black/10 transition-colors"
            >
              <span className="material-symbols-outlined text-[17px]">close</span>
            </button>
          </div>
        </div>

        <header className="flex items-center justify-between gap-2">
          <input
            type="text"
            value={card.title}
            onChange={(e) =>
              updateCard(
                card.id,
                (c) => ({ ...c, title: e.target.value }),
                false
              )
            }
            className="flex-1 bg-transparent border-0 p-0 font-headline text-title-md text-light-on-surface focus:outline-none min-w-0"
          />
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
                    updateCard(
                      card.id,
                      (c) => ({
                        ...c,
                        bullets: (c.bullets || []).map((item, idx) =>
                          idx === i ? e.target.value : item
                        ),
                      }),
                      false
                    )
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
              updateCard(
                card.id,
                (c) => ({ ...c, body: e.target.value }),
                false
              )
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

  const isBoardInkMode = tool === 'pen' || tool === 'highlighter' || tool === 'eraser';

  return (
    <div className="min-h-screen flex flex-col bg-light-surface-container-low text-light-on-surface canvas-dots">
      {/* Contextual Canvas Top Bar */}
      <header className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant px-4 sm:px-6 py-3">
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

            <div className="flex flex-col min-w-0">
              {editingNbTitle ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitNbRename();
                  }}
                >
                  <input
                    type="text"
                    autoFocus
                    value={nbTitleDraft}
                    onChange={(e) => setNbTitleDraft(e.target.value)}
                    onBlur={commitNbRename}
                    aria-label="Nouveau nom du carnet"
                    className="h-8 px-2.5 rounded bg-light-surface-container-lowest border border-light-primary font-headline text-title-md text-light-on-surface focus:outline-none w-44 sm:w-56"
                  />
                </form>
              ) : (
                <div className="flex items-center gap-1 min-w-0">
                  <h1
                    onClick={() => setEditingNbTitle(true)}
                    title="Cliquer pour renommer ce carnet"
                    className="font-headline text-title-lg text-light-on-surface truncate cursor-pointer hover:text-light-primary transition-colors"
                  >
                    {notebook.title}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setEditingNbTitle(true)}
                    aria-label="Renommer le carnet"
                    title="Renommer le carnet"
                    className="inline-flex items-center justify-center w-6 h-6 rounded-full text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[15px]">edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={onBackToShelf}
                    aria-label="Fermer le carnet"
                    title="Fermer le carnet"
                    className="inline-flex items-center justify-center w-6 h-6 rounded-full text-light-on-surface-variant hover:text-light-error hover:bg-light-surface-container transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                </div>
              )}
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {notebook.boardTitle}
              </span>
            </div>
          </div>

          {/* Mode Switcher */}
          <div
            className="inline-flex items-center p-1 rounded-full bg-light-surface-container-high border border-light-outline-variant overflow-x-auto max-w-full"
            role="tablist"
            aria-label="Mode du carnet"
          >
            <button
              type="button"
              role="tab"
              aria-selected="false"
              onClick={() => onSwitchMode('page')}
              className="inline-flex items-center min-h-[36px] px-3.5 sm:px-4 py-1.5 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-lg transition-colors whitespace-nowrap"
            >
              Page
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="false"
              onClick={() => onSwitchMode('document')}
              className="inline-flex items-center gap-1 min-h-[36px] px-3.5 sm:px-4 py-1.5 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-lg transition-colors whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                article
              </span>
              <span>Courrier</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className="min-h-[36px] px-3.5 sm:px-4 py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface shadow-sm font-label text-label-lg whitespace-nowrap"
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

      {/* Active Drag Mode Strip */}
      {tool === 'drag' && (
        <div className="bg-light-surface-container border-b border-light-outline-variant px-4 sm:px-6 py-2">
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-sm text-light-primary">
              Mode Déplacement — touchez et glissez n&apos;importe quel post-it ou bloc
            </span>
            <button
              type="button"
              onClick={() => setTool('move')}
              className="px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
            >
              Revenir à l&apos;écriture
            </button>
          </div>
        </div>
      )}

      {/* Active Ink Contextual Strip */}
      {isBoardInkMode && (
        <div className="bg-light-surface-container border-b border-light-outline-variant px-4 sm:px-6 py-2">
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-label text-label-sm text-light-primary">
                {tool === 'pen'
                  ? 'Mode Stylo — dessinez librement sur le tableau'
                  : tool === 'highlighter'
                    ? 'Mode Surligneur — tracez sur le tableau'
                    : 'Mode Gomme — glissez sur un trait pour effacer'}
              </span>
              {tool === 'pen' &&
                PEN_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setPenColor(c.hex)}
                    aria-label={c.label}
                    className={`w-6 h-6 rounded-full border border-light-outline-variant ${
                      penColor === c.hex
                        ? 'ring-2 ring-light-primary ring-offset-1'
                        : ''
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              {tool === 'highlighter' &&
                HIGHLIGHTER_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setHighlighterColor(c.hex)}
                    aria-label={c.label}
                    className={`w-6 h-6 rounded-full border border-light-outline-variant ${
                      highlighterColor === c.hex
                        ? 'ring-2 ring-light-primary ring-offset-1'
                        : ''
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
            </div>

            <div className="flex items-center gap-2">
              {notebook.boardStrokes.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    commitNotebook({ ...notebook, boardStrokes: [] })
                  }
                  className="px-3 py-1.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-error font-label text-label-sm"
                >
                  Effacer les traits
                </button>
              )}
              <button
                type="button"
                onClick={() => setTool('move')}
                className="px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
              >
                Revenir aux fiches
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Freeform Spatial Board */}
      <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 pb-32 overflow-x-hidden">
        <div
          className="relative max-w-4xl mx-auto min-h-[680px] transition-transform duration-150 origin-top"
          style={{ transform: `scale(${zoom / 100})` }}
        >
          {/* Board Freehand Annotation Layer */}
          <svg
            ref={boardSvgRef}
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            onPointerDown={handleBoardPointerDown}
            onPointerMove={handleBoardPointerMove}
            onPointerUp={finishBoardStroke}
            onPointerCancel={finishBoardStroke}
            onPointerLeave={finishBoardStroke}
            style={{ touchAction: isBoardInkMode ? 'none' : 'auto' }}
            className={`absolute inset-0 w-full h-full z-20 select-none ${
              tool === 'pen' || tool === 'highlighter'
                ? 'pointer-events-auto cursor-crosshair touch-none'
                : tool === 'eraser'
                  ? 'pointer-events-auto cursor-cell touch-none'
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
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {draftBoardPoints.length > 0 && (
              <path
                d={buildSmoothPath(draftBoardPoints)}
                stroke={tool === 'highlighter' ? highlighterColor : penColor}
                strokeWidth={tool === 'highlighter' ? 18 : 3}
                strokeOpacity={tool === 'highlighter' ? 0.55 : 1}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {notebook.boardCards.length === 0 ? (
            <div className="rounded-xl bg-light-surface-container-lowest/80 border border-dashed border-light-outline-variant p-10 flex flex-col items-center text-center gap-3">
              <p className="font-body text-body-lg text-light-on-surface-variant">
                Ce tableau libre est vide. Ajoutez un post-it ou un bloc de note ci-dessous.
              </p>
              <button
                type="button"
                onClick={handleAddSticky}
                className="min-h-[40px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg"
              >
                + Post-it
              </button>
            </div>
          ) : (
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
          )}
        </div>
      </main>

      {/* Floating Freeform Canvas Dock (Movable) */}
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
            ? 'pointer-events-auto'
            : 'sticky bottom-6 z-30 flex justify-center px-3 sm:px-6 pointer-events-none'
        }`}
      >
        <div
          className={`pointer-events-auto inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-2 rounded-full bg-light-surface-container-lowest border overflow-x-auto max-w-full ${
            dockPanel.position
              ? 'border-light-primary/60 shadow-2xl'
              : 'border-light-outline-variant shadow-lg'
          }`}
        >
          <button
            type="button"
            onPointerDown={dockPanel.handleGripPointerDown}
            style={{ touchAction: 'none' }}
            aria-label="Déplacer la barre d'outils"
            title="Glisser pour déplacer cette barre d'outils"
            className="touch-none inline-flex items-center justify-center w-8 h-10 rounded-full text-light-on-surface-variant hover:bg-light-surface-container cursor-grab active:cursor-grabbing shrink-0 select-none"
          >
            <span className="material-symbols-outlined text-[18px]">
              drag_indicator
            </span>
          </button>

          {dockPanel.position && (
            <button
              type="button"
              onClick={dockPanel.resetPosition}
              aria-label="Réancrer la barre en bas"
              title="Réancrer en bas de l'écran"
              className="inline-flex items-center justify-center w-8 h-10 rounded-full text-light-primary hover:bg-light-surface-container shrink-0"
            >
              <span className="material-symbols-outlined text-[17px]">anchor</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleAddSticky}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 sm:px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              sticky_note_2
            </span>
            <span className="font-label text-label-lg">Post-it</span>
          </button>

          <button
            type="button"
            onClick={() => setTool((t) => (t === 'drag' ? 'move' : 'drag'))}
            aria-label="Mode déplacement libre des fiches"
            title={
              tool === 'drag'
                ? 'Revenir à l’édition du texte'
                : 'Déplacer librement les post-its au doigt'
            }
            className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full transition-colors shrink-0 ${
              tool === 'drag'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">open_with</span>
          </button>

          <button
            type="button"
            onClick={() => setTool((t) => (t === 'pen' ? 'move' : 'pen'))}
            aria-label="Dessiner au stylet"
            title="Dessiner au stylet"
            className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full transition-colors shrink-0 ${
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
            className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full transition-colors shrink-0 ${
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
            className={`inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full transition-colors shrink-0 ${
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
            className="inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full text-light-on-surface hover:bg-light-surface-container transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">title</span>
          </button>

          <div className="w-px h-6 bg-light-outline-variant mx-0.5 sm:mx-1 shrink-0" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Annuler"
            title="Annuler"
            className="inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full text-light-on-surface-variant hover:bg-light-surface-container disabled:opacity-35 transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">undo</span>
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Rétablir"
            title="Rétablir"
            className="inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full text-light-on-surface-variant hover:bg-light-surface-container disabled:opacity-35 transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">redo</span>
          </button>

          <button
            type="button"
            onClick={handleResetView}
            aria-label="Recentrer le tableau"
            title="Recentrer le tableau"
            className="inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors shrink-0"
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
