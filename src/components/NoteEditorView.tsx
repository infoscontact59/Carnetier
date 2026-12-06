import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChecklistItem,
  DocumentChatMessage,
  ImportedDocumentRecord,
  Notebook,
  NotebookDetectedTheme,
  NotebookMode,
  NotebookPersonalityId,
  NotePage,
  NoteStickyItem,
  PaperType,
  StickyColor,
  StrokePath,
  StrokePoint,
  StylusTool,
  SynthesisCoverData,
} from '../types';
import {
  buildSmoothPath,
  getNormalizedPointerCoords,
  isPointNearStroke,
} from '../utils/ink';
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
import { NotebookAssistantAction } from '../utils/notebookAssistant';
import { NotebookAssistantPanel } from './NotebookAssistantPanel';
import { SynthesisCoverCard } from './SynthesisCoverCard';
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

interface NoteEditorViewProps {
  notebook: Notebook;
  page: NotePage;
  onBackToShelf: () => void;
  onSwitchMode: (mode: NotebookMode) => void;
  onSelectPage: (pageId: string) => void;
  onRenameNotebook: (title: string) => void;
  onAddPage: () => void;
  onDeletePage: () => void;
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
  onAppendDocumentChat: (
    messages: DocumentChatMessage[],
    replaceAll?: boolean
  ) => void;
  onOpenBackupModal: () => void;
}

const PAPER_LABELS: Record<PaperType, { label: string; icon: string }> = {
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

const HIGHLIGHTER_COLORS = [
  { hex: '#FDEEA8', label: 'Jaune beurre' },
  { hex: '#D8EFE4', label: 'Vert menthe' },
  { hex: '#FADCD4', label: 'Rose pêche' },
];

const STICKY_STYLE: Record<StickyColor, string> = {
  butter: 'bg-sticky-butter',
  mint: 'bg-sticky-mint',
  blush: 'bg-sticky-blush',
};

const STICKY_ORDER: StickyColor[] = ['butter', 'mint', 'blush'];

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

export const NoteEditorView: React.FC<NoteEditorViewProps> = ({
  notebook,
  page,
  onBackToShelf,
  onSwitchMode,
  onSelectPage,
  onRenameNotebook,
  onAddPage,
  onDeletePage,
  onUpdatePage,
  onUpdateNotebookMeta,
  onApplyAssistantAction,
  onOpenInWordProcessor,
  onApplyDocumentSynthesis,
  onAppendDocumentChat,
  onOpenBackupModal,
}) => {
  const [activeTool, setActiveTool] = useState<StylusTool>('text');
  const [penColor, setPenColor] = useState<string>('#98391D');
  const [highlighterColor, setHighlighterColor] = useState<string>('#FDEEA8');
  const [penThickness, setPenThickness] = useState<number>(2.5);
  const [newTag, setNewTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [pendingSynthesisFiles, setPendingSynthesisFiles] = useState<
    PreparedImportFile[] | null
  >(null);
  const [pendingImportDoc, setPendingImportDoc] = useState<{
    title: string;
    html: string;
    plain: string;
  } | null>(null);

  const dockPanel = useMovablePanel('carnetier_pos_note_dock_v1');

  // Inline notebook rename state
  const [editingNbTitle, setEditingNbTitle] = useState(false);
  const [nbTitleDraft, setNbTitleDraft] = useState(notebook.title);

  // Unified Undo/Redo history for the current page
  const [undoStack, setUndoStack] = useState<NotePage[]>([]);
  const [redoStack, setRedoStack] = useState<NotePage[]>([]);

  // Live drawing states (full-page ink overlay & inline sketch pad)
  const [draftPagePoints, setDraftPagePoints] = useState<StrokePoint[]>([]);
  const [draftSketchPoints, setDraftSketchPoints] = useState<StrokePoint[]>([]);

  const pageOverlaySvgRef = useRef<SVGSVGElement | null>(null);
  const sketchSvgRef = useRef<SVGSVGElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastLoadedPageKeyRef = useRef<string>('');
  const isDrawingPageRef = useRef(false);
  const isDrawingSketchRef = useRef(false);
  const isErasingPageRef = useRef(false);
  const isErasingSketchRef = useRef(false);
  const eraseSnapshotPushedRef = useRef(false);
  const lastTextUndoTimeRef = useRef<number>(0);

  // Movable tile drag state (checklist, sketch & sticky post-it tiles)
  type DragTileKey = 'checklist' | 'sketch' | `sticky:${string}`;
  const [draggingTile, setDraggingTile] = useState<DragTileKey | null>(null);
  const [liveTileOffset, setLiveTileOffset] = useState<{
    tile: DragTileKey;
    dx: number;
    dy: number;
  } | null>(null);
  const tileDragRef = useRef<{
    tile: DragTileKey;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    dx: number;
    dy: number;
  } | null>(null);

  // Sheet resize state
  const [liveSheetHeight, setLiveSheetHeight] = useState<number | null>(null);
  const [isResizingSheet, setIsResizingSheet] = useState(false);
  const sheetResizeRef = useRef<{
    startY: number;
    origHeight: number;
    currentHeight: number;
  } | null>(null);
  const pageRef = useRef(page);
  pageRef.current = page;

  useEffect(() => {
    setNbTitleDraft(notebook.title);
  }, [notebook.title]);

  useEffect(() => {
    if (!showShareMenu) return;
    const handleOutside = (e: PointerEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setShowShareMenu(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [showShareMenu]);

  const showToast = useCallback((msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 2600);
  }, []);

  const pageStrokes = page.pageStrokes || [];
  const stickies = page.stickies || [];
  const sheetWidth = page.sheetWidth || 'standard';
  const baseSheetHeight = page.sheetMinHeight ?? 540;
  const effectiveSheetHeight = liveSheetHeight ?? baseSheetHeight;

  const syncEditorDom = useCallback((targetPage: NotePage) => {
    if (!editorRef.current) return;
    const html = targetPage.bodyHtml ?? escapeHtml(targetPage.body || '');
    if (editorRef.current.innerHTML !== html) {
      editorRef.current.innerHTML = html;
    }
  }, []);

  useEffect(() => {
    if (lastLoadedPageKeyRef.current !== page.id) {
      lastLoadedPageKeyRef.current = page.id;
      setUndoStack([]);
      setRedoStack([]);
      syncEditorDom(page);
    }
  }, [page, syncEditorDom]);

  useEffect(() => {
    if (
      editorRef.current &&
      document.activeElement !== editorRef.current &&
      page.bodyHtml !== undefined &&
      editorRef.current.innerHTML !== page.bodyHtml
    ) {
      editorRef.current.innerHTML = page.bodyHtml;
    }
  }, [page.bodyHtml]);

  const voiceReader = useVoiceReader();

  const insertDictatedText = useCallback(
    (spoken: string) => {
      const el = editorRef.current;
      const clean = spoken.trim();
      if (!el || !clean) return;
      if (activeTool !== 'text') {
        setActiveTool('text');
      }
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
      const html = el.innerHTML;
      const plain = el.innerText || '';
      onUpdatePage({
        ...pageRef.current,
        body: plain,
        bodyHtml: html,
      });
    },
    [activeTool, onUpdatePage]
  );

  const voiceDictation = useVoiceDictation(insertDictatedText, showToast);

  const conversationalVoice = useConversationalVoiceWriter({
    getContext: () => ({
      currentText: htmlToPlainText(
        editorRef.current?.innerHTML ||
          pageRef.current.bodyHtml ||
          pageRef.current.body ||
          ''
      ),
      currentTitle: pageRef.current.title || '',
      mode: 'page',
      notebookTitle: notebook.title,
      personalityId: notebook.personalityId,
      customInstruction: notebook.customInstruction,
    }),
    onApplyUpdatedText: (updatedText, sources) => {
      const targetPage = pageRef.current;
      const html = plainTextToEditableHtml(updatedText);
      setUndoStack((prev) => [...prev.slice(-39), targetPage]);
      setRedoStack([]);
      if (editorRef.current) {
        editorRef.current.innerHTML = html;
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
        body: updatedText,
        bodyHtml: html,
        webSources: nextSources,
      });
    },
    onBeforeStart: () => {
      voiceReader.stop();
      voiceDictation.stop();
    },
    onErrorNotice: showToast,
  });

  const handleToggleConversationalMode = () => {
    if (!conversationalVoice.isActive && pageRef.current.isSynthesisCoverPage) {
      showToast(
        'Ouvrez ou créez une fiche de notes pour utiliser la rédaction conversationnelle.'
      );
      return;
    }
    conversationalVoice.toggle();
  };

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
    const contentText = htmlToPlainText(
      editorRef.current?.innerHTML || page.bodyHtml || page.body || ''
    );
    const checklistText =
      page.checklist.length > 0
        ? page.checklist.map((c) => c.text).join('. ')
        : '';
    const stickiesText =
      stickies.length > 0
        ? stickies.map((s) => `${s.title}. ${s.body}`).join('. ')
        : '';
    const fullText = [page.title, contentText, checklistText, stickiesText]
      .filter((s) => s && s.trim())
      .join('. ');
    if (!fullText) {
      showToast('Aucun texte à lire sur cette fiche.');
      return;
    }
    const started = voiceReader.speak(fullText);
    if (!started) {
      showToast('Lecture vocale non disponible sur ce navigateur.');
    }
  };

  const commitPageChange = useCallback(
    (nextPage: NotePage, recordUndo = true) => {
      if (recordUndo) {
        setUndoStack((prev) => [...prev.slice(-39), page]);
        setRedoStack([]);
      }
      onUpdatePage(nextPage);
    },
    [page, onUpdatePage]
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, page]);
    onUpdatePage(previous);
    syncEditorDom(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, page]);
    onUpdatePage(next);
    syncEditorDom(next);
  };

  const sortedPages = [...notebook.pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const currentIdx = sortedPages.findIndex((p) => p.id === page.id);
  const prevPage = currentIdx > 0 ? sortedPages[currentIdx - 1] : null;
  const nextPage =
    currentIdx >= 0 && currentIdx < sortedPages.length - 1
      ? sortedPages[currentIdx + 1]
      : null;

  const cyclePaperType = () => {
    const order: PaperType[] = ['dotted', 'lined', 'blank'];
    const idx = order.indexOf(page.paperType);
    const next = order[(idx + 1) % order.length];
    commitPageChange({ ...page, paperType: next });
  };

  const cycleSheetWidth = () => {
    const order: Array<'standard' | 'wide' | 'full'> = ['standard', 'wide', 'full'];
    const idx = order.indexOf(sheetWidth);
    const next = order[(idx + 1) % order.length];
    commitPageChange({ ...page, sheetWidth: next }, false);
  };

  const adjustSheetHeight = (delta: number) => {
    const currentActual =
      articleRef.current?.getBoundingClientRect().height ?? baseSheetHeight;
    const startBase =
      delta > 0 ? Math.max(baseSheetHeight, Math.round(currentActual)) : baseSheetHeight;
    const nextHeight = Math.max(320, Math.min(2600, startBase + delta));
    commitPageChange({ ...page, sheetMinHeight: nextHeight }, false);
  };

  useEffect(() => {
    if (!isResizingSheet) return;

    const handleWinPointerMove = (e: PointerEvent) => {
      const state = sheetResizeRef.current;
      if (!state) return;
      e.preventDefault();
      const next = Math.max(
        320,
        Math.min(2600, Math.round(state.origHeight + (e.clientY - state.startY)))
      );
      state.currentHeight = next;
      setLiveSheetHeight(next);
    };

    const handleWinTouchMove = (e: TouchEvent) => {
      if (sheetResizeRef.current) {
        e.preventDefault();
      }
    };

    const handleWinPointerUp = () => {
      const state = sheetResizeRef.current;
      sheetResizeRef.current = null;
      setIsResizingSheet(false);
      setLiveSheetHeight(null);
      if (state) {
        onUpdatePage({
          ...pageRef.current,
          sheetMinHeight: state.currentHeight,
        });
      }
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
  }, [isResizingSheet, onUpdatePage]);

  const handleSheetResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const measured =
      articleRef.current?.getBoundingClientRect().height ?? baseSheetHeight;
    const origHeight = Math.max(baseSheetHeight, Math.round(measured));
    sheetResizeRef.current = {
      startY: e.clientY,
      origHeight,
      currentHeight: origHeight,
    };
    setLiveSheetHeight(origHeight);
    setIsResizingSheet(true);
  };

  // Movable tile drag listeners (Checklist, Sketch & Sticky Post-its)
  useEffect(() => {
    if (!draggingTile) return;

    const handleTilePointerMove = (e: PointerEvent) => {
      const st = tileDragRef.current;
      if (!st) return;
      e.preventDefault();
      const dx = Math.round(e.clientX - st.startX);
      const dy = Math.round(e.clientY - st.startY);
      st.dx = dx;
      st.dy = dy;
      setLiveTileOffset({ tile: st.tile, dx, dy });
    };

    const handleTileTouchMove = (e: TouchEvent) => {
      if (tileDragRef.current) {
        e.preventDefault();
      }
    };

    const handleTilePointerUp = () => {
      const st = tileDragRef.current;
      tileDragRef.current = null;
      setDraggingTile(null);
      setLiveTileOffset(null);
      if (!st || (st.dx === 0 && st.dy === 0)) return;
      const nextPos = { x: st.origX + st.dx, y: st.origY + st.dy };
      if (st.tile === 'checklist') {
        onUpdatePage({ ...pageRef.current, checklistPos: nextPos });
      } else if (st.tile === 'sketch') {
        onUpdatePage({ ...pageRef.current, sketchPos: nextPos });
      } else if (st.tile.startsWith('sticky:')) {
        const stickyId = st.tile.slice(7);
        const currentStickies = pageRef.current.stickies || [];
        onUpdatePage({
          ...pageRef.current,
          stickies: currentStickies.map((s) =>
            s.id === stickyId ? { ...s, x: nextPos.x, y: nextPos.y } : s
          ),
        });
      }
    };

    window.addEventListener('pointermove', handleTilePointerMove, { passive: false });
    window.addEventListener('touchmove', handleTileTouchMove, { passive: false });
    window.addEventListener('pointerup', handleTilePointerUp);
    window.addEventListener('pointercancel', handleTilePointerUp);

    return () => {
      window.removeEventListener('pointermove', handleTilePointerMove);
      window.removeEventListener('touchmove', handleTileTouchMove);
      window.removeEventListener('pointerup', handleTilePointerUp);
      window.removeEventListener('pointercancel', handleTilePointerUp);
    };
  }, [draggingTile, onUpdatePage]);

  const startTileDrag = (
    e: React.PointerEvent,
    tile: DragTileKey,
    origPos: { x: number; y: number }
  ) => {
    e.preventDefault();
    e.stopPropagation();
    tileDragRef.current = {
      tile,
      startX: e.clientX,
      startY: e.clientY,
      origX: origPos.x,
      origY: origPos.y,
      dx: 0,
      dy: 0,
    };
    setDraggingTile(tile);
    setLiveTileOffset({ tile, dx: 0, dy: 0 });
  };

  // Rich text editor synchronization
  const handleRichTextInput = () => {
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    const plain = editorRef.current.innerText || '';
    const now = Date.now();
    const shouldPushSnapshot = now - lastTextUndoTimeRef.current > 1000;
    if (shouldPushSnapshot) {
      lastTextUndoTimeRef.current = now;
    }
    commitPageChange(
      {
        ...page,
        body: plain,
        bodyHtml: html,
      },
      shouldPushSnapshot
    );
  };

  // Post-it actions
  const handleAddSticky = () => {
    const color = STICKY_ORDER[stickies.length % STICKY_ORDER.length];
    const nextSticky: NoteStickyItem = {
      id: `st-${Date.now()}`,
      title: 'Post-it',
      body: '',
      color,
      x: 0,
      y: 0,
    };
    commitPageChange({
      ...page,
      stickies: [...stickies, nextSticky],
    });
  };

  const handleUpdateSticky = (
    stickyId: string,
    patch: Partial<NoteStickyItem>,
    recordUndo = false
  ) => {
    commitPageChange(
      {
        ...page,
        stickies: stickies.map((s) =>
          s.id === stickyId ? { ...s, ...patch } : s
        ),
      },
      recordUndo
    );
  };

  const handleCycleStickyColor = (sticky: NoteStickyItem) => {
    const idx = STICKY_ORDER.indexOf(sticky.color);
    const nextColor = STICKY_ORDER[(idx + 1) % STICKY_ORDER.length];
    handleUpdateSticky(sticky.id, { color: nextColor }, true);
  };

  const handleDeleteSticky = (stickyId: string) => {
    commitPageChange({
      ...page,
      stickies: stickies.filter((s) => s.id !== stickyId),
    });
  };

  // Tags & Checklists
  const handleRemoveTag = (tagToRemove: string) => {
    commitPageChange({
      ...page,
      tags: page.tags.filter((t) => t !== tagToRemove),
    });
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTag.trim().replace(/^#/, '').toLowerCase();
    if (cleaned && !page.tags.includes(cleaned)) {
      commitPageChange({
        ...page,
        tags: [...page.tags, cleaned],
      });
    }
    setNewTag('');
    setAddingTag(false);
  };

  const handleToggleChecklist = (itemId: string) => {
    commitPageChange({
      ...page,
      checklist: page.checklist.map((item) =>
        item.id === itemId ? { ...item, checked: !item.checked } : item
      ),
    });
  };

  const handleEditChecklistText = (itemId: string, text: string) => {
    commitPageChange(
      {
        ...page,
        checklist: page.checklist.map((item) =>
          item.id === itemId ? { ...item, text } : item
        ),
      },
      false
    );
  };

  const handleRemoveChecklistItem = (itemId: string) => {
    commitPageChange({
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
    commitPageChange({
      ...page,
      checklist: [...page.checklist, item],
    });
    setNewChecklistText('');
  };

  // --- Full-page Ink Overlay Handlers (viewBox 0 0 1000 1000, preserveAspectRatio="none") ---
  const erasePageAtPoint = (pt: StrokePoint) => {
    const hit = pageStrokes.some((s) => isPointNearStroke(pt, s, 26));
    if (!hit) return;
    const recordUndo = !eraseSnapshotPushedRef.current;
    eraseSnapshotPushedRef.current = true;
    commitPageChange(
      {
        ...page,
        pageStrokes: pageStrokes.filter((s) => !isPointNearStroke(pt, s, 26)),
      },
      recordUndo
    );
  };

  const handlePagePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'text') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPointerCoords(
      e.clientX,
      e.clientY,
      e.currentTarget,
      1000,
      1000
    );

    if (activeTool === 'eraser') {
      isErasingPageRef.current = true;
      eraseSnapshotPushedRef.current = false;
      erasePageAtPoint(pt);
      return;
    }

    isDrawingPageRef.current = true;
    setDraftPagePoints([pt]);
  };

  const handlePagePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'eraser' && isErasingPageRef.current) {
      e.preventDefault();
      const pt = getNormalizedPointerCoords(
        e.clientX,
        e.clientY,
        e.currentTarget,
        1000,
        1000
      );
      erasePageAtPoint(pt);
      return;
    }

    if (!isDrawingPageRef.current) return;
    e.preventDefault();
    const pt = getNormalizedPointerCoords(
      e.clientX,
      e.clientY,
      e.currentTarget,
      1000,
      1000
    );
    setDraftPagePoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1.5) return prev;
      return [...prev, pt];
    });
  };

  const finishPageStroke = () => {
    isErasingPageRef.current = false;
    eraseSnapshotPushedRef.current = false;
    if (!isDrawingPageRef.current) return;
    isDrawingPageRef.current = false;
    if (draftPagePoints.length === 0) return;

    const isHL = activeTool === 'highlighter';
    const newStroke: StrokePath = {
      id: `pstroke-${Date.now()}`,
      d: buildSmoothPath(draftPagePoints),
      points: draftPagePoints,
      color: isHL ? highlighterColor : penColor,
      width: isHL ? 18 : penThickness,
      opacity: isHL ? 0.52 : 1,
      isHighlighter: isHL,
    };
    setDraftPagePoints([]);
    commitPageChange({
      ...page,
      pageStrokes: [...pageStrokes, newStroke],
    });
  };

  // --- Inline Sketch Pad Handlers (viewBox 0 0 180 120) ---
  const eraseSketchAtPoint = (pt: StrokePoint) => {
    const hit = page.sketchStrokes.some((s) => isPointNearStroke(pt, s, 11));
    if (!hit) return;
    const recordUndo = !eraseSnapshotPushedRef.current;
    eraseSnapshotPushedRef.current = true;
    commitPageChange(
      {
        ...page,
        sketchStrokes: page.sketchStrokes.filter(
          (s) => !isPointNearStroke(pt, s, 11)
        ),
      },
      recordUndo
    );
  };

  const handleSketchPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPointerCoords(
      e.clientX,
      e.clientY,
      e.currentTarget,
      180,
      120
    );

    if (activeTool === 'eraser') {
      isErasingSketchRef.current = true;
      eraseSnapshotPushedRef.current = false;
      eraseSketchAtPoint(pt);
      return;
    }

    if (activeTool === 'text') {
      setActiveTool('pen');
    }

    isDrawingSketchRef.current = true;
    setDraftSketchPoints([pt]);
  };

  const handleSketchPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'eraser' && isErasingSketchRef.current) {
      e.preventDefault();
      const pt = getNormalizedPointerCoords(
        e.clientX,
        e.clientY,
        e.currentTarget,
        180,
        120
      );
      eraseSketchAtPoint(pt);
      return;
    }

    if (!isDrawingSketchRef.current) return;
    e.preventDefault();
    const pt = getNormalizedPointerCoords(
      e.clientX,
      e.clientY,
      e.currentTarget,
      180,
      120
    );
    setDraftSketchPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.8) return prev;
      return [...prev, pt];
    });
  };

  const finishSketchStroke = () => {
    isErasingSketchRef.current = false;
    eraseSnapshotPushedRef.current = false;
    if (!isDrawingSketchRef.current) return;
    isDrawingSketchRef.current = false;
    if (draftSketchPoints.length === 0) return;

    const isHL = activeTool === 'highlighter';
    const newStroke: StrokePath = {
      id: `sstroke-${Date.now()}`,
      d: buildSmoothPath(draftSketchPoints),
      points: draftSketchPoints,
      color: isHL ? highlighterColor : penColor,
      width: isHL ? 10 : penThickness,
      opacity: isHL ? 0.6 : 1,
      isHighlighter: isHL,
    };
    setDraftSketchPoints([]);
    commitPageChange({
      ...page,
      sketchStrokes: [...page.sketchStrokes, newStroke],
    });
  };

  const handleOpenDocumentMode = () => {
    setShowShareMenu(false);
    if (!page.documentHtml || !page.documentHtml.trim()) {
      onUpdatePage({
        ...page,
        documentHtml: buildNoteExportHtml(page),
      });
    }
    onSwitchMode('document');
  };

  const handleExportPdf = async () => {
    setShowShareMenu(false);
    try {
      await exportPageAsPdf(
        page.title || notebook.title || 'note-carnetier',
        buildNoteExportHtml(page),
        page.sketchStrokes
      );
      showToast('Document PDF (.pdf) téléchargé');
    } catch {
      showToast('Impossible de créer le PDF');
    }
  };

  const handlePrint = () => {
    setShowShareMenu(false);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const applyImportedDocument = (
    doc: { title: string; html: string; plain: string },
    mode: 'replace' | 'append'
  ) => {
    const currentHtml =
      editorRef.current?.innerHTML || page.bodyHtml || escapeHtml(page.body || '');
    const nextHtml =
      mode === 'append' && htmlToPlainText(currentHtml).trim()
        ? `${currentHtml}<hr style="margin:12px 0;border:0;border-top:1px solid #d7c2bc;" />${doc.html}`
        : doc.html;
    const nextTitle =
      mode === 'replace'
        ? doc.title || page.title
        : page.title.trim()
          ? page.title
          : doc.title;
    const nextPage: NotePage = {
      ...page,
      title: nextTitle,
      bodyHtml: nextHtml,
      body: htmlToPlainText(nextHtml),
    };
    commitPageChange(nextPage, true);
    if (editorRef.current) {
      editorRef.current.innerHTML = nextHtml;
    }
    setPendingImportDoc(null);
    showToast('Document importé dans la page');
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
        err instanceof Error ? err.message : 'Impossible de lire ce fichier'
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
      html: textFiles.map((f) => f.html).join('<hr style="margin:12px 0;border:0;border-top:1px solid #d7c2bc;" />'),
      plain: textFiles.map((f) => f.plain).join('\n\n'),
    };
    const hasExistingContent = Boolean(
      !page.isSynthesisCoverPage &&
        (page.title.trim() || htmlToPlainText(page.bodyHtml || page.body).trim())
    );
    if (hasExistingContent && !page.isSynthesisCoverPage) {
      setPendingImportDoc(combined);
    } else {
      applyImportedDocument(combined, 'replace');
    }
  };

  const handleExportDoc = () => {
    setShowShareMenu(false);
    exportPageAsDoc(
      page.title || notebook.title || 'note-carnetier',
      buildNoteExportHtml(page)
    );
    showToast('Fichier Word (.doc) téléchargé');
  };

  const handleSendByEmail = () => {
    setShowShareMenu(false);
    const subject = encodeURIComponent(page.title || notebook.title || 'Note Carnetier');
    const plain = htmlToPlainText(buildNoteExportHtml(page));
    const truncated = plain.length > 1800 ? `${plain.slice(0, 1800)}...` : plain;
    const body = encodeURIComponent(truncated);
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const handleCopyPlainText = async () => {
    setShowShareMenu(false);
    const text = `${page.title ? `${page.title}\n\n` : ''}${htmlToPlainText(buildNoteExportHtml(page))}`;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        showToast('Texte copié dans le presse-papier');
        return;
      }
    } catch {
      // Fallback below
    }
    showToast('Copie indisponible — utilisez .doc ou PDF');
  };

  const commitNbRename = () => {
    const clean = nbTitleDraft.trim();
    if (clean && clean !== notebook.title) {
      onRenameNotebook(clean);
      showToast('Carnet renommé');
    } else {
      setNbTitleDraft(notebook.title);
    }
    setEditingNbTitle(false);
  };

  const paperMeta = PAPER_LABELS[page.paperType] || PAPER_LABELS.dotted;
  const isInkMode = activeTool !== 'text';
  const hasChecklist = page.showChecklist ?? page.checklist.length > 0;
  const hasSketchBlock =
    page.showSketchBlock ??
    (page.sketchStrokes.length > 0 || Boolean(page.sketchCaption));

  const checklistPos = page.checklistPos || { x: 0, y: 0 };
  const checklistDx =
    liveTileOffset && liveTileOffset.tile === 'checklist' ? liveTileOffset.dx : 0;
  const checklistDy =
    liveTileOffset && liveTileOffset.tile === 'checklist' ? liveTileOffset.dy : 0;

  const sketchPos = page.sketchPos || { x: 0, y: 0 };
  const sketchDx =
    liveTileOffset && liveTileOffset.tile === 'sketch' ? liveTileOffset.dx : 0;
  const sketchDy =
    liveTileOffset && liveTileOffset.tile === 'sketch' ? liveTileOffset.dy : 0;

  const sheetWidthClass =
    sheetWidth === 'full'
      ? 'max-w-none w-full'
      : sheetWidth === 'wide'
        ? 'max-w-5xl w-full'
        : 'max-w-3xl w-full';
  const sheetWidthLabel =
    sheetWidth === 'full'
      ? 'Pleine page (revenir standard)'
      : sheetWidth === 'wide'
        ? 'Feuille large (passer pleine page)'
        : 'Élargir la feuille';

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
      {/* Compact Sticky Top Bar (No duplicate ribbon) */}
      <header className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant px-3 sm:px-5 py-2 no-print">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToShelf}
              aria-label="Retour à l'étagère"
              title="Retour à l'étagère"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high active:scale-95 transition-all shrink-0"
            >
              <span className="material-symbols-outlined text-[19px]">arrow_back</span>
            </button>

            <div className="flex flex-col min-w-0">
              {editingNbTitle ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitNbRename();
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={nbTitleDraft}
                    onChange={(e) => setNbTitleDraft(e.target.value)}
                    onBlur={commitNbRename}
                    aria-label="Nouveau nom du carnet"
                    className="h-7 px-2 rounded bg-light-surface-container-lowest border border-light-primary font-headline text-title-md text-light-on-surface focus:outline-none w-44 sm:w-56"
                  />
                </form>
              ) : (
                <div className="flex items-center gap-1 min-w-0">
                  <h1
                    onClick={() => setEditingNbTitle(true)}
                    title="Cliquer pour renommer ce carnet"
                    className="font-headline text-title-md text-light-on-surface truncate cursor-pointer hover:text-light-primary transition-colors"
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
                </div>
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!prevPage}
                  onClick={() => prevPage && onSelectPage(prevPage.id)}
                  aria-label="Page précédente"
                  title="Page précédente"
                  className="inline-flex items-center justify-center w-5 h-5 rounded hover:bg-light-surface-container disabled:opacity-30 text-light-on-surface-variant"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    chevron_left
                  </span>
                </button>
                <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums whitespace-nowrap">
                  Page {page.pageNumber} sur {notebook.pages.length}
                </span>
                <button
                  type="button"
                  disabled={!nextPage}
                  onClick={() => nextPage && onSelectPage(nextPage.id)}
                  aria-label="Page suivante"
                  title="Page suivante"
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

          {/* 2-Mode Switcher (Carnet vs Courrier) */}
          <div
            className="inline-flex items-center p-0.5 rounded-full bg-light-surface-container-high border border-light-outline-variant"
            role="tablist"
            aria-label="Mode du carnet"
          >
            <button
              type="button"
              role="tab"
              aria-selected="true"
              title="Mode Carnet : notes rapides, Post-its, listes et croquis"
              className="inline-flex items-center gap-1 min-h-[30px] px-3 py-1 rounded-full bg-light-surface-container-lowest text-light-on-surface shadow-xs font-label text-label-sm whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                edit_note
              </span>
              <span>Carnet</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="false"
              onClick={handleOpenDocumentMode}
              title="Basculer vers Courrier (traitement de texte complet)"
              className="inline-flex items-center gap-1 min-h-[30px] px-3 py-1 rounded-full text-light-on-surface-variant hover:text-light-on-surface font-label text-label-sm transition-colors whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                article
              </span>
              <span>Courrier</span>
            </button>
          </div>

          {/* Icon-Only Header Commands */}
          <div className="flex flex-wrap items-center gap-1">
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

            {voiceReader.supported && (
              <button
                type="button"
                onClick={handleToggleVoiceRead}
                aria-pressed={voiceReader.isSpeaking}
                aria-label={voiceReader.isSpeaking ? 'Arrêter la lecture' : 'Lire à voix haute'}
                title={
                  voiceReader.isSpeaking
                    ? 'Arrêter la lecture à voix haute'
                    : 'Lire cette fiche à voix haute'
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
              onClick={handleToggleConversationalMode}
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
              onClick={cycleSheetWidth}
              aria-label={sheetWidthLabel}
              title={sheetWidthLabel}
              className={`inline-flex items-center justify-center w-8 h-8 rounded-full border transition-colors shrink-0 ${
                sheetWidth !== 'standard'
                  ? 'bg-light-primary text-light-on-primary border-light-primary'
                  : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                {sheetWidth === 'full' ? 'close_fullscreen' : 'open_in_full'}
              </span>
            </button>

            <button
              type="button"
              onClick={cyclePaperType}
              aria-label={`Changer le papier (${paperMeta.label})`}
              title={`Papier : ${paperMeta.label} (cliquer pour changer)`}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors shrink-0"
            >
              <span
                className="material-symbols-outlined text-[17px] text-light-tertiary"
                aria-hidden="true"
              >
                {paperMeta.icon}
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
              title="Importer des documents (.pdf, .txt, .docx, .md...)"
              aria-label="Importer des documents"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[17px] text-light-primary" aria-hidden="true">
                upload_file
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              title="Télécharger en PDF (.pdf)"
              aria-label="Télécharger en PDF"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[17px] text-light-primary" aria-hidden="true">
                picture_as_pdf
              </span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              title="Imprimer cette page"
              aria-label="Imprimer"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                print
              </span>
            </button>

            {/* Share & Export Menu */}
            <div ref={shareMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setShowShareMenu((v) => !v)}
                aria-expanded={showShareMenu}
                aria-haspopup="menu"
                aria-label="Partager ou exporter"
                title="Partager, exporter (.doc, PDF) ou sauvegarde"
                className={`inline-flex items-center justify-center w-8 h-8 rounded-full border transition-colors shrink-0 ${
                  showShareMenu
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">share</span>
              </button>

              {showShareMenu && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-1.5 flex flex-col gap-0.5 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportDoc}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-light-surface-container flex items-center gap-2.5 text-light-on-surface transition-colors"
                  >
                    <span className="material-symbols-outlined text-[20px] text-light-tertiary">
                      description
                    </span>
                    <div className="flex flex-col">
                      <span className="font-label text-label-sm">
                        Télécharger en Word (.doc)
                      </span>
                      <span className="font-body text-xs text-light-on-surface-variant">
                        À joindre ou ouvrir sur ordinateur
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSendByEmail}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-light-surface-container flex items-center gap-2.5 text-light-on-surface transition-colors"
                  >
                    <span className="material-symbols-outlined text-[20px] text-light-on-surface-variant">
                      mail
                    </span>
                    <div className="flex flex-col">
                      <span className="font-label text-label-sm">
                        Envoyer par e-mail
                      </span>
                      <span className="font-body text-xs text-light-on-surface-variant">
                        Préparer un message avec le texte
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleCopyPlainText}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-light-surface-container flex items-center gap-2.5 text-light-on-surface transition-colors"
                  >
                    <span className="material-symbols-outlined text-[20px] text-light-on-surface-variant">
                      content_copy
                    </span>
                    <div className="flex flex-col">
                      <span className="font-label text-label-sm">Copier le texte</span>
                      <span className="font-body text-xs text-light-on-surface-variant">
                        Copier titre, texte, liste et Post-its
                      </span>
                    </div>
                  </button>

                  <div className="h-px bg-light-outline-variant my-1" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowShareMenu(false);
                      onOpenBackupModal();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-light-surface-container flex items-center gap-2.5 text-light-on-surface-variant transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">save</span>
                    <span className="font-label text-label-sm">
                      Sauvegarde complète (.carnet)
                    </span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onDeletePage}
              title="Supprimer cette fiche"
              aria-label="Supprimer cette fiche"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:border-light-error hover:text-light-error transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[17px]">
                delete_outline
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Toast Status Banner */}
      {statusNotice && (
        <div className="fixed top-20 right-4 z-50 no-print px-3.5 py-2 rounded-full bg-light-inverse-surface text-light-inverse-on-surface shadow-lg font-label text-label-sm flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[15px]">check_circle</span>
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Live Voice Dictation Interim Banner */}
      {voiceDictation.isListening && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 no-print px-3.5 py-1.5 rounded-full bg-light-primary text-light-on-primary shadow-lg font-label text-label-sm flex items-center gap-2 max-w-[90vw]">
          <span className="w-2 h-2 rounded-full bg-white animate-ping shrink-0" />
          <span className="truncate">
            {voiceDictation.interimText || 'Dictée vocale en cours — parlez...'}
          </span>
        </div>
      )}

      {/* Paper Writing Surface */}
      <main
        className={`flex-1 pb-24 ${
          sheetWidth === 'full'
            ? 'px-0 py-0 sm:px-4 sm:py-4'
            : sheetWidth === 'wide'
              ? 'px-1 sm:px-4 py-3 sm:py-5'
              : 'px-3 sm:px-6 py-5 sm:py-7'
        }`}
      >
        <article
          ref={articleRef}
          style={{ minHeight: `${effectiveSheetHeight}px` }}
          className={`print-sheet relative ${sheetWidthClass} mx-auto bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-5 transition-[max-width] duration-150 ${
            sheetWidth === 'full'
              ? 'rounded-none sm:rounded-lg border-x-0 sm:border-x p-4 sm:p-10 pb-12'
              : sheetWidth === 'wide'
                ? 'rounded-md p-5 sm:p-10 pb-12'
                : 'rounded-lg p-6 sm:p-10 pb-12'
          } ${
            page.paperType === 'dotted'
              ? 'dot-paper'
              : page.paperType === 'lined'
                ? 'lined-paper'
                : ''
          }`}
        >
          {/* Full-page transparent stylus / highlighter / eraser SVG overlay */}
          <svg
            ref={pageOverlaySvgRef}
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            onPointerDown={handlePagePointerDown}
            onPointerMove={handlePagePointerMove}
            onPointerUp={finishPageStroke}
            onPointerCancel={finishPageStroke}
            onPointerLeave={finishPageStroke}
            style={{ touchAction: isInkMode ? 'none' : 'auto' }}
            className={`absolute inset-0 w-full h-full z-20 rounded-lg select-none ${
              isInkMode
                ? activeTool === 'eraser'
                  ? 'pointer-events-auto cursor-cell touch-none'
                  : 'pointer-events-auto cursor-crosshair touch-none'
                : 'pointer-events-none'
            }`}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {pageStrokes.map((s) => (
              <path
                key={s.id}
                d={s.d}
                stroke={s.color}
                strokeWidth={s.width}
                strokeOpacity={s.opacity ?? 1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {draftPagePoints.length > 0 && (
              <path
                d={buildSmoothPath(draftPagePoints)}
                stroke={
                  activeTool === 'highlighter' ? highlighterColor : penColor
                }
                strokeWidth={activeTool === 'highlighter' ? 18 : penThickness}
                strokeOpacity={activeTool === 'highlighter' ? 0.52 : 1}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {/* Metadata & Tags */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-light-outline-variant pb-3">
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {page.timestampLabel}
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              {page.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 min-h-[28px] pl-2.5 pr-1 py-0.5 rounded-full bg-light-surface-container text-light-on-surface border border-light-outline-variant"
                >
                  <span className="font-label text-label-sm">#{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={`Retirer le tag ${tag}`}
                    className="inline-flex items-center justify-center w-5 h-5 rounded-full hover:bg-light-surface-container-highest text-light-on-surface-variant"
                  >
                    <span className="material-symbols-outlined text-[13px]">close</span>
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
                    className="h-7 w-28 px-2.5 rounded-full bg-light-surface-container-low border border-light-primary font-label text-label-sm text-light-on-surface focus:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingTag(true)}
                  aria-label="Ajouter un tag"
                  title="Ajouter un tag"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary transition-colors"
                >
                  <span className="material-symbols-outlined text-[15px]">label</span>
                </button>
              )}
            </div>
          </div>

          {/* Cardstock Synthesis Cover Page OR Standard Quick-Note Body */}
          {page.isSynthesisCoverPage && page.synthesisData ? (
            <SynthesisCoverCard
              notebookTitle={notebook.title}
              synthesis={page.synthesisData}
              importedDocuments={notebook.importedDocuments || []}
              chatHistory={notebook.documentChatHistory || []}
              onAppendChatMessages={onAppendDocumentChat}
              onRequestAddDocuments={() => importFileInputRef.current?.click()}
            />
          ) : (
            <div className="flex flex-col gap-3 flex-1">
              <input
                type="text"
                value={page.title}
                onChange={(e) => {
                  const now = Date.now();
                  const push = now - lastTextUndoTimeRef.current > 1000;
                  if (push) lastTextUndoTimeRef.current = now;
                  commitPageChange({ ...page, title: e.target.value }, push);
                }}
                aria-label="Titre de la note"
                placeholder="Titre de la fiche..."
                className="w-full bg-transparent border-0 p-0 font-display text-display-lg-mobile sm:text-display-lg text-light-on-surface focus:outline-none focus:ring-0"
              />

              <div
                ref={editorRef}
                contentEditable={activeTool === 'text'}
                suppressContentEditableWarning
                onInput={handleRichTextInput}
                role="textbox"
                aria-multiline="true"
                aria-label="Contenu de la note"
                data-placeholder="Commencez à écrire sur la feuille..."
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '17px',
                  color: '#241916',
                  lineHeight: 1.6,
                }}
                className="w-full flex-1 min-h-[200px] bg-transparent border-0 p-0 focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-light-outline"
              />
            </div>
          )}

          {/* Movable Sticky Post-it Cards (Merged from Tableau libre) */}
          {stickies.length > 0 && (
            <section aria-label="Post-its de la feuille" className="flex flex-wrap gap-3 items-start">
              {stickies.map((sticky) => {
                const tileKey: DragTileKey = `sticky:${sticky.id}`;
                const isDragging = draggingTile === tileKey;
                const dx =
                  liveTileOffset && liveTileOffset.tile === tileKey ? liveTileOffset.dx : 0;
                const dy =
                  liveTileOffset && liveTileOffset.tile === tileKey ? liveTileOffset.dy : 0;
                const bgClass = STICKY_STYLE[sticky.color] || 'bg-sticky-butter';

                return (
                  <div
                    key={sticky.id}
                    style={{
                      transform: `translate3d(${sticky.x + dx}px, ${sticky.y + dy}px, 0)`,
                    }}
                    className={`relative w-full sm:w-64 rounded-md border border-black/15 p-3.5 pt-1.5 flex flex-col gap-2 shadow-sm ${bgClass} ${
                      isDragging ? 'z-30 shadow-xl ring-2 ring-light-primary/40 select-none' : 'z-10'
                    }`}
                  >
                    <div
                      onPointerDown={(e) =>
                        startTileDrag(e, tileKey, { x: sticky.x, y: sticky.y })
                      }
                      style={{ touchAction: 'none' }}
                      title="Glisser pour déplacer ce Post-it"
                      className="touch-none min-h-[30px] -mx-1.5 px-1.5 rounded bg-black/[0.04] hover:bg-black/[0.08] flex items-center justify-between text-light-on-surface-variant cursor-grab active:cursor-grabbing select-none no-print"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        drag_indicator
                      </span>
                      <div
                        className="flex items-center gap-0.5"
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleCycleStickyColor(sticky)}
                          title="Changer la couleur du Post-it"
                          aria-label="Changer la couleur du Post-it"
                          className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/10 text-light-on-surface-variant"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            palette
                          </span>
                        </button>
                        {(sticky.x !== 0 || sticky.y !== 0) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSticky(sticky.id, { x: 0, y: 0 }, true)
                            }
                            title="Replacer le Post-it"
                            aria-label="Replacer le Post-it"
                            className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/10 text-light-primary"
                          >
                            <span className="material-symbols-outlined text-[15px]">
                              restart_alt
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteSticky(sticky.id)}
                          title="Retirer ce Post-it"
                          aria-label="Retirer ce Post-it"
                          className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/10 hover:text-light-error text-light-on-surface-variant"
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            close
                          </span>
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={sticky.title}
                      onChange={(e) =>
                        handleUpdateSticky(sticky.id, { title: e.target.value })
                      }
                      placeholder="Titre..."
                      aria-label="Titre du Post-it"
                      className="w-full bg-transparent border-0 p-0 font-title text-title-md text-light-on-surface focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={sticky.body}
                      onChange={(e) =>
                        handleUpdateSticky(sticky.id, { body: e.target.value })
                      }
                      placeholder="Idée rapide, pense-bête..."
                      aria-label="Contenu du Post-it"
                      className="w-full resize-y bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface focus:outline-none"
                    />
                  </div>
                );
              })}
            </section>
          )}

          {/* Interactive Checklist Section (Optional, Movable) */}
          {hasChecklist && (
            <section
              aria-label="Liste à cocher"
              style={{
                transform: `translate3d(${checklistPos.x + checklistDx}px, ${checklistPos.y + checklistDy}px, 0)`,
              }}
              className={`relative flex flex-col gap-3 bg-light-surface-container-low p-4 pt-2 rounded-md border border-light-outline-variant ${
                draggingTile === 'checklist'
                  ? 'z-30 shadow-xl ring-2 ring-light-primary/40 select-none'
                  : 'z-10'
              }`}
            >
              <div
                onPointerDown={(e) => startTileDrag(e, 'checklist', checklistPos)}
                style={{ touchAction: 'none' }}
                title="Glisser pour déplacer cette liste"
                className="touch-none min-h-[34px] -mx-2 px-2 rounded bg-black/[0.04] hover:bg-black/[0.08] flex items-center justify-between text-light-on-surface-variant cursor-grab active:cursor-grabbing select-none no-print"
              >
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm">
                  <span className="material-symbols-outlined text-[18px]">
                    drag_indicator
                  </span>
                  <span>Liste</span>
                </span>
                <div
                  className="flex items-center gap-1"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {(checklistPos.x !== 0 || checklistPos.y !== 0) && (
                    <button
                      type="button"
                      onClick={() =>
                        commitPageChange({
                          ...page,
                          checklistPos: { x: 0, y: 0 },
                        })
                      }
                      title="Replacer à sa position d'origine"
                      aria-label="Replacer la liste"
                      className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-black/10 text-light-primary"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        restart_alt
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      commitPageChange({
                        ...page,
                        showChecklist: false,
                        checklist: [],
                        checklistPos: { x: 0, y: 0 },
                      })
                    }
                    title="Retirer cette liste"
                    aria-label="Retirer la liste à cocher"
                    className="w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-black/10 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      close
                    </span>
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={page.checklistTitle || 'À noter'}
                onChange={(e) =>
                  commitPageChange(
                    { ...page, checklistTitle: e.target.value },
                    false
                  )
                }
                aria-label="Titre de la liste"
                className="w-full bg-transparent border-0 p-0 font-title text-title-md text-light-on-surface focus:outline-none focus:ring-0"
              />

              <ul className="flex flex-col gap-2">
                {page.checklist.map((item) => (
                  <li key={item.id} className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleToggleChecklist(item.id)}
                      aria-label={
                        item.checked ? 'Décocher élément' : 'Cocher élément'
                      }
                      className="inline-flex items-center justify-center shrink-0"
                    >
                      <span
                        className={`material-symbols-outlined text-[21px] ${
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
                      className="inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant hover:text-light-error hover:bg-light-surface-container-highest transition-colors no-print"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        close
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              <form
                onSubmit={handleAddChecklistItem}
                className="flex items-center gap-2 pt-1 no-print"
              >
                <span className="material-symbols-outlined text-[19px] text-light-outline">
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
                    aria-label="Ajouter l'élément"
                    title="Ajouter l'élément"
                    className="w-7 h-7 rounded-full inline-flex items-center justify-center bg-light-primary text-light-on-primary"
                  >
                    <span className="material-symbols-outlined text-[16px]">check</span>
                  </button>
                )}
              </form>
            </section>
          )}

          {/* Inline Stylus Sketch Block (Optional, Movable) */}
          {hasSketchBlock && (
            <figure
              style={{
                transform: `translate3d(${sketchPos.x + sketchDx}px, ${sketchPos.y + sketchDy}px, 0)`,
              }}
              className={`relative flex flex-col gap-3 p-4 pt-2 rounded-md bg-light-surface-container-low border border-light-outline-variant ${
                draggingTile === 'sketch'
                  ? 'z-30 shadow-xl ring-2 ring-light-primary/40 select-none'
                  : 'z-10'
              }`}
            >
              <div
                onPointerDown={(e) => startTileDrag(e, 'sketch', sketchPos)}
                style={{ touchAction: 'none' }}
                title="Glisser pour déplacer le croquis"
                className="touch-none min-h-[34px] -mx-2 px-2 rounded bg-black/[0.04] hover:bg-black/[0.08] flex items-center justify-between text-light-on-surface-variant cursor-grab active:cursor-grabbing select-none no-print"
              >
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm">
                  <span className="material-symbols-outlined text-[18px]">
                    drag_indicator
                  </span>
                  <span>Croquis</span>
                </span>
                <div
                  className="flex items-center gap-1"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {(sketchPos.x !== 0 || sketchPos.y !== 0) && (
                    <button
                      type="button"
                      onClick={() =>
                        commitPageChange({
                          ...page,
                          sketchPos: { x: 0, y: 0 },
                        })
                      }
                      title="Replacer le croquis"
                      aria-label="Replacer le croquis"
                      className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-black/10 text-light-primary"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        restart_alt
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      commitPageChange({
                        ...page,
                        showSketchBlock: false,
                        sketchCaption: '',
                        sketchStrokes: [],
                        sketchPos: { x: 0, y: 0 },
                      })
                    }
                    title="Retirer le bloc croquis"
                    aria-label="Retirer le bloc croquis"
                    className="w-7 h-7 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:text-light-error hover:bg-black/10 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      close
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-col gap-1.5 flex-1">
                  <textarea
                    rows={2}
                    value={page.sketchCaption || ''}
                    onChange={(e) =>
                      commitPageChange(
                        { ...page, sketchCaption: e.target.value },
                        false
                      )
                    }
                    placeholder="Légende du croquis..."
                    className="w-full resize-none bg-transparent border-0 p-0 font-body text-body-md text-light-on-surface focus:outline-none focus:ring-0"
                  />
                </div>

                <div
                  className={`relative z-30 rounded-md bg-light-surface-container-lowest border shrink-0 overflow-hidden ${
                    isInkMode
                      ? 'border-light-primary ring-2 ring-light-primary/20'
                      : 'border-light-outline-variant'
                  }`}
                >
                  <svg
                    ref={sketchSvgRef}
                    viewBox="0 0 180 120"
                    onPointerDown={handleSketchPointerDown}
                    onPointerMove={handleSketchPointerMove}
                    onPointerUp={finishSketchStroke}
                    onPointerCancel={finishSketchStroke}
                    onPointerLeave={finishSketchStroke}
                    style={{ touchAction: 'none' }}
                    className={`w-60 h-40 sm:w-52 sm:h-36 select-none touch-none ${
                      activeTool === 'eraser'
                        ? 'cursor-cell'
                        : 'cursor-crosshair'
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
                      />
                    ))}
                    {draftSketchPoints.length > 0 && (
                      <path
                        d={buildSmoothPath(draftSketchPoints)}
                        stroke={
                          activeTool === 'highlighter' ? highlighterColor : penColor
                        }
                        strokeWidth={activeTool === 'highlighter' ? 10 : penThickness}
                        strokeOpacity={activeTool === 'highlighter' ? 0.6 : 1}
                      />
                    )}
                  </svg>
                  {page.sketchStrokes.length === 0 &&
                    draftSketchPoints.length === 0 && (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-mono-sm text-light-outline">
                        Dessiner ici
                      </span>
                    )}
                </div>
              </div>
            </figure>
          )}

          <WebSourcesFooter sources={page.webSources} className="relative z-30 mt-2 mb-1" />

          {/* Bottom Sheet Resize Bar (Compact Icon Controls) */}
          <div
            onPointerDown={handleSheetResizePointerDown}
            style={{ touchAction: 'none' }}
            title="Glisser vers le bas pour ajuster la hauteur de la feuille"
            className="relative z-30 touch-none min-h-[38px] mt-auto pt-2 border-t border-dashed border-light-outline-variant/70 flex items-center justify-between gap-2 text-light-on-surface-variant cursor-ns-resize select-none no-print"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <span className="material-symbols-outlined text-[16px]">
                drag_handle
              </span>
              <span>{effectiveSheetHeight} px</span>
            </span>

            <div
              className="flex items-center gap-1"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => adjustSheetHeight(-240)}
                disabled={baseSheetHeight <= 320}
                aria-label="Réduire la hauteur de la feuille"
                title="Réduire la hauteur"
                className="w-7 h-7 rounded-full inline-flex items-center justify-center bg-light-surface-container-low border border-light-outline-variant hover:border-light-primary disabled:opacity-40 text-light-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">remove</span>
              </button>
              <button
                type="button"
                onClick={() => adjustSheetHeight(240)}
                aria-label="Agrandir la hauteur de la feuille"
                title="Agrandir la hauteur"
                className="w-7 h-7 rounded-full inline-flex items-center justify-center bg-light-surface-container-low border border-light-outline-variant hover:border-light-primary text-light-primary transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
              </button>
            </div>
          </div>
        </article>
      </main>

      {/* Single Movable Bottom Dock (Writing, Stylus, Post-its, Checklist, Sketch, Undo/Redo — Icon-Only) */}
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
            : 'sticky bottom-4 z-30 flex justify-center px-3 sm:px-6 pointer-events-none no-print'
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
            aria-label="Déplacer la barre d'outils"
            title="Glisser pour déplacer cette barre"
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

          {/* Primary Writing & Ink Tools */}
          <button
            type="button"
            onClick={() => {
              setActiveTool('text');
              editorRef.current?.focus();
            }}
            aria-label="Mode écriture"
            title="Mode écriture"
            className={`inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0 ${
              activeTool === 'text'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">title</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('pen')}
            aria-label="Stylo"
            title="Stylo (dessiner sur la feuille ou le croquis)"
            className={`inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0 ${
              activeTool === 'pen'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">edit</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('highlighter')}
            aria-label="Surligneur"
            title="Surligneur"
            className={`inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0 ${
              activeTool === 'highlighter'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              ink_highlighter
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('eraser')}
            aria-label="Gomme"
            title="Gomme"
            className={`inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0 ${
              activeTool === 'eraser'
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">ink_eraser</span>
          </button>

          {/* Contextual Stylus Color & Thickness Swatches inside the single dock */}
          {activeTool === 'pen' && (
            <div className="flex items-center gap-1 pl-1 pr-0.5 shrink-0">
              {PEN_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setPenColor(c.hex)}
                  aria-label={c.label}
                  title={c.label}
                  className={`w-5 h-5 rounded-full border border-light-outline-variant ${
                    penColor === c.hex ? 'ring-2 ring-light-primary ring-offset-1' : ''
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
              {[
                { w: 1.8, sizeClass: 'w-1.5 h-1.5', label: 'Trait fin' },
                { w: 2.5, sizeClass: 'w-2.5 h-2.5', label: 'Trait moyen' },
                { w: 4.5, sizeClass: 'w-3.5 h-3.5', label: 'Trait épais' },
              ].map((t) => (
                <button
                  key={t.w}
                  type="button"
                  onClick={() => setPenThickness(t.w)}
                  aria-label={t.label}
                  title={t.label}
                  className={`w-6 h-6 rounded-full inline-flex items-center justify-center border ${
                    penThickness === t.w
                      ? 'bg-light-primary/15 border-light-primary'
                      : 'border-light-outline-variant hover:border-light-primary'
                  }`}
                >
                  <span className={`rounded-full bg-light-on-surface ${t.sizeClass}`} />
                </button>
              ))}
            </div>
          )}

          {activeTool === 'highlighter' && (
            <div className="flex items-center gap-1 pl-1 pr-0.5 shrink-0">
              {HIGHLIGHTER_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setHighlighterColor(c.hex)}
                  aria-label={c.label}
                  title={c.label}
                  className={`w-5 h-5 rounded-full border border-light-outline-variant ${
                    highlighterColor === c.hex
                      ? 'ring-2 ring-light-primary ring-offset-1'
                      : ''
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          )}

          {isInkMode && pageStrokes.length > 0 && (
            <button
              type="button"
              onClick={() =>
                commitPageChange({
                  ...page,
                  pageStrokes: [],
                })
              }
              aria-label="Effacer toute l'encre de la page"
              title="Effacer toute l'encre de la page"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-error hover:bg-light-error-container/40 shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">layers_clear</span>
            </button>
          )}

          <div className="w-px h-5 bg-light-outline-variant mx-0.5 shrink-0" />

          {/* Tactile Cards: Post-it, Checklist, Sketch */}
          <button
            type="button"
            onClick={handleAddSticky}
            aria-label="Ajouter un Post-it"
            title="Ajouter un Post-it déplaçable"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface hover:bg-sticky-butter transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">sticky_note_2</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!hasChecklist) {
                commitPageChange({
                  ...page,
                  showChecklist: true,
                  checklistTitle: page.checklistTitle || 'À noter',
                  checklist:
                    page.checklist.length > 0
                      ? page.checklist
                      : [
                          {
                            id: `chk-${Date.now()}`,
                            text: 'Nouvel élément',
                            checked: false,
                          },
                        ],
                });
              } else {
                const item: ChecklistItem = {
                  id: `chk-${Date.now()}`,
                  text: 'Nouvel élément',
                  checked: false,
                };
                commitPageChange({
                  ...page,
                  showChecklist: true,
                  checklist: [...page.checklist, item],
                });
              }
            }}
            aria-label="Ajouter une liste à cocher"
            title="Liste à cocher"
            className={`inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0 ${
              hasChecklist
                ? 'text-light-primary bg-light-surface-container'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">check_box</span>
          </button>

          <button
            type="button"
            onClick={() =>
              commitPageChange({
                ...page,
                showSketchBlock: !hasSketchBlock,
              })
            }
            aria-label="Bloc croquis au stylet"
            title="Bloc croquis au stylet"
            className={`inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0 ${
              hasSketchBlock
                ? 'text-light-primary bg-light-surface-container'
                : 'text-light-on-surface hover:bg-light-surface-container'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">gesture</span>
          </button>

          <div className="w-px h-5 bg-light-outline-variant mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Annuler"
            title="Annuler"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface-variant hover:bg-light-surface-container disabled:opacity-35 transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">undo</span>
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Rétablir"
            title="Rétablir"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-light-on-surface-variant hover:bg-light-surface-container disabled:opacity-35 transition-colors shrink-0"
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
                  Cette page contient déjà du texte. Souhaitez-vous remplacer le contenu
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
                Remplacer la page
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
            showToast('Page de garde de synthèse créée');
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
        onOpenInWordProcessor={onOpenInWordProcessor}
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
