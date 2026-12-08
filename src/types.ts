export type ShelfCategory = string;

export const DEFAULT_CATEGORIES: string[] = [
  'Vie quotidienne',
  'Idées & Projets',
  'Voyages & Lectures',
];

export type BindingColor =
  | 'terracotta'
  | 'sage'
  | 'ochre'
  | 'slate'
  | 'plum'
  | 'teal'
  | 'cream';

export type BindingMaterial = 'leather' | 'linen' | 'buckram' | 'kraft' | 'smooth';

export const BINDING_MATERIAL_OPTIONS: Array<{
  id: BindingMaterial;
  label: string;
  icon: string;
}> = [
  { id: 'leather', label: 'Cuir', icon: 'texture' },
  { id: 'linen', label: 'Lin', icon: 'grid_4x4' },
  { id: 'buckram', label: 'Toile', icon: 'view_compact' },
  { id: 'kraft', label: 'Kraft', icon: 'description' },
  { id: 'smooth', label: 'Uni', icon: 'palette' },
];

export type PaperType = 'dotted' | 'lined' | 'blank';

export type NotebookMode = 'page' | 'document';

export type StickyColor = 'butter' | 'mint' | 'blush';

export type StylusTool = 'text' | 'pen' | 'highlighter' | 'eraser';

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface StrokePoint {
  x: number;
  y: number;
}

export type NoteFontFamily = 'sans' | 'serif' | 'mono' | 'hand';
export type NoteFontSize = 'sm' | 'md' | 'lg' | 'xl';

export interface NoteTextStyle {
  fontFamily: NoteFontFamily;
  fontSize: NoteFontSize;
  color: string;
  textAlign: 'left' | 'center';
}

export interface StrokePath {
  id: string;
  d: string;
  points?: StrokePoint[];
  color: string;
  width: number;
  opacity?: number;
  isHighlighter?: boolean;
}

export interface NoteStickyItem {
  id: string;
  title: string;
  body: string;
  color: StickyColor;
  x: number;
  y: number;
}

export interface WebSourceLink {
  title: string;
  uri: string;
}

export interface LooseStickyNote {
  id: string;
  color: StickyColor;
  inputMode: 'text' | 'stylus';
  title: string;
  body: string;
  strokes: StrokePath[];
  webSources?: WebSourceLink[];
}

export interface SynthesisDateItem {
  date: string;
  event: string;
}

export interface SynthesisQaItem {
  question: string;
  answer: string;
}

export interface SynthesisCoverData {
  documentNames: string[];
  generatedAtLabel: string;
  keyPoints: string[];
  importantDates: SynthesisDateItem[];
  quickQa: SynthesisQaItem[];
}

export interface ImportedDocumentRecord {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  addedAtLabel: string;
  extractedText: string;
}

export interface DocumentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestampLabel: string;
}

export interface PageIllustrationItem {
  id: string;
  url: string;
  caption?: string;
  x: number;
  y: number;
  width: number;
  height?: number;
}

export interface NotePage {
  id: string;
  pageNumber: number;
  title: string;
  body: string;
  bodyHtml?: string;
  documentHtml?: string;
  textStyle?: NoteTextStyle;
  updatedAtLabel: string;
  timestampLabel: string;
  tags: string[];
  showChecklist?: boolean;
  checklistTitle?: string;
  checklist: ChecklistItem[];
  checklistPos?: { x: number; y: number };
  showSketchBlock?: boolean;
  sketchCaption?: string;
  sketchStrokes: StrokePath[];
  sketchPos?: { x: number; y: number };
  stickies?: NoteStickyItem[];
  illustrations?: PageIllustrationItem[];
  pageStrokes?: StrokePath[];
  paperType: PaperType;
  sheetWidth?: 'standard' | 'wide' | 'full';
  sheetMinHeight?: number;
  isSynthesisCoverPage?: boolean;
  synthesisData?: SynthesisCoverData;
  webSources?: WebSourceLink[];
}

export interface BoardCard {
  id: string;
  kind: 'sticky' | 'sketch' | 'text';
  title: string;
  subtitle?: string;
  badge?: string;
  color?: StickyColor;
  rotation?: number;
  pinned?: boolean;
  bullets?: string[];
  body?: string;
  checklist?: ChecklistItem[];
  swatches?: string[];
  sketchStrokes?: StrokePath[];
  x: number;
  y: number;
  column: 'left' | 'right';
}

export type NotebookPersonalityId =
  | 'classic'
  | 'cooking'
  | 'admin'
  | 'journal'
  | 'project'
  | 'writing'
  | 'custom';

export interface NotebookDetectedTheme {
  label: string;
  colorHex: string;
}

export interface Notebook {
  id: string;
  title: string;
  category: ShelfCategory;
  bindingColor: BindingColor;
  bindingMaterial?: BindingMaterial;
  coverPhotoDataUrl?: string;
  defaultPaper: PaperType;
  defaultMode: NotebookMode;
  hasBookmark?: boolean;
  personalityId?: NotebookPersonalityId;
  customInstruction?: string;
  detectedThemes?: NotebookDetectedTheme[];
  assistantMemorySummary?: string;
  importedDocuments?: ImportedDocumentRecord[];
  documentChatHistory?: DocumentChatMessage[];
  spineHeight: 'sm' | 'md' | 'lg';
  spineWidth: 'sm' | 'md' | 'lg';
  updatedAtLabel: string;
  activePageId: string;
  pages: NotePage[];
  boardTitle: string;
  boardCards: BoardCard[];
  boardStrokes: StrokePath[];
}

export interface TrashedNotebookItem {
  notebook: Notebook;
  deletedAt: string;
}

export interface CarnetierState {
  notebooks: Notebook[];
  categories: string[];
  selectedNotebookId: string;
  autoBackup: boolean;
  lastBackupTime: string;
  trashedNotebooks?: TrashedNotebookItem[];
}

export const BINDING_COLOR_STYLES: Record<
  BindingColor,
  {
    label: string;
    bgClass: string;
    textClass: string;
    swatchClass: string;
    accentHex: string;
    hasBorder?: boolean;
  }
> = {
  terracotta: {
    label: 'Terre cuite',
    bgClass: 'bg-light-primary',
    textClass: 'text-light-on-primary',
    swatchClass: 'bg-light-primary',
    accentHex: '#98391D',
  },
  sage: {
    label: 'Vert sauge',
    bgClass: 'bg-notebook-sage',
    textClass: 'text-light-on-primary',
    swatchClass: 'bg-notebook-sage',
    accentHex: '#2F5D50',
  },
  ochre: {
    label: 'Ocre doré',
    bgClass: 'bg-notebook-ochre',
    textClass: 'text-light-on-surface',
    swatchClass: 'bg-notebook-ochre',
    accentHex: '#B87A24',
  },
  slate: {
    label: 'Bleu ardoise',
    bgClass: 'bg-notebook-slate',
    textClass: 'text-light-on-primary',
    swatchClass: 'bg-notebook-slate',
    accentHex: '#374B63',
  },
  plum: {
    label: 'Prune',
    bgClass: 'bg-notebook-plum',
    textClass: 'text-light-on-primary',
    swatchClass: 'bg-notebook-plum',
    accentHex: '#6B3A4E',
  },
  teal: {
    label: 'Bleu pétrole',
    bgClass: 'bg-light-tertiary',
    textClass: 'text-light-on-tertiary',
    swatchClass: 'bg-light-tertiary',
    accentHex: '#00616B',
  },
  cream: {
    label: 'Papier crème',
    bgClass: 'bg-light-surface-container-lowest',
    textClass: 'text-light-on-surface',
    swatchClass: 'bg-light-surface-container-lowest',
    accentHex: '#8A726B',
    hasBorder: true,
  },
};
