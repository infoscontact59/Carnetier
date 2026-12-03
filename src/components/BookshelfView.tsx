import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BINDING_COLOR_STYLES,
  DEFAULT_CATEGORIES,
  Notebook,
  NotebookMode,
  ShelfCategory,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface BookshelfViewProps {
  notebooks: Notebook[];
  categories: string[];
  selectedNotebookId: string;
  activeFilter: 'all' | ShelfCategory;
  searchQuery: string;
  onSelectFilter: (filter: 'all' | ShelfCategory) => void;
  onAddCategory: (name: string) => void;
  onDeleteCategory: (name: string) => void;
  onSearchChange: (q: string) => void;
  onSelectNotebook: (id: string) => void;
  onSelectPageInNotebook: (notebookId: string, pageId: string) => void;
  onToggleChecklistItem: (notebookId: string, pageId: string, itemId: string) => void;
  onOpenNotebook: (notebookId: string, mode?: NotebookMode, pageId?: string) => void;
  onOpenNewModal: () => void;
  onOpenBackupModal: () => void;
  onAddPage: (notebookId: string) => void;
  onRenameNotebook: (notebookId: string, title: string) => void;
  onReorderNotebooks: (sourceId: string, targetId: string) => void;
  onDeleteNotebook: (notebookId: string) => void;
  onDeletePage: (notebookId: string, pageId: string) => void;
}

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  notebooks,
  categories,
  selectedNotebookId,
  activeFilter,
  searchQuery,
  onSelectFilter,
  onAddCategory,
  onDeleteCategory,
  onSearchChange,
  onSelectNotebook,
  onSelectPageInNotebook,
  onToggleChecklistItem,
  onOpenNotebook,
  onOpenNewModal,
  onOpenBackupModal,
  onAddPage,
  onRenameNotebook,
  onReorderNotebooks,
  onDeleteNotebook,
  onDeletePage,
}) => {
  const [confirmDeleteNotebookId, setConfirmDeleteNotebookId] = useState<string | null>(null);
  const [editingNotebookId, setEditingNotebookId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [addingShelf, setAddingShelf] = useState(false);
  const [newShelfName, setNewShelfName] = useState('');
  const [miniShelfMode, setMiniShelfMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('carnetier_mini_shelf_v1') === 'true';
    } catch {
      return false;
    }
  });
  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Drag-and-drop shelf reordering state
  const [isTrackingDrag, setIsTrackingDrag] = useState(false);
  const [draggingNbId, setDraggingNbId] = useState<string | null>(null);
  const [dragTranslateX, setDragTranslateX] = useState<number>(0);
  const [dropTargetNbId, setDropTargetNbId] = useState<string | null>(null);
  const [draggedWidth, setDraggedWidth] = useState<number>(64);

  const spineRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const suppressNextClickRef = useRef(false);
  const onReorderRef = useRef(onReorderNotebooks);
  onReorderRef.current = onReorderNotebooks;

  const pointerDragRef = useRef<{
    nbId: string;
    startX: number;
    startY: number;
    isDragging: boolean;
    currentTargetId: string;
    rects: Array<{ id: string; centerX: number; width: number }>;
  } | null>(null);

  const startRenamingNotebook = (nb: Notebook) => {
    setEditingNotebookId(nb.id);
    setRenameDraft(nb.title);
  };

  const commitNotebookRename = (nb: Notebook) => {
    const clean = renameDraft.trim();
    if (clean && clean !== nb.title) {
      onRenameNotebook(nb.id, clean);
    }
    setEditingNotebookId(null);
  };

  const toggleMiniShelfMode = () => {
    setMiniShelfMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('carnetier_mini_shelf_v1', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const filteredNotebooks = useMemo(() => {
    return notebooks.filter((nb) => {
      const matchesCategory = activeFilter === 'all' || nb.category === activeFilter;
      if (!matchesCategory) return false;
      if (!normalizedQuery) return true;
      const inTitle = nb.title.toLowerCase().includes(normalizedQuery);
      const inPages = nb.pages.some(
        (p) =>
          p.title.toLowerCase().includes(normalizedQuery) ||
          p.body.toLowerCase().includes(normalizedQuery) ||
          p.tags.some((t) => t.toLowerCase().includes(normalizedQuery))
      );
      const inBoard = nb.boardCards.some(
        (c) =>
          c.title.toLowerCase().includes(normalizedQuery) ||
          (c.body && c.body.toLowerCase().includes(normalizedQuery))
      );
      return inTitle || inPages || inBoard;
    });
  }, [notebooks, activeFilter, normalizedQuery]);

  const activeNotebook = useMemo(() => {
    return (
      filteredNotebooks.find((n) => n.id === selectedNotebookId) ||
      filteredNotebooks[0] ||
      null
    );
  }, [filteredNotebooks, selectedNotebookId]);

  const activePage = useMemo(() => {
    if (!activeNotebook) return null;
    return (
      activeNotebook.pages.find((p) => p.id === activeNotebook.activePageId) ||
      activeNotebook.pages[0] ||
      null
    );
  }, [activeNotebook]);

  const visiblePages = useMemo(() => {
    if (!activeNotebook) return [];
    const list = normalizedQuery
      ? activeNotebook.pages.filter(
          (p) =>
            p.title.toLowerCase().includes(normalizedQuery) ||
            p.body.toLowerCase().includes(normalizedQuery) ||
            p.tags.some((t) => t.toLowerCase().includes(normalizedQuery)) ||
            activeNotebook.title.toLowerCase().includes(normalizedQuery)
        )
      : activeNotebook.pages;
    return list.slice(0, 6);
  }, [activeNotebook, normalizedQuery]);

  const getSpineDimensions = (nb: Notebook) => {
    const heightMap = {
      sm: 'h-48 sm:h-56',
      md: 'h-52 sm:h-60',
      lg: 'h-56 sm:h-64',
    };
    const widthMap = {
      sm: 'w-11 sm:w-16',
      md: 'w-12 sm:w-20',
      lg: 'w-14 sm:w-24',
    };
    return `${heightMap[nb.spineHeight]} ${widthMap[nb.spineWidth]}`;
  };

  const handleCreateShelf = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newShelfName.trim();
    if (!clean) return;
    onAddCategory(clean);
    onSelectFilter(clean);
    setNewShelfName('');
    setAddingShelf(false);
  };

  const notebookPendingDelete = confirmDeleteNotebookId
    ? notebooks.find((n) => n.id === confirmDeleteNotebookId) || null
    : null;

  useEffect(() => {
    if (!isTrackingDrag) return;

    const handleWinPointerMove = (e: PointerEvent) => {
      const st = pointerDragRef.current;
      if (!st) return;

      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;

      if (!st.isDragging) {
        if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
          pointerDragRef.current = null;
          setIsTrackingDrag(false);
          return;
        }

        if (Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy) * 0.75) {
          const snapshot = filteredNotebooks
            .map((n) => {
              const el = spineRefs.current[n.id];
              if (!el) return null;
              const r = el.getBoundingClientRect();
              return { id: n.id, centerX: r.left + r.width / 2, width: r.width };
            })
            .filter(
              (item): item is { id: string; centerX: number; width: number } =>
                item !== null
            );

          if (snapshot.length < 2) {
            pointerDragRef.current = null;
            setIsTrackingDrag(false);
            return;
          }

          st.rects = snapshot;
          st.isDragging = true;
          const ownRect = snapshot.find((r) => r.id === st.nbId);
          setDraggedWidth(ownRect?.width || 64);
          setDraggingNbId(st.nbId);
          setDropTargetNbId(st.nbId);
        } else {
          return;
        }
      }

      e.preventDefault();
      setDragTranslateX(dx);

      const ownRect = st.rects.find((r) => r.id === st.nbId);
      if (!ownRect || st.rects.length === 0) return;

      const movedCenterX = ownRect.centerX + dx;
      let closest = st.rects[0];
      let minDist = Math.abs(movedCenterX - closest.centerX);

      for (let i = 1; i < st.rects.length; i++) {
        const candidate = st.rects[i];
        const dist = Math.abs(movedCenterX - candidate.centerX);
        if (dist < minDist) {
          minDist = dist;
          closest = candidate;
        }
      }

      if (closest.id !== st.currentTargetId) {
        st.currentTargetId = closest.id;
        setDropTargetNbId(closest.id);
      }
    };

    const handleWinTouchMove = (e: TouchEvent) => {
      if (pointerDragRef.current?.isDragging) {
        e.preventDefault();
      }
    };

    const finishDrag = () => {
      const st = pointerDragRef.current;
      pointerDragRef.current = null;
      setIsTrackingDrag(false);
      setDraggingNbId(null);
      setDragTranslateX(0);
      setDropTargetNbId(null);

      if (st?.isDragging) {
        suppressNextClickRef.current = true;
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 120);
        if (st.currentTargetId && st.currentTargetId !== st.nbId) {
          onReorderRef.current(st.nbId, st.currentTargetId);
        }
      }
    };

    window.addEventListener('pointermove', handleWinPointerMove, { passive: false });
    window.addEventListener('touchmove', handleWinTouchMove, { passive: false });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);

    return () => {
      window.removeEventListener('pointermove', handleWinPointerMove);
      window.removeEventListener('touchmove', handleWinTouchMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [isTrackingDrag, filteredNotebooks]);

  const handleSpinePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    nb: Notebook
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerDragRef.current = {
      nbId: nb.id,
      startX: e.clientX,
      startY: e.clientY,
      isDragging: false,
      currentTargetId: nb.id,
      rects: [],
    };
    setIsTrackingDrag(true);
  };

  const renderRealisticSpine = (
    nb: Notebook,
    idx: number,
    _total: number,
    compact: boolean
  ) => {
    const style = BINDING_COLOR_STYLES[nb.bindingColor];
    const isSelected = activeNotebook?.id === nb.id;
    const isCanvasBook = nb.defaultMode === 'canvas';
    const hasPaperPlate =
      nb.bindingColor === 'sage' ||
      nb.bindingColor === 'slate' ||
      nb.bindingColor === 'ochre';

    const isDraggingThis = draggingNbId === nb.id;
    const dragIdx = draggingNbId
      ? filteredNotebooks.findIndex((n) => n.id === draggingNbId)
      : -1;
    const hoverIdx = dropTargetNbId
      ? filteredNotebooks.findIndex((n) => n.id === dropTargetNbId)
      : -1;

    let siblingShiftX = 0;
    if (dragIdx !== -1 && hoverIdx !== -1 && !isDraggingThis) {
      const gapStep = draggedWidth + 3;
      if (dragIdx < hoverIdx && idx > dragIdx && idx <= hoverIdx) {
        siblingShiftX = -gapStep;
      } else if (dragIdx > hoverIdx && idx >= hoverIdx && idx < dragIdx) {
        siblingShiftX = gapStep;
      }
    }

    const dragTransformStyle: React.CSSProperties = {
      touchAction: 'pan-y',
      ...(isDraggingThis
        ? {
            transform: `translate3d(${dragTranslateX}px, -8px, 0) scale(1.04)`,
            zIndex: 30,
          }
        : siblingShiftX !== 0
          ? {
              transform: `translate3d(${siblingShiftX}px, 0, 0)`,
            }
          : {}),
    };

    const sizeClass = compact
      ? `${
          nb.spineHeight === 'sm'
            ? 'h-24 sm:h-28'
            : nb.spineHeight === 'md'
              ? 'h-26 sm:h-30'
              : 'h-28 sm:h-32'
        } ${
          nb.spineWidth === 'sm'
            ? 'w-10 sm:w-12'
            : nb.spineWidth === 'md'
              ? 'w-11 sm:w-14'
              : 'w-12 sm:w-16'
        }`
      : getSpineDimensions(nb);

    return (
      <button
        key={nb.id}
        ref={(el) => {
          spineRefs.current[nb.id] = el;
        }}
        type="button"
        aria-current={isSelected ? 'true' : undefined}
        style={dragTransformStyle}
        onPointerDown={(e) => handleSpinePointerDown(e, nb)}
        onClick={() => {
          if (suppressNextClickRef.current) return;
          if (compact || isSelected) {
            onOpenNotebook(nb.id, nb.defaultMode);
          } else {
            onSelectNotebook(nb.id);
          }
        }}
        onDoubleClick={() => {
          if (suppressNextClickRef.current) return;
          onOpenNotebook(nb.id, nb.defaultMode);
        }}
        title={
          compact
            ? `${nb.title} — toucher pour ouvrir, glisser pour classer`
            : `${nb.title} — cliquer pour sélectionner, glisser pour classer`
        }
        className={`group relative flex flex-col items-center ${sizeClass} pt-1.5 sm:pt-2 rounded-t-[6px] rounded-b-[2px] ${
          style.bgClass
        } ${style.textClass} ${
          style.hasBorder
            ? 'border border-light-outline-variant'
            : 'border-l border-white/20 border-r border-black/25'
        } book-shadow select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary ${
          isDraggingThis
            ? 'cursor-grabbing shadow-2xl ring-2 ring-light-primary transition-none'
            : 'cursor-grab transition-transform duration-150 ease-out'
        } ${
          isSelected && !compact && !isDraggingThis
            ? '-translate-y-2 sm:-translate-y-2.5 ring-2 ring-light-primary ring-offset-1 sm:ring-offset-2 ring-offset-light-surface-container-low'
            : !isDraggingThis
              ? 'hover:-translate-y-1.5'
              : ''
        }`}
      >
        {/* Top paper edges block peeking above cover lip */}
        <span
          aria-hidden="true"
          className="book-pages-top w-[82%] h-1.5 sm:h-2 -mt-2.5 sm:-mt-3 mb-1 rounded-t-[2px] border-x border-t border-black/15 shrink-0"
        />

        {/* Cylindrical 3D bookbinding overlay & vertical hinge creases */}
        <span
          aria-hidden="true"
          className="book-spine-3d pointer-events-none absolute inset-0 rounded-t-[6px] rounded-b-[2px]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1 sm:left-1.5 w-px bg-black/15"
        />

        {/* Elastic sketchbook strap for free-canvas notebooks */}
        {isCanvasBook && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-1.5 sm:right-2 w-[3px] bg-black/25 shadow-xs"
          />
        )}

        {/* Sculpted V-notch silk bookmark ribbon */}
        {nb.hasBookmark && (
          <svg
            aria-hidden="true"
            viewBox="0 0 14 26"
            className="absolute -top-1 right-1.5 sm:right-2.5 w-3 sm:w-3.5 h-5 sm:h-6 drop-shadow-sm z-10"
          >
            <polygon
              points="0,0 14,0 14,26 7,20 0,26"
              fill={nb.bindingColor === 'ochre' ? '#98391D' : '#FDEEA8'}
              stroke="rgba(36,25,22,0.22)"
              strokeWidth="0.8"
            />
          </svg>
        )}

        {/* Top raised spine band (nerf de reliure) */}
        <span
          aria-hidden="true"
          className="relative z-10 w-full h-[3px] sm:h-1 border-y border-black/20 bg-white/15 shrink-0"
        />

        {/* Spine Title (with classic framed bookplate on selected bindings) */}
        <div className="relative z-10 flex-1 w-full flex items-center justify-center py-1.5 px-1 overflow-hidden">
          {hasPaperPlate && !compact ? (
            <span className="inline-flex items-center justify-center px-1 py-2 rounded-[3px] bg-light-surface/95 text-light-on-surface border border-shelf-oak-edge/60 shadow-inner max-h-[145px] sm:max-h-[172px]">
              <span className="spine-text font-headline text-label-sm sm:text-label-lg whitespace-nowrap max-h-[126px] sm:max-h-[152px] truncate">
                {nb.title}
              </span>
            </span>
          ) : (
            <span
              className={`spine-text font-headline ${
                compact ? 'text-[11px]' : 'text-label-sm sm:text-label-lg'
              } whitespace-nowrap ${
                compact ? 'max-h-[72px] sm:max-h-[84px]' : 'max-h-[138px] sm:max-h-[164px]'
              } truncate ${style.textClass}`}
            >
              {nb.title}
            </span>
          )}
        </div>

        {/* Bottom page count / mode badge & lower raised band */}
        <div className="relative z-10 w-full flex flex-col items-center gap-1 pb-1.5 sm:pb-2 shrink-0">
          {!compact &&
            (isCanvasBook ? (
              <span
                className={`material-symbols-outlined text-[14px] sm:text-[16px] ${style.textClass}`}
              >
                {nb.id === 'nb-renovation' ? 'dashboard' : 'draw'}
              </span>
            ) : (
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  nb.bindingColor === 'cream'
                    ? 'text-light-on-surface-variant'
                    : style.textClass
                }`}
              >
                {nb.pages.length}
              </span>
            ))}
          <span
            aria-hidden="true"
            className="w-full h-[3px] sm:h-1 border-y border-black/20 bg-white/15"
          />
        </div>
      </button>
    );
  };

  if (miniShelfMode) {
    return (
      <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
        {/* Compact Mini-Shelf Docked at Very Top */}
        <section
          aria-label="Mode mini-étagère"
          className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant shadow-sm"
        >
          <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-2.5 pb-3 flex flex-col gap-2">
            {/* Compact Top Utility Strip */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 overflow-x-auto">
                <div className="w-7 h-7 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined material-symbols-filled text-[16px]">
                    menu_book
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectFilter('all')}
                  className={`shrink-0 px-2.5 py-1 rounded-full font-label text-label-sm whitespace-nowrap transition-colors ${
                    activeFilter === 'all'
                      ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                      : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant'
                  }`}
                >
                  Tout
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onSelectFilter(cat)}
                    className={`shrink-0 px-2.5 py-1 rounded-full font-label text-label-sm whitespace-nowrap transition-colors ${
                      activeFilter === cat
                        ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onOpenNewModal}
                  aria-label="Nouveau carnet"
                  title="Nouveau carnet"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-primary text-light-on-primary"
                >
                  <span className="material-symbols-outlined text-[18px]">add</span>
                </button>
                <button
                  type="button"
                  onClick={toggleMiniShelfMode}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    expand_more
                  </span>
                  <span>Vue complète</span>
                </button>
              </div>
            </div>

            {/* Miniature Wooden Shelf Row (useful width, tightly packed) */}
            <div className="w-fit max-w-full">
              <div className="relative pt-3 px-2 sm:px-3 bg-light-surface-container-low rounded-t-lg border-x border-t border-light-outline-variant overflow-x-auto">
                <div className="flex items-end gap-[2px] sm:gap-[3px] pb-0.5 min-w-max">
                  {filteredNotebooks.map((nb, idx) =>
                    renderRealisticSpine(nb, idx, filteredNotebooks.length, true)
                  )}
                  <button
                    type="button"
                    onClick={onOpenNewModal}
                    aria-label="Poser un nouveau carnet"
                    className="ml-1.5 flex flex-col items-center justify-center w-9 h-24 sm:h-28 rounded-t-[6px] border-2 border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                  </button>
                </div>
              </div>
              <div className="relative -mt-1.5">
                <div className="h-2.5 oak-plank-top rounded-t-sm" />
                <div className="h-2 oak-plank-edge rounded-b-md shelf-shadow" />
              </div>
            </div>
          </div>
        </section>

        {/* Quiet Breathing Area Explaining 1-Tap Return */}
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-10 text-center gap-3 text-light-on-surface-variant">
          <span className="material-symbols-outlined text-[32px] text-light-outline">
            vertical_align_top
          </span>
          <p className="font-body text-body-md max-w-sm">
            <strong>Mode mini-étagère actif :</strong> touchez directement un carnet
            ci-dessus pour l&apos;ouvrir, ou cliquez sur{' '}
            <strong>« Vue complète »</strong> pour retrouver vos aperçus détaillés.
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      {/* Top Header */}
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant px-4 sm:px-page-margin py-3 sm:py-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 sm:gap-3.5">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shadow-sm shrink-0">
                <span className="material-symbols-outlined material-symbols-filled text-[20px] sm:text-[22px]">
                  menu_book
                </span>
              </div>
              <div>
                <h1 className="font-headline text-headline-md text-light-on-surface leading-tight">
                  Carnetier
                </h1>
                <button
                  type="button"
                  onClick={onOpenBackupModal}
                  className="font-mono text-mono-sm text-light-on-surface-variant hover:text-light-primary flex items-center gap-1.5 tabular-nums transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px] sm:text-[15px] text-light-tertiary">
                    offline_pin
                  </span>
                  <span className="sm:hidden">Hors ligne</span>
                  <span className="hidden sm:inline">
                    {notebooks.length} {notebooks.length > 1 ? 'carnets' : 'carnet'} · Hors ligne sur cet ordinateur
                  </span>
                </button>
              </div>
            </div>

            {/* Mobile primary CTA */}
            <button
              type="button"
              onClick={onOpenNewModal}
              className="sm:hidden inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary shadow-sm hover:bg-light-primary-container active:scale-[0.98] transition-all shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add
              </span>
              <span className="font-label text-label-lg whitespace-nowrap">Nouveau</span>
            </button>
          </div>

          <div className="flex items-center gap-3 flex-1 justify-end sm:max-w-xl">
            <form
              role="search"
              onSubmit={(e) => e.preventDefault()}
              className="flex items-center flex-1 sm:max-w-sm min-h-[44px] pl-4 pr-2 rounded-full bg-light-surface-container-lowest border border-light-outline-variant focus-within:border-light-primary transition-colors"
            >
              <input
                id="search-input-pc"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                aria-label="Rechercher un carnet ou une note"
                placeholder="Rechercher un carnet, une note..."
                className="flex-1 bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-0"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Effacer la recherche"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              ) : (
                <button
                  type="submit"
                  aria-label="Lancer la recherche"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[20px]">search</span>
                </button>
              )}
            </form>

            {/* Desktop primary CTA */}
            <button
              type="button"
              onClick={onOpenNewModal}
              className="hidden sm:inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary shadow-sm hover:bg-light-primary-container active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-all shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                add
              </span>
              <span className="font-label text-label-lg whitespace-nowrap">Nouveau carnet</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 px-4 sm:px-page-margin py-5 sm:py-6">
        <div className="max-w-6xl mx-auto flex flex-col gap-6 sm:gap-7">
          {/* Filter Row (Dynamic Shelves + Add Shelf) */}
          <nav
            aria-label="Filtrer les étagères"
            className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4"
          >
            <div className="flex items-center gap-2 sm:gap-2.5 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap min-w-0 max-w-full">
              <button
                type="button"
                aria-pressed={activeFilter === 'all'}
                onClick={() => onSelectFilter('all')}
                className={`inline-flex items-center shrink-0 min-h-[36px] sm:min-h-[40px] px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full transition-colors whitespace-nowrap ${
                  activeFilter === 'all'
                    ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                    : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-high'
                }`}
              >
                <span className="font-label text-label-sm sm:text-label-lg sm:hidden">
                  Tout
                </span>
                <span className="font-label text-label-lg hidden sm:inline">
                  Toutes les étagères
                </span>
              </button>

              {categories.map((cat) => {
                const isSelected = activeFilter === cat;
                const isCustom = !DEFAULT_CATEGORIES.includes(cat);
                return (
                  <div
                    key={cat}
                    className={`inline-flex items-center shrink-0 min-h-[36px] sm:min-h-[40px] rounded-full transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-high'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onSelectFilter(cat)}
                      className={`px-3.5 sm:px-4 py-1.5 sm:py-2 font-label text-label-sm sm:text-label-lg ${
                        isCustom && categories.length > 1 ? 'pr-1.5' : ''
                      }`}
                    >
                      {cat}
                    </button>
                    {isCustom && categories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCategory(cat)}
                        aria-label={`Supprimer l'étagère ${cat}`}
                        title="Supprimer cette étagère"
                        className="mr-1.5 w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/15"
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          close
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}

              {addingShelf ? (
                <form
                  onSubmit={handleCreateShelf}
                  className="inline-flex items-center gap-1.5 shrink-0"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newShelfName}
                    onChange={(e) => setNewShelfName(e.target.value)}
                    onBlur={() => {
                      if (!newShelfName.trim()) setAddingShelf(false);
                    }}
                    placeholder="Nom d'étagère..."
                    className="h-9 sm:h-10 w-36 px-3.5 rounded-full bg-light-surface-container-lowest border border-light-primary font-body text-body-md text-light-on-surface focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-9 sm:h-10 px-3.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                  >
                    Ajouter
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingShelf(true)}
                  className="inline-flex items-center gap-1 shrink-0 min-h-[36px] sm:min-h-[40px] px-3.5 py-1.5 rounded-full border border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary transition-colors font-label text-label-sm whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[16px]">add</span>
                  <span>Étagère</span>
                </button>
              )}
            </div>

            <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-mono-sm text-light-on-surface-variant tabular-nums shrink-0">
              <span>
                {filteredNotebooks.length}{' '}
                {filteredNotebooks.length > 1 ? 'carnets' : 'carnet'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Glisser pour classer</span>
            </span>
          </nav>

          {/* Compact Useful-Width Shelf + Side Principales Commandes Panel */}
          <div className="flex flex-wrap items-end gap-4 sm:gap-6">
            {/* Shelf sized to its actual notebooks (largeur utile) */}
            <section
              aria-labelledby="shelf-pc-title"
              className="flex flex-col gap-2 w-fit max-w-full min-w-0"
            >
              <div className="flex items-baseline justify-between gap-3 px-1 sm:hidden">
                <h2 id="shelf-pc-title" className="font-headline text-title-lg text-light-on-surface">
                  Mon étagère
                </h2>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {filteredNotebooks.length}{' '}
                  {filteredNotebooks.length > 1 ? 'carnets' : 'carnet'}
                </span>
              </div>

              <div className="relative pt-6 sm:pt-8 px-2.5 sm:px-3.5 bg-light-surface-container-low rounded-t-lg sm:rounded-t-xl border-x border-t border-light-outline-variant overflow-x-auto">
                <div className="flex items-end justify-start gap-[2px] sm:gap-[3px] pb-0.5 min-w-max">
                  {filteredNotebooks.map((nb, idx) =>
                    renderRealisticSpine(nb, idx, filteredNotebooks.length, false)
                  )}

                  {/* Ghost Spine Slot: Poser un carnet */}
                  <button
                    type="button"
                    onClick={onOpenNewModal}
                    aria-label="Poser un nouveau carnet"
                    title="Poser un nouveau carnet"
                    className="ml-1.5 flex flex-col items-center justify-center gap-2 w-11 sm:w-14 h-44 sm:h-52 rounded-t-[6px] border-2 border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary hover:bg-light-surface-container-lowest transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[22px] sm:text-[24px]">
                      add
                    </span>
                  </button>
                </div>
              </div>

              {/* Solid Oak Shelf Plank matched strictly to useful shelf width */}
              <div className="relative -mt-2">
                <div className="h-3.5 sm:h-4 oak-plank-top rounded-t-sm border-t border-white/30" />
                <div className="h-2.5 sm:h-3 oak-plank-edge rounded-b-md shelf-shadow" />
              </div>
            </section>

            {/* Side Panel: Principales commandes (uses space beside compact shelf) */}
            <aside
              aria-label="Principales commandes"
              className="flex-1 min-w-[260px] rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 sm:p-5 flex flex-col justify-between gap-3.5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-title-md text-light-on-surface">
                  Principales commandes
                </h2>
                {activeNotebook && (
                  <span className="font-mono text-mono-sm text-light-on-surface-variant truncate max-w-[180px]">
                    {activeNotebook.title}
                  </span>
                )}
              </div>

              {/* Primary Workspace Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenNewModal}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    add
                  </span>
                  <span>Nouveau carnet</span>
                </button>

                {activeNotebook && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNotebook(
                          activeNotebook.id,
                          activePage ? 'page' : activeNotebook.defaultMode,
                          activePage?.id
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <span
                        className="material-symbols-outlined text-[18px] text-light-primary"
                        aria-hidden="true"
                      >
                        edit_note
                      </span>
                      <span>Éditer</span>
                    </button>

                    {activePage && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenNotebook(activeNotebook.id, 'document', activePage.id)
                        }
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <span
                          className="material-symbols-outlined text-[17px] text-light-primary"
                          aria-hidden="true"
                        >
                          article
                        </span>
                        <span>Courrier</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenNotebook(activeNotebook.id, 'canvas')}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <span
                        className="material-symbols-outlined text-[17px] text-light-tertiary"
                        aria-hidden="true"
                      >
                        dashboard
                      </span>
                      <span>Tableau libre</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddPage(activeNotebook.id)}
                      title="Créer une nouvelle feuille vierge dans ce carnet"
                      className="inline-flex items-center gap-1 min-h-[40px] px-3.5 py-2 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm transition-colors whitespace-nowrap shrink-0"
                    >
                      <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                        note_add
                      </span>
                      <span>+ Page</span>
                    </button>
                  </>
                )}
              </div>

              {/* Shelf & App Utilities */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-light-outline-variant/70">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleMiniShelfMode}
                    title="Réduire en étagère compacte en haut de l'écran"
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary font-label text-label-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      vertical_align_top
                    </span>
                    <span>Mini-étagère</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenBackupModal}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary font-label text-label-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    <span className="material-symbols-outlined text-[16px] text-light-tertiary">
                      save
                    </span>
                    <span>Sauvegarde</span>
                  </button>

                  <PWAInstallButton variant="inline" />
                </div>

                <span className="font-mono text-mono-sm text-light-on-surface-variant hidden xl:inline">
                  Glissez un carnet pour le classer
                </span>
              </div>
            </aside>
          </div>

          {/* Empty State if search or filter matches nothing */}
          {!activeNotebook ? (
            <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-10 flex flex-col items-center text-center gap-4">
              <span className="material-symbols-outlined text-[36px] text-light-outline">
                menu_book
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Aucun carnet sur cette étagère
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Posez un nouveau carnet ici ou revenez à toutes les étagères.
                </p>
              </div>
              <div className="flex items-center gap-3">
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    className="min-h-[44px] px-5 py-2.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant font-label text-label-lg transition-colors"
                  >
                    Effacer la recherche
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenNewModal}
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors"
                >
                  Créer un carnet
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* Desktop Split Master-Detail */}
              <section
                aria-label="Aperçu du carnet sélectionné"
                className="hidden lg:grid grid-cols-12 gap-6 items-start pt-2"
              >
                {/* Left 5 Cols: Pages List */}
                <div className="col-span-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-2.5 h-6 rounded-full shrink-0 ${
                          BINDING_COLOR_STYLES[activeNotebook.bindingColor].bgClass
                        } ${
                          BINDING_COLOR_STYLES[activeNotebook.bindingColor].hasBorder
                            ? 'border border-light-outline-variant'
                            : ''
                        }`}
                      />
                      {editingNotebookId === activeNotebook.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitNotebookRename(activeNotebook);
                          }}
                          className="flex-1 min-w-0"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => commitNotebookRename(activeNotebook)}
                            aria-label="Nouveau nom du carnet"
                            className="w-full h-9 px-2.5 rounded-md bg-light-surface-container-lowest border border-light-primary font-headline text-title-lg text-light-on-surface focus:outline-none"
                          />
                        </form>
                      ) : (
                        <>
                          <h2
                            onClick={() => startRenamingNotebook(activeNotebook)}
                            title="Cliquer pour renommer ce carnet"
                            className="font-headline text-headline-md text-light-on-surface truncate cursor-pointer hover:text-light-primary transition-colors"
                          >
                            {activeNotebook.title}
                          </h2>
                          <button
                            type="button"
                            onClick={() => startRenamingNotebook(activeNotebook)}
                            title="Renommer ce carnet"
                            aria-label="Renommer ce carnet"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container transition-colors shrink-0"
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              edit
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums mr-1">
                        {activeNotebook.pages.length}{' '}
                        {activeNotebook.pages.length > 1 ? 'pages' : 'page'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAddPage(activeNotebook.id)}
                        title="Ajouter une nouvelle page vierge"
                        aria-label="Ajouter une nouvelle page vierge"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary hover:text-light-primary transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px]">add</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteNotebookId(activeNotebook.id)}
                        title="Supprimer ce carnet"
                        aria-label="Supprimer ce carnet"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:border-light-error hover:text-light-error transition-colors"
                      >
                        <span className="material-symbols-outlined text-[17px]">
                          delete
                        </span>
                      </button>
                    </div>
                  </div>

                  {visiblePages.length === 0 ? (
                    <div className="p-6 rounded-lg bg-light-surface-container-lowest border border-dashed border-light-outline-variant flex flex-col items-center text-center gap-3">
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        Ce carnet ne contient pas encore de fiche.
                      </p>
                      <button
                        type="button"
                        onClick={() => onAddPage(activeNotebook.id)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg"
                      >
                        <span className="material-symbols-outlined text-[18px]">add</span>
                        <span>Créer une page vierge</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {visiblePages.map((page) => {
                        const isPageSelected = activePage?.id === page.id;
                        return (
                          <div
                            key={page.id}
                            className={`relative rounded-lg bg-light-surface-container-lowest transition-colors flex items-stretch ${
                              isPageSelected
                                ? 'border-2 border-light-primary shadow-sm'
                                : 'border border-light-outline-variant hover:border-light-primary'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onSelectPageInNotebook(activeNotebook.id, page.id)
                              }
                              onDoubleClick={() =>
                                onOpenNotebook(activeNotebook.id, 'page', page.id)
                              }
                              className="flex-1 text-left p-4 flex flex-col gap-1 min-w-0"
                            >
                              <div className="flex items-center justify-between w-full gap-2">
                                <span
                                  className={`font-mono text-mono-sm tabular-nums ${
                                    isPageSelected
                                      ? 'text-light-primary'
                                      : 'text-light-on-surface-variant'
                                  }`}
                                >
                                  Page {page.pageNumber}
                                  {isPageSelected ? ' · Active' : ''}
                                </span>
                                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                                  {page.updatedAtLabel}
                                </span>
                              </div>
                              <h3 className="font-headline text-title-md text-light-on-surface truncate">
                                {page.title || 'Page vierge'}
                              </h3>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onDeletePage(activeNotebook.id, page.id)
                              }
                              aria-label={`Supprimer la fiche ${page.title || page.pageNumber}`}
                              title="Supprimer cette fiche"
                              className="px-3 flex items-center justify-center text-light-outline hover:text-light-error transition-colors shrink-0"
                            >
                              <span className="material-symbols-outlined text-[18px]">
                                delete_outline
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right 7 Cols: Live Dotted-Paper Sheet Preview */}
                {activePage ? (
                  <article
                    className={`col-span-7 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant shadow-sm p-8 flex flex-col gap-5 ${
                      activePage.paperType === 'dotted'
                        ? 'dot-paper'
                        : activePage.paperType === 'lined'
                          ? 'lined-paper'
                          : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-light-outline-variant pb-4">
                      <div className="flex flex-wrap items-center gap-2">
                        {activePage.tags.length > 0 ? (
                          activePage.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-3 py-1 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm"
                            >
                              #{tag}
                            </span>
                          ))
                        ) : (
                          <span className="font-mono text-mono-sm text-light-on-surface-variant">
                            {activePage.timestampLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenNotebook(activeNotebook.id, 'document', activePage.id)
                          }
                          title="Ouvrir cette fiche en traitement de texte (Courrier)"
                          className="inline-flex items-center gap-1 min-h-[40px] px-3.5 py-2 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary font-label text-label-lg transition-colors whitespace-nowrap"
                        >
                          <span
                            className="material-symbols-outlined text-[16px] text-light-primary"
                            aria-hidden="true"
                          >
                            article
                          </span>
                          <span>Courrier</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenNotebook(activeNotebook.id, 'canvas')
                          }
                          className="inline-flex items-center min-h-[40px] px-4 py-2 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant font-label text-label-lg transition-colors whitespace-nowrap"
                        >
                          Tableau libre
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenNotebook(activeNotebook.id, 'page', activePage.id)
                          }
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors whitespace-nowrap"
                        >
                          <span>Éditer</span>
                          <span
                            className="material-symbols-outlined text-[16px]"
                            aria-hidden="true"
                          >
                            arrow_forward
                          </span>
                        </button>
                      </div>
                    </div>

                    <h3 className="font-headline text-headline-lg text-light-on-surface text-balance">
                      {activePage.title || 'Page vierge'}
                    </h3>
                    <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose text-pretty">
                      {activePage.body ||
                        'Feuille vierge prête pour écrire, dessiner au stylet ou ajouter une liste.'}
                    </p>

                    {activePage.checklist.length > 0 && (
                      <ul className="flex flex-col gap-2 bg-light-surface-container-low p-4 rounded-md border border-light-outline-variant">
                        {activePage.checklist.slice(0, 4).map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() =>
                                onToggleChecklistItem(
                                  activeNotebook.id,
                                  activePage.id,
                                  item.id
                                )
                              }
                              className="flex items-center gap-2.5 text-left w-full group"
                            >
                              <span
                                className={`material-symbols-outlined text-[20px] ${
                                  item.checked
                                    ? 'material-symbols-filled text-light-primary'
                                    : 'text-light-on-surface-variant group-hover:text-light-primary'
                                }`}
                              >
                                {item.checked ? 'check_box' : 'check_box_outline_blank'}
                              </span>
                              <span
                                className={`font-body text-body-md ${
                                  item.checked
                                    ? 'text-light-on-surface-variant line-through'
                                    : 'text-light-on-surface'
                                }`}
                              >
                                {item.text}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ) : (
                  <div className="col-span-7 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-8 flex flex-col items-center justify-center text-center gap-4">
                    <p className="font-body text-body-lg text-light-on-surface-variant">
                      Ouvrez le tableau libre ou créez une nouvelle fiche pour ce carnet.
                    </p>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenNotebook(activeNotebook.id, 'canvas')}
                        className="min-h-[40px] px-4 py-2 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant font-label text-label-lg"
                      >
                        Tableau libre
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddPage(activeNotebook.id)}
                        className="min-h-[40px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg"
                      >
                        Nouvelle page vierge
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Mobile / Tablet Preview Stack */}
              <section
                aria-labelledby="active-mobile-title"
                className="flex lg:hidden flex-col gap-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {editingNotebookId === activeNotebook.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitNotebookRename(activeNotebook);
                        }}
                      >
                        <input
                          type="text"
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => commitNotebookRename(activeNotebook)}
                          aria-label="Nouveau nom du carnet"
                          className="w-full h-9 px-2.5 rounded-md bg-light-surface-container-lowest border border-light-primary font-headline text-title-md text-light-on-surface focus:outline-none"
                        />
                      </form>
                    ) : (
                      <div className="flex items-center gap-1 min-w-0">
                        <h2
                          id="active-mobile-title"
                          onClick={() => startRenamingNotebook(activeNotebook)}
                          className="font-headline text-headline-md text-light-on-surface truncate cursor-pointer"
                        >
                          {activeNotebook.title}
                        </h2>
                        <button
                          type="button"
                          onClick={() => startRenamingNotebook(activeNotebook)}
                          title="Renommer le carnet"
                          aria-label="Renommer le carnet"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:text-light-primary shrink-0"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            edit
                          </span>
                        </button>
                      </div>
                    )}
                    <p className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      {activeNotebook.pages.length}{' '}
                      {activeNotebook.pages.length > 1 ? 'pages' : 'page'} ·{' '}
                      {activeNotebook.updatedAtLabel}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteNotebookId(activeNotebook.id)}
                      aria-label="Supprimer le carnet"
                      className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-high text-light-on-surface-variant border border-light-outline-variant hover:text-light-error"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        delete
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddPage(activeNotebook.id)}
                      aria-label="Nouvelle page vierge"
                      className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        note_add
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenNotebook(activeNotebook.id, 'canvas')}
                      aria-label="Ouvrir le tableau libre"
                      className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        dashboard
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNotebook(
                          activeNotebook.id,
                          activeNotebook.defaultMode,
                          activeNotebook.activePageId
                        )
                      }
                      className="inline-flex items-center justify-center gap-1 min-h-[40px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg shrink-0"
                    >
                      <span>Ouvrir</span>
                      <span
                        className="material-symbols-outlined text-[16px]"
                        aria-hidden="true"
                      >
                        arrow_forward
                      </span>
                    </button>
                  </div>
                </div>

                {visiblePages.length === 0 ? (
                  <div className="p-5 rounded-lg bg-light-surface-container-lowest border border-dashed border-light-outline-variant flex items-center justify-between gap-3">
                    <span className="font-body text-body-md text-light-on-surface-variant">
                      Aucune fiche pour le moment.
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddPage(activeNotebook.id)}
                      className="min-h-[40px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm shrink-0"
                    >
                      + Page vierge
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {visiblePages.map((page) => (
                      <div
                        key={page.id}
                        className="relative rounded-lg bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary shadow-sm flex flex-col transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onOpenNotebook(activeNotebook.id, 'page', page.id)
                          }
                          className="text-left p-4 pr-11 flex flex-col gap-2 w-full"
                        >
                          <div className="flex items-center justify-between w-full">
                            <span
                              className={`font-mono text-mono-sm tabular-nums ${
                                activePage?.id === page.id
                                  ? 'text-light-primary'
                                  : 'text-light-on-surface-variant'
                              }`}
                            >
                              Page {page.pageNumber}
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                              {page.updatedAtLabel}
                            </span>
                          </div>
                          <h3 className="font-headline text-title-md text-light-on-surface">
                            {page.title || 'Page vierge'}
                          </h3>
                          <p className="text-body-md text-light-on-surface-variant text-pretty line-clamp-2">
                            {page.body || 'Feuille vierge prête à écrire.'}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onDeletePage(activeNotebook.id, page.id)
                          }
                          aria-label={`Supprimer la fiche ${page.title || page.pageNumber}`}
                          className="absolute top-2.5 right-2 w-8 h-8 rounded-full inline-flex items-center justify-center text-light-outline hover:text-light-error hover:bg-light-surface-container"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            delete_outline
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {/* Confirm Delete Notebook Modal */}
      {notebookPendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-light-surface-dim/80 backdrop-blur-xs"
          onClick={() => setConfirmDeleteNotebookId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-notebook-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-6 flex flex-col gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">
                  delete_forever
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <h3
                  id="delete-notebook-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  Supprimer ce carnet ?
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Le carnet <strong>« {notebookPendingDelete.title} »</strong> et ses{' '}
                  {notebookPendingDelete.pages.length} fiches seront définitivement
                  retirés de votre étagère locale.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteNotebookId(null)}
                className="min-h-[44px] px-5 py-2 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant font-label text-label-lg"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteNotebook(notebookPendingDelete.id);
                  setConfirmDeleteNotebookId(null);
                }}
                className="min-h-[44px] px-5 py-2 rounded-full bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
