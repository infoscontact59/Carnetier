import { CarnetierState, DEFAULT_CATEGORIES, Notebook, NotePage } from '../types';
import { INITIAL_NOTEBOOKS } from '../data/initialNotebooks';

const STORAGE_KEY = 'carnetier_local_library_v1';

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
      if (parsed && Array.isArray(parsed.notebooks) && parsed.notebooks.length > 0) {
        const notebookCats = Array.from(
          new Set(parsed.notebooks.map((n) => n.category).filter(Boolean))
        );
        const categories =
          Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? Array.from(new Set([...parsed.categories, ...notebookCats]))
            : Array.from(new Set([...DEFAULT_CATEGORIES, ...notebookCats]));
        return {
          ...parsed,
          categories,
        };
      }
    }
  } catch {
    // Fallback to initial seed data if localStorage is unavailable or malformed
  }
  return {
    notebooks: INITIAL_NOTEBOOKS,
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
        return [
          `## Page ${page.pageNumber} : ${page.title}`,
          `_${page.timestampLabel}_ ${tags}`,
          '',
          page.body,
          checklist ? `\n### ${page.checklistTitle || 'Liste'}\n${checklist}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n\n---\n\n');

    const boardMd = nb.boardCards
      .map((card) => {
        const lines: string[] = [`- **${card.title}**`];
        if (card.body) lines.push(`  ${card.body}`);
        if (card.bullets) lines.push(...card.bullets.map((b) => `  - ${b}`));
        if (card.checklist) {
          lines.push(
            ...card.checklist.map((c) => `  - [${c.checked ? 'x' : ' '}] ${c.text}`)
          );
        }
        return lines.join('\n');
      })
      .join('\n');

    return [
      `# ${nb.title} (${nb.category})`,
      '',
      pagesMd,
      boardMd ? `\n### ${nb.boardTitle}\n${boardMd}` : '',
    ].join('\n');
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
    return valid ? (list as Notebook[]) : null;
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

  return `${titlePart}${rawBody}${checklistHtml}`;
}

export function htmlToPlainText(html: string): string {
  if (typeof document === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').trim();
  }
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.innerText || div.textContent || '').trim();
}

export function exportPageAsDoc(title: string, bodyHtml: string): void {
  const safeTitle = (title || 'Carnetier-document').trim();
  const slug =
    safeTitle
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'document-carnetier';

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
