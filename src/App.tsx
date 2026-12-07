import { useEffect, useRef, useState } from 'react';
import {
  BindingColor,
  BindingMaterial,
  CarnetierState,
  ChecklistItem,
  DocumentChatMessage,
  ImportedDocumentRecord,
  Notebook,
  NotebookDetectedTheme,
  NotebookMode,
  NotebookPersonalityId,
  NotePage,
  PaperType,
  ShelfCategory,
  SynthesisCoverData,
  WebSourceLink,
} from './types';
import {
  formatCurrentDateLabel,
  formatCurrentTime,
  loadCarnetierState,
  saveCarnetierState,
} from './utils/storage';
import { SortedStickyAppendEntry } from './utils/stickySort';
import { NotebookAssistantAction } from './utils/notebookAssistant';
import {
  buildSynthesisPlainSummary,
  PreparedImportFile,
} from './utils/documentSynthesis';
import { BookshelfView } from './components/BookshelfView';
import { NewNotebookModal } from './components/NewNotebookModal';
import { NoteEditorView } from './components/NoteEditorView';
import { DocumentEditorView } from './components/DocumentEditorView';
import { BackupExportModal } from './components/BackupExportModal';
import { UserGuideModal } from './components/UserGuideModal';

type ActiveScreen = 'shelf' | 'editor' | 'document';

function modeToScreen(mode: NotebookMode): ActiveScreen {
  return mode === 'document' ? 'document' : 'editor';
}

function textToBodyHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function formatAssistantResultAsDocumentHtml(title: string, content: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const blocks = content
    .trim()
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const isBulletBlock =
        lines.length > 0 && lines.every((l) => /^[-•*]\s+/.test(l));
      if (isBulletBlock) {
        return `<ul>${lines
          .map((l) => `<li>${esc(l.replace(/^[-•*]\s+/, ''))}</li>`)
          .join('')}</ul>`;
      }
      return `<p>${lines.map(esc).join('<br>')}</p>`;
    })
    .join('');
  return `<h1>${esc(title)}</h1>${blocks}`;
}

function mergeWebSources(
  existing?: WebSourceLink[],
  incoming?: WebSourceLink[]
): WebSourceLink[] | undefined {
  const combined = [...(existing || []), ...(incoming || [])];
  if (combined.length === 0) return undefined;
  const seen = new Set<string>();
  const deduped: WebSourceLink[] = [];
  for (const item of combined) {
    if (!item?.uri || seen.has(item.uri)) continue;
    seen.add(item.uri);
    deduped.push(item);
    if (deduped.length >= 6) break;
  }
  return deduped.length > 0 ? deduped : undefined;
}

export default function App() {
  const [state, setState] = useState<CarnetierState>(() => loadCarnetierState());
  const [screen, setScreen] = useState<ActiveScreen>('shelf');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newModalCategory, setNewModalCategory] = useState<string | undefined>(
    undefined
  );
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const appContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (state.autoBackup) {
      saveCarnetierState(state);
    }
  }, [state]);

  useEffect(() => {
    const el = appContainerRef.current;
    if (!el || typeof window === 'undefined' || window.parent === window) return;

    const notifyHeight = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      const isShelfIdle = screen === 'shelf' && !state.selectedNotebookId;
      window.parent.postMessage(
        {
          type: 'carnetier:resize',
          height,
          isShelfIdle,
        },
        '*'
      );
    };

    notifyHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => notifyHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, [screen, state.selectedNotebookId]);

  const updateStateWithNotebooks = (
    updater: (notebooks: Notebook[]) => Notebook[],
    extra?: Partial<CarnetierState>
  ) => {
    setState((prev) => ({
      ...prev,
      ...extra,
      notebooks: updater(prev.notebooks),
      lastBackupTime: prev.autoBackup ? formatCurrentTime() : prev.lastBackupTime,
    }));
  };

  const activeNotebook =
    state.notebooks.find((n) => n.id === state.selectedNotebookId) ||
    state.notebooks[0];

  const activePage =
    activeNotebook?.pages.find((p) => p.id === activeNotebook.activePageId) ||
    activeNotebook?.pages[0];

  const handleSelectNotebook = (id: string) => {
    setState((prev) => ({
      ...prev,
      selectedNotebookId: id,
    }));
  };

  const handleSelectPageInNotebook = (notebookId: string, pageId: string) => {
    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) =>
        nb.id === notebookId ? { ...nb, activePageId: pageId } : nb
      )
    );
  };

  const handleOpenNotebook = (
    notebookId: string,
    mode?: NotebookMode,
    pageId?: string
  ) => {
    const target = state.notebooks.find((n) => n.id === notebookId);
    if (!target) return;
    const resolvedMode = mode || target.defaultMode;
    setState((prev) => ({
      ...prev,
      selectedNotebookId: notebookId,
      notebooks: pageId
        ? prev.notebooks.map((nb) =>
            nb.id === notebookId ? { ...nb, activePageId: pageId } : nb
          )
        : prev.notebooks,
    }));
    setScreen(modeToScreen(resolvedMode));
  };

  const handleAddCategory = (rawName: string) => {
    const name = rawName.trim();
    if (!name) return;
    setState((prev) => {
      if (prev.categories.includes(name)) return prev;
      return {
        ...prev,
        categories: [...prev.categories, name],
        lastBackupTime: prev.autoBackup ? formatCurrentTime() : prev.lastBackupTime,
      };
    });
  };

  const handleDeleteCategory = (
    catName: string,
    mode: 'move' | 'delete-notebooks' = 'move',
    targetCategory?: string
  ) => {
    setState((prev) => {
      const remainingCats = prev.categories.filter((c) => c !== catName);
      const fallbackCat =
        targetCategory && remainingCats.includes(targetCategory)
          ? targetCategory
          : remainingCats[0] || '';
      const nextNotebooks =
        mode === 'delete-notebooks'
          ? prev.notebooks.filter((nb) => nb.category !== catName)
          : prev.notebooks.map((nb) =>
              nb.category === catName ? { ...nb, category: fallbackCat } : nb
            );
      const stillHasSelected = nextNotebooks.some(
        (nb) => nb.id === prev.selectedNotebookId
      );
      return {
        ...prev,
        categories: remainingCats,
        notebooks: nextNotebooks,
        selectedNotebookId: stillHasSelected ? prev.selectedNotebookId : '',
        lastBackupTime: prev.autoBackup ? formatCurrentTime() : prev.lastBackupTime,
      };
    });
  };

  const handleCreateNotebook = (payload: {
    title: string;
    bindingColor: BindingColor;
    bindingMaterial: BindingMaterial;
    coverPhotoDataUrl?: string;
    defaultPaper: PaperType;
    category: ShelfCategory;
    startCompletelyBlank: boolean;
    personalityId: NotebookPersonalityId;
    customInstruction: string;
  }) => {
    const id = `nb-${Date.now()}`;
    const firstPageId = `${id}-p1`;
    const isPureBlank = payload.startCompletelyBlank;

    const newNotebook: Notebook = {
      id,
      title: payload.title,
      category: payload.category,
      bindingColor: payload.bindingColor,
      bindingMaterial: payload.bindingMaterial,
      coverPhotoDataUrl: payload.coverPhotoDataUrl,
      defaultPaper: payload.defaultPaper,
      defaultMode: 'page',
      personalityId: payload.personalityId,
      customInstruction: payload.customInstruction,
      detectedThemes: [],
      assistantMemorySummary: '',
      spineHeight: 'md',
      spineWidth: 'sm',
      updatedAtLabel: "Aujourd'hui",
      activePageId: firstPageId,
      boardTitle: 'Notes',
      boardCards: [],
      boardStrokes: [],
      pages: [
        {
          id: firstPageId,
          pageNumber: 1,
          title: isPureBlank ? '' : payload.title,
          body: isPureBlank
            ? ''
            : 'Première feuille prête pour vos notes, listes à cocher, Post-its et croquis.',
          updatedAtLabel: "Aujourd'hui",
          timestampLabel: formatCurrentDateLabel(),
          tags: isPureBlank ? [] : ['nouveau'],
          showChecklist: !isPureBlank,
          checklistTitle: 'À noter',
          checklist: isPureBlank
            ? []
            : [{ id: `${id}-c1`, text: 'Première étape à définir', checked: false }],
          showSketchBlock: !isPureBlank,
          sketchCaption: isPureBlank ? '' : 'Zone de croquis prête pour le stylet.',
          sketchStrokes: [],
          stickies: isPureBlank
            ? []
            : [
                {
                  id: `${id}-st1`,
                  title: 'Post-it',
                  body: 'Glissez cette note où vous voulez sur la feuille.',
                  color: 'butter',
                  x: 0,
                  y: 0,
                },
              ],
          pageStrokes: [],
          paperType: payload.defaultPaper,
        },
      ],
    };

    setState((prev) => ({
      ...prev,
      categories: prev.categories.includes(payload.category)
        ? prev.categories
        : [...prev.categories, payload.category],
      notebooks: [...prev.notebooks, newNotebook],
      selectedNotebookId: id,
      lastBackupTime: prev.autoBackup ? formatCurrentTime() : prev.lastBackupTime,
    }));
    setShowNewModal(false);
    setScreen('editor');
  };

  const handleCreateNotebookWithOptions = (options: {
    title: string;
    personalityId?: NotebookPersonalityId;
    bindingColor?: BindingColor;
    initialContent?: string;
    sources?: WebSourceLink[];
  }): { notebookId: string; notebookTitle: string } => {
    const id = `nb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const firstPageId = `${id}-p1`;
    const cleanTitle = options.title.trim() || 'Nouveau carnet';
    const cleanContent = options.initialContent?.trim() || '';
    const category = state.categories[0] || 'Vie quotidienne';

    const newPage: NotePage = {
      id: firstPageId,
      pageNumber: 1,
      title: cleanTitle,
      body: cleanContent,
      bodyHtml: cleanContent ? textToBodyHtml(cleanContent) : undefined,
      updatedAtLabel: "Aujourd'hui",
      timestampLabel: formatCurrentDateLabel(),
      tags: ['vocal', 'nouveau'],
      showChecklist: false,
      checklistTitle: 'À noter',
      checklist: [],
      showSketchBlock: false,
      sketchCaption: '',
      sketchStrokes: [],
      stickies: [],
      pageStrokes: [],
      paperType: 'dotted',
      webSources: mergeWebSources(undefined, options.sources),
    };

    const newNotebook: Notebook = {
      id,
      title: cleanTitle,
      category,
      bindingColor: options.bindingColor || 'terracotta',
      bindingMaterial: 'leather',
      defaultPaper: 'dotted',
      defaultMode: 'page',
      personalityId: options.personalityId || 'classic',
      customInstruction: '',
      detectedThemes: [],
      assistantMemorySummary: '',
      spineHeight: 'md',
      spineWidth: 'sm',
      updatedAtLabel: "Aujourd'hui",
      activePageId: firstPageId,
      boardTitle: 'Notes',
      boardCards: [],
      boardStrokes: [],
      pages: [newPage],
    };

    setState((prev) => ({
      ...prev,
      categories: prev.categories.includes(category)
        ? prev.categories
        : [...prev.categories, category],
      notebooks: [...prev.notebooks, newNotebook],
      selectedNotebookId: id,
      lastBackupTime: prev.autoBackup ? formatCurrentTime() : prev.lastBackupTime,
    }));

    return { notebookId: id, notebookTitle: cleanTitle };
  };

  const handleDeleteNotebook = (notebookId: string) => {
    setState((prev) => {
      const remaining = prev.notebooks.filter((nb) => nb.id !== notebookId);
      const nextSelected =
        prev.selectedNotebookId === notebookId
          ? remaining[0]?.id || ''
          : prev.selectedNotebookId;
      const nextState: CarnetierState = {
        ...prev,
        notebooks: remaining,
        selectedNotebookId: nextSelected,
        lastBackupTime: prev.autoBackup ? formatCurrentTime() : prev.lastBackupTime,
      };
      saveCarnetierState(nextState);
      return nextState;
    });
    if (screen !== 'shelf' && activeNotebook?.id === notebookId) {
      setScreen('shelf');
    }
  };

  const handleAddPage = (notebookId: string, openEditorAfter = false) => {
    const target = state.notebooks.find((n) => n.id === notebookId);
    if (!target) return;
    const nextNum =
      target.pages.reduce((max, p) => Math.max(max, p.pageNumber), 0) + 1;
    const newPageId = `${notebookId}-p${Date.now()}`;
    const newPage: NotePage = {
      id: newPageId,
      pageNumber: nextNum,
      title: '',
      body: '',
      updatedAtLabel: "Aujourd'hui",
      timestampLabel: formatCurrentDateLabel(),
      tags: [],
      showChecklist: false,
      checklistTitle: 'À noter',
      checklist: [],
      showSketchBlock: false,
      sketchCaption: '',
      sketchStrokes: [],
      stickies: [],
      pageStrokes: [],
      paperType: target.defaultPaper,
    };

    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) =>
        nb.id === notebookId
          ? {
              ...nb,
              updatedAtLabel: "Modifié aujourd'hui",
              activePageId: newPageId,
              pages: [newPage, ...nb.pages],
            }
          : nb
      )
    );

    if (openEditorAfter) {
      setScreen('editor');
    }
  };

  const handleDeletePage = (notebookId: string, pageId: string) => {
    const target = state.notebooks.find((n) => n.id === notebookId);
    if (!target) return;
    const remainingPages = target.pages.filter((p) => p.id !== pageId);
    const nextActiveId =
      target.activePageId === pageId
        ? remainingPages[0]?.id || ''
        : target.activePageId;

    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) =>
        nb.id === notebookId
          ? {
              ...nb,
              updatedAtLabel: "Modifié aujourd'hui",
              activePageId: nextActiveId,
              pages: remainingPages,
            }
          : nb
      )
    );

    if ((screen === 'editor' || screen === 'document') && remainingPages.length === 0) {
      setScreen('shelf');
    }
  };

  const handleUpdatePage = (notebookId: string, updatedPage: NotePage) => {
    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) =>
        nb.id === notebookId
          ? {
              ...nb,
              updatedAtLabel: "Modifié aujourd'hui",
              pages: nb.pages.map((p) =>
                p.id === updatedPage.id
                  ? { ...updatedPage, updatedAtLabel: "Aujourd'hui" }
                  : p
              ),
            }
          : nb
      )
    );
  };

  const handleToggleChecklistItem = (
    notebookId: string,
    pageId: string,
    itemId: string
  ) => {
    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) =>
        nb.id === notebookId
          ? {
              ...nb,
              updatedAtLabel: "Modifié aujourd'hui",
              pages: nb.pages.map((p) =>
                p.id === pageId
                  ? {
                      ...p,
                      checklist: p.checklist.map((item) =>
                        item.id === itemId
                          ? { ...item, checked: !item.checked }
                          : item
                      ),
                    }
                  : p
              ),
            }
          : nb
      )
    );
  };

  const handleRenameNotebook = (notebookId: string, rawTitle: string) => {
    const clean = rawTitle.trim();
    if (!clean) return;
    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) =>
        nb.id === notebookId
          ? { ...nb, title: clean, updatedAtLabel: "Modifié aujourd'hui" }
          : nb
      )
    );
  };

  const handleUpdateNotebookAppearance = (
    notebookId: string,
    updates: {
      bindingColor?: BindingColor;
      bindingMaterial?: BindingMaterial;
      coverPhotoDataUrl?: string | null;
      hasBookmark?: boolean;
      personalityId?: NotebookPersonalityId;
      customInstruction?: string;
      detectedThemes?: NotebookDetectedTheme[];
      assistantMemorySummary?: string;
    }
  ) => {
    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) => {
        if (nb.id !== notebookId) return nb;
        const nextCover =
          updates.coverPhotoDataUrl === null
            ? undefined
            : updates.coverPhotoDataUrl !== undefined
              ? updates.coverPhotoDataUrl
              : nb.coverPhotoDataUrl;
        return {
          ...nb,
          bindingColor: updates.bindingColor ?? nb.bindingColor,
          bindingMaterial: updates.bindingMaterial ?? nb.bindingMaterial,
          coverPhotoDataUrl: nextCover,
          hasBookmark:
            updates.hasBookmark !== undefined ? updates.hasBookmark : nb.hasBookmark,
          personalityId: updates.personalityId ?? nb.personalityId,
          customInstruction:
            updates.customInstruction !== undefined
              ? updates.customInstruction
              : nb.customInstruction,
          detectedThemes:
            updates.detectedThemes !== undefined
              ? updates.detectedThemes
              : nb.detectedThemes,
          assistantMemorySummary:
            updates.assistantMemorySummary !== undefined
              ? updates.assistantMemorySummary
              : nb.assistantMemorySummary,
          updatedAtLabel: "Modifié aujourd'hui",
        };
      })
    );
  };

  const handleApplyAssistantAction = (
    notebookId: string,
    action: NotebookAssistantAction
  ) => {
    const nowStamp = Date.now();
    const dateLabel = formatCurrentDateLabel();

    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) => {
        if (nb.id !== notebookId) return nb;

        const targetPage =
          nb.pages.find((p) => p.id === nb.activePageId) || nb.pages[0];
        if (
          action.kind === 'new_page' ||
          (targetPage?.isSynthesisCoverPage && action.kind !== 'checklist')
        ) {
          const nextNum =
            nb.pages.reduce((max, p) => Math.max(max, p.pageNumber), 0) + 1;
          const bodyText = action.content.trim() || action.title;
          const newPageId = `${nb.id}-ai-${nowStamp}`;
          const newPage: NotePage = {
            id: newPageId,
            pageNumber: nextNum,
            title: action.title,
            body: bodyText,
            bodyHtml: textToBodyHtml(bodyText),
            updatedAtLabel: "Aujourd'hui",
            timestampLabel: dateLabel,
            tags: ['assistant'],
            showChecklist: false,
            checklistTitle: 'À noter',
            checklist: [],
            showSketchBlock: false,
            sketchCaption: '',
            sketchStrokes: [],
            stickies: [],
            pageStrokes: [],
            paperType: nb.defaultPaper,
            webSources: mergeWebSources(undefined, action.sources),
          };
          return {
            ...nb,
            updatedAtLabel: "Modifié aujourd'hui",
            activePageId: newPageId,
            pages: [...nb.pages, newPage],
          };
        }

        const targetPageId = targetPage?.id;
        return {
          ...nb,
          updatedAtLabel: "Modifié aujourd'hui",
          pages: nb.pages.map((p) => {
            if (p.id !== targetPageId) return p;

            if (action.kind === 'checklist' && action.items.length > 0) {
              const newItems: ChecklistItem[] = action.items.map((text, idx) => ({
                id: `ai-chk-${nowStamp}-${idx}`,
                text,
                checked: false,
              }));
              return {
                ...p,
                showChecklist: true,
                checklistTitle:
                  p.checklist.length === 0 ? action.title : p.checklistTitle || action.title,
                checklist: [...p.checklist, ...newItems],
                webSources: mergeWebSources(p.webSources, action.sources),
                updatedAtLabel: "Aujourd'hui",
              };
            }

            const addition = action.content.trim();
            if (!addition) return p;
            const separator = p.body.trim() ? '\n\n' : '';
            const appendedText = `${action.title}\n${addition}`;
            const nextBody = `${p.body}${separator}${appendedText}`;
            const nextHtmlBlock = `<h3>${action.title
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')}</h3>${textToBodyHtml(addition)}`;
            return {
              ...p,
              body: nextBody,
              bodyHtml: `${p.bodyHtml || textToBodyHtml(p.body)}${nextHtmlBlock}`,
              documentHtml: p.documentHtml
                ? `${p.documentHtml}${nextHtmlBlock}`
                : undefined,
              webSources: mergeWebSources(p.webSources, action.sources),
              updatedAtLabel: "Aujourd'hui",
            };
          }),
        };
      })
    );
  };

  const handleOpenInWordProcessor = (
    notebookId: string,
    title: string,
    content: string
  ) => {
    const cleanTitle = title.trim() || 'Document assistant';
    const cleanBody = content.trim();
    if (!cleanBody) return;
    const nowStamp = Date.now();
    const dateLabel = formatCurrentDateLabel();
    const docHtml = formatAssistantResultAsDocumentHtml(cleanTitle, cleanBody);
    const newPageId = `${notebookId}-doc-ai-${nowStamp}`;

    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) => {
        if (nb.id !== notebookId) return nb;
        const nextNum =
          nb.pages.reduce((max, p) => Math.max(max, p.pageNumber), 0) + 1;
        const newPage: NotePage = {
          id: newPageId,
          pageNumber: nextNum,
          title: cleanTitle,
          body: cleanBody,
          bodyHtml: textToBodyHtml(cleanBody),
          documentHtml: docHtml,
          updatedAtLabel: "Aujourd'hui",
          timestampLabel: dateLabel,
          tags: ['courrier', 'assistant'],
          showChecklist: false,
          checklistTitle: 'À noter',
          checklist: [],
          showSketchBlock: false,
          sketchCaption: '',
          sketchStrokes: [],
          stickies: [],
          pageStrokes: [],
          paperType: nb.defaultPaper,
        };
        return {
          ...nb,
          updatedAtLabel: "Modifié aujourd'hui",
          activePageId: newPageId,
          pages: [...nb.pages, newPage],
        };
      })
    );
    setScreen('document');
  };

  const handleReorderNotebooks = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    updateStateWithNotebooks((notebooks) => {
      const fromIndex = notebooks.findIndex((nb) => nb.id === sourceId);
      const toIndex = notebooks.findIndex((nb) => nb.id === targetId);
      if (fromIndex === -1 || toIndex === -1) return notebooks;
      const reordered = [...notebooks];
      const [moved] = reordered.splice(fromIndex, 1);
      reordered.splice(toIndex, 0, moved);
      return reordered;
    });
  };

  const handleMoveNotebookToShelf = (
    notebookId: string,
    targetCategory: string,
    targetNotebookId?: string
  ) => {
    updateStateWithNotebooks((notebooks) => {
      const fromIndex = notebooks.findIndex((nb) => nb.id === notebookId);
      if (fromIndex === -1) return notebooks;

      const list = [...notebooks];
      const [moved] = list.splice(fromIndex, 1);
      const updatedMoved: Notebook = {
        ...moved,
        category: targetCategory,
        updatedAtLabel: "Modifié aujourd'hui",
      };

      if (targetNotebookId && targetNotebookId !== notebookId) {
        const toIndex = list.findIndex((nb) => nb.id === targetNotebookId);
        if (toIndex !== -1) {
          list.splice(toIndex, 0, updatedMoved);
          return list;
        }
      }

      let lastCatIndex = -1;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].category === targetCategory) {
          lastCatIndex = i;
          break;
        }
      }

      if (lastCatIndex !== -1) {
        list.splice(lastCatIndex + 1, 0, updatedMoved);
      } else {
        list.push(updatedMoved);
      }

      return list;
    });
  };

  const handleToggleAutoBackup = () => {
    setState((prev) => {
      const nextState: CarnetierState = {
        ...prev,
        autoBackup: !prev.autoBackup,
        lastBackupTime: !prev.autoBackup ? formatCurrentTime() : prev.lastBackupTime,
      };
      saveCarnetierState(nextState);
      return nextState;
    });
  };

  const handleImportNotebooks = (imported: Notebook[]) => {
    const importedCats = Array.from(
      new Set(imported.map((n) => n.category).filter(Boolean))
    );
    setState((prev) => {
      const nextState: CarnetierState = {
        ...prev,
        notebooks: imported,
        categories: Array.from(new Set([...prev.categories, ...importedCats])),
        selectedNotebookId: imported[0]?.id || prev.selectedNotebookId,
        lastBackupTime: formatCurrentTime(),
      };
      saveCarnetierState(nextState);
      return nextState;
    });
  };

  const handleAppendSortedStickies = (
    entries: SortedStickyAppendEntry[]
  ): Notebook[] => {
    const snapshot = state.notebooks;
    const byNotebook = new Map<string, SortedStickyAppendEntry[]>();
    for (const entry of entries) {
      const list = byNotebook.get(entry.targetNotebookId) || [];
      list.push(entry);
      byNotebook.set(entry.targetNotebookId, list);
    }

    const nowStamp = Date.now();
    const dateLabel = formatCurrentDateLabel();

    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) => {
        const additions = byNotebook.get(nb.id);
        if (!additions || additions.length === 0) return nb;
        const maxPageNum = nb.pages.reduce(
          (max, p) => Math.max(max, p.pageNumber),
          0
        );
        const newPages: NotePage[] = additions.map((item, idx) => {
          const bodyText =
            item.cleanedText.trim() ||
            item.sticky.body.trim() ||
            item.suggestedTitle.trim() ||
            'Note';
          const hasStrokes = item.sticky.strokes.length > 0;
          return {
            id: `${nb.id}-tri-${nowStamp}-${idx}`,
            pageNumber: maxPageNum + idx + 1,
            title: item.suggestedTitle.trim() || 'Note classée',
            body: bodyText,
            bodyHtml: textToBodyHtml(bodyText),
            updatedAtLabel: "Classé à l'instant",
            timestampLabel: dateLabel,
            tags: ['tri-ia'],
            showChecklist: false,
            checklistTitle: 'À noter',
            checklist: [],
            showSketchBlock: hasStrokes,
            sketchCaption: hasStrokes ? item.suggestedTitle.trim() : '',
            sketchStrokes: hasStrokes ? [...item.sticky.strokes] : [],
            stickies: [],
            pageStrokes: [],
            paperType: nb.defaultPaper,
          };
        });
        return {
          ...nb,
          updatedAtLabel: "Modifié aujourd'hui",
          activePageId: newPages[newPages.length - 1]?.id || nb.activePageId,
          pages: [...nb.pages, ...newPages],
        };
      })
    );

    return snapshot;
  };

  const handleRestoreNotebooksSnapshot = (snapshot: Notebook[]) => {
    setState((prev) => ({
      ...prev,
      notebooks: snapshot,
      lastBackupTime: prev.autoBackup ? formatCurrentTime() : prev.lastBackupTime,
    }));
  };

  const handleQuickAppendVoiceNote = (
    notebookId: string,
    rawContent: string,
    sources?: WebSourceLink[]
  ): { notebookTitle: string; pageId: string } | null => {
    const clean = rawContent.trim();
    if (!clean) return null;
    const target = state.notebooks.find((nb) => nb.id === notebookId);
    if (!target) return null;

    const firstLine = clean.split('\n')[0]?.trim() || '';
    const title =
      firstLine.length > 0 && firstLine.length <= 56
        ? firstLine
        : firstLine
          ? `${firstLine.slice(0, 52).trim()}…`
          : 'Note vocale';

    const nowStamp = Date.now();
    const newPageId = `${target.id}-voc-${nowStamp}`;
    const maxPageNum = target.pages.reduce(
      (max, p) => Math.max(max, p.pageNumber),
      0
    );

    const newPage: NotePage = {
      id: newPageId,
      pageNumber: maxPageNum + 1,
      title,
      body: clean,
      bodyHtml: textToBodyHtml(clean),
      updatedAtLabel: "Ajouté à la voix",
      timestampLabel: formatCurrentDateLabel(),
      tags: ['vocal'],
      showChecklist: false,
      checklistTitle: 'À noter',
      checklist: [],
      showSketchBlock: false,
      sketchCaption: '',
      sketchStrokes: [],
      stickies: [],
      pageStrokes: [],
      paperType: target.defaultPaper,
      webSources: mergeWebSources(undefined, sources),
    };

    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) =>
        nb.id === notebookId
          ? {
              ...nb,
              updatedAtLabel: "Modifié aujourd'hui",
              activePageId: newPageId,
              pages: [...nb.pages, newPage],
            }
          : nb
      )
    );

    return { notebookTitle: target.title, pageId: newPageId };
  };

  const handleApplyDocumentSynthesis = (
    notebookId: string,
    payload: {
      synthesis: SynthesisCoverData;
      extractedDocs: ImportedDocumentRecord[];
      files: PreparedImportFile[];
      appendTextPages: boolean;
      switchToPageView?: boolean;
    }
  ) => {
    const nowStamp = Date.now();
    const dateLabel = formatCurrentDateLabel();
    const summaryText = buildSynthesisPlainSummary(payload.synthesis);
    let coverIdForSelection = '';

    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) => {
        if (nb.id !== notebookId) return nb;

        const existingCover = nb.pages.find((p) => p.isSynthesisCoverPage);
        const coverId = existingCover?.id || `${nb.id}-synth-${nowStamp}`;
        coverIdForSelection = coverId;

        const coverPage: NotePage = {
          id: coverId,
          pageNumber: 1,
          title: 'Page de garde de synthèse',
          body: summaryText,
          bodyHtml: textToBodyHtml(summaryText),
          updatedAtLabel: "Synthétisé à l'instant",
          timestampLabel: dateLabel,
          tags: ['synthèse', 'documents'],
          showChecklist: false,
          checklistTitle: 'À noter',
          checklist: existingCover?.checklist || [],
          showSketchBlock: false,
          sketchCaption: '',
          sketchStrokes: existingCover?.sketchStrokes || [],
          stickies: existingCover?.stickies || [],
          pageStrokes: existingCover?.pageStrokes || [],
          paperType: nb.defaultPaper,
          sheetWidth: existingCover?.sheetWidth || 'wide',
          isSynthesisCoverPage: true,
          synthesisData: payload.synthesis,
        };

        const nonCoverPages = nb.pages.filter((p) => !p.isSynthesisCoverPage);

        const appendedPages: NotePage[] = payload.appendTextPages
          ? payload.extractedDocs
              .map((doc, idx): NotePage | null => {
                const matchingFile = payload.files.find(
                  (f) => f.id === doc.id || f.name === doc.name
                );
                const textContent = (
                  matchingFile?.plain ||
                  doc.extractedText ||
                  ''
                ).trim();
                if (!textContent) return null;
                const htmlContent =
                  matchingFile?.html && matchingFile.html.trim()
                    ? matchingFile.html
                    : textToBodyHtml(textContent);
                return {
                  id: `${nb.id}-doc-${nowStamp}-${idx}`,
                  pageNumber: 0,
                  title: doc.name.replace(/\.[^.]+$/, '') || doc.name,
                  body: textContent,
                  bodyHtml: htmlContent,
                  updatedAtLabel: "Importé aujourd'hui",
                  timestampLabel: dateLabel,
                  tags: ['document'],
                  showChecklist: false,
                  checklistTitle: 'À noter',
                  checklist: [],
                  showSketchBlock: false,
                  sketchCaption: '',
                  sketchStrokes: [],
                  stickies: [],
                  pageStrokes: [],
                  paperType: nb.defaultPaper,
                };
              })
              .filter((p): p is NotePage => p !== null)
          : [];

        const renumberedPages = [
          coverPage,
          ...nonCoverPages,
          ...appendedPages,
        ].map((p, idx) => ({
          ...p,
          pageNumber: idx + 1,
        }));

        const existingMap = new Map<string, ImportedDocumentRecord>();
        for (const prevDoc of nb.importedDocuments || []) {
          existingMap.set(prevDoc.name, prevDoc);
        }
        for (const newDoc of payload.extractedDocs) {
          existingMap.set(newDoc.name, newDoc);
        }

        return {
          ...nb,
          updatedAtLabel: "Modifié aujourd'hui",
          activePageId: coverIdForSelection || coverPage.id,
          pages: renumberedPages,
          importedDocuments: Array.from(existingMap.values()),
        };
      })
    );

    if (payload.switchToPageView) {
      setScreen('editor');
    }
  };

  const handleAppendDocumentChat = (
    notebookId: string,
    messages: DocumentChatMessage[],
    replaceAll = false
  ) => {
    updateStateWithNotebooks((notebooks) =>
      notebooks.map((nb) => {
        if (nb.id !== notebookId) return nb;
        const nextHistory = replaceAll
          ? messages
          : [...(nb.documentChatHistory || []), ...messages].slice(-40);
        return {
          ...nb,
          documentChatHistory: nextHistory,
          updatedAtLabel: "Modifié aujourd'hui",
        };
      })
    );
  };

  return (
    <div ref={appContainerRef}>
      {screen === 'shelf' && (
        <BookshelfView
          notebooks={state.notebooks}
          categories={state.categories}
          selectedNotebookId={state.selectedNotebookId}
          searchQuery={searchQuery}
          onAddCategory={handleAddCategory}
          onDeleteCategory={handleDeleteCategory}
          onSearchChange={setSearchQuery}
          onSelectNotebook={handleSelectNotebook}
          onSelectPageInNotebook={handleSelectPageInNotebook}
          onToggleChecklistItem={handleToggleChecklistItem}
          onOpenNotebook={handleOpenNotebook}
          onOpenNewModal={(defaultCat) => {
            setNewModalCategory(defaultCat);
            setShowNewModal(true);
          }}
          onOpenBackupModal={() => setShowBackupModal(true)}
          onOpenGuideModal={() => setShowGuideModal(true)}
          onAddPage={(id) => handleAddPage(id, true)}
          onRenameNotebook={handleRenameNotebook}
          onUpdateNotebookAppearance={handleUpdateNotebookAppearance}
          onReorderNotebooks={handleReorderNotebooks}
          onDeleteNotebook={handleDeleteNotebook}
          onDeletePage={handleDeletePage}
          onAppendSortedStickies={handleAppendSortedStickies}
          onRestoreNotebooksSnapshot={handleRestoreNotebooksSnapshot}
          onAppendVoiceNote={handleQuickAppendVoiceNote}
          onCreateNotebookWithOptions={handleCreateNotebookWithOptions}
          onMoveNotebook={handleMoveNotebookToShelf}
        />
      )}

      {screen === 'editor' && activeNotebook && activePage && (
        <NoteEditorView
          notebook={activeNotebook}
          page={activePage}
          onBackToShelf={() => setScreen('shelf')}
          onSwitchMode={(mode) => setScreen(modeToScreen(mode))}
          onSelectPage={(pageId) =>
            handleSelectPageInNotebook(activeNotebook.id, pageId)
          }
          onRenameNotebook={(title) =>
            handleRenameNotebook(activeNotebook.id, title)
          }
          onAddPage={() => handleAddPage(activeNotebook.id, false)}
          onDeletePage={() => handleDeletePage(activeNotebook.id, activePage.id)}
          onUpdatePage={(updatedPage) =>
            handleUpdatePage(activeNotebook.id, updatedPage)
          }
          onUpdateNotebookMeta={(updates) =>
            handleUpdateNotebookAppearance(activeNotebook.id, updates)
          }
          onApplyAssistantAction={(action) =>
            handleApplyAssistantAction(activeNotebook.id, action)
          }
          onOpenInWordProcessor={(title, content) =>
            handleOpenInWordProcessor(activeNotebook.id, title, content)
          }
          onApplyDocumentSynthesis={(payload) =>
            handleApplyDocumentSynthesis(activeNotebook.id, payload)
          }
          onAppendDocumentChat={(messages, replaceAll) =>
            handleAppendDocumentChat(activeNotebook.id, messages, replaceAll)
          }
          onOpenBackupModal={() => setShowBackupModal(true)}
        />
      )}

      {screen === 'document' && activeNotebook && activePage && (
        <DocumentEditorView
          notebook={activeNotebook}
          page={activePage}
          onBackToShelf={() => setScreen('shelf')}
          onSwitchMode={(mode) => setScreen(modeToScreen(mode))}
          onSelectPage={(pageId) =>
            handleSelectPageInNotebook(activeNotebook.id, pageId)
          }
          onRenameNotebook={(title) =>
            handleRenameNotebook(activeNotebook.id, title)
          }
          onUpdatePage={(updatedPage) =>
            handleUpdatePage(activeNotebook.id, updatedPage)
          }
          onUpdateNotebookMeta={(updates) =>
            handleUpdateNotebookAppearance(activeNotebook.id, updates)
          }
          onApplyAssistantAction={(action) =>
            handleApplyAssistantAction(activeNotebook.id, action)
          }
          onOpenInWordProcessor={(title, content) =>
            handleOpenInWordProcessor(activeNotebook.id, title, content)
          }
          onApplyDocumentSynthesis={(payload) =>
            handleApplyDocumentSynthesis(activeNotebook.id, {
              ...payload,
              switchToPageView: true,
            })
          }
          onOpenBackupModal={() => setShowBackupModal(true)}
        />
      )}

      {showNewModal && (
        <NewNotebookModal
          categories={state.categories}
          defaultCategory={newModalCategory}
          onAddCategory={handleAddCategory}
          onClose={() => {
            setShowNewModal(false);
            setNewModalCategory(undefined);
          }}
          onCreate={handleCreateNotebook}
        />
      )}

      {showBackupModal && (
        <BackupExportModal
          state={state}
          onClose={() => setShowBackupModal(false)}
          onToggleAutoBackup={handleToggleAutoBackup}
          onImportNotebooks={handleImportNotebooks}
        />
      )}

      {showGuideModal && (
        <UserGuideModal
          onClose={() => setShowGuideModal(false)}
          onOpenNewNotebook={() => {
            setNewModalCategory(undefined);
            setShowNewModal(true);
          }}
        />
      )}
    </div>
  );
}
