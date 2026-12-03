export interface ActiveEditorFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeThrough: boolean;
  highlight: boolean;
  unorderedList: boolean;
  orderedList: boolean;
  align: 'left' | 'center' | 'right' | 'justify';
  blockTag: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote';
  foreColor: string;
}

export const INITIAL_EDITOR_FORMATS: ActiveEditorFormats = {
  bold: false,
  italic: false,
  underline: false,
  strikeThrough: false,
  highlight: false,
  unorderedList: false,
  orderedList: false,
  align: 'left',
  blockTag: 'p',
  foreColor: '',
};

function rgbToHex(color: string): string {
  const trimmed = (color || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('#')) return trimmed.toUpperCase();
  const match = trimmed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!match) return '';
  const r = Number(match[1]).toString(16).padStart(2, '0');
  const g = Number(match[2]).toString(16).padStart(2, '0');
  const b = Number(match[3]).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`.toUpperCase();
}

function hasHighlightAncestor(node: Node | null, root: HTMLElement): boolean {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as HTMLElement;
      const bg = el.style?.backgroundColor?.toLowerCase() || '';
      if (
        el.tagName.toLowerCase() === 'mark' ||
        (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'inherit')
      ) {
        return true;
      }
    }
    cur = cur.parentNode;
  }
  return false;
}

export function readActiveEditorFormats(
  editorEl: HTMLElement | null
): ActiveEditorFormats | null {
  if (!editorEl) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.anchorNode) return null;
  if (!editorEl.contains(sel.anchorNode)) return null;

  const safeState = (cmd: string): boolean => {
    try {
      return Boolean(document.queryCommandState(cmd));
    } catch {
      return false;
    }
  };

  const safeVal = (cmd: string): string => {
    try {
      return String(document.queryCommandValue(cmd) || '');
    } catch {
      return '';
    }
  };

  const hiliteVal = (safeVal('hiliteColor') || safeVal('backColor')).toLowerCase();
  const hasQueryHilite =
    Boolean(hiliteVal) &&
    hiliteVal !== 'transparent' &&
    hiliteVal !== 'rgba(0, 0, 0, 0)' &&
    hiliteVal !== 'rgb(255, 255, 255)' &&
    hiliteVal !== 'inherit';

  const align: ActiveEditorFormats['align'] = safeState('justifyCenter')
    ? 'center'
    : safeState('justifyRight')
      ? 'right'
      : safeState('justifyFull')
        ? 'justify'
        : 'left';

  const rawBlock = safeVal('formatBlock').replace(/[<>]/g, '').toLowerCase();
  const blockTag: ActiveEditorFormats['blockTag'] =
    rawBlock === 'h1' ||
    rawBlock === 'h2' ||
    rawBlock === 'h3' ||
    rawBlock === 'blockquote'
      ? rawBlock
      : 'p';

  return {
    bold: safeState('bold'),
    italic: safeState('italic'),
    underline: safeState('underline'),
    strikeThrough: safeState('strikeThrough'),
    highlight: hasQueryHilite || hasHighlightAncestor(sel.anchorNode, editorEl),
    unorderedList: safeState('insertUnorderedList'),
    orderedList: safeState('insertOrderedList'),
    align,
    blockTag,
    foreColor: rgbToHex(safeVal('foreColor')),
  };
}
