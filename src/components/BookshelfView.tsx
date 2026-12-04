import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BINDING_COLOR_STYLES,
  BINDING_MATERIAL_OPTIONS,
  BindingColor,
  BindingMaterial,
  Notebook,
  NotebookMode,
  ShelfCategory,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { useMovablePanel } from '../hooks/useMovablePanel';
import { compressImageFileToDataUrl } from '../utils/storage';
import {
  getEffectiveBindingMaterial,
  getOakPlankEdgeStyle,
  getOakPlankTopStyle,
  getSpinePhotoStyle,
} from '../utils/materials';

interface ShelfWallStyle {
  mode: 'preset' | 'custom-color' | 'photo';
  presetId: string;
  customColor?: string;
  photoDataUrl?: string;
}

const SHELF_WALL_STORAGE_KEY = 'carnetier_shelf_wall_v1';
const SHELF_WIDTH_STORAGE_KEY = 'carnetier_shelf_width_v1';

const WALL_PRESETS: Array<{
  id: string;
  label: string;
  bg: string;
  swatch: string;
  isDark: boolean;
}> = [
  { id: 'warm-paper', label: 'Papier chaud', bg: '#FFF1ED', swatch: '#FFF1ED', isDark: false },
  { id: 'sand-linen', label: 'Lin sable', bg: '#EFE4D4', swatch: '#EFE4D4', isDark: false },
  { id: 'sage', label: 'Sauge douce', bg: '#D8E4DC', swatch: '#D8E4DC', isDark: false },
  { id: 'slate-blue', label: 'Bleu ardoise', bg: '#DCE4EC', swatch: '#DCE4EC', isDark: false },
  { id: 'terracotta', label: 'Terre douce', bg: '#F4D7CC', swatch: '#F4D7CC', isDark: false },
  {
    id: 'wood',
    label: 'Lambris bois',
    bg: 'repeating-linear-gradient(90deg, #9C704D 0px, #9C704D 44px, #855C3C 44px, #855C3C 46px, #A97D59 46px, #A97D59 90px, #855C3C 90px, #855C3C 92px)',
    swatch: '#9C704D',
    isDark: true,
  },
  { id: 'night-slate', label: 'Ardoise nuit', bg: '#2E3742', swatch: '#2E3742', isDark: true },
];

interface BookshelfViewProps {
  notebooks: Notebook[];
  categories: string[];
  selectedNotebookId: string;
  activeFilter: 'all' | ShelfCategory;
  searchQuery: string;
  onSelectFilter: (filter: 'all' | ShelfCategory) => void;
  onAddCategory: (name: string) => void;
  onDeleteCategory: (
    name: string,
    mode?: 'move' | 'delete-notebooks',
    targetCategory?: string
  ) => void;
  onSearchChange: (q: string) => void;
  onSelectNotebook: (id: string) => void;
  onSelectPageInNotebook: (notebookId: string, pageId: string) => void;
  onToggleChecklistItem: (notebookId: string, pageId: string, itemId: string) => void;
  onOpenNotebook: (notebookId: string, mode?: NotebookMode, pageId?: string) => void;
  onOpenNewModal: () => void;
  onOpenBackupModal: () => void;
  onOpenGuideModal: () => void;
  onAddPage: (notebookId: string) => void;
  onRenameNotebook: (notebookId: string, title: string) => void;
  onUpdateNotebookAppearance: (
    notebookId: string,
    updates: {
      bindingColor?: BindingColor;
      bindingMaterial?: BindingMaterial;
      coverPhotoDataUrl?: string | null;
      hasBookmark?: boolean;
    }
  ) => void;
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
  onOpenGuideModal,
  onAddPage,
  onRenameNotebook,
  onUpdateNotebookAppearance,
  onReorderNotebooks,
  onDeleteNotebook,
  onDeletePage,
}) => {
  const [confirmDeleteNotebookId, setConfirmDeleteNotebookId] = useState<string | null>(null);
  const [confirmDeleteShelfName, setConfirmDeleteShelfName] = useState<string | null>(null);
  const [targetMoveShelf, setTargetMoveShelf] = useState<string>('');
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
  const [wallStyle, setWallStyle] = useState<ShelfWallStyle>(() => {
    try {
      const raw = localStorage.getItem(SHELF_WALL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ShelfWallStyle;
        if (parsed && parsed.mode) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return { mode: 'preset', presetId: 'warm-paper' };
  });
  const [showWallPopover, setShowWallPopover] = useState(false);
  const [showHeaderTools, setShowHeaderTools] = useState(false);
  const [appearanceNotebookId, setAppearanceNotebookId] = useState<string | null>(null);
  const [coverPhotoError, setCoverPhotoError] = useState<string | null>(null);
  const [wallError, setWallError] = useState<string | null>(null);
  const wallPopoverRef = useRef<HTMLDivElement | null>(null);
  const headerToolsRef = useRef<HTMLDivElement | null>(null);
  const wallFileInputRef = useRef<HTMLInputElement | null>(null);
  const coverPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const [customShelfWidth, setCustomShelfWidth] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(SHELF_WIDTH_STORAGE_KEY);
      if (!raw) return null;
      const val = Number(raw);
      return Number.isFinite(val) && val >= 120 ? val : null;
    } catch {
      return null;
    }
  });
  const [isResizingShelf, setIsResizingShelf] = useState(false);
  const shelfSectionRef = useRef<HTMLElement | null>(null);
  const shelfResizeRef = useRef<{
    startX: number;
    origWidth: number;
    maxWidth: number;
    currentWidth: number;
  } | null>(null);

  const commandsPanel = useMovablePanel('carnetier_pos_shelf_commands_v1');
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

  const updateWallStyle = (next: ShelfWallStyle) => {
    setWallError(null);
    try {
      localStorage.setItem(SHELF_WALL_STORAGE_KEY, JSON.stringify(next));
      setWallStyle(next);
    } catch {
      setWallError("L'image est trop lourde pour le stockage local.");
    }
  };

  const handleWallPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1200, 0.8);
      updateWallStyle({
        mode: 'photo',
        presetId: wallStyle.presetId,
        photoDataUrl: dataUrl,
      });
    } catch {
      setWallError("Impossible de charger cette photo.");
    }
  };

  const handleNotebookCoverPhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !appearanceNotebookId) return;
    setCoverPhotoError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 480, 0.8);
      onUpdateNotebookAppearance(appearanceNotebookId, {
        coverPhotoDataUrl: dataUrl,
      });
    } catch {
      setCoverPhotoError("Impossible de charger cette photo.");
    }
  };

  const resetShelfWidth = () => {
    setCustomShelfWidth(null);
    try {
      localStorage.removeItem(SHELF_WIDTH_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  };

  const adjustShelfWidth = (delta: number) => {
    const rect = shelfSectionRef.current?.getBoundingClientRect();
    const parentRect = shelfSectionRef.current?.parentElement?.getBoundingClientRect();
    const currentWidth = Math.round(customShelfWidth ?? rect?.width ?? 280);
    const maxWidth = Math.max(
      240,
      Math.round((parentRect?.width ?? window.innerWidth - 32) - 4)
    );
    const next = Math.round(Math.min(maxWidth, Math.max(120, currentWidth + delta)));
    setCustomShelfWidth(next);
    try {
      localStorage.setItem(SHELF_WIDTH_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage error
    }
  };

  const activeWallPreset =
    WALL_PRESETS.find((p) => p.id === wallStyle.presetId) || WALL_PRESETS[0];
  const isDarkWall =
    wallStyle.mode === 'photo'
      ? true
      : wallStyle.mode === 'custom-color'
        ? false
        : activeWallPreset.isDark;

  const shelfWallCss: React.CSSProperties =
    wallStyle.mode === 'photo' && wallStyle.photoDataUrl
      ? {
          backgroundImage: `linear-gradient(rgba(20, 14, 12, 0.14), rgba(20, 14, 12, 0.24)), url(${wallStyle.photoDataUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : wallStyle.mode === 'custom-color' && wallStyle.customColor
        ? { backgroundColor: wallStyle.customColor }
        : { background: activeWallPreset.bg };

  useEffect(() => {
    if (!showWallPopover && !showHeaderTools) return;
    const handleOutside = (e: PointerEvent) => {
      if (
        showWallPopover &&
        wallPopoverRef.current &&
        !wallPopoverRef.current.contains(e.target as Node)
      ) {
        setShowWallPopover(false);
      }
      if (
        showHeaderTools &&
        headerToolsRef.current &&
        !headerToolsRef.current.contains(e.target as Node)
      ) {
        setShowHeaderTools(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [showWallPopover, showHeaderTools]);

  useEffect(() => {
    if (!selectedNotebookId) {
      setShowHeaderTools(false);
    }
  }, [selectedNotebookId]);

  useEffect(() => {
    if (!isResizingShelf) return;

    const handleMove = (e: PointerEvent) => {
      const st = shelfResizeRef.current;
      if (!st) return;
      e.preventDefault();
      const next = Math.round(
        Math.min(st.maxWidth, Math.max(120, st.origWidth + (e.clientX - st.startX)))
      );
      st.currentWidth = next;
      setCustomShelfWidth(next);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (shelfResizeRef.current) e.preventDefault();
    };

    const handleUp = () => {
      const st = shelfResizeRef.current;
      shelfResizeRef.current = null;
      setIsResizingShelf(false);
      if (st) {
        try {
          localStorage.setItem(SHELF_WIDTH_STORAGE_KEY, String(st.currentWidth));
        } catch {
          // Ignore storage error
        }
      }
    };

    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isResizingShelf]);

  const handleShelfResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = shelfSectionRef.current?.getBoundingClientRect();
    const parentRect = shelfSectionRef.current?.parentElement?.getBoundingClientRect();
    const origWidth = Math.round(rect?.width ?? 340);
    const maxWidth = Math.max(
      origWidth,
      Math.round((parentRect?.width ?? window.innerWidth - 32) - 8)
    );
    shelfResizeRef.current = {
      startX: e.clientX,
      origWidth,
      maxWidth,
      currentWidth: origWidth,
    };
    setCustomShelfWidth(origWidth);
    setIsResizingShelf(true);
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
          p.tags.some((t) => t.toLowerCase().includes(normalizedQuery)) ||
          (p.stickies &&
            p.stickies.some(
              (st) =>
                st.title.toLowerCase().includes(normalizedQuery) ||
                st.body.toLowerCase().includes(normalizedQuery)
            ))
      );
      return inTitle || inPages;
    });
  }, [notebooks, activeFilter, normalizedQuery]);

  const activeNotebook = useMemo(() => {
    if (!selectedNotebookId) return null;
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

  const openDeleteShelfConfirm = (catName: string) => {
    const firstAlternative = categories.find((c) => c !== catName) || '';
    setTargetMoveShelf(firstAlternative);
    setConfirmDeleteShelfName(catName);
  };

  const notebooksInPendingShelf = confirmDeleteShelfName
    ? notebooks.filter((n) => n.category === confirmDeleteShelfName)
    : [];
  const otherShelvesForMove = confirmDeleteShelfName
    ? categories.filter((c) => c !== confirmDeleteShelfName)
    : [];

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
    const hasCustomPhoto = Boolean(nb.coverPhotoDataUrl);
    const hasPaperPlate =
      hasCustomPhoto ||
      nb.bindingColor === 'sage' ||
      nb.bindingColor === 'slate' ||
      nb.bindingColor === 'ochre';

    const spinePhotoStyle = getSpinePhotoStyle(
      nb.bindingColor,
      nb.bindingMaterial,
      nb.coverPhotoDataUrl
    );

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
      ...spinePhotoStyle,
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
          style.hasBorder && !hasCustomPhoto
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

        {/* Spine Title (with classic framed bookplate on selected bindings & photos) */}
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
              } truncate ${
                hasCustomPhoto
                  ? 'px-1 py-1.5 rounded-[2px] bg-light-surface/90 text-light-on-surface'
                  : style.textClass
              } drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)]`}
            >
              {nb.title}
            </span>
          )}
        </div>

        {/* Bottom page count & lower raised band */}
        <div className="relative z-10 w-full flex flex-col items-center gap-1 pb-1.5 sm:pb-2 shrink-0">
          {!compact && (
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                hasCustomPhoto
                  ? 'px-1.5 rounded-sm bg-black/45 text-white'
                  : nb.bindingColor === 'cream'
                    ? 'text-light-on-surface-variant'
                    : style.textClass
              }`}
            >
              {nb.pages.length}
            </span>
          )}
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
      <div className="h-auto w-full flex flex-col bg-light-surface text-light-on-surface border-b border-light-outline-variant shadow-sm rounded-b-2xl">
        {/* Compact Mini-Shelf Docked at Very Top */}
        <section
          aria-label="Mode mini-étagère"
          className="sticky top-0 z-30 bg-light-surface rounded-b-2xl"
        >
          <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-2.5 pb-3.5 flex flex-col gap-2">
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
                  aria-label="Revenir à la vue complète"
                  title="Revenir à la vue complète"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:border-light-primary"
                >
                  <span className="material-symbols-outlined text-[17px]">
                    expand_more
                  </span>
                </button>
              </div>
            </div>

            {/* Miniature Wooden Shelf Row (useful width, tightly packed) */}
            <div className="w-fit max-w-full">
              <div
                style={shelfWallCss}
                className="relative pt-3 px-2 sm:px-3 rounded-t-lg border-x border-t border-light-outline-variant overflow-x-auto"
              >
                <div className="flex items-end gap-[2px] sm:gap-[3px] pb-0.5 min-w-max">
                  {filteredNotebooks.map((nb, idx) =>
                    renderRealisticSpine(nb, idx, filteredNotebooks.length, true)
                  )}
                  <button
                    type="button"
                    onClick={onOpenNewModal}
                    aria-label="Poser un nouveau carnet"
                    className={`ml-1.5 flex flex-col items-center justify-center w-9 h-24 sm:h-28 rounded-t-[6px] border-2 border-dashed transition-colors shrink-0 ${
                      isDarkWall
                        ? 'border-white/50 text-white/90 hover:border-white hover:bg-white/10'
                        : 'border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                  </button>
                </div>
              </div>
              <div className="relative -mt-1.5">
                <div
                  style={getOakPlankTopStyle()}
                  className="h-2.5 oak-plank-top rounded-t-sm border-t border-white/25"
                />
                <div
                  style={getOakPlankEdgeStyle()}
                  className="h-2 oak-plank-edge rounded-b-md shelf-shadow"
                />
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const isShelfIdle = !activeNotebook && filteredNotebooks.length > 0;

  return (
    <div
      className={`flex flex-col text-light-on-surface transition-all duration-200 ${
        isShelfIdle
          ? 'h-auto bg-transparent'
          : 'min-h-screen bg-light-surface'
      }`}
    >
      <input
        ref={wallFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleWallPhotoChange}
        className="hidden"
      />
      <input
        ref={coverPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleNotebookCoverPhotoChange}
        className="hidden"
      />

      {/* Top Header (Hidden when all notebooks are closed on shelf) */}
      {!isShelfIdle && (
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant px-3 sm:px-6 py-2 sm:py-2.5">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="w-8 h-8 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shadow-xs shrink-0">
                <span className="material-symbols-outlined material-symbols-filled text-[18px]">
                  menu_book
                </span>
              </div>
              <div>
                <h1 className="font-headline text-title-lg text-light-on-surface leading-tight">
                  Carnetier
                </h1>
                <button
                  type="button"
                  onClick={onOpenBackupModal}
                  className="font-mono text-[11px] text-light-on-surface-variant hover:text-light-primary flex items-center gap-1 tabular-nums transition-colors"
                >
                  <span className="material-symbols-outlined text-[13px] text-light-tertiary">
                    offline_pin
                  </span>
                  <span className="sm:hidden">Hors ligne</span>
                  <span className="hidden sm:inline">
                    {notebooks.length} {notebooks.length > 1 ? 'carnets' : 'carnet'} · Hors ligne
                  </span>
                </button>
              </div>
            </div>

            {/* Mobile primary CTA */}
            <div className="flex items-center gap-1.5 sm:hidden">
              <button
                type="button"
                onClick={onOpenNewModal}
                aria-label="Nouveau carnet"
                title="Nouveau carnet"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary shadow-xs hover:bg-light-primary-container active:scale-[0.98] transition-all shrink-0"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  add
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-1 justify-end sm:max-w-xl">
            <form
              role="search"
              onSubmit={(e) => e.preventDefault()}
              className="flex items-center flex-1 sm:max-w-xs min-h-[36px] pl-3 pr-1.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant focus-within:border-light-primary transition-colors"
            >
              <input
                id="search-input-pc"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                aria-label="Rechercher un carnet ou une note"
                placeholder="Rechercher..."
                className="flex-1 bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-0"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Effacer la recherche"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>
              ) : (
                <button
                  type="submit"
                  aria-label="Lancer la recherche"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:bg-light-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]">search</span>
                </button>
              )}
            </form>

            {/* Discreet Help Guide Button */}
            <button
              type="button"
              onClick={onOpenGuideModal}
              aria-label="Ouvrir le mode d'emploi"
              title="Mode d'emploi"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">help_outline</span>
            </button>

            {/* Discreet Shelf Options Menu */}
            <div ref={headerToolsRef} className="relative">
              <button
                type="button"
                onClick={() => setShowHeaderTools((v) => !v)}
                aria-expanded={showHeaderTools}
                aria-label="Réglages de l'étagère et sauvegarde"
                title="Fond du mur, mini-étagère, sauvegarde"
                className={`inline-flex items-center justify-center w-9 h-9 rounded-full border transition-colors shrink-0 ${
                  showHeaderTools
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant hover:border-light-primary hover:text-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">tune</span>
              </button>

              {showHeaderTools && (
                <div className="absolute right-0 top-11 z-50 w-72 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-headline text-title-sm text-light-on-surface">
                      Options de l&apos;étagère
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowHeaderTools(false)}
                      aria-label="Fermer"
                      className="w-6 h-6 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
                    >
                      <span className="material-symbols-outlined text-[15px]">close</span>
                    </button>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Fond du mur
                    </span>
                    <div className="grid grid-cols-7 gap-1.5">
                      {WALL_PRESETS.map((preset) => {
                        const selected =
                          wallStyle.mode === 'preset' &&
                          wallStyle.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              updateWallStyle({ mode: 'preset', presetId: preset.id })
                            }
                            title={preset.label}
                            aria-label={preset.label}
                            style={{ backgroundColor: preset.swatch }}
                            className={`w-7 h-7 rounded-full border border-light-outline-variant transition-transform ${
                              selected
                                ? 'ring-2 ring-light-primary ring-offset-1 scale-105'
                                : 'hover:scale-105'
                            }`}
                          />
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface cursor-pointer">
                        <input
                          type="color"
                          value={wallStyle.customColor || '#FFF1ED'}
                          onChange={(e) =>
                            updateWallStyle({
                              mode: 'custom-color',
                              presetId: wallStyle.presetId,
                              customColor: e.target.value,
                            })
                          }
                          className="w-6 h-6 rounded border border-light-outline-variant cursor-pointer bg-transparent p-0"
                        />
                        <span>Couleur</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => wallFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface hover:bg-light-surface-container-high font-label text-label-sm"
                      >
                        <span className="material-symbols-outlined text-[15px] text-light-primary">
                          add_photo_alternate
                        </span>
                        <span>Photo...</span>
                      </button>
                    </div>
                    {wallStyle.mode === 'photo' && (
                      <button
                        type="button"
                        onClick={() =>
                          updateWallStyle({ mode: 'preset', presetId: 'warm-paper' })
                        }
                        className="w-full py-1 rounded-full border border-light-outline-variant text-light-error hover:bg-light-surface-container font-label text-xs"
                      >
                        Retirer la photo de fond
                      </button>
                    )}
                    {wallError && (
                      <p className="font-body text-xs text-light-error">{wallError}</p>
                    )}
                  </div>

                  <div className="h-px bg-light-outline-variant/60" />

                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowHeaderTools(false);
                        toggleMiniShelfMode();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-light-surface-container flex items-center gap-2 font-label text-label-sm text-light-on-surface text-left"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        vertical_align_top
                      </span>
                      <span>Passer en mini-étagère</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowHeaderTools(false);
                        onOpenBackupModal();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-light-surface-container flex items-center gap-2 font-label text-label-sm text-light-on-surface text-left"
                    >
                      <span className="material-symbols-outlined text-[17px] text-light-tertiary">
                        save
                      </span>
                      <span>Sauvegarde et export</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowHeaderTools(false);
                        onOpenGuideModal();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-light-surface-container flex items-center gap-2 font-label text-label-sm text-light-on-surface text-left"
                    >
                      <span className="material-symbols-outlined text-[17px] text-light-primary">
                        help_outline
                      </span>
                      <span>Mode d&apos;emploi</span>
                    </button>
                    <div className="pt-1">
                      <PWAInstallButton variant="inline" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Desktop primary CTA */}
            <button
              type="button"
              onClick={onOpenNewModal}
              aria-label="Nouveau carnet"
              title="Nouveau carnet"
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary shadow-xs hover:bg-light-primary-container active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-all shrink-0"
            >
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                add
              </span>
            </button>
          </div>
        </div>
      </header>
      )}

      {/* Main Workspace */}
      <main
        className={
          isShelfIdle
            ? 'px-2.5 sm:px-6 pt-2.5 pb-3'
            : 'flex-1 px-3 sm:px-6 py-3 sm:py-4'
        }
      >
        <div className="max-w-6xl mx-auto flex flex-col gap-3.5 sm:gap-4">
          {/* Filter Row (Dynamic Shelves + Add Shelf, hidden when shelf is closed) */}
          {!isShelfIdle && (
          <nav
            aria-label="Filtrer les étagères"
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0 sm:flex-wrap min-w-0 max-w-full">
              <button
                type="button"
                aria-pressed={activeFilter === 'all'}
                onClick={() => onSelectFilter('all')}
                className={`inline-flex items-center shrink-0 min-h-[30px] sm:min-h-[32px] px-2.5 sm:px-3 py-1 rounded-full transition-colors whitespace-nowrap ${
                  activeFilter === 'all'
                    ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                    : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-high'
                }`}
              >
                <span className="font-label text-label-sm sm:hidden">
                  Tout
                </span>
                <span className="font-label text-label-sm hidden sm:inline">
                  Toutes les étagères
                </span>
              </button>

              {categories.map((cat) => {
                const isSelected = activeFilter === cat;
                return (
                  <div
                    key={cat}
                    className={`inline-flex items-center shrink-0 min-h-[30px] sm:min-h-[32px] rounded-full transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-high'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onSelectFilter(cat)}
                      className="pl-2.5 sm:pl-3 pr-1 py-1 font-label text-label-sm"
                    >
                      {cat}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDeleteShelfConfirm(cat);
                      }}
                      aria-label={`Supprimer l'étagère ${cat}`}
                      title={`Supprimer l'étagère ${cat}`}
                      className="mr-1 w-5 h-5 rounded-full inline-flex items-center justify-center hover:bg-black/15"
                    >
                      <span className="material-symbols-outlined text-[13px]">
                        close
                      </span>
                    </button>
                  </div>
                );
              })}

              {addingShelf ? (
                <form
                  onSubmit={handleCreateShelf}
                  className="inline-flex items-center gap-1 shrink-0"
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
                    className="h-8 w-32 px-3 rounded-full bg-light-surface-container-lowest border border-light-primary font-body text-body-md text-light-on-surface focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-8 px-3 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                  >
                    Ajouter
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingShelf(true)}
                  className="inline-flex items-center gap-0.5 shrink-0 min-h-[30px] sm:min-h-[32px] px-2.5 py-1 rounded-full border border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary transition-colors font-label text-label-sm whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[15px]">add</span>
                  <span>Étagère</span>
                </button>
              )}
            </div>

            <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[11px] text-light-on-surface-variant tabular-nums shrink-0">
              <span>
                {filteredNotebooks.length}{' '}
                {filteredNotebooks.length > 1 ? 'carnets' : 'carnet'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Glisser pour classer</span>
            </span>
          </nav>
          )}

          {/* Compact Useful-Width / Resizable Shelf + Contextual Principales Commandes Panel */}
          <div className="flex flex-wrap items-end gap-3 sm:gap-5">
            {/* Mobile Portrait Shelf Header & Discreet Resize Controls */}
            {!isShelfIdle && (
            <div className="w-full flex items-center justify-between gap-2 px-0.5 sm:hidden">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 id="shelf-pc-title" className="font-headline text-title-md text-light-on-surface truncate">
                  Mon étagère
                </h2>
                <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums shrink-0">
                  {filteredNotebooks.length}{' '}
                  {filteredNotebooks.length > 1 ? 'carnets' : 'carnet'}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0 opacity-75">
                <button
                  type="button"
                  onClick={() => adjustShelfWidth(-48)}
                  aria-label="Rétrécir l'étagère"
                  title="Rétrécir l'étagère"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-light-outline-variant/80 text-light-on-surface-variant active:scale-95 hover:border-light-primary hover:text-light-primary"
                >
                  <span className="material-symbols-outlined text-[14px]">remove</span>
                </button>
                <button
                  type="button"
                  onClick={() => adjustShelfWidth(48)}
                  aria-label="Agrandir l'étagère"
                  title="Agrandir l'étagère"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-light-outline-variant/80 text-light-on-surface-variant active:scale-95 hover:border-light-primary hover:text-light-primary"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                </button>
                {customShelfWidth !== null && (
                  <button
                    type="button"
                    onClick={resetShelfWidth}
                    aria-label="Largeur automatique"
                    title="Revenir à la largeur automatique"
                    className="inline-flex items-center gap-0.5 h-6 px-2 rounded-full border border-light-outline-variant/80 text-light-primary font-label text-[11px]"
                  >
                    <span>Auto</span>
                  </button>
                )}
              </div>
            </div>
            )}

            {/* Shelf sized to useful width or stretched manually by user */}
            <section
              ref={shelfSectionRef}
              aria-label={isShelfIdle ? 'Mon étagère de carnets' : undefined}
              aria-labelledby={isShelfIdle ? undefined : 'shelf-pc-title'}
              style={
                customShelfWidth !== null
                  ? { width: `${customShelfWidth}px`, maxWidth: '100%' }
                  : undefined
              }
              className={`relative flex flex-col gap-2 min-w-0 ${
                customShelfWidth !== null ? '' : 'w-fit max-w-full'
              }`}
            >
              <div className="relative">
                <div
                  style={shelfWallCss}
                  className="relative pt-5 sm:pt-7 px-2.5 sm:px-3 pr-3.5 rounded-t-lg sm:rounded-t-xl border-x border-t border-light-outline-variant overflow-x-auto transition-[background-color] duration-150"
                >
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
                      className={`ml-1.5 flex flex-col items-center justify-center gap-2 w-11 sm:w-14 h-44 sm:h-52 rounded-t-[6px] border-2 border-dashed transition-colors shrink-0 ${
                        isDarkWall
                          ? 'border-white/50 text-white/90 bg-black/15 hover:border-white hover:bg-black/25'
                          : 'border-light-outline-variant text-light-on-surface-variant bg-white/30 hover:border-light-primary hover:text-light-primary hover:bg-light-surface-container-lowest'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[22px] sm:text-[24px]">
                        add
                      </span>
                    </button>
                  </div>

                  {!isShelfIdle && customShelfWidth !== null && (
                    <button
                      type="button"
                      onClick={resetShelfWidth}
                      title="Revenir à la largeur automatique des carnets"
                      className="hidden sm:inline-flex absolute top-2 right-4 z-20 items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container-lowest/90 border border-light-outline-variant text-light-on-surface font-label text-[11px] hover:border-light-primary shadow-xs"
                    >
                      <span className="material-symbols-outlined text-[13px]">fit_screen</span>
                      <span>Auto</span>
                    </button>
                  )}
                </div>

                {/* Discreet Right-Edge Horizontal Resize Handle */}
                <div
                  onPointerDown={handleShelfResizePointerDown}
                  style={{ touchAction: 'none' }}
                  title="Glisser pour élargir ou réduire l'étagère"
                  aria-label="Agrandir ou réduire la largeur de l'étagère"
                  className={`flex absolute inset-y-0 my-auto -right-1 z-20 h-10 w-1.5 rounded-full cursor-ew-resize select-none transition-all after:content-[''] after:absolute after:-inset-x-3 after:-inset-y-4 ${
                    isResizingShelf
                      ? 'w-2 bg-light-primary opacity-100 shadow-sm'
                      : 'bg-light-outline-variant/75 opacity-45 hover:opacity-100 hover:w-2 hover:bg-light-primary'
                  }`}
                />
              </div>

              {/* Solid Oak Shelf Plank matched to shelf width */}
              <div className="relative -mt-2">
                <div
                  style={getOakPlankTopStyle()}
                  className="h-3 sm:h-3.5 oak-plank-top rounded-t-sm border-t border-white/30"
                />
                <div
                  style={getOakPlankEdgeStyle()}
                  className="h-2 sm:h-2.5 oak-plank-edge rounded-b-md shelf-shadow"
                />
              </div>
            </section>

            {/* Side / Floating Panel: Principales commandes (visible only when a notebook is open) */}
            {activeNotebook && (
            <aside
              ref={commandsPanel.panelRef as React.RefObject<HTMLElement>}
              aria-label="Principales commandes"
              style={
                commandsPanel.position
                  ? {
                      position: 'fixed',
                      left: `${commandsPanel.position.x}px`,
                      top: `${commandsPanel.position.y}px`,
                      width: 'min(480px, calc(100vw - 16px))',
                      zIndex: 40,
                    }
                  : undefined
              }
              className={`rounded-xl bg-light-surface-container-low border p-3 sm:p-3.5 flex flex-col justify-between gap-2.5 ${
                commandsPanel.position
                  ? 'border-light-primary/60 shadow-2xl'
                  : 'flex-1 min-w-[260px] border-light-outline-variant shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onPointerDown={commandsPanel.handleGripPointerDown}
                    style={{ touchAction: 'none' }}
                    aria-label="Déplacer le bloc Principales commandes"
                    title="Glisser pour déplacer ce bloc"
                    className="touch-none w-8 h-8 -ml-1 rounded-md inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container cursor-grab active:cursor-grabbing shrink-0 select-none"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      drag_indicator
                    </span>
                  </button>
                  <h2 className="font-headline text-title-md text-light-on-surface truncate">
                    Principales commandes
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {commandsPanel.position && (
                    <button
                      type="button"
                      onClick={commandsPanel.resetPosition}
                      title="Replacer ce bloc à sa position d'origine"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary font-label text-xs text-light-primary"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        anchor
                      </span>
                      <span>Réancrer</span>
                    </button>
                  )}
                  {activeNotebook && (
                    <div className="inline-flex items-center gap-1 max-w-[165px]">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                        {activeNotebook.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectNotebook('')}
                        title="Fermer le carnet et le ranger sur l'étagère"
                        aria-label="Fermer le carnet et le ranger sur l'étagère"
                        className="w-6 h-6 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-primary shrink-0"
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          close
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Primary Workspace Actions (Icon-only with tooltips) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenNewModal}
                  aria-label="Nouveau carnet"
                  title="Nouveau carnet"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                    add
                  </span>
                </button>

                {activeNotebook && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNotebook(
                          activeNotebook.id,
                          'page',
                          activePage?.id
                        )
                      }
                      aria-label="Ouvrir le Carnet"
                      title="Ouvrir en mode Carnet"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                    >
                      <span
                        className="material-symbols-outlined text-[19px] text-light-primary"
                        aria-hidden="true"
                      >
                        edit_note
                      </span>
                    </button>

                    {activePage && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenNotebook(activeNotebook.id, 'document', activePage.id)
                        }
                        aria-label="Ouvrir en mode Courrier"
                        title="Ouvrir en mode Courrier (traitement de texte)"
                        className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                      >
                        <span
                          className="material-symbols-outlined text-[18px] text-light-primary"
                          aria-hidden="true"
                        >
                          article
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onAddPage(activeNotebook.id)}
                      aria-label="Ajouter une page vierge"
                      title="Ajouter une nouvelle page vierge"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        note_add
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCoverPhotoError(null);
                        setAppearanceNotebookId(activeNotebook.id);
                      }}
                      aria-label="Apparence, matière et photo du carnet"
                      title="Apparence, matière et photo du carnet"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                        palette
                      </span>
                    </button>
                  </>
                )}
              </div>

              {/* Shelf & App Utilities (Icon-only) */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-light-outline-variant/70">
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Wall Background Customization Popover */}
                  <div ref={wallPopoverRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShowWallPopover((v) => !v)}
                      aria-expanded={showWallPopover}
                      aria-label="Fond du mur"
                      title="Fond du mur"
                      className={`inline-flex items-center justify-center w-8 h-8 rounded-full border transition-colors shrink-0 ${
                        showWallPopover
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant hover:border-light-primary hover:text-light-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        wallpaper
                      </span>
                    </button>

                    {showWallPopover && (
                      <div className="absolute left-0 bottom-11 z-50 w-72 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-3.5 flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <span className="font-headline text-title-sm text-light-on-surface">
                            Fond de l&apos;étagère
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowWallPopover(false)}
                            aria-label="Fermer"
                            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              close
                            </span>
                          </button>
                        </div>

                        <div className="grid grid-cols-7 gap-1.5">
                          {WALL_PRESETS.map((preset) => {
                            const selected =
                              wallStyle.mode === 'preset' &&
                              wallStyle.presetId === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  updateWallStyle({ mode: 'preset', presetId: preset.id })
                                }
                                title={preset.label}
                                aria-label={preset.label}
                                style={{ backgroundColor: preset.swatch }}
                                className={`w-8 h-8 rounded-full border border-light-outline-variant transition-transform ${
                                  selected
                                    ? 'ring-2 ring-light-primary ring-offset-1 scale-105'
                                    : 'hover:scale-105'
                                }`}
                              />
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/60">
                          <label className="inline-flex items-center gap-2 font-label text-label-sm text-light-on-surface cursor-pointer">
                            <input
                              type="color"
                              value={wallStyle.customColor || '#FFF1ED'}
                              onChange={(e) =>
                                updateWallStyle({
                                  mode: 'custom-color',
                                  presetId: wallStyle.presetId,
                                  customColor: e.target.value,
                                })
                              }
                              className="w-7 h-7 rounded border border-light-outline-variant cursor-pointer bg-transparent p-0"
                            />
                            <span>Couleur libre</span>
                          </label>

                          <button
                            type="button"
                            onClick={() => wallFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface-container text-light-on-surface hover:bg-light-surface-container-high font-label text-label-sm"
                          >
                            <span className="material-symbols-outlined text-[16px] text-light-primary">
                              add_photo_alternate
                            </span>
                            <span>Photo...</span>
                          </button>
                        </div>

                        {wallStyle.mode === 'photo' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateWallStyle({ mode: 'preset', presetId: 'warm-paper' })
                            }
                            className="w-full py-1.5 rounded-full border border-light-outline-variant text-light-error hover:bg-light-surface-container font-label text-xs"
                          >
                            Retirer la photo de fond
                          </button>
                        )}

                        {wallError && (
                          <p className="font-body text-xs text-light-error">{wallError}</p>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={toggleMiniShelfMode}
                    aria-label="Passer en mini-étagère"
                    title="Passer en mini-étagère"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      vertical_align_top
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenBackupModal}
                    aria-label="Sauvegarde et export"
                    title="Sauvegarde et export"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[17px] text-light-tertiary">
                      save
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenGuideModal}
                    aria-label="Mode d'emploi"
                    title="Mode d'emploi"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[17px] text-light-primary">
                      help_outline
                    </span>
                  </button>

                  <PWAInstallButton variant="inline" iconOnly />
                </div>

                <span className="font-mono text-[11px] text-light-on-surface-variant hidden xl:inline">
                  Glissez un carnet ou le bord droit
                </span>
              </div>
            </aside>
            )}
          </div>

          {/* Shelf-only Idle State when notebooks exist & none open -> show nothing below shelf! */}
          {!activeNotebook ? (
            filteredNotebooks.length === 0 ? (
              <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-7 flex flex-col items-center text-center gap-3">
                <span className="material-symbols-outlined text-[32px] text-light-outline">
                  menu_book
                </span>
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-title-lg text-light-on-surface">
                    Aucun carnet sur cette étagère
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Posez un nouveau carnet ici ou revenez à toutes les étagères.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      className="min-h-[36px] px-4 py-1.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant font-label text-label-sm transition-colors"
                    >
                      Effacer la recherche
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenNewModal}
                    className="min-h-[36px] px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm transition-colors"
                  >
                    Créer un carnet
                  </button>
                </div>
              </section>
            ) : null
          ) : (
            <>
              {/* Desktop Split Master-Detail */}
              <section
                aria-label="Aperçu du carnet sélectionné"
                className="hidden lg:grid grid-cols-12 gap-5 items-start pt-1"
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
                          <button
                            type="button"
                            onClick={() => onSelectNotebook('')}
                            title="Fermer le carnet et le ranger sur l'étagère"
                            aria-label="Fermer le carnet et le ranger sur l'étagère"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              close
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
                        onClick={() => {
                          setCoverPhotoError(null);
                          setAppearanceNotebookId(activeNotebook.id);
                        }}
                        title="Apparence, matière et photo du carnet"
                        aria-label="Apparence, matière et photo du carnet"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary hover:text-light-primary transition-colors"
                      >
                        <span className="material-symbols-outlined text-[17px]">
                          palette
                        </span>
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
                    className={`col-span-7 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant shadow-sm p-5 sm:p-6 flex flex-col gap-3.5 ${
                      activePage.paperType === 'dotted'
                        ? 'dot-paper'
                        : activePage.paperType === 'lined'
                          ? 'lined-paper'
                          : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant pb-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {activePage.tags.length > 0 ? (
                          activePage.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm"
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
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenNotebook(activeNotebook.id, 'document', activePage.id)
                          }
                          aria-label="Ouvrir en mode Courrier"
                          title="Ouvrir en mode Courrier (traitement de texte)"
                          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors"
                        >
                          <span
                            className="material-symbols-outlined text-[18px] text-light-primary"
                            aria-hidden="true"
                          >
                            article
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenNotebook(activeNotebook.id, 'page', activePage.id)
                          }
                          aria-label="Ouvrir la fiche en mode Carnet"
                          title="Ouvrir la fiche en mode Carnet"
                          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
                        >
                          <span
                            className="material-symbols-outlined text-[18px]"
                            aria-hidden="true"
                          >
                            edit_note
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
                      Créez une nouvelle fiche pour commencer à écrire dans ce carnet.
                    </p>
                    <button
                      type="button"
                      onClick={() => onAddPage(activeNotebook.id)}
                      aria-label="Nouvelle page vierge"
                      title="Nouvelle page vierge"
                      className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container"
                    >
                      <span className="material-symbols-outlined text-[22px]">note_add</span>
                    </button>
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
                        <button
                          type="button"
                          onClick={() => onSelectNotebook('')}
                          title="Fermer le carnet et le ranger sur l'étagère"
                          aria-label="Fermer le carnet et le ranger sur l'étagère"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary shrink-0"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            close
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
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteNotebookId(activeNotebook.id)}
                      aria-label="Supprimer le carnet"
                      title="Supprimer le carnet"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-high text-light-on-surface-variant border border-light-outline-variant hover:text-light-error"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        delete
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCoverPhotoError(null);
                        setAppearanceNotebookId(activeNotebook.id);
                      }}
                      aria-label="Apparence, matière et photo du carnet"
                      title="Apparence, matière et photo du carnet"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:border-light-primary"
                    >
                      <span className="material-symbols-outlined text-[17px] text-light-primary">
                        palette
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddPage(activeNotebook.id)}
                      aria-label="Nouvelle page vierge"
                      title="Nouvelle page vierge"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        note_add
                      </span>
                    </button>
                    {activePage && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenNotebook(activeNotebook.id, 'document', activePage.id)
                        }
                        aria-label="Ouvrir en mode Courrier"
                        title="Ouvrir en mode Courrier"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant"
                      >
                        <span className="material-symbols-outlined text-[17px] text-light-primary">
                          article
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNotebook(
                          activeNotebook.id,
                          'page',
                          activeNotebook.activePageId
                        )
                      }
                      aria-label="Ouvrir le Carnet"
                      title="Ouvrir en mode Carnet"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary shrink-0"
                    >
                      <span
                        className="material-symbols-outlined text-[18px]"
                        aria-hidden="true"
                      >
                        edit_note
                      </span>
                    </button>
                  </div>
                </div>

                {visiblePages.length === 0 ? (
                  <div className="p-4 rounded-lg bg-light-surface-container-lowest border border-dashed border-light-outline-variant flex items-center justify-between gap-2.5">
                    <span className="font-body text-body-md text-light-on-surface-variant">
                      Aucune fiche pour le moment.
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddPage(activeNotebook.id)}
                      className="min-h-[34px] px-3 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm shrink-0"
                    >
                      + Page vierge
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                          className="text-left p-3 pr-9 flex flex-col gap-1 w-full"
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
      {/* Confirm Delete Shelf Modal */}
      {confirmDeleteShelfName !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-light-surface-dim/80 backdrop-blur-xs"
          onClick={() => setConfirmDeleteShelfName(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-shelf-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-6 flex flex-col gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">
                  warning
                </span>
              </div>
              <div className="flex flex-col gap-1.5 min-w-0">
                <h3
                  id="delete-shelf-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  Supprimer l&apos;étagère « {confirmDeleteShelfName} » ?
                </h3>
                {notebooksInPendingShelf.length > 0 ? (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Cette étagère contient actuellement{' '}
                    <strong>
                      {notebooksInPendingShelf.length}{' '}
                      {notebooksInPendingShelf.length > 1 ? 'carnets' : 'carnet'}
                    </strong>
                    . Choisissez si vous souhaitez les déplacer avant de supprimer l&apos;étagère ou tout supprimer définitivement.
                  </p>
                ) : (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Cette étagère est vide. Voulez-vous la retirer de votre bibliothèque ?
                  </p>
                )}
              </div>
            </div>

            {notebooksInPendingShelf.length > 0 && otherShelvesForMove.length > 0 && (
              <div className="flex flex-col gap-1.5 bg-light-surface-container-low p-3.5 rounded-lg border border-light-outline-variant">
                <label
                  htmlFor="move-shelf-select"
                  className="font-label text-label-sm text-light-on-surface"
                >
                  Déplacer les carnets vers :
                </label>
                <select
                  id="move-shelf-select"
                  value={targetMoveShelf}
                  onChange={(e) => setTargetMoveShelf(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
                >
                  {otherShelvesForMove.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2">
              {notebooksInPendingShelf.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteCategory(
                        confirmDeleteShelfName,
                        'move',
                        otherShelvesForMove.length > 0 ? targetMoveShelf : ''
                      );
                      setConfirmDeleteShelfName(null);
                    }}
                    className="min-h-[44px] w-full px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors"
                  >
                    {otherShelvesForMove.length > 0
                      ? `Déplacer vers « ${targetMoveShelf} » et supprimer l'étagère`
                      : "Supprimer l'étagère et conserver les carnets"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteCategory(confirmDeleteShelfName, 'delete-notebooks');
                      setConfirmDeleteShelfName(null);
                    }}
                    className="min-h-[44px] w-full px-5 py-2.5 rounded-full bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90 transition-opacity"
                  >
                    Tout supprimer ({notebooksInPendingShelf.length}{' '}
                    {notebooksInPendingShelf.length > 1 ? 'carnets' : 'carnet'})
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteShelfName(null)}
                    className="min-h-[44px] w-full px-5 py-2.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant font-label text-label-lg"
                  >
                    Annuler
                  </button>
                </>
              ) : (
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteShelfName(null)}
                    className="min-h-[44px] px-5 py-2 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant font-label text-label-lg"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteCategory(confirmDeleteShelfName, 'move');
                      setConfirmDeleteShelfName(null);
                    }}
                    className="min-h-[44px] px-5 py-2 rounded-full bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90"
                  >
                    Supprimer l&apos;étagère
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Notebook Appearance / Material / Cover Photo Dialog */}
      {(() => {
        const appearanceNb = appearanceNotebookId
          ? notebooks.find((n) => n.id === appearanceNotebookId) || null
          : null;
        if (!appearanceNb) return null;
        const effectiveMat = getEffectiveBindingMaterial(
          appearanceNb.bindingColor,
          appearanceNb.bindingMaterial
        );
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-light-surface-dim/75 backdrop-blur-xs"
            onClick={() => setAppearanceNotebookId(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="appearance-dialog-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3
                    id="appearance-dialog-title"
                    className="font-headline text-title-lg text-light-on-surface truncate"
                  >
                    Reliure · {appearanceNb.title}
                  </h3>
                  <p className="font-body text-xs text-light-on-surface-variant">
                    Choisissez une matière photo ou importez votre propre photo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAppearanceNotebookId(null)}
                  aria-label="Fermer"
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:text-light-primary shrink-0"
                >
                  <span className="material-symbols-outlined text-[17px]">close</span>
                </button>
              </div>

              {/* Binding Color Swatches */}
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface">
                  Couleur
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {(Object.keys(BINDING_COLOR_STYLES) as BindingColor[]).map((color) => {
                    const meta = BINDING_COLOR_STYLES[color];
                    const selected =
                      !appearanceNb.coverPhotoDataUrl &&
                      appearanceNb.bindingColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        title={meta.label}
                        aria-label={meta.label}
                        onClick={() =>
                          onUpdateNotebookAppearance(appearanceNb.id, {
                            bindingColor: color,
                            coverPhotoDataUrl: null,
                          })
                        }
                        className={`w-8 h-8 rounded-full ${meta.swatchClass} transition-transform ${
                          selected
                            ? 'ring-2 ring-light-primary ring-offset-2 scale-105'
                            : 'border border-light-outline-variant hover:scale-105'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Photographic Binding Material */}
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface">
                  Matière de la tranche
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {BINDING_MATERIAL_OPTIONS.map((mat) => {
                    const selected =
                      !appearanceNb.coverPhotoDataUrl && effectiveMat === mat.id;
                    return (
                      <button
                        key={mat.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          onUpdateNotebookAppearance(appearanceNb.id, {
                            bindingMaterial: mat.id,
                            coverPhotoDataUrl: null,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label text-xs transition-colors ${
                          selected
                            ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                            : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          {mat.icon}
                        </span>
                        <span>{mat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Photo & Bookmark Ribbon */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/70">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => coverPhotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-light-surface-container text-light-on-surface hover:bg-light-surface-container-high font-label text-xs"
                  >
                    <span className="material-symbols-outlined text-[16px] text-light-primary">
                      add_photo_alternate
                    </span>
                    <span>Photo personnelle...</span>
                  </button>
                  {appearanceNb.coverPhotoDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNotebookAppearance(appearanceNb.id, {
                          coverPhotoDataUrl: null,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-full border border-light-outline-variant text-light-error hover:bg-light-surface-container font-label text-xs"
                    >
                      Retirer
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  aria-pressed={Boolean(appearanceNb.hasBookmark)}
                  onClick={() =>
                    onUpdateNotebookAppearance(appearanceNb.id, {
                      hasBookmark: !appearanceNb.hasBookmark,
                    })
                  }
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-label text-xs border transition-colors ${
                    appearanceNb.hasBookmark
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">bookmark</span>
                  <span>Signet</span>
                </button>
              </div>

              {coverPhotoError && (
                <p className="font-body text-xs text-light-error">{coverPhotoError}</p>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
