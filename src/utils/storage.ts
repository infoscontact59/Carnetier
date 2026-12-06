import {
  BoardCard,
  CarnetierState,
  DEFAULT_CATEGORIES,
  DocumentChatMessage,
  ImportedDocumentRecord,
  Notebook,
  NotebookDetectedTheme,
  NotebookPersonalityId,
  NotePage,
  NoteStickyItem,
  PaperType,
  StrokePath,
} from '../types';
import { INITIAL_NOTEBOOKS } from '../data/initialNotebooks';
import { inferDefaultPersonality } from './notebookAssistant';

const STORAGE_KEY = 'carnetier_local_library_v1';

function normalizePaperType(raw?: string): PaperType {
  if (raw === 'lined' || raw === 'blank' || raw === 'dotted') return raw;
  return 'dotted';
}

function boardCardToStickyBody(card: BoardCard): string {
  const parts: string[] = [];
  if (card.body?.trim()) parts.push(card.body.trim());
  if (card.bullets && card.bullets.length > 0) {
    parts.push(card.bullets.map((b) => `• ${b}`).join('\n'));
  }
  if (card.checklist && card.checklist.length > 0) {
    parts.push(
      card.checklist
        .map((c) => `${c.checked ? '☑' : '☐'} ${c.text}`)
        .join('\n')
    );
  }
  return parts.join('\n');
}

export function normalizeNotebook(nb: Notebook): Notebook {
  const rawPaper = nb.defaultPaper as string;
  const rawMode = nb.defaultMode as string;
  const normalizedPaper = normalizePaperType(rawPaper);
  const normalizedMode = rawMode === 'document' ? 'document' : 'page';

  const pages = Array.isArray(nb.pages) ? nb.pages : [];
  const legacyCards = Array.isArray(nb.boardCards) ? nb.boardCards : [];

  const targetPageId = nb.activePageId || pages[0]?.id;
  let migratedSketchStrokes: StrokePath[] = [];
  let migratedStickies: NoteStickyItem[] = [];

  if (legacyCards.length > 0) {
    for (const card of legacyCards) {
      if (card.kind === 'sketch' && card.sketchStrokes && card.sketchStrokes.length > 0) {
        if (migratedSketchStrokes.length === 0) {
          migratedSketchStrokes = card.sketchStrokes;
        }
      } else {
        migratedStickies.push({
          id: `st-${card.id}`,
          title: card.title || 'Post-it',
          body: boardCardToStickyBody(card),
          color: card.color || 'butter',
          x: typeof card.x === 'number' ? card.x : 0,
          y: typeof card.y === 'number' ? card.y : 0,
        });
      }
    }
  }

  const normalizedPages: NotePage[] = pages.map((page, index) => {
    const isTarget = page.id === targetPageId || (!targetPageId && index === 0);
    const shouldMigrateStickies = isTarget && page.stickies === undefined;
    const stickies = shouldMigrateStickies
      ? migratedStickies
      : Array.isArray(page.stickies)
        ? page.stickies
        : [];
    const shouldMigrateSketch =
      isTarget &&
      migratedSketchStrokes.length > 0 &&
      (!page.sketchStrokes || page.sketchStrokes.length === 0);

    return {
      ...page,
      paperType: normalizePaperType(page.paperType as string),
      stickies,
      sketchStrokes: shouldMigrateSketch
        ? migratedSketchStrokes
        : page.sketchStrokes || [],
      showSketchBlock: shouldMigrateSketch ? true : page.showSketchBlock,
    };
  });

  const validPersonalities: NotebookPersonalityId[] = [
    'classic',
    'cooking',
    'admin',
    'journal',
    'project',
    'writing',
    'custom',
  ];
  const personalityId = validPersonalities.includes(
    nb.personalityId as NotebookPersonalityId
  )
    ? (nb.personalityId as NotebookPersonalityId)
    : inferDefaultPersonality(nb);

  const detectedThemes: NotebookDetectedTheme[] = Array.isArray(nb.detectedThemes)
    ? nb.detectedThemes
        .filter(
          (t): t is NotebookDetectedTheme =>
            Boolean(t) &&
            typeof t === 'object' &&
            typeof t.label === 'string' &&
            typeof t.colorHex === 'string'
        )
        .slice(0, 6)
    : [];

  const importedDocuments: ImportedDocumentRecord[] = Array.isArray(
    nb.importedDocuments
  )
    ? nb.importedDocuments.filter(
        (d): d is ImportedDocumentRecord =>
          Boolean(d) &&
          typeof d === 'object' &&
          typeof d.id === 'string' &&
          typeof d.name === 'string' &&
          typeof d.extractedText === 'string'
      )
    : [];

  const documentChatHistory: DocumentChatMessage[] = Array.isArray(
    nb.documentChatHistory
  )
    ? nb.documentChatHistory.filter(
        (m): m is DocumentChatMessage =>
          Boolean(m) &&
          typeof m === 'object' &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string'
      )
    : [];

  return {
    ...nb,
    defaultPaper: normalizedPaper,
    defaultMode: normalizedMode,
    personalityId,
    customInstruction:
      typeof nb.customInstruction === 'string' ? nb.customInstruction : '',
    detectedThemes,
    assistantMemorySummary:
      typeof nb.assistantMemorySummary === 'string'
        ? nb.assistantMemorySummary
        : '',
    importedDocuments,
    documentChatHistory,
    pages: normalizedPages,
  };
}

export function formatCurrentTime(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function formatCurrentDateLabel(): string {
  const now = new Date();
  const day = now.getDate();
  const months = [
    'janv.',
    'févr.',
    'mars',
    'avr.',
    'mai',
    'juin',
    'juil.',
    'août',
    'sept.',
    'oct.',
    'nov.',
    'déc.',
  ];
  const month = months[now.getMonth()];
  return `${day} ${month} ${now.getFullYear()} · ${formatCurrentTime()}`;
}

export function loadCarnetierState(): CarnetierState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CarnetierState;
      if (parsed && Array.isArray(parsed.notebooks)) {
        const normalizedNotebooks = parsed.notebooks.map(normalizeNotebook);
        const notebookCats = Array.from(
          new Set(normalizedNotebooks.map((n) => n.category).filter(Boolean))
        );
        const categories = Array.isArray(parsed.categories)
          ? parsed.categories
          : Array.from(new Set([...DEFAULT_CATEGORIES, ...notebookCats]));
        return {
          ...parsed,
          notebooks: normalizedNotebooks,
          categories,
        };
      }
    }
  } catch {
    // Fallback to initial seed data if localStorage is unavailable or malformed
  }
  return {
    notebooks: INITIAL_NOTEBOOKS.map(normalizeNotebook),
    categories: DEFAULT_CATEGORIES,
    selectedNotebookId: INITIAL_NOTEBOOKS[0].id,
    autoBackup: true,
    lastBackupTime: '07:10',
  };
}

export function saveCarnetierState(state: CarnetierState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function computeStorageUsageLabel(state: CarnetierState): string {
  const json = JSON.stringify(state);
  const bytes = new Blob([json]).size;
  if (bytes < 1024 * 1024) {
    const kb = Math.max(1, Math.round(bytes / 102.4) / 10);
    return `${kb.toString().replace('.', ',')} Ko utilisés`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');
  return `${mb} Mo utilisés`;
}

export function exportCarnetArchive(state: CarnetierState): void {
  const payload = {
    format: 'carnetier-archive-v1',
    exportedAt: new Date().toISOString(),
    notebooks: state.notebooks,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  triggerDownload(blob, `carnetier-sauvegarde-${getFileDateStamp()}.carnet`);
}

export function exportMarkdownBundle(notebooks: Notebook[]): void {
  const sections = notebooks.map((nb) => {
    const pagesMd = nb.pages
      .map((page) => {
        const tags = page.tags.map((t) => `#${t}`).join(' ');
        const checklist = page.checklist
          .map((item) => `- [${item.checked ? 'x' : ' '}] ${item.text}`)
          .join('\n');
        const stickiesMd =
          page.stickies && page.stickies.length > 0
            ? page.stickies
                .map(
                  (st) =>
                    `> **${st.title || 'Post-it'}**\n${st.body ? `> ${st.body.replace(/\n/g, '\n> ')}` : ''}`
                )
                .join('\n\n')
            : '';
        return [
          `## Page ${page.pageNumber} : ${page.title}`,
          `_${page.timestampLabel}_ ${tags}`,
          '',
          page.body,
          checklist ? `\n### ${page.checklistTitle || 'Liste'}\n${checklist}` : '',
          stickiesMd ? `\n### Post-its\n${stickiesMd}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n\n---\n\n');

    return [`# ${nb.title} (${nb.category})`, '', pagesMd].join('\n');
  });

  const blob = new Blob([sections.join('\n\n====================\n\n')], {
    type: 'text/markdown;charset=utf-8',
  });
  triggerDownload(blob, `carnetier-notes-${getFileDateStamp()}.md`);
}

export function parseImportedCarnetArchive(content: string): Notebook[] | null {
  try {
    const parsed = JSON.parse(content);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.notebooks)
        ? parsed.notebooks
        : null;
    if (!list || list.length === 0) return null;
    const valid = list.every(
      (nb: unknown) =>
        typeof nb === 'object' &&
        nb !== null &&
        typeof (nb as Notebook).id === 'string' &&
        typeof (nb as Notebook).title === 'string' &&
        Array.isArray((nb as Notebook).pages)
    );
    return valid ? (list as Notebook[]).map(normalizeNotebook) : null;
  } catch {
    return null;
  }
}

export function buildNoteExportHtml(page: NotePage): string {
  const esc = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const titlePart = page.title?.trim()
    ? `<h1>${esc(page.title.trim())}</h1>`
    : '';
  const rawBody =
    page.bodyHtml && page.bodyHtml.trim()
      ? page.bodyHtml
      : page.body?.trim()
        ? `<p>${esc(page.body).replace(/\n/g, '<br>')}</p>`
        : '<p><br></p>';

  let checklistHtml = '';
  if ((page.showChecklist ?? page.checklist.length > 0) && page.checklist.length > 0) {
    const items = page.checklist
      .map(
        (it) =>
          `<li>${it.checked ? '☑' : '☐'} ${esc(it.text)}</li>`
      )
      .join('');
    checklistHtml = `<h3>${esc(page.checklistTitle || 'À noter')}</h3><ul>${items}</ul>`;
  }

  let stickiesHtml = '';
  if (page.stickies && page.stickies.length > 0) {
    stickiesHtml = page.stickies
      .map((st) => {
        const stTitle = st.title?.trim() ? `<strong>${esc(st.title.trim())}</strong><br>` : '';
        const stBody = st.body?.trim() ? esc(st.body.trim()).replace(/\n/g, '<br>') : '';
        return stTitle || stBody ? `<blockquote>${stTitle}${stBody}</blockquote>` : '';
      })
      .filter(Boolean)
      .join('');
  }

  return `${titlePart}${rawBody}${checklistHtml}${stickiesHtml}`;
}

export function htmlToPlainText(html: string): string {
  if (typeof document === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').trim();
  }
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.innerText || div.textContent || '').trim();
}

function makeFileSlug(title: string): string {
  return (
    (title || 'document-carnetier')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'document-carnetier'
  );
}

export function exportPageAsDoc(title: string, bodyHtml: string): void {
  const safeTitle = (title || 'Carnetier-document').trim();
  const slug = makeFileSlug(safeTitle);

  const wordHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${safeTitle.replace(/</g, '&lt;')}</title>
<style>
  @page {
    size: A4;
    margin: 2cm;
  }
  body {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 12pt;
    line-height: 1.55;
    color: #241916;
  }
  h1 { font-size: 20pt; margin: 0 0 12pt 0; color: #241916; }
  h2 { font-size: 15pt; margin: 14pt 0 6pt 0; color: #241916; }
  h3 { font-size: 13pt; margin: 12pt 0 4pt 0; color: #57423D; }
  p { margin: 0 0 8pt 0; }
  ul, ol { margin: 6pt 0 10pt 18pt; }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;

  const blob = new Blob(['\ufeff', wordHtml], {
    type: 'application/msword;charset=utf-8',
  });
  triggerDownload(blob, `${slug}-${getFileDateStamp()}.doc`);
}

function pdfSafeText(str: string): string {
  return str
    .replace(/\u00a0/g, ' ')
    .replace(/œ/g, 'oe')
    .replace(/Œ/g, 'OE')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/☑/g, '[x]')
    .replace(/☐/g, '[ ]')
    .replace(/€/g, 'EUR');
}

interface InlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

function collectInlineRuns(
  node: Node,
  inherited: { bold: boolean; italic: boolean; underline: boolean },
  out: InlineRun[]
): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const val = pdfSafeText(node.textContent || '');
    if (val) {
      out.push({ text: val, ...inherited });
    }
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    out.push({ text: '\n', ...inherited });
    return;
  }
  const styleAttr = (el.getAttribute('style') || '').toLowerCase();
  const nextStyle = {
    bold:
      inherited.bold ||
      tag === 'b' ||
      tag === 'strong' ||
      styleAttr.includes('font-weight: bold') ||
      styleAttr.includes('font-weight: 700'),
    italic:
      inherited.italic ||
      tag === 'i' ||
      tag === 'em' ||
      styleAttr.includes('font-style: italic'),
    underline:
      inherited.underline ||
      tag === 'u' ||
      styleAttr.includes('underline'),
  };
  el.childNodes.forEach((child) => collectInlineRuns(child, nextStyle, out));
}

export async function exportPageAsPdf(
  title: string,
  bodyHtml: string,
  sketchStrokes?: StrokePath[]
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const safeTitle = (title || 'Carnetier-document').trim();
  const slug = makeFileSlug(safeTitle);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

  const pageW = 210;
  const marginX = 18;
  const maxContentW = pageW - marginX * 2;
  const bottomLimit = 277;
  let y = 20;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage();
      y = 20;
    }
  };

  const renderRuns = (
    runs: InlineRun[],
    fontSize: number,
    lineHeight: number,
    indentX = 0,
    align: 'left' | 'center' | 'right' = 'left',
    prefix = ''
  ) => {
    const availW = Math.max(40, maxContentW - indentX);
    const tokens: Array<{
      word: string;
      bold: boolean;
      italic: boolean;
      underline: boolean;
      isBreak?: boolean;
    }> = [];

    if (prefix) {
      tokens.push({ word: prefix, bold: false, italic: false, underline: false });
    }

    for (const run of runs) {
      const parts = run.text.split(/(\n)/);
      for (const part of parts) {
        if (part === '\n') {
          tokens.push({
            word: '',
            bold: run.bold,
            italic: run.italic,
            underline: run.underline,
            isBreak: true,
          });
        } else if (part) {
          const words = part.split(/( +)/).filter(Boolean);
          for (const w of words) {
            tokens.push({
              word: w,
              bold: run.bold,
              italic: run.italic,
              underline: run.underline,
            });
          }
        }
      }
    }

    type LineToken = (typeof tokens)[number] & { wMm: number };
    const lines: LineToken[][] = [[]];
    let currentW = 0;

    pdf.setFontSize(fontSize);
    for (const tok of tokens) {
      if (tok.isBreak) {
        lines.push([]);
        currentW = 0;
        continue;
      }
      const fontStyle =
        tok.bold && tok.italic
          ? 'bolditalic'
          : tok.bold
            ? 'bold'
            : tok.italic
              ? 'italic'
              : 'normal';
      pdf.setFont('helvetica', fontStyle);
      const wMm = pdf.getTextWidth(tok.word);

      if (currentW > 0 && currentW + wMm > availW && tok.word.trim() !== '') {
        lines.push([]);
        currentW = 0;
      }
      if (currentW === 0 && tok.word.trim() === '' && lines[lines.length - 1].length === 0) {
        continue;
      }
      lines[lines.length - 1].push({ ...tok, wMm });
      currentW += wMm;
    }

    for (const line of lines) {
      ensureSpace(lineHeight);
      if (line.length === 0) {
        y += lineHeight * 0.6;
        continue;
      }
      const totalLineW = line.reduce((sum, t) => sum + t.wMm, 0);
      let cursorX = marginX + indentX;
      if (align === 'center') {
        cursorX = marginX + indentX + Math.max(0, (availW - totalLineW) / 2);
      } else if (align === 'right') {
        cursorX = marginX + indentX + Math.max(0, availW - totalLineW);
      }

      for (const tok of line) {
        const fontStyle =
          tok.bold && tok.italic
            ? 'bolditalic'
            : tok.bold
              ? 'bold'
              : tok.italic
                ? 'italic'
                : 'normal';
        pdf.setFont('helvetica', fontStyle);
        pdf.setTextColor(36, 25, 22);
        pdf.text(tok.word, cursorX, y);
        if (tok.underline && tok.word.trim()) {
          pdf.setLineWidth(0.25);
          pdf.line(cursorX, y + 0.7, cursorX + tok.wMm, y + 0.7);
        }
        cursorX += tok.wMm;
      }
      y += lineHeight;
    }
  };

  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(bodyHtml || '<p></p>', 'text/html');

  const processBlock = (node: Node, listPrefix = '', indent = 0) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').trim();
      if (txt) {
        renderRuns(
          [{ text: pdfSafeText(txt), bold: false, italic: false, underline: false }],
          11.5,
          5.2,
          indent,
          'left',
          listPrefix
        );
        y += 2;
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'ul' || tag === 'ol') {
      let itemIndex = 1;
      el.childNodes.forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName.toLowerCase() === 'li') {
          const bullet = tag === 'ol' ? `${itemIndex}. ` : '• ';
          itemIndex += 1;
          const runs: InlineRun[] = [];
          collectInlineRuns(child, { bold: false, italic: false, underline: false }, runs);
          renderRuns(runs, 11.5, 5.2, indent + 5, 'left', bullet);
          y += 1.2;
        }
      });
      y += 2;
      return;
    }

    const alignAttr = (el.style?.textAlign || '').toLowerCase();
    const align: 'left' | 'center' | 'right' =
      alignAttr === 'center' ? 'center' : alignAttr === 'right' ? 'right' : 'left';

    if (tag === 'h1') {
      const runs: InlineRun[] = [];
      collectInlineRuns(el, { bold: true, italic: false, underline: false }, runs);
      renderRuns(runs, 18, 7.5, indent, align);
      y += 3.5;
      return;
    }

    if (tag === 'h2') {
      y += 1.5;
      const runs: InlineRun[] = [];
      collectInlineRuns(el, { bold: true, italic: false, underline: false }, runs);
      renderRuns(runs, 14, 6.2, indent, align);
      y += 2.5;
      return;
    }

    if (tag === 'h3') {
      y += 1.5;
      const runs: InlineRun[] = [];
      collectInlineRuns(el, { bold: true, italic: false, underline: false }, runs);
      renderRuns(runs, 12, 5.5, indent, align);
      y += 1.8;
      return;
    }

    if (tag === 'blockquote') {
      const startY = y - 2;
      const runs: InlineRun[] = [];
      collectInlineRuns(el, { bold: false, italic: true, underline: false }, runs);
      renderRuns(runs, 11, 5.2, indent + 6, align);
      pdf.setDrawColor(200, 170, 160);
      pdf.setLineWidth(0.7);
      pdf.line(marginX + indent + 2, startY, marginX + indent + 2, y - 2);
      y += 2.5;
      return;
    }

    // Check if container holds child block elements
    const hasChildBlocks = Array.from(el.children).some((c) =>
      ['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol', 'blockquote'].includes(c.tagName.toLowerCase())
    );
    if (hasChildBlocks) {
      el.childNodes.forEach((child) => processBlock(child, listPrefix, indent));
      return;
    }

    const runs: InlineRun[] = [];
    collectInlineRuns(el, { bold: false, italic: false, underline: false }, runs);
    if (runs.length === 0) {
      y += 4;
      return;
    }
    renderRuns(runs, 11.5, 5.3, indent, align, listPrefix);
    y += 2;
  };

  parsedDoc.body.childNodes.forEach((node) => processBlock(node));

  if (sketchStrokes && sketchStrokes.length > 0) {
    ensureSpace(50);
    y += 4;
    pdf.setDrawColor(210, 195, 190);
    pdf.setLineWidth(0.3);
    const boxW = 66;
    const boxH = 44;
    pdf.rect(marginX, y, boxW, boxH);
    const scaleX = boxW / 180;
    const scaleY = boxH / 120;
    for (const stroke of sketchStrokes) {
      if (!stroke.points || stroke.points.length < 2) continue;
      pdf.setDrawColor(stroke.color || '#241916');
      pdf.setLineWidth(Math.max(0.3, (stroke.width || 2) * 0.2));
      for (let i = 1; i < stroke.points.length; i++) {
        const p0 = stroke.points[i - 1];
        const p1 = stroke.points[i];
        pdf.line(
          marginX + p0.x * scaleX,
          y + p0.y * scaleY,
          marginX + p1.x * scaleX,
          y + p1.y * scaleY
        );
      }
    }
  }

  pdf.save(`${slug}-${getFileDateStamp()}.pdf`);
}

function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeImportedHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  doc
    .querySelectorAll('script, style, meta, link, title, xml, head')
    .forEach((el) => el.remove());

  const bodyHtml = doc.body?.innerHTML?.trim() || '';
  return bodyHtml || `<p>${escapeHtmlBasic(doc.body?.textContent || '')}</p>`;
}

function plainTextToHtml(rawText: string): string {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const htmlChunks: string[] = [];
  let inList = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (inList) {
        htmlChunks.push('</ul>');
        inList = false;
      }
      htmlChunks.push('<p><br></p>');
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      if (!inList) {
        htmlChunks.push('<ul>');
        inList = true;
      }
      htmlChunks.push(`<li>${escapeHtmlBasic(trimmed.replace(/^[-*•]\s+/, ''))}</li>`);
      continue;
    }

    if (inList) {
      htmlChunks.push('</ul>');
      inList = false;
    }

    if (trimmed.startsWith('### ')) {
      htmlChunks.push(`<h3>${escapeHtmlBasic(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      htmlChunks.push(`<h2>${escapeHtmlBasic(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('# ')) {
      htmlChunks.push(`<h1>${escapeHtmlBasic(trimmed.slice(2))}</h1>`);
    } else {
      const formatted = escapeHtmlBasic(trimmed).replace(
        /\*\*(.+?)\*\*/g,
        '<strong>$1</strong>'
      );
      htmlChunks.push(`<p>${formatted}</p>`);
    }
  }

  if (inList) {
    htmlChunks.push('</ul>');
  }

  return htmlChunks.join('');
}

function rtfToPlainText(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\line/g, '\n')
    .replace(/\\tab/g, '  ')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/\{\\\*[^}]*\}/g, '')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .trim();
}

export async function importExternalDocument(
  file: File
): Promise<{ title: string; html: string; plain: string }> {
  const baseName = file.name.replace(/\.[^.]+$/, '').trim() || 'Document importé';
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  if (ext === 'docx') {
    const mammothModule = await import('mammoth');
    const mammoth = mammothModule.default ?? mammothModule;
    const buffer = await file.arrayBuffer();
    const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
    const html = sanitizeImportedHtml(result.value || '');
    return { title: baseName, html, plain: htmlToPlainText(html) };
  }

  const text = await file.text();

  if (ext === 'html' || ext === 'htm' || (ext === 'doc' && /<html|<body|<p/i.test(text))) {
    const html = sanitizeImportedHtml(text);
    return { title: baseName, html, plain: htmlToPlainText(html) };
  }

  if (ext === 'rtf' || text.startsWith('{\\rtf')) {
    const plain = rtfToPlainText(text);
    const html = plainTextToHtml(plain);
    return { title: baseName, html, plain };
  }

  const html = plainTextToHtml(text);
  return { title: baseName, html, plain: text };
}

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 1200,
  quality = 0.8
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Lecture impossible'));
    reader.readAsDataURL(file);
  });

  return await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function getFileDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
