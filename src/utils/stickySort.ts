import { LooseStickyNote, Notebook, StickyColor, StrokePath } from '../types';

export const LOOSE_STICKIES_STORAGE_KEY = 'carnetier_loose_stickies_v1';

export interface StickySortClassification {
  stickyId: string;
  targetNotebookId: string;
  suggestedTitle: string;
  cleanedText: string;
}

export interface SortedStickyAppendEntry {
  sticky: LooseStickyNote;
  targetNotebookId: string;
  suggestedTitle: string;
  cleanedText: string;
}

const STICKY_BG_HEX: Record<StickyColor, string> = {
  butter: '#FDEEA8',
  mint: '#D8EFE4',
  blush: '#FADCD4',
};

export function loadLooseStickies(): LooseStickyNote[] {
  try {
    const raw = localStorage.getItem(LOOSE_STICKIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LooseStickyNote =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as LooseStickyNote).id === 'string'
    );
  } catch {
    return [];
  }
}

export function saveLooseStickies(stickies: LooseStickyNote[]): void {
  try {
    localStorage.setItem(LOOSE_STICKIES_STORAGE_KEY, JSON.stringify(stickies));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function hasStickyContent(sticky: LooseStickyNote): boolean {
  return Boolean(
    sticky.title.trim() || sticky.body.trim() || sticky.strokes.length > 0
  );
}

export function renderStickyStrokesToDataUrl(
  strokes: StrokePath[],
  color: StickyColor
): string | undefined {
  if (strokes.length === 0 || typeof document === 'undefined') return undefined;
  const width = 480;
  const height = 294;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  ctx.fillStyle = STICKY_BG_HEX[color] || '#FFF8F6';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.scale(width / 360, height / 220);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    if (!stroke.d) continue;
    try {
      const path = new Path2D(stroke.d);
      ctx.strokeStyle = stroke.color || '#241916';
      ctx.lineWidth = stroke.width || 2.8;
      ctx.globalAlpha = stroke.opacity ?? 1;
      ctx.stroke(path);
    } catch {
      // Skip malformed stroke path
    }
  }
  ctx.restore();

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

export function buildNotebookCatalog(notebooks: Notebook[]) {
  return notebooks.slice(0, 40).map((nb) => {
    const pageSnippets = nb.pages
      .slice(-3)
      .map((p) => {
        const title = p.title?.trim();
        const snippet = p.body?.trim().slice(0, 70);
        return title ? (snippet ? `${title} (${snippet})` : title) : snippet;
      })
      .filter(Boolean);

    const tags = Array.from(
      new Set(nb.pages.flatMap((p) => p.tags || []).filter(Boolean))
    ).slice(0, 6);

    const descriptionParts = [
      nb.boardTitle ? `Planche: ${nb.boardTitle}` : '',
      tags.length > 0 ? `Mots-clés: ${tags.join(', ')}` : '',
      pageSnippets.length > 0 ? `Contenu récent: ${pageSnippets.join(' ; ')}` : '',
    ].filter(Boolean);

    return {
      id: nb.id,
      title: nb.title,
      category: nb.category || '',
      description: descriptionParts.join(' · ').slice(0, 320),
    };
  });
}

export async function requestStickyAutoSort(
  stickies: LooseStickyNote[],
  notebooks: Notebook[]
): Promise<StickySortClassification[]> {
  const readyStickies = stickies.filter(hasStickyContent);
  if (readyStickies.length === 0) {
    throw new Error('Ajoutez du texte ou un tracé au stylet sur au moins un Post-it.');
  }
  if (notebooks.length === 0) {
    throw new Error("Créez d'abord au moins un carnet sur l'étagère.");
  }

  const payloadStickies = readyStickies.map((st) => {
    const combinedText = [st.title.trim(), st.body.trim()]
      .filter(Boolean)
      .join(' — ');
    const imageBase64 =
      st.strokes.length > 0
        ? renderStickyStrokesToDataUrl(st.strokes, st.color)
        : undefined;
    return {
      id: st.id,
      text: combinedText,
      imageBase64,
    };
  });

  const response = await fetch('/api/sort-stickies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      notebooks: buildNotebookCatalog(notebooks),
      stickies: payloadStickies,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    results?: StickySortClassification[];
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || `Erreur lors du classement (${response.status}).`
    );
  }

  if (!Array.isArray(data.results) || data.results.length === 0) {
    throw new Error('Aucun résultat exploitable retourné par Gemini.');
  }

  return data.results;
}
