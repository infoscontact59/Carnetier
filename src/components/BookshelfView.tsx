import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BINDING_COLOR_STYLES,
  BINDING_MATERIAL_OPTIONS,
  BindingColor,
  BindingMaterial,
  LooseStickyNote,
  Notebook,
  NotebookMode,
  NotebookPersonalityId,
  ShelfCategory,
  StickyColor,
  WebSourceLink,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { LooseStickiesWorkspace } from './LooseStickiesWorkspace';
import { ConversationalVoiceBanner } from './ConversationalVoiceBanner';
import { WebSourcesFooter } from './WebSourcesFooter';
import { CloudAccountModal } from './CloudAccountModal';
import {
  CloudUser,
  fetchCloudNotebooks,
  getLastSyncTime,
  getStoredUser,
  pushCloudNotebooks,
} from '../utils/cloudSync';
import { useMovablePanel } from '../hooks/useMovablePanel';
import { compressImageFileToDataUrl } from '../utils/storage';
import {
  NOTEBOOK_PERSONALITIES,
  getPersonalityMeta,
} from '../utils/notebookAssistant';
import {
  SortedStickyAppendEntry,
  hasStickyContent,
  loadLooseStickies,
  requestStickyAutoSort,
  saveLooseStickies,
} from '../utils/stickySort';
import {
  ShelfVoiceAssistantResult,
  useShelfVoiceAssistant,
} from '../utils/shelfVoiceAssistant';
import {
  getEffectiveBindingMaterial,
  getOakPlankEdgeStyle,
  getOakPlankTopStyle,
  getSpinePhotoStyle,
} from '../utils/materials';
import {
  APP_BG_PRESETS,
  ShelfWallsByCategory,
  WALL_PRESETS,
  WallBackgroundStyle,
  loadAppBackground,
  loadDefaultShelfWall,
  loadShelfWallOverrides,
  resolveBackgroundStyle,
  saveAppBackground,
  saveDefaultShelfWall,
  saveShelfWallOverrides,
} from '../utils/backgrounds';

const SHELF_WIDTH_STORAGE_KEY = 'carnetier_shelf_width_v1';
const COMMANDS_COLLAPSED_STORAGE_KEY = 'carnetier_commands_collapsed_v1';

interface FlyingStickyParticle {
  id: string;
  color: StickyColor;
  title: string;
  body: string;
  hasStrokes: boolean;
  targetNotebookId: string;
  startX: number;
  startY: number;
  width: number;
  height: number;
  deltaX: number;
  deltaY: number;
  rotateDeg: number;
  delaySec: number;
}

interface UndoSortState {
  previousNotebooks: Notebook[];
  previousStickies: LooseStickyNote[];
  sortedCount: number;
  targetSummary: string;
  secondsLeft: number;
}

const FLYING_STICKY_BG_CLASS: Record<StickyColor, string> = {
  butter: 'bg-sticky-butter border-shelf-oak-edge/60',
  mint: 'bg-sticky-mint border-notebook-sage/40',
  blush: 'bg-sticky-blush border-light-outline-variant',
};

interface BookshelfViewProps {
  notebooks: Notebook[];
  categories: string[];
  selectedNotebookId: string;
  searchQuery: string;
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
  onOpenNewModal: (defaultCategory?: ShelfCategory) => void;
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
      personalityId?: NotebookPersonalityId;
      customInstruction?: string;
    }
  ) => void;
  onReorderNotebooks: (sourceId: string, targetId: string) => void;
  onDeleteNotebook: (notebookId: string) => void;
  onDeletePage: (notebookId: string, pageId: string) => void;
  onAppendSortedStickies: (entries: SortedStickyAppendEntry[]) => Notebook[];
  onRestoreNotebooksSnapshot: (snapshot: Notebook[]) => void;
  onAppendVoiceNote: (
    notebookId: string,
    content: string,
    sources?: WebSourceLink[]
  ) => { notebookTitle: string; pageId: string } | null;
  onCreateNotebookWithOptions: (options: {
    title: string;
    personalityId?: NotebookPersonalityId;
    bindingColor?: BindingColor;
    initialContent?: string;
    sources?: WebSourceLink[];
  }) => { notebookId: string; notebookTitle: string };
  onMoveNotebook: (
    notebookId: string,
    targetCategory: string,
    targetNotebookId?: string
  ) => void;
}

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  notebooks,
  categories,
  selectedNotebookId,
  searchQuery,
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
  onAppendSortedStickies,
  onRestoreNotebooksSnapshot,
  onAppendVoiceNote,
  onCreateNotebookWithOptions,
  onMoveNotebook,
}) => {
  const [confirmDeleteNotebookId, setConfirmDeleteNotebookId] = useState<string | null>(null);
  const [confirmDeleteShelfName, setConfirmDeleteShelfName] = useState<string | null>(null);
  const [targetMoveShelf, setTargetMoveShelf] = useState<string>('');
  const [editingNotebookId, setEditingNotebookId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [showNewShelfModal, setShowNewShelfModal] = useState(false);
  const [newShelfName, setNewShelfName] = useState('');

  const [commandsCollapsed, setCommandsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COMMANDS_COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [wallStyle, setWallStyle] = useState<WallBackgroundStyle>(() =>
    loadDefaultShelfWall()
  );
  const [shelfWallsByCategory, setShelfWallsByCategory] =
    useState<ShelfWallsByCategory>(() => loadShelfWallOverrides());
  const [appBgStyle, setAppBgStyle] = useState<WallBackgroundStyle>(() =>
    loadAppBackground()
  );

  const [showHeaderTools, setShowHeaderTools] = useState(false);
  const [editingShelfWallCategory, setEditingShelfWallCategory] = useState<
    string | null
  >(null);
  const [appearanceNotebookId, setAppearanceNotebookId] = useState<string | null>(null);
  const [coverPhotoError, setCoverPhotoError] = useState<string | null>(null);
  const [wallError, setWallError] = useState<string | null>(null);
  const [appBgError, setAppBgError] = useState<string | null>(null);

  const headerToolsRef = useRef<HTMLDivElement | null>(null);
  const wallFileInputRef = useRef<HTMLInputElement | null>(null);
  const appBgFileInputRef = useRef<HTMLInputElement | null>(null);
  const shelfWallPhotoTargetRef = useRef<string | null>(null);
  const coverPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const [cloudUser, setCloudUser] = useState<CloudUser | null>(() => getStoredUser());
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTimeState] = useState<string | null>(() => getLastSyncTime());

  const handleTriggerCloudSync = async () => {
    if (!cloudUser) {
      setShowAccountModal(true);
      return;
    }
    setIsCloudSyncing(true);
    try {
      const data = await fetchCloudNotebooks();
      if (data.notebooks && data.notebooks.length > 0) {
        onRestoreNotebooksSnapshot(data.notebooks);
      }
      if (data.looseStickies && data.looseStickies.length > 0) {
        setLooseStickies(data.looseStickies);
      }
      setLastSyncTimeState(new Date().toISOString());
      showShelfVoiceNotice('Étagères synchronisées avec votre Cloud');
    } catch (err) {
      console.warn('Sync failed:', err);
    } finally {
      setIsCloudSyncing(false);
    }
  };

  const handleMigrateLocalToCloud = async () => {
    if (!cloudUser) return;
    setIsCloudSyncing(true);
    try {
      const syncTime = await pushCloudNotebooks(notebooks, looseStickies, {
        appBgStyle,
        wallStyle,
        shelfWalls: shelfWallsByCategory,
        customShelfWidth,
      });
      setLastSyncTimeState(syncTime);
      showShelfVoiceNotice('Carnets locaux synchronisés sur votre compte Cloud');
    } catch (err) {
      console.warn('Migration failed:', err);
    } finally {
      setIsCloudSyncing(false);
    }
  };

  const [customShelfWidth, setCustomShelfWidth] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(SHELF_WIDTH_STORAGE_KEY);
      if (!raw) return null;
      const val = Number(raw);
      return Number.isFinite(val) && val >= 160 ? val : null;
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

  // Drag-and-drop shelf & inter-shelf state
  const [isTrackingDrag, setIsTrackingDrag] = useState(false);
  const [draggingNbId, setDraggingNbId] = useState<string | null>(null);
  const [dragTranslate, setDragTranslate] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dropTargetNbId, setDropTargetNbId] = useState<string | null>(null);
  const [draggedWidth, setDraggedWidth] = useState<number>(64);
  const [draggingPoolIds, setDraggingPoolIds] = useState<string[]>([]);
  const [dragSourceCategory, setDragSourceCategory] = useState<string | null>(null);
  const [hoveredShelfCategory, setHoveredShelfCategory] = useState<string | null>(null);
  const hoveredShelfCatRef = useRef<string | null>(null);

  const spineRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stickyCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const sortTimersRef = useRef<number[]>([]);
  const suppressNextClickRef = useRef(false);
  const onReorderRef = useRef(onReorderNotebooks);
  onReorderRef.current = onReorderNotebooks;
  const onMoveNotebookRef = useRef(onMoveNotebook);
  onMoveNotebookRef.current = onMoveNotebook;

  const [looseStickies, setLooseStickies] = useState<LooseStickyNote[]>(() =>
    loadLooseStickies()
  );
  const [isSortingStickies, setIsSortingStickies] = useState(false);
  const [stickySortError, setStickySortError] = useState<string | null>(null);
  const [flyingStickies, setFlyingStickies] = useState<FlyingStickyParticle[]>([]);
  const [arrivedNotebookIds, setArrivedNotebookIds] = useState<string[]>([]);
  const [undoSortState, setUndoSortState] = useState<UndoSortState | null>(null);

  const clearSortTimers = () => {
    for (const id of sortTimersRef.current) {
      window.clearTimeout(id);
    }
    sortTimersRef.current = [];
  };

  useEffect(() => {
    saveLooseStickies(looseStickies);
  }, [looseStickies]);

  useEffect(() => {
    return () => {
      clearSortTimers();
    };
  }, []);

  useEffect(() => {
    if (!undoSortState) return;
    const intervalId = window.setInterval(() => {
      setUndoSortState((prev) => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) return null;
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [Boolean(undoSortState)]);

  const notebooksRef = useRef(notebooks);
  notebooksRef.current = notebooks;
  const [shelfVoiceNotice, setShelfVoiceNotice] = useState<string | null>(null);

  const showShelfVoiceNotice = (msg: string) => {
    setShelfVoiceNotice(msg);
    const tid = window.setTimeout(() => setShelfVoiceNotice(null), 3500);
    sortTimersRef.current.push(tid);
  };

  const pulseTargetNotebook = (notebookId: string) => {
    setArrivedNotebookIds((prev) =>
      prev.includes(notebookId) ? prev : [...prev, notebookId]
    );
    const tid = window.setTimeout(() => {
      setArrivedNotebookIds((prev) => prev.filter((id) => id !== notebookId));
    }, 1400);
    sortTimersRef.current.push(tid);
  };

  const executeShelfVoiceResult = (
    result: ShelfVoiceAssistantResult
  ): string | null => {
    if (result.action === 'creer_nouveau_carnet') {
      const content = result.contenu_note.trim();
      const title = result.nouveau_carnet_titre?.trim() || 'Nouveau carnet';
      const role = result.nouveau_carnet_role || 'classic';
      const color = result.nouveau_carnet_couleur || 'terracotta';

      const created = onCreateNotebookWithOptions({
        title,
        personalityId: role,
        bindingColor: color,
        initialContent: content || `Carnet créé par l'assistant vocal le ${new Date().toLocaleDateString('fr-FR')}.`,
        sources: result.sources,
      });

      if (created) {
        pulseTargetNotebook(created.notebookId);
        return `Nouveau carnet créé : « ${created.notebookTitle} »`;
      }
    }

    if (
      result.action === 'utiliser_carnet_existant' ||
      result.action === 'creer_postit'
    ) {
      const content = result.contenu_note.trim();
      if (!content && result.action === 'creer_postit') {
        return 'Post-it vide';
      }

      if (result.action === 'utiliser_carnet_existant' && result.carnet_id) {
        const added = onAppendVoiceNote(
          result.carnet_id,
          content,
          result.sources
        );
        if (added) {
          pulseTargetNotebook(result.carnet_id);
          return `Ajouté dans « ${added.notebookTitle} »`;
        }
      }

      // Create loose Post-it on workspace
      const firstLine = content.split('\n')[0]?.trim() || '';
      const stickyTitle =
        firstLine.length > 0 && firstLine.length <= 44
          ? firstLine
          : firstLine
            ? `${firstLine.slice(0, 40).trim()}…`
            : 'Note vocale';
      const colors: StickyColor[] = ['butter', 'mint', 'blush'];
      setLooseStickies((prev) => [
        ...prev,
        {
          id: `st-voc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          color: colors[prev.length % colors.length],
          inputMode: 'text',
          title: stickyTitle,
          body: content,
          strokes: [],
          webSources:
            result.sources && result.sources.length > 0
              ? result.sources
              : undefined,
        },
      ]);
      return 'Post-it ajouté sur l’espace de travail';
    }

    if (result.carnet_id) {
      const matched = notebooksRef.current.find(
        (nb) => nb.id === result.carnet_id
      );
      if (matched) {
        pulseTargetNotebook(matched.id);
        return `À propos de « ${matched.title} »`;
      }
    }
    return 'Réponse de Carnetier';
  };

  const shelfVoice = useShelfVoiceAssistant({
    getNotebooks: () => notebooksRef.current,
    onExecuteResult: executeShelfVoiceResult,
    onErrorNotice: showShelfVoiceNotice,
  });

  const handleAddLooseSticky = () => {
    setStickySortError(null);
    const colors: StickyColor[] = ['butter', 'mint', 'blush'];
    const nextColor = colors[looseStickies.length % colors.length];
    const newSticky: LooseStickyNote = {
      id: `st-bulk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      color: nextColor,
      inputMode: 'text',
      title: '',
      body: '',
      strokes: [],
    };
    setLooseStickies((prev) => [...prev, newSticky]);
  };

  const handleUpdateLooseSticky = (
    id: string,
    updates: Partial<LooseStickyNote>
  ) => {
    setStickySortError(null);
    setLooseStickies((prev) =>
      prev.map((st) => (st.id === id ? { ...st, ...updates } : st))
    );
  };

  const handleDeleteLooseSticky = (id: string) => {
    setStickySortError(null);
    setLooseStickies((prev) => prev.filter((st) => st.id !== id));
  };

  const handleTransferSticky = (
    sticky: LooseStickyNote,
    targetNotebookId?: string,
    newNotebookTitle?: string
  ) => {
    const rawContent = (sticky.title ? `${sticky.title}\n\n` : '') + (sticky.body || '');
    const cleanContent = rawContent.trim() || 'Note transférée';

    if (targetNotebookId) {
      const added = onAppendVoiceNote(targetNotebookId, cleanContent, sticky.webSources);
      handleDeleteLooseSticky(sticky.id);
      if (added) {
        pulseTargetNotebook(targetNotebookId);
        showShelfVoiceNotice(`Post-it transféré dans « ${added.notebookTitle} »`);
      }
    } else if (newNotebookTitle) {
      const created = onCreateNotebookWithOptions({
        title: newNotebookTitle.trim() || 'Nouveau carnet',
        initialContent: cleanContent,
        sources: sticky.webSources,
      });
      handleDeleteLooseSticky(sticky.id);
      pulseTargetNotebook(created.notebookId);
      showShelfVoiceNotice(`Nouveau carnet créé : « ${created.notebookTitle} »`);
    }
  };

  const handleUndoAutoSort = () => {
    if (!undoSortState) return;
    clearSortTimers();
    onRestoreNotebooksSnapshot(undoSortState.previousNotebooks);
    setLooseStickies(undoSortState.previousStickies);
    setFlyingStickies([]);
    setArrivedNotebookIds([]);
    setUndoSortState(null);
    setStickySortError(null);
  };

  const handleSortLooseStickies = async () => {
    if (isSortingStickies) return;
    setStickySortError(null);
    setIsSortingStickies(true);

    try {
      const results = await requestStickyAutoSort(looseStickies, notebooks);
      const stickyById = new Map(looseStickies.map((st) => [st.id, st]));
      const notebookById = new Map(notebooks.map((nb) => [nb.id, nb]));

      const appendEntries: SortedStickyAppendEntry[] = [];
      for (const res of results) {
        const sticky = stickyById.get(res.stickyId);
        if (!sticky || !hasStickyContent(sticky)) continue;
        const resolvedTargetId = notebookById.has(res.targetNotebookId)
          ? res.targetNotebookId
          : notebooks[0]?.id;
        if (!resolvedTargetId) continue;
        appendEntries.push({
          sticky,
          targetNotebookId: resolvedTargetId,
          suggestedTitle: res.suggestedTitle,
          cleanedText: res.cleanedText,
        });
      }

      if (appendEntries.length === 0) {
        throw new Error('Aucun Post-it prêt à être classé.');
      }

      clearSortTimers();

      const fallbackOriginX =
        typeof window !== 'undefined' ? window.innerWidth * 0.45 : 320;
      const fallbackOriginY =
        typeof window !== 'undefined' ? window.innerHeight * 0.65 : 420;
      const fallbackDestX =
        typeof window !== 'undefined' ? window.innerWidth * 0.5 : 400;
      const fallbackDestY = 180;

      const particles: FlyingStickyParticle[] = appendEntries.map((entry, idx) => {
        const cardRect =
          stickyCardRefs.current[entry.sticky.id]?.getBoundingClientRect();
        const spineRect =
          spineRefs.current[entry.targetNotebookId]?.getBoundingClientRect();

        const width = cardRect ? cardRect.width : 240;
        const height = cardRect ? cardRect.height : 140;
        const startX = cardRect ? cardRect.left : fallbackOriginX - width / 2;
        const startY = cardRect ? cardRect.top : fallbackOriginY - height / 2;

        const destCenterX = spineRect
          ? spineRect.left + spineRect.width / 2
          : fallbackDestX;
        const destCenterY = spineRect
          ? spineRect.top + spineRect.height * 0.45
          : fallbackDestY;

        const deltaX = destCenterX - (startX + width / 2);
        const deltaY = destCenterY - (startY + height / 2);
        const rotateDeg = (idx % 2 === 0 ? -1 : 1) * (6 + (idx % 3) * 3);

        return {
          id: entry.sticky.id,
          color: entry.sticky.color,
          title: entry.suggestedTitle || entry.sticky.title,
          body: entry.cleanedText || entry.sticky.body,
          hasStrokes: entry.sticky.strokes.length > 0,
          targetNotebookId: entry.targetNotebookId,
          startX,
          startY,
          width,
          height,
          deltaX,
          deltaY,
          rotateDeg,
          delaySec: idx * 0.09,
        };
      });

      const previousStickies = [...looseStickies];
      const sortedIds = new Set(appendEntries.map((e) => e.sticky.id));
      const previousNotebooks = onAppendSortedStickies(appendEntries);

      setLooseStickies((prev) => prev.filter((st) => !sortedIds.has(st.id)));
      setFlyingStickies(particles);

      particles.forEach((p) => {
        const landMs = Math.round((0.58 + p.delaySec) * 1000);
        const pulseTimer = window.setTimeout(() => {
          setArrivedNotebookIds((prev) =>
            prev.includes(p.targetNotebookId) ? prev : [...prev, p.targetNotebookId]
          );
          const clearPulseTimer = window.setTimeout(() => {
            setArrivedNotebookIds((prev) =>
              prev.filter((id) => id !== p.targetNotebookId)
            );
          }, 900);
          sortTimersRef.current.push(clearPulseTimer);
        }, landMs);
        sortTimersRef.current.push(pulseTimer);
      });

      const lastParticleDoneMs = Math.round(
        (0.75 + Math.max(0, particles.length - 1) * 0.09) * 1000
      );
      const clearFlyingTimer = window.setTimeout(() => {
        setFlyingStickies([]);
      }, lastParticleDoneMs);
      sortTimersRef.current.push(clearFlyingTimer);

      const targetTitles = Array.from(
        new Set(
          appendEntries
            .map((e) => notebookById.get(e.targetNotebookId)?.title)
            .filter((t): t is string => Boolean(t))
        )
      );
      const targetSummary =
        targetTitles.length === 1
          ? `dans « ${targetTitles[0]} »`
          : `dans ${targetTitles.length} carnets`;

      setUndoSortState({
        previousNotebooks,
        previousStickies,
        sortedCount: appendEntries.length,
        targetSummary,
        secondsLeft: 5,
      });
    } catch (err) {
      setStickySortError(
        err instanceof Error
          ? err.message
          : 'Impossible de classer les Post-its pour le moment.'
      );
    } finally {
      setIsSortingStickies(false);
    }
  };

  const pointerDragRef = useRef<{
    nbId: string;
    poolIds: string[];
    sourceCategory: string;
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

  const toggleCommandsCollapsed = () => {
    setCommandsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COMMANDS_COLLAPSED_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const updateWallStyle = (next: WallBackgroundStyle) => {
    setWallError(null);
    try {
      saveDefaultShelfWall(next);
      setWallStyle(next);
    } catch {
      setWallError("L'image est trop lourde pour le stockage local.");
    }
  };

  const updateShelfCategoryWall = (
    category: string,
    next: WallBackgroundStyle | null
  ) => {
    setWallError(null);
    const updated = { ...shelfWallsByCategory };
    if (next === null) {
      delete updated[category];
    } else {
      updated[category] = next;
    }
    try {
      saveShelfWallOverrides(updated);
      setShelfWallsByCategory(updated);
    } catch {
      setWallError("L'image est trop lourde pour le stockage local.");
    }
  };

  const resetAllShelfWalls = () => {
    setWallError(null);
    try {
      saveShelfWallOverrides({});
      setShelfWallsByCategory({});
    } catch {
      setWallError('Impossible de réinitialiser les fonds.');
    }
  };

  const updateAppBgStyle = (next: WallBackgroundStyle) => {
    setAppBgError(null);
    try {
      saveAppBackground(next);
      setAppBgStyle(next);
    } catch {
      setAppBgError("L'image est trop lourde pour le stockage local.");
    }
  };

  const openWallPhotoPicker = (targetCategory: string | null) => {
    shelfWallPhotoTargetRef.current = targetCategory;
    wallFileInputRef.current?.click();
  };

  const handleWallPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetCategory = shelfWallPhotoTargetRef.current;
    shelfWallPhotoTargetRef.current = null;
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1200, 0.8);
      if (targetCategory) {
        const current = shelfWallsByCategory[targetCategory] || wallStyle;
        updateShelfCategoryWall(targetCategory, {
          mode: 'photo',
          presetId: current.presetId,
          photoDataUrl: dataUrl,
        });
      } else {
        updateWallStyle({
          mode: 'photo',
          presetId: wallStyle.presetId,
          photoDataUrl: dataUrl,
        });
      }
    } catch {
      setWallError('Impossible de charger cette photo.');
    }
  };

  const handleAppBgPhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1400, 0.8);
      updateAppBgStyle({
        mode: 'photo',
        presetId: appBgStyle.presetId,
        photoDataUrl: dataUrl,
      });
    } catch {
      setAppBgError('Impossible de charger cette photo.');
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
      setCoverPhotoError('Impossible de charger cette photo.');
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

  const getWallStyleForCategory = (category?: string): WallBackgroundStyle =>
    (category && shelfWallsByCategory[category]) || wallStyle;

  const getResolvedWallForCategory = (category?: string) =>
    resolveBackgroundStyle(
      getWallStyleForCategory(category),
      WALL_PRESETS,
      'night-slate'
    );

  const appBgResolved = resolveBackgroundStyle(
    appBgStyle,
    APP_BG_PRESETS,
    'paper-rose'
  );

  useEffect(() => {
    if (!showHeaderTools) return;
    const handleOutside = (e: PointerEvent) => {
      if (
        headerToolsRef.current &&
        !headerToolsRef.current.contains(e.target as Node)
      ) {
        setShowHeaderTools(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [showHeaderTools]);

  useEffect(() => {
    if (!isResizingShelf) return;

    const handleMove = (e: PointerEvent) => {
      const st = shelfResizeRef.current;
      if (!st) return;
      e.preventDefault();
      const next = Math.round(
        Math.min(st.maxWidth, Math.max(180, st.origWidth + (e.clientX - st.startX)))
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
      Math.round((parentRect?.width ?? window.innerWidth - 32) - 4)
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

  const matchesSearch = (nb: Notebook): boolean => {
    if (!normalizedQuery) return true;
    const inTitle = nb.title.toLowerCase().includes(normalizedQuery);
    if (inTitle) return true;
    return nb.pages.some(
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
  };

  const activeNotebook = useMemo(() => {
    if (!selectedNotebookId) return null;
    return notebooks.find((n) => n.id === selectedNotebookId) || null;
  }, [notebooks, selectedNotebookId]);

  const activeShelfNotebooks = useMemo(() => {
    if (!activeNotebook) return [];
    return notebooks.filter(
      (nb) =>
        nb.category === activeNotebook.category &&
        (nb.id === activeNotebook.id || matchesSearch(nb))
    );
  }, [notebooks, activeNotebook, normalizedQuery]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (list.length <= 6) return list;
    const activeIdx = list.findIndex((p) => p.id === activeNotebook.activePageId);
    if (activeIdx >= 6) {
      const start = Math.max(0, Math.min(activeIdx - 5, list.length - 6));
      return list.slice(start, start + 6);
    }
    return list.slice(0, 6);
  }, [activeNotebook, normalizedQuery]);

  // All shelves to display in Multi-Shelf Overview (Image 2)
  const shelfGroups = useMemo(() => {
    const knownCats = [...categories];
    for (const nb of notebooks) {
      if (nb.category && !knownCats.includes(nb.category)) {
        knownCats.push(nb.category);
      }
    }
    const groups = knownCats.map((cat) => ({
      category: cat,
      items: notebooks.filter((nb) => nb.category === cat && matchesSearch(nb)),
    }));
    const uncategorized = notebooks.filter(
      (nb) => !nb.category && matchesSearch(nb)
    );
    if (uncategorized.length > 0) {
      groups.push({ category: 'Autres carnets', items: uncategorized });
    }
    if (normalizedQuery) {
      return groups.filter((g) => g.items.length > 0);
    }
    return groups;
  }, [categories, notebooks, normalizedQuery]); // eslint-disable-line react-hooks/exhaustive-deps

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
    setNewShelfName('');
    setShowNewShelfModal(false);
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
      const dist = Math.hypot(dx, dy);

      if (!st.isDragging) {
        if (dist > 7) {
          const snapshot = st.poolIds
            .map((id) => {
              const el = spineRefs.current[id];
              if (!el) return null;
              const r = el.getBoundingClientRect();
              return { id, centerX: r.left + r.width / 2, width: r.width };
            })
            .filter(
              (item): item is { id: string; centerX: number; width: number } =>
                item !== null
            );

          st.rects = snapshot;
          st.isDragging = true;
          const ownRect = snapshot.find((r) => r.id === st.nbId);
          setDraggedWidth(ownRect?.width || 64);
          setDraggingPoolIds(st.poolIds);
          setDraggingNbId(st.nbId);
          setDragSourceCategory(st.sourceCategory);
          setDropTargetNbId(st.nbId);
          hoveredShelfCatRef.current = st.sourceCategory;
          setHoveredShelfCategory(st.sourceCategory);
        } else {
          return;
        }
      }

      e.preventDefault();
      setDragTranslate({ x: dx, y: dy });

      // Identify the shelf currently under the pointer
      const elemUnder = document.elementFromPoint(e.clientX, e.clientY);
      const shelfEl = elemUnder?.closest('[data-shelf-category]');
      const targetCat = shelfEl?.getAttribute('data-shelf-category') || null;

      if (targetCat !== hoveredShelfCatRef.current) {
        hoveredShelfCatRef.current = targetCat;
        setHoveredShelfCategory(targetCat);
      }

      // Check if hovering over a specific notebook on that shelf
      const spineEl = elemUnder?.closest('[data-notebook-id]');
      const hoveredBookId = spineEl?.getAttribute('data-notebook-id') || null;

      if (targetCat === st.sourceCategory && st.rects.length > 0) {
        const ownRect = st.rects.find((r) => r.id === st.nbId);
        if (ownRect) {
          const movedCenterX = ownRect.centerX + dx;
          let closest = st.rects[0];
          let minDist = Math.abs(movedCenterX - closest.centerX);

          for (let i = 1; i < st.rects.length; i++) {
            const candidate = st.rects[i];
            const d = Math.abs(movedCenterX - candidate.centerX);
            if (d < minDist) {
              minDist = d;
              closest = candidate;
            }
          }

          if (closest.id !== st.currentTargetId) {
            st.currentTargetId = closest.id;
            setDropTargetNbId(closest.id);
          }
        }
      } else if (hoveredBookId && hoveredBookId !== st.nbId) {
        st.currentTargetId = hoveredBookId;
        setDropTargetNbId(hoveredBookId);
      } else {
        st.currentTargetId = '';
        setDropTargetNbId(null);
      }
    };

    const handleWinTouchMove = (e: TouchEvent) => {
      if (pointerDragRef.current?.isDragging) {
        e.preventDefault();
      }
    };

    const finishDrag = () => {
      const st = pointerDragRef.current;
      const targetShelf = hoveredShelfCatRef.current;

      pointerDragRef.current = null;
      hoveredShelfCatRef.current = null;
      setIsTrackingDrag(false);
      setDraggingNbId(null);
      setDraggingPoolIds([]);
      setDragTranslate({ x: 0, y: 0 });
      setDropTargetNbId(null);
      setDragSourceCategory(null);
      setHoveredShelfCategory(null);

      if (st?.isDragging) {
        suppressNextClickRef.current = true;
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 150);

        if (targetShelf && targetShelf !== st.sourceCategory) {
          onMoveNotebookRef.current(
            st.nbId,
            targetShelf,
            st.currentTargetId && st.currentTargetId !== st.nbId
              ? st.currentTargetId
              : undefined
          );
          pulseTargetNotebook(st.nbId);
          const movingBook = notebooksRef.current.find((n) => n.id === st.nbId);
          showShelfVoiceNotice(
            `« ${movingBook?.title || 'Carnet'} » déplacé vers l'étagère « ${targetShelf} »`
          );
        } else if (st.currentTargetId && st.currentTargetId !== st.nbId) {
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
  }, [isTrackingDrag]);

  const handleSpinePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    nb: Notebook,
    poolIds: string[]
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerDragRef.current = {
      nbId: nb.id,
      poolIds,
      sourceCategory: nb.category || 'Autres carnets',
      startX: e.clientX,
      startY: e.clientY,
      isDragging: false,
      currentTargetId: nb.id,
      rects: [],
    };
    setIsTrackingDrag(true);
  };

  const handleHtml5DragStart = (
    e: React.DragEvent<HTMLButtonElement>,
    nb: Notebook
  ) => {
    e.dataTransfer.setData('application/carnetier-notebook-id', nb.id);
    e.dataTransfer.setData('text/plain', nb.id);
    e.dataTransfer.effectAllowed = 'move';
    const cat = nb.category || 'Autres carnets';
    setDraggingNbId(nb.id);
    setDragSourceCategory(cat);
    hoveredShelfCatRef.current = cat;
    setHoveredShelfCategory(cat);
  };

  const handleHtml5DragEnd = () => {
    setDraggingNbId(null);
    setDragSourceCategory(null);
    setHoveredShelfCategory(null);
    hoveredShelfCatRef.current = null;
    setDropTargetNbId(null);
    suppressNextClickRef.current = true;
    setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 150);
  };

  const handleHtml5ShelfDragOver = (
    e: React.DragEvent<HTMLElement>,
    category: string
  ) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (hoveredShelfCatRef.current !== category) {
      hoveredShelfCatRef.current = category;
      setHoveredShelfCategory(category);
    }
  };

  const handleHtml5ShelfDrop = (
    e: React.DragEvent<HTMLElement>,
    targetCategory: string
  ) => {
    e.preventDefault();
    const nbId =
      e.dataTransfer.getData('application/carnetier-notebook-id') ||
      draggingNbId;
    if (!nbId) return;
    const sourceCat = dragSourceCategory;

    if (targetCategory && targetCategory !== sourceCat) {
      onMoveNotebookRef.current(nbId, targetCategory);
      pulseTargetNotebook(nbId);
      const movingBook = notebooksRef.current.find((n) => n.id === nbId);
      showShelfVoiceNotice(
        `« ${movingBook?.title || 'Carnet'} » déplacé vers l'étagère « ${targetCategory} »`
      );
    }
    handleHtml5DragEnd();
  };

  const renderRealisticSpine = (nb: Notebook, idx: number, poolIds: string[]) => {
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
    const isInSamePool = draggingPoolIds.includes(nb.id);
    const dragIdx =
      draggingNbId && isInSamePool ? draggingPoolIds.indexOf(draggingNbId) : -1;
    const hoverIdx =
      dropTargetNbId && isInSamePool ? draggingPoolIds.indexOf(dropTargetNbId) : -1;

    let siblingShiftX = 0;
    if (
      dragIdx !== -1 &&
      hoverIdx !== -1 &&
      !isDraggingThis &&
      hoveredShelfCategory === dragSourceCategory
    ) {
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
            transform: `translate3d(${dragTranslate.x}px, ${dragTranslate.y}px, 0) scale(1.06) rotate(3deg)`,
            opacity: 0.78,
            zIndex: 50,
            pointerEvents: 'none',
          }
        : siblingShiftX !== 0
          ? {
              transform: `translate3d(${siblingShiftX}px, 0, 0)`,
            }
          : {}),
    };

    const isArrivedTarget = arrivedNotebookIds.includes(nb.id);
    const detectedThemes = nb.detectedThemes || [];
    const roleMeta = getPersonalityMeta(nb.personalityId);
    const spineTooltip = [
      `${nb.title} (${roleMeta.label})`,
      detectedThemes.length > 0
        ? `Thèmes : ${detectedThemes.map((t) => t.label).join(', ')}`
        : '',
      'Cliquer pour sélectionner, glisser pour déplacer ou réorganiser',
    ]
      .filter(Boolean)
      .join(' — ');

    return (
      <button
        key={nb.id}
        ref={(el) => {
          spineRefs.current[nb.id] = el;
        }}
        type="button"
        draggable
        data-notebook-id={nb.id}
        aria-current={isSelected ? 'true' : undefined}
        style={dragTransformStyle}
        onDragStart={(e) => handleHtml5DragStart(e, nb)}
        onDragEnd={handleHtml5DragEnd}
        onPointerDown={(e) => handleSpinePointerDown(e, nb, poolIds)}
        onClick={() => {
          if (suppressNextClickRef.current) return;
          if (isSelected) {
            onOpenNotebook(nb.id, nb.defaultMode);
          } else {
            onSelectNotebook(nb.id);
          }
        }}
        onDoubleClick={() => {
          if (suppressNextClickRef.current) return;
          onOpenNotebook(nb.id, nb.defaultMode);
        }}
        title={spineTooltip}
        className={`group relative flex flex-col items-center ${getSpineDimensions(
          nb
        )} pt-1.5 sm:pt-2 rounded-t-[6px] rounded-b-[2px] ${
          style.bgClass
        } ${style.textClass} ${
          style.hasBorder && !hasCustomPhoto
            ? 'border border-light-outline-variant'
            : 'border-l border-white/20 border-r border-black/25'
        } book-shadow select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary ${
          isDraggingThis
            ? 'cursor-grabbing shadow-2xl ring-2 ring-light-primary transition-none'
            : 'cursor-grab transition-all duration-300 ease-out'
        } ${
          isArrivedTarget && !isDraggingThis
            ? '-translate-y-3 scale-[1.05] ring-2 ring-light-primary ring-offset-2 ring-offset-light-surface-container-low shadow-2xl'
            : isSelected && !isDraggingThis
              ? '-translate-y-2 sm:-translate-y-2.5 ring-2 ring-light-primary ring-offset-1 sm:ring-offset-2 ring-offset-light-surface-container-low'
              : !isDraggingThis
                ? 'hover:-translate-y-1.5'
                : ''
        }`}
      >
        {/* Subtle AI-detected colored section/theme bookmarks peeking at top */}
        {detectedThemes.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-3.5 sm:-top-4 left-1.5 right-3 flex items-end justify-center gap-[2px] z-0"
          >
            {detectedThemes.slice(0, 5).map((theme, tIdx) => (
              <span
                key={`${nb.id}-theme-tab-${tIdx}`}
                title={theme.label}
                style={{
                  backgroundColor: theme.colorHex,
                  height: tIdx % 2 === 0 ? '9px' : '12px',
                }}
                className="w-1.5 sm:w-2 rounded-t-[2px] border border-black/20 shadow-2xs transition-transform duration-200 group-hover:-translate-y-0.5"
              />
            ))}
          </div>
        )}

        {/* Top paper edges block peeking above cover lip */}
        <span
          aria-hidden="true"
          className="book-pages-top relative z-10 w-[82%] h-1.5 sm:h-2 -mt-2.5 sm:-mt-3 mb-1 rounded-t-[2px] border-x border-t border-black/15 shrink-0"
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
          {hasPaperPlate ? (
            <span className="inline-flex items-center justify-center px-1 py-2 rounded-[3px] bg-light-surface/95 text-light-on-surface border border-shelf-oak-edge/60 shadow-inner max-h-[145px] sm:max-h-[172px]">
              <span className="spine-text font-headline text-label-sm sm:text-label-lg whitespace-nowrap max-h-[126px] sm:max-h-[152px] truncate">
                {nb.title}
              </span>
            </span>
          ) : (
            <span
              className={`spine-text font-headline text-label-sm sm:text-label-lg whitespace-nowrap max-h-[138px] sm:max-h-[164px] truncate ${style.textClass} drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)]`}
            >
              {nb.title}
            </span>
          )}
        </div>

        {/* Bottom page count & lower raised band */}
        <div className="relative z-10 w-full flex flex-col items-center gap-1 pb-1.5 sm:pb-2 shrink-0">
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
          <span
            aria-hidden="true"
            className="w-full h-[3px] sm:h-1 border-y border-black/20 bg-white/15"
          />
        </div>
      </button>
    );
  };

  const renderNewShelfModal = () =>
    showNewShelfModal ? (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-light-surface-dim/75 backdrop-blur-xs"
        onClick={() => setShowNewShelfModal(false)}
      >
        <form
          onSubmit={handleCreateShelf}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-shelf-modal-title"
          className="w-full max-w-sm rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="new-shelf-modal-title"
              className="font-headline text-title-lg text-light-on-surface"
            >
              Nouvelle étagère
            </h2>
            <button
              type="button"
              onClick={() => setShowNewShelfModal(false)}
              aria-label="Fermer"
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
          <input
            type="text"
            autoFocus
            value={newShelfName}
            onChange={(e) => setNewShelfName(e.target.value)}
            placeholder="Ex : Bureau, Recettes, Projets..."
            className="w-full h-11 px-3.5 rounded-lg bg-light-surface-container-low border border-light-outline-variant font-body text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewShelfModal(false)}
              className="h-10 px-4 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant font-label text-label-sm"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={!newShelfName.trim()}
              className="h-10 px-5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-45 font-label text-label-sm"
            >
              Créer l&apos;étagère
            </button>
          </div>
        </form>
      </div>
    ) : null;

  /* =========================================================
   * MULTI-SHELF LIBRARY (Etagères.png) & OPEN NOTEBOOK (Carnet ouvert.png)
   * =======================================================*/
  const activePoolIds = activeShelfNotebooks.map((n) => n.id);

  return (
    <div
      style={appBgResolved.css}
      className="min-h-screen flex flex-col text-light-on-surface transition-[background] duration-150"
    >
      <input
        ref={wallFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleWallPhotoChange}
        className="hidden"
      />
      <input
        ref={appBgFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAppBgPhotoChange}
        className="hidden"
      />
      <input
        ref={coverPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleNotebookCoverPhotoChange}
        className="hidden"
      />

      {/* Unified Top Header (Images 2 & 3 — Zero duplicate commands) */}
      <header className="sticky top-0 z-20 bg-light-surface/95 backdrop-blur-xs border-b border-light-outline-variant px-3 sm:px-6 py-2 sm:py-2.5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 sm:gap-4">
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
                title="Ouvrir sauvegarde et export"
                className="font-mono text-[11px] text-light-on-surface-variant hover:text-light-primary flex items-center gap-1 tabular-nums transition-colors"
              >
                <span className="material-symbols-outlined text-[13px] text-light-tertiary">
                  offline_pin
                </span>
                <span>
                  {notebooks.length} {notebooks.length > 1 ? 'carnets' : 'carnet'} · Hors ligne
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-1 justify-end sm:max-w-2xl">
            <form
              role="search"
              onSubmit={(e) => e.preventDefault()}
              className="flex items-center flex-1 min-w-[120px] sm:max-w-xs min-h-[36px] pl-3 pr-1.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant focus-within:border-light-primary transition-colors"
            >
              <input
                id="search-input-pc"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                aria-label="Rechercher un carnet ou une note"
                placeholder="Rechercher..."
                className="flex-1 min-w-0 bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:ring-0"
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

            {/* Talk to Carnetier (Hands-Free Shelf Voice Assistant) */}
            <button
              type="button"
              onClick={shelfVoice.toggle}
              aria-pressed={shelfVoice.isActive}
              aria-label={
                shelfVoice.isActive
                  ? 'Arrêter l’assistant vocal Carnetier'
                  : 'Parler à Carnetier'
              }
              title={
                shelfVoice.isActive
                  ? 'Arrêter l’échange vocal mains libres'
                  : 'Parler à Carnetier : dicter une note rapide ou poser une question sur vos carnets'
              }
              className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full border shadow-2xs transition-all shrink-0 ${
                shelfVoice.isActive
                  ? 'bg-[#2F5D50] text-white border-[#2F5D50] animate-pulse'
                  : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary hover:text-light-primary'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[18px] ${
                  shelfVoice.isActive ? '' : 'text-light-primary'
                }`}
                aria-hidden="true"
              >
                {shelfVoice.isActive ? 'stop_circle' : 'mic'}
              </span>
              <span className="hidden md:inline font-label text-xs whitespace-nowrap">
                {shelfVoice.isActive ? 'Stop vocal' : 'Parler à Carnetier'}
              </span>
            </button>

            {/* Guide Button */}
            <button
              type="button"
              onClick={onOpenGuideModal}
              aria-label="Mode d'emploi"
              title="Mode d'emploi"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">help_outline</span>
            </button>

            {/* Settings Popover (Wall background, Backup, Install PWA — no duplicates) */}
            <div ref={headerToolsRef} className="relative">
              <button
                type="button"
                onClick={() => setShowHeaderTools((v) => !v)}
                aria-expanded={showHeaderTools}
                aria-label="Options de l'étagère et sauvegarde"
                title="Fond du mur, sauvegarde et installation"
                className={`inline-flex items-center justify-center w-9 h-9 rounded-full border transition-colors shrink-0 ${
                  showHeaderTools
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant hover:border-light-primary hover:text-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">tune</span>
              </button>

              {showHeaderTools && (
                <div className="absolute right-0 top-11 z-50 w-76 max-w-[calc(100vw-24px)] rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-3.5 flex flex-col gap-3 max-h-[82vh] overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <span className="font-headline text-title-sm text-light-on-surface">
                      Réglages &amp; Apparence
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

                  {/* Fond de l'application */}
                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Fond de l&apos;application
                    </span>
                    <div className="grid grid-cols-6 gap-1.5">
                      {APP_BG_PRESETS.map((preset) => {
                        const selected =
                          appBgStyle.mode === 'preset' &&
                          appBgStyle.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              updateAppBgStyle({ mode: 'preset', presetId: preset.id })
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
                          value={appBgStyle.customColor || '#FFF8F6'}
                          onChange={(e) =>
                            updateAppBgStyle({
                              mode: 'custom-color',
                              presetId: appBgStyle.presetId,
                              customColor: e.target.value,
                            })
                          }
                          className="w-6 h-6 rounded border border-light-outline-variant cursor-pointer bg-transparent p-0"
                        />
                        <span>Couleur</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => appBgFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface hover:bg-light-surface-container-high font-label text-label-sm"
                      >
                        <span className="material-symbols-outlined text-[15px] text-light-primary">
                          add_photo_alternate
                        </span>
                        <span>Photo...</span>
                      </button>
                    </div>
                    {appBgStyle.mode === 'photo' && (
                      <button
                        type="button"
                        onClick={() =>
                          updateAppBgStyle({ mode: 'preset', presetId: 'paper-rose' })
                        }
                        className="w-full py-1 rounded-full border border-light-outline-variant text-light-error hover:bg-light-surface-container font-label text-xs"
                      >
                        Retirer la photo de fond
                      </button>
                    )}
                    {appBgError && (
                      <p className="font-body text-xs text-light-error">{appBgError}</p>
                    )}
                  </div>

                  <div className="h-px bg-light-outline-variant/60" />

                  {/* Fond par défaut des étagères */}
                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Fond des étagères (par défaut)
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
                          value={wallStyle.customColor || '#2E3742'}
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
                        onClick={() => openWallPhotoPicker(null)}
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
                          updateWallStyle({ mode: 'preset', presetId: 'night-slate' })
                        }
                        className="w-full py-1 rounded-full border border-light-outline-variant text-light-error hover:bg-light-surface-container font-label text-xs"
                      >
                        Retirer la photo par défaut
                      </button>
                    )}
                    {Object.keys(shelfWallsByCategory).length > 0 && (
                      <button
                        type="button"
                        onClick={resetAllShelfWalls}
                        className="w-full py-1 rounded-full border border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary font-label text-xs"
                      >
                        Uniformiser toutes les étagères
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
                        onOpenBackupModal();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-light-surface-container flex items-center gap-2 font-label text-label-sm text-light-on-surface text-left"
                    >
                      <span className="material-symbols-outlined text-[17px] text-light-tertiary">
                        save
                      </span>
                      <span>Sauvegarde et export</span>
                    </button>
                    <div className="pt-1">
                      <PWAInstallButton variant="inline" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Cloud & Account Button */}
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              aria-label="Mon compte et synchronisation Cloud"
              title={
                cloudUser
                  ? `Connecté en tant que ${cloudUser.email} (${cloudUser.plan.toUpperCase()})`
                  : 'Compte & Synchronisation Cloud'
              }
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full border text-label-sm font-medium transition-all shrink-0 ${
                cloudUser
                  ? 'bg-light-primary/10 border-light-primary/40 text-light-primary hover:bg-light-primary/20 shadow-2xs'
                  : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface hover:border-light-primary'
              }`}
            >
              <span className={`material-symbols-outlined text-[18px] ${isCloudSyncing ? 'animate-spin' : ''}`}>
                {isCloudSyncing ? 'sync' : cloudUser ? 'cloud_done' : 'cloud_sync'}
              </span>
              <span className="hidden sm:inline text-[12px]">
                {cloudUser ? cloudUser.display_name.split(' ')[0] : 'Cloud'}
              </span>
            </button>

            {/* Primary CTA: Nouvelle étagère */}
            <button
              type="button"
              onClick={() => {
                setNewShelfName('');
                setShowNewShelfModal(true);
              }}
              aria-label="Nouvelle étagère"
              title="Nouvelle étagère"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary shadow-xs hover:bg-light-primary-container active:scale-[0.98] transition-all shrink-0"
            >
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                add
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 px-3 sm:px-6 py-4 sm:py-5">
        <div className="max-w-6xl mx-auto flex flex-col gap-4">
          {!activeNotebook ? (
            /* =====================================================
             * STATE B: MULTI-SHELF LIBRARY GRID + LOOSE POST-ITS
             * ===================================================*/
            <>
              {shelfGroups.length === 0 ? (
                <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-8 flex flex-col items-center text-center gap-3">
                  <span className="material-symbols-outlined text-[34px] text-light-outline">
                    menu_book
                  </span>
                  <div className="flex flex-col gap-1">
                    <h2 className="font-headline text-title-lg text-light-on-surface">
                      {searchQuery
                        ? 'Aucun carnet trouvé pour cette recherche'
                        : 'Votre bibliothèque est vide'}
                    </h2>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      {searchQuery
                        ? 'Essayez un autre mot-clé ou effacez la recherche.'
                        : 'Créez une étagère ou posez votre premier carnet.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => onSearchChange('')}
                        className="min-h-[38px] px-4 py-1.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant font-label text-label-sm"
                      >
                        Effacer la recherche
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenNewModal(categories[0])}
                      className="min-h-[38px] px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm"
                    >
                      Créer un carnet
                    </button>
                  </div>
                </section>
              ) : (
                <section
                  aria-label="Toutes vos étagères de carnets"
                  className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-start"
                >
                  {shelfGroups.map(({ category, items }) => {
                    const poolIds = items.map((n) => n.id);
                    const canDeleteShelf = categories.includes(category);
                    const shelfResolved = getResolvedWallForCategory(category);
                    const hasCustomShelfWall = Boolean(shelfWallsByCategory[category]);
                    const isShelfHovered = Boolean(
                      draggingNbId && hoveredShelfCategory === category
                    );
                    const isSourceShelf = dragSourceCategory === category;
                    return (
                      <div
                        key={category}
                        data-shelf-category={category}
                        onDragOver={(e) => handleHtml5ShelfDragOver(e, category)}
                        onDrop={(e) => handleHtml5ShelfDrop(e, category)}
                        className={`flex flex-col min-w-0 rounded-xl transition-all duration-200 ${
                          isShelfHovered
                            ? 'ring-2 ring-light-primary/80 ring-offset-2 ring-offset-light-surface-container-low shadow-xl scale-[1.008]'
                            : ''
                        }`}
                      >
                        <div
                          style={shelfResolved.css}
                          className={`relative pt-5 sm:pt-6 px-3 rounded-t-xl border-x border-t border-light-outline-variant overflow-x-auto transition-colors duration-200 ${
                            isShelfHovered ? 'bg-light-primary/5' : ''
                          }`}
                        >
                          <div className="flex items-end justify-start gap-[3px] pb-0.5 min-w-max">
                            {items.map((nb, idx) =>
                              renderRealisticSpine(nb, idx, poolIds)
                            )}

                            {/* Emplacement de dépôt en pointillés lumineux */}
                            {isShelfHovered && !isSourceShelf && (
                              <div
                                aria-hidden="true"
                                className="ml-1 flex flex-col items-center justify-center w-12 sm:w-16 h-48 sm:h-56 rounded-t-[6px] border-2 border-dashed border-light-primary bg-light-primary/20 text-light-primary animate-pulse shrink-0 shadow-inner select-none pointer-events-none"
                              >
                                <span className="material-symbols-outlined text-[26px]">
                                  arrow_downward
                                </span>
                                <span className="text-[10px] font-semibold mt-1 text-center px-1 leading-tight tracking-tight">
                                  Déposer ici
                                </span>
                              </div>
                            )}

                            {/* Ghost Spine Slot: Poser un carnet sur cette étagère */}
                            <button
                              type="button"
                              onClick={() =>
                                onOpenNewModal(
                                  canDeleteShelf ? category : undefined
                                )
                              }
                              aria-label={`Poser un nouveau carnet sur ${category}`}
                              title={`Poser un nouveau carnet sur « ${category} »`}
                              className={`ml-1 flex flex-col items-center justify-center w-11 sm:w-14 h-44 sm:h-52 rounded-t-[6px] border-2 border-dashed transition-colors shrink-0 ${
                                shelfResolved.isDark
                                  ? 'border-white/40 text-white/85 bg-black/10 hover:border-white hover:bg-black/20'
                                  : 'border-light-outline-variant text-light-on-surface-variant bg-white/25 hover:border-light-primary hover:text-light-primary hover:bg-light-surface-container-lowest'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[22px]">
                                add
                              </span>
                            </button>
                          </div>
                        </div>

                        {/* European Oak Shelf Plank + Centered Shelf Plaque */}
                        <div className="relative -mt-1.5">
                          <div
                            style={getOakPlankTopStyle()}
                            className="h-3 sm:h-3.5 oak-plank-top rounded-t-sm border-t border-white/30"
                          />
                          <div
                            style={getOakPlankEdgeStyle()}
                            className="h-2.5 sm:h-3 oak-plank-edge rounded-b-md shelf-shadow"
                          />
                          {/* Centered Category Label Pill on Oak Plank */}
                          <div className="relative -mt-4 flex justify-center pointer-events-none">
                            <div className="group pointer-events-auto inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-light-surface-container-lowest/95 border border-light-outline-variant shadow-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setWallError(null);
                                  setEditingShelfWallCategory(category);
                                }}
                                aria-label={`Personnaliser le fond de l'étagère ${category}`}
                                title={`Fond de l'étagère « ${category} »`}
                                className={`w-4 h-4 -ml-0.5 rounded-full inline-flex items-center justify-center transition-opacity ${
                                  hasCustomShelfWall
                                    ? 'text-light-primary opacity-95'
                                    : 'text-light-on-surface-variant opacity-55 group-hover:opacity-100 hover:text-light-primary'
                                }`}
                              >
                                <span className="material-symbols-outlined text-[13px]">
                                  wallpaper
                                </span>
                              </button>
                              <span className="font-label text-label-sm text-light-on-surface whitespace-nowrap">
                                {category}
                              </span>
                              {canDeleteShelf && (
                                <button
                                  type="button"
                                  onClick={() => openDeleteShelfConfirm(category)}
                                  aria-label={`Supprimer l'étagère ${category}`}
                                  title={`Supprimer l'étagère ${category}`}
                                  className="w-4 h-4 -mr-1 rounded-full inline-flex items-center justify-center text-light-on-surface-variant opacity-55 group-hover:opacity-100 hover:bg-light-surface-container hover:text-light-error transition-opacity"
                                >
                                  <span className="material-symbols-outlined text-[12px]">
                                    close
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

              <LooseStickiesWorkspace
                stickies={looseStickies}
                hasNotebooks={notebooks.length > 0}
                notebooks={notebooks}
                isSorting={isSortingStickies}
                errorMessage={stickySortError}
                stickyCardRefs={stickyCardRefs}
                onAddSticky={handleAddLooseSticky}
                onUpdateSticky={handleUpdateLooseSticky}
                onDeleteSticky={handleDeleteLooseSticky}
                onSortStickies={handleSortLooseStickies}
                onTransferSticky={handleTransferSticky}
              />
            </>
          ) : (
            /* =====================================================
             * STATE C: SELECTED / OPEN NOTEBOOK WORKSPACE (Image 3)
             * ===================================================*/
            (() => {
              const activeShelfCategory = activeNotebook.category || 'Autres carnets';
              const activeShelfResolved = getResolvedWallForCategory(
                activeNotebook.category
              );
              const hasCustomActiveShelfWall = Boolean(
                activeNotebook.category &&
                  shelfWallsByCategory[activeNotebook.category]
              );
              const isActiveShelfHovered = Boolean(
                draggingNbId && hoveredShelfCategory === activeShelfCategory
              );
              const isSourceOfActive = dragSourceCategory === activeShelfCategory;
              return (
            <>
              {/* Active Notebook's Resizable Shelf */}
              <section
                ref={shelfSectionRef}
                data-shelf-category={activeShelfCategory}
                onDragOver={(e) => handleHtml5ShelfDragOver(e, activeShelfCategory)}
                onDrop={(e) => handleHtml5ShelfDrop(e, activeShelfCategory)}
                aria-label={`Étagère ${activeShelfCategory}`}
                style={
                  customShelfWidth !== null
                    ? { width: `${customShelfWidth}px`, maxWidth: '100%' }
                    : undefined
                }
                className={`relative flex flex-col min-w-0 rounded-xl transition-all duration-200 ${
                  customShelfWidth !== null ? '' : 'w-full'
                } ${
                  isActiveShelfHovered
                    ? 'ring-2 ring-light-primary/80 ring-offset-2 ring-offset-light-surface-container-low shadow-xl scale-[1.008]'
                    : ''
                }`}
              >
                <div className="relative">
                  <div
                    style={activeShelfResolved.css}
                    className={`relative pt-5 sm:pt-7 px-3 pr-4 rounded-t-xl border-x border-t border-light-outline-variant overflow-x-auto transition-colors duration-150 ${
                      isActiveShelfHovered ? 'bg-light-primary/5' : ''
                    }`}
                  >
                    <div className="flex items-end justify-start gap-[3px] pb-0.5 min-w-max">
                      {activeShelfNotebooks.map((nb, idx) =>
                        renderRealisticSpine(nb, idx, activePoolIds)
                      )}

                      {/* Drop Zone Placeholder in Dashed Amber/Primary Style */}
                      {isActiveShelfHovered && !isSourceOfActive && (
                        <div
                          aria-hidden="true"
                          className="ml-1 flex flex-col items-center justify-center w-12 sm:w-16 h-48 sm:h-56 rounded-t-[6px] border-2 border-dashed border-light-primary bg-light-primary/20 text-light-primary animate-pulse shrink-0 shadow-inner select-none pointer-events-none"
                        >
                          <span className="material-symbols-outlined text-[26px]">
                            arrow_downward
                          </span>
                          <span className="text-[10px] font-semibold mt-1 text-center px-1 leading-tight tracking-tight">
                            Déposer ici
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenNewModal(activeNotebook.category)}
                        aria-label="Poser un nouveau carnet"
                        title={`Poser un nouveau carnet sur « ${activeNotebook.category} »`}
                        className={`ml-1.5 flex flex-col items-center justify-center w-11 sm:w-14 h-44 sm:h-52 rounded-t-[6px] border-2 border-dashed transition-colors shrink-0 ${
                          activeShelfResolved.isDark
                            ? 'border-white/45 text-white/90 bg-black/15 hover:border-white hover:bg-black/25'
                            : 'border-light-outline-variant text-light-on-surface-variant bg-white/30 hover:border-light-primary hover:text-light-primary hover:bg-light-surface-container-lowest'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[22px]">add</span>
                      </button>
                    </div>

                    {customShelfWidth !== null && (
                      <button
                        type="button"
                        onClick={resetShelfWidth}
                        title="Revenir à la largeur complète"
                        className="absolute top-2 right-4 z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container-lowest/90 border border-light-outline-variant text-light-on-surface font-label text-[11px] hover:border-light-primary shadow-xs"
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
                    title="Glisser pour ajuster la largeur de l'étagère"
                    aria-label="Agrandir ou réduire la largeur de l'étagère"
                    className={`flex absolute inset-y-0 my-auto -right-1 z-20 h-10 w-1.5 rounded-full cursor-ew-resize select-none transition-all after:content-[''] after:absolute after:-inset-x-3 after:-inset-y-4 ${
                      isResizingShelf
                        ? 'w-2 bg-light-primary opacity-100 shadow-sm'
                        : 'bg-light-outline-variant/75 opacity-45 hover:opacity-100 hover:w-2 hover:bg-light-primary'
                    }`}
                  />
                </div>

                {/* Oak Shelf Plank with Shelf Label */}
                <div className="relative -mt-2">
                  <div
                    style={getOakPlankTopStyle()}
                    className="h-3 sm:h-3.5 oak-plank-top rounded-t-sm border-t border-white/30"
                  />
                  <div
                    style={getOakPlankEdgeStyle()}
                    className="h-2 sm:h-2.5 oak-plank-edge rounded-b-md shelf-shadow"
                  />
                  {activeNotebook.category && (
                    <div className="relative -mt-3.5 flex justify-center pointer-events-none">
                      <div className="group pointer-events-auto inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-light-surface-container-lowest/95 border border-light-outline-variant shadow-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setWallError(null);
                            setEditingShelfWallCategory(activeNotebook.category);
                          }}
                          aria-label={`Personnaliser le fond de l'étagère ${activeNotebook.category}`}
                          title={`Fond de l'étagère « ${activeNotebook.category} »`}
                          className={`w-4 h-4 -ml-0.5 rounded-full inline-flex items-center justify-center transition-opacity ${
                            hasCustomActiveShelfWall
                              ? 'text-light-primary opacity-95'
                              : 'text-light-on-surface-variant opacity-55 group-hover:opacity-100 hover:text-light-primary'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[13px]">
                            wallpaper
                          </span>
                        </button>
                        <span className="font-label text-label-sm text-light-on-surface">
                          {activeNotebook.category}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Principales Commandes Bar (Image 3 — Single Row, Zero Duplicates, Collapsible) */}
              <aside
                ref={commandsPanel.panelRef as React.RefObject<HTMLElement>}
                aria-label="Principales commandes"
                style={
                  commandsPanel.position
                    ? {
                        position: 'fixed',
                        left: `${commandsPanel.position.x}px`,
                        top: `${commandsPanel.position.y}px`,
                        width: 'min(520px, calc(100vw - 16px))',
                        zIndex: 40,
                      }
                    : undefined
                }
                className={`rounded-xl bg-light-surface-container-low border p-3 sm:p-3.5 flex flex-col gap-2.5 ${
                  commandsPanel.position
                    ? 'border-light-primary/60 shadow-2xl'
                    : 'w-full border-light-outline-variant shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onPointerDown={commandsPanel.handleGripPointerDown}
                      style={{ touchAction: 'none' }}
                      aria-label="Déplacer Principales commandes"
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

                  <div className="flex items-center gap-1.5 shrink-0">
                    {commandsPanel.position && (
                      <button
                        type="button"
                        onClick={commandsPanel.resetPosition}
                        aria-label="Réancrer Principales commandes"
                        title="Replacer ce bloc à sa position d'origine"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-primary"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          anchor
                        </span>
                      </button>
                    )}

                    {/* Collapse / Expand "Principales commandes" (Image 3 annotation) */}
                    <button
                      type="button"
                      onClick={toggleCommandsCollapsed}
                      aria-expanded={!commandsCollapsed}
                      aria-label={
                        commandsCollapsed
                          ? 'Afficher Principales commandes'
                          : 'Réduire Principales commandes'
                      }
                      title={
                        commandsCollapsed
                          ? 'Développer Principales commandes'
                          : 'Réduire Principales commandes'
                      }
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {commandsCollapsed ? 'vertical_align_bottom' : 'vertical_align_top'}
                      </span>
                    </button>
                  </div>
                </div>

                {!commandsCollapsed && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenNewModal(activeNotebook.category)}
                      aria-label="Nouveau carnet"
                      title="Nouveau carnet sur cette étagère"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors shrink-0"
                    >
                      <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                        add
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onOpenNotebook(activeNotebook.id, 'page', activePage?.id)
                      }
                      aria-label="Ouvrir en mode Carnet"
                      title="Ouvrir en mode Carnet (notes, Post-its et croquis)"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors shrink-0"
                    >
                      <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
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
                        title="Ouvrir en mode Courrier (traitement de texte A4)"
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
                      title="Reliure : couleur, matière photo, photo personnelle et signet"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                    >
                      <span
                        className="material-symbols-outlined text-[18px] text-light-primary"
                        aria-hidden="true"
                      >
                        palette
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteNotebookId(activeNotebook.id)}
                      aria-label="Supprimer ce carnet"
                      title="Supprimer ce carnet"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:border-light-error hover:text-light-error transition-colors shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        delete
                      </span>
                    </button>
                  </div>
                )}
              </aside>

              {/* Selected Notebook Title & Pages Preview (Clean — NO duplicate action buttons) */}
              <section
                aria-label="Fiches du carnet sélectionné"
                className="flex flex-col gap-3.5 pt-1"
              >
                {/* Clean Notebook Header: Close (×) + Title + Rename (✏️) + Page Count */}
                <div className="flex flex-col gap-0.5">
                  {editingNotebookId === activeNotebook.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitNotebookRename(activeNotebook);
                      }}
                      className="max-w-sm"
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
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectNotebook('')}
                        title="Fermer le carnet et revenir aux étagères"
                        aria-label="Fermer le carnet et revenir aux étagères"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-high border border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0"
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          close
                        </span>
                      </button>

                      <h2
                        onClick={() => startRenamingNotebook(activeNotebook)}
                        title="Cliquer pour renommer ce carnet"
                        className={`font-headline text-headline-md truncate cursor-pointer transition-colors ${
                          appBgResolved.isDark
                            ? 'text-white hover:text-light-inverse-primary drop-shadow-xs'
                            : 'text-light-on-surface hover:text-light-primary'
                        }`}
                      >
                        {activeNotebook.title}
                      </h2>

                      <button
                        type="button"
                        onClick={() => startRenamingNotebook(activeNotebook)}
                        title="Renommer ce carnet"
                        aria-label="Renommer ce carnet"
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors shrink-0 ${
                          appBgResolved.isDark
                            ? 'text-white/80 hover:text-white hover:bg-white/10'
                            : 'text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[17px]">
                          edit
                        </span>
                      </button>
                    </div>
                  )}

                  <p
                    className={`font-mono text-mono-sm tabular-nums pl-10 ${
                      appBgResolved.isDark
                        ? 'text-white/80'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {activeNotebook.pages.length}{' '}
                    {activeNotebook.pages.length > 1 ? 'pages' : 'page'} ·{' '}
                    {activeNotebook.updatedAtLabel}
                  </p>
                </div>

                {/* Desktop Split: Pages List + Clickable Live Paper Sheet Preview */}
                <div className="hidden lg:grid grid-cols-12 gap-5 items-start">
                  <div className="col-span-5 flex flex-col gap-3">
                    {visiblePages.length === 0 ? (
                      <div className="p-6 rounded-lg bg-light-surface-container-lowest border border-dashed border-light-outline-variant flex flex-col items-center text-center gap-3">
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          Ce carnet ne contient pas encore de fiche.
                        </p>
                        <button
                          type="button"
                          onClick={() => onAddPage(activeNotebook.id)}
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                        >
                          <span className="material-symbols-outlined text-[18px]">add</span>
                          <span>Créer une page vierge</span>
                        </button>
                      </div>
                    ) : (
                      visiblePages.map((page) => {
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
                      })
                    )}
                  </div>

                  {/* Right 7 Cols: Live Paper Sheet Preview (Double-click / click title to write) */}
                  {activePage ? (
                    <article
                      onClick={() =>
                        onOpenNotebook(activeNotebook.id, 'page', activePage.id)
                      }
                      title="Cliquer pour ouvrir cette feuille en écriture"
                      className={`col-span-7 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary shadow-sm p-5 sm:p-6 flex flex-col gap-3.5 cursor-pointer transition-colors ${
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
                        <span className="font-mono text-[11px] text-light-outline">
                          Cliquer pour écrire
                        </span>
                      </div>

                      {activePage.isSynthesisCoverPage && activePage.synthesisData ? (
                        <div className="rounded-lg bg-[#FAF3E6] border border-[#CBB295] p-4 flex flex-col gap-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#98391D] text-white font-mono text-[10px] uppercase tracking-wider">
                              <span className="material-symbols-outlined text-[12px]">
                                inventory_2
                              </span>
                              Fiche cartonnée · Synthèse IA
                            </span>
                            <span className="font-mono text-[11px] text-[#6D5A4B]">
                              {activePage.synthesisData.documentNames.length} document
                              {activePage.synthesisData.documentNames.length > 1 ? 's' : ''}
                            </span>
                          </div>
                          <h3 className="font-headline text-title-lg text-[#241916]">
                            {activePage.title || 'Page de garde de synthèse'}
                          </h3>
                          <ol className="flex flex-col gap-1.5">
                            {activePage.synthesisData.keyPoints.slice(0, 3).map((pt, i) => (
                              <li key={i} className="flex items-start gap-2 text-xs text-[#241916]">
                                <span className="font-mono font-semibold text-[#98391D]">
                                  {i + 1}.
                                </span>
                                <span className="line-clamp-2">{pt}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      ) : (
                        <>
                          <h3 className="font-headline text-headline-lg text-light-on-surface text-balance">
                            {activePage.title || 'Page vierge'}
                          </h3>
                          <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose text-pretty">
                            {activePage.body ||
                              'Feuille vierge prête pour écrire, dessiner au stylet ou ajouter une liste.'}
                          </p>
                        </>
                      )}

                      {activePage.checklist.length > 0 && (
                        <ul
                          onClick={(e) => e.stopPropagation()}
                          className="flex flex-col gap-2 bg-light-surface-container-low p-4 rounded-md border border-light-outline-variant"
                        >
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

                      <WebSourcesFooter
                        sources={activePage.webSources}
                        compact
                        className="mt-1"
                      />
                    </article>
                  ) : (
                    <div className="col-span-7 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-8 flex flex-col items-center justify-center text-center gap-4">
                      <p className="font-body text-body-lg text-light-on-surface-variant">
                        Créez une nouvelle fiche pour commencer à écrire dans ce carnet.
                      </p>
                    </div>
                  )}
                </div>

                {/* Mobile / Tablet Preview Cards (Clean, click card to open page) */}
                <div className="flex lg:hidden flex-col gap-2.5">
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
                            className="text-left p-3.5 pr-10 flex flex-col gap-1 w-full"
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
                            title="Supprimer cette fiche"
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
                </div>
              </section>
            </>
              );
            })()
          )}
        </div>
      </main>

      {renderNewShelfModal()}

      {/* Per-Shelf Background Dialog */}
      {editingShelfWallCategory !== null && (() => {
        const currentStyle = getWallStyleForCategory(editingShelfWallCategory);
        const hasOverride = Boolean(shelfWallsByCategory[editingShelfWallCategory]);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-light-surface-dim/75 backdrop-blur-xs"
            onClick={() => setEditingShelfWallCategory(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="shelf-bg-modal-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2
                    id="shelf-bg-modal-title"
                    className="font-headline text-title-lg text-light-on-surface truncate"
                  >
                    Fond · {editingShelfWallCategory}
                  </h2>
                  <p className="font-body text-xs text-light-on-surface-variant">
                    Choisissez un fond propre à cette étagère.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingShelfWallCategory(null)}
                  aria-label="Fermer"
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container shrink-0"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>

              <div className="grid grid-cols-7 gap-2">
                {WALL_PRESETS.map((preset) => {
                  const selected =
                    currentStyle.mode === 'preset' &&
                    currentStyle.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateShelfCategoryWall(editingShelfWallCategory, {
                          mode: 'preset',
                          presetId: preset.id,
                        })
                      }
                      title={preset.label}
                      aria-label={preset.label}
                      style={{ backgroundColor: preset.swatch }}
                      className={`w-8 h-8 rounded-full border border-light-outline-variant transition-transform ${
                        selected
                          ? 'ring-2 ring-light-primary ring-offset-2 scale-105'
                          : 'hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 font-label text-label-sm text-light-on-surface cursor-pointer">
                  <input
                    type="color"
                    value={currentStyle.customColor || '#2E3742'}
                    onChange={(e) =>
                      updateShelfCategoryWall(editingShelfWallCategory, {
                        mode: 'custom-color',
                        presetId: currentStyle.presetId,
                        customColor: e.target.value,
                      })
                    }
                    className="w-7 h-7 rounded border border-light-outline-variant cursor-pointer bg-transparent p-0"
                  />
                  <span>Couleur libre</span>
                </label>

                <button
                  type="button"
                  onClick={() => openWallPhotoPicker(editingShelfWallCategory)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface-container text-light-on-surface hover:bg-light-surface-container-high font-label text-label-sm"
                >
                  <span className="material-symbols-outlined text-[16px] text-light-primary">
                    add_photo_alternate
                  </span>
                  <span>Photo...</span>
                </button>
              </div>

              {wallError && (
                <p className="font-body text-xs text-light-error">{wallError}</p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/60">
                {hasOverride ? (
                  <button
                    type="button"
                    onClick={() =>
                      updateShelfCategoryWall(editingShelfWallCategory, null)
                    }
                    className="h-9 px-3.5 rounded-full border border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary font-label text-xs"
                  >
                    Fond par défaut
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-light-on-surface-variant">
                    Utilise le fond par défaut
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setEditingShelfWallCategory(null)}
                  className="h-9 px-5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm"
                >
                  Valider
                </button>
              </div>
            </div>
          </div>
        );
      })()}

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
        const effectivePersonality = appearanceNb.personalityId || 'classic';
        const effectivePersonalityMeta = getPersonalityMeta(effectivePersonality);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-4 py-4 bg-light-surface-dim/75 backdrop-blur-xs"
            onClick={() => setAppearanceNotebookId(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="appearance-dialog-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3
                    id="appearance-dialog-title"
                    className="font-headline text-title-lg text-light-on-surface truncate"
                  >
                    Paramètres · {appearanceNb.title}
                  </h3>
                  <p className="font-body text-xs text-light-on-surface-variant">
                    Reliure, photo et personnalité de l&apos;assistant du carnet.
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

              {/* Notebook Personality & Custom Assistant Instruction */}
              <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant/70">
                <span className="font-label text-label-sm text-light-on-surface inline-flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-light-primary">
                    psychology
                  </span>
                  <span>Personnalité du carnet (Rôle / Assistant)</span>
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {NOTEBOOK_PERSONALITIES.map((role) => {
                    const selected = effectivePersonality === role.id;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          onUpdateNotebookAppearance(appearanceNb.id, {
                            personalityId: role.id,
                          })
                        }
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                          selected
                            ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                            : 'bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary'
                        }`}
                      >
                        <span
                          className="material-symbols-outlined text-[15px] shrink-0"
                          style={{ color: selected ? undefined : role.accentHex }}
                        >
                          {role.icon}
                        </span>
                        <span className="font-label text-xs truncate">
                          {role.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="font-body text-xs text-light-on-surface-variant">
                  {effectivePersonalityMeta.shortDesc}
                </p>
                <textarea
                  rows={2}
                  value={appearanceNb.customInstruction || ''}
                  onChange={(e) =>
                    onUpdateNotebookAppearance(appearanceNb.id, {
                      customInstruction: e.target.value,
                    })
                  }
                  placeholder={effectivePersonalityMeta.placeholderInstruction}
                  aria-label="Instruction personnalisée pour l'assistant de ce carnet"
                  className="w-full px-3 py-2 rounded-md bg-light-surface-container-low border border-light-outline-variant font-body text-xs text-light-on-surface placeholder:text-light-outline focus:outline-none focus:border-light-primary resize-none"
                />
              </div>

              {coverPhotoError && (
                <p className="font-body text-xs text-light-error">{coverPhotoError}</p>
              )}
            </div>
          </div>
        );
      })()}

      {/* Flying Post-it Animation Overlay */}
      <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
        <AnimatePresence>
          {flyingStickies.map((particle) => (
            <motion.div
              key={particle.id}
              initial={{
                x: particle.startX,
                y: particle.startY,
                width: particle.width,
                height: particle.height,
                scale: 1,
                rotate: 0,
                opacity: 1,
              }}
              animate={{
                x: particle.startX + particle.deltaX,
                y: particle.startY + particle.deltaY,
                scale: 0.16,
                rotate: particle.rotateDeg,
                opacity: [1, 1, 0.25, 0],
              }}
              exit={{ opacity: 0 }}
              transition={{
                duration: 0.62,
                delay: particle.delaySec,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{ position: 'fixed', top: 0, left: 0 }}
              className={`rounded-lg border p-3 shadow-xl flex flex-col gap-1 overflow-hidden ${
                FLYING_STICKY_BG_CLASS[particle.color]
              }`}
            >
              <span className="font-title text-title-md text-light-on-surface truncate">
                {particle.title || 'Post-it'}
              </span>
              {particle.hasStrokes ? (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-light-primary">
                  <span className="material-symbols-outlined text-[14px]">draw</span>
                  Note manuscrite
                </span>
              ) : (
                <p className="font-body text-xs text-light-on-surface-variant line-clamp-3">
                  {particle.body}
                </p>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* 5-Second Undo Classification Banner */}
      <AnimatePresence>
        {undoSortState && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2 }}
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,520px)] rounded-full bg-light-inverse-surface text-light-inverse-on-surface shadow-2xl border border-white/10 px-4 py-2.5 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-[19px] text-light-inverse-primary shrink-0">
                auto_awesome
              </span>
              <span className="font-body text-xs sm:text-sm truncate">
                {undoSortState.sortedCount}{' '}
                {undoSortState.sortedCount > 1 ? 'Post-its classés' : 'Post-it classé'}{' '}
                {undoSortState.targetSummary}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleUndoAutoSort}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-inverse-primary text-light-on-primary-container font-label text-xs hover:brightness-95 transition"
              >
                <span className="material-symbols-outlined text-[15px]">undo</span>
                <span>Annuler le classement ({undoSortState.secondsLeft}s)</span>
              </button>
              <button
                type="button"
                onClick={() => setUndoSortState(null)}
                aria-label="Fermer la notification"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-white/70 hover:text-white"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {shelfVoiceNotice && (
        <div
          role="alert"
          className="fixed top-20 right-4 z-50 px-3.5 py-2 rounded-full bg-light-inverse-surface text-light-inverse-on-surface shadow-lg font-label text-label-sm flex items-center gap-2 max-w-[92vw]"
        >
          <span className="material-symbols-outlined text-[16px] text-sticky-butter shrink-0">
            info
          </span>
          <span className="truncate">{shelfVoiceNotice}</span>
        </div>
      )}

      <ConversationalVoiceBanner
        phase={shelfVoice.phase}
        interimText={shelfVoice.interimText}
        lastTranscript={shelfVoice.lastTranscript}
        lastAiReply={shelfVoice.lastAiReply}
        pauseReason={shelfVoice.pauseReason}
        labelPrefix="Parler à Carnetier"
        listeningHint="Dictez une note rapide ou posez une question sur vos carnets..."
        actionBadge={shelfVoice.lastActionBadge}
        bottomClass={undoSortState ? 'bottom-20' : 'bottom-5'}
        onResume={shelfVoice.resume}
        onStop={shelfVoice.stop}
      />

      <CloudAccountModal
        isOpen={showAccountModal}
        user={cloudUser}
        lastSyncTime={lastSyncTime}
        isSyncing={isCloudSyncing}
        onClose={() => setShowAccountModal(false)}
        onUserChange={(u) => setCloudUser(u)}
        onTriggerSync={handleTriggerCloudSync}
        onMigrateLocalToCloud={handleMigrateLocalToCloud}
      />
    </div>
  );
};
