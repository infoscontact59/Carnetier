import {
  Notebook,
  NotebookDetectedTheme,
  NotebookPersonalityId,
} from '../types';

export interface NotebookPersonalityMeta {
  id: NotebookPersonalityId;
  label: string;
  shortDesc: string;
  icon: string;
  accentHex: string;
  placeholderInstruction: string;
}

export const NOTEBOOK_PERSONALITIES: NotebookPersonalityMeta[] = [
  {
    id: 'classic',
    label: 'Carnet Classique',
    shortDesc: 'Synthèse claire, thèmes clés et mise en ordre.',
    icon: 'menu_book',
    accentHex: '#8A726B',
    placeholderInstruction:
      'Ex : Mets en avant les idées importantes et garde un ton concis.',
  },
  {
    id: 'cooking',
    label: 'Cuisine & Recettes',
    shortDesc: 'Ingrédients, listes de courses et temps de préparation.',
    icon: 'restaurant_menu',
    accentHex: '#98391D',
    placeholderInstruction:
      'Ex : Cuisine végétarienne pour 4 personnes, privilégie les produits de saison.',
  },
  {
    id: 'journal',
    label: 'Journal Intime',
    shortDesc: 'Humeur générale, moments forts et pistes d’introspection.',
    icon: 'self_improvement',
    accentHex: '#6B3A4E',
    placeholderInstruction:
      'Ex : Analyse avec bienveillance mon niveau d’énergie et mes petits bonheurs.',
  },
  {
    id: 'project',
    label: 'Projet / Travail',
    shortDesc: 'Tâches à faire, priorités, décisions et jalons.',
    icon: 'task_alt',
    accentHex: '#00616B',
    placeholderInstruction:
      'Ex : Regroupe les actions par priorité et signale ce qui bloque.',
  },
  {
    id: 'writing',
    label: 'Écriture & Roman',
    shortDesc: 'Personnages, lieux, cohérence et pistes narratives.',
    icon: 'auto_stories',
    accentHex: '#2F5D50',
    placeholderInstruction:
      'Ex : Vérifie la cohérence des scènes et propose des rebondissements.',
  },
  {
    id: 'custom',
    label: 'Sur mesure',
    shortDesc: 'Suit votre propre consigne d’assistant dédiée.',
    icon: 'tune',
    accentHex: '#B87A24',
    placeholderInstruction:
      'Décrivez précisément le rôle attendu (ex : Coach sportif hebdomadaire, Carnet de révision d’anglais...).',
  },
];

export function getPersonalityMeta(
  id?: NotebookPersonalityId
): NotebookPersonalityMeta {
  return (
    NOTEBOOK_PERSONALITIES.find((p) => p.id === id) || NOTEBOOK_PERSONALITIES[0]
  );
}

export type AssistantActionKind = 'checklist' | 'new_page' | 'note_block';

export interface NotebookAssistantAction {
  id: string;
  kind: AssistantActionKind;
  title: string;
  description: string;
  items: string[];
  content: string;
}

export interface NotebookAssistantAnalysis {
  memorySummary: string;
  moodOrTone: string;
  detectedThemes: NotebookDetectedTheme[];
  contextualActions: NotebookAssistantAction[];
}

export function inferDefaultPersonality(nb: {
  id?: string;
  title?: string;
  category?: string;
}): NotebookPersonalityId {
  const haystack = `${nb.id || ''} ${nb.title || ''} ${nb.category || ''}`.toLowerCase();
  if (
    haystack.includes('recette') ||
    haystack.includes('cuisine') ||
    haystack.includes('repas')
  ) {
    return 'cooking';
  }
  if (
    haystack.includes('journal') ||
    haystack.includes('intime') ||
    haystack.includes('humeur')
  ) {
    return 'journal';
  }
  if (
    haystack.includes('projet') ||
    haystack.includes('travail') ||
    haystack.includes('atelier') ||
    haystack.includes('week-end')
  ) {
    return 'project';
  }
  if (
    haystack.includes('roman') ||
    haystack.includes('écriture') ||
    haystack.includes('histoire') ||
    haystack.includes('lecture')
  ) {
    return 'writing';
  }
  return 'classic';
}

export function serializeNotebookForAssistant(notebook: Notebook) {
  return {
    id: notebook.id,
    title: notebook.title,
    category: notebook.category || '',
    personalityId: notebook.personalityId || 'classic',
    customInstruction: notebook.customInstruction || '',
    pages: notebook.pages.slice(0, 40).map((page) => ({
      pageNumber: page.pageNumber,
      title: page.title || `Page ${page.pageNumber}`,
      timestampLabel: page.timestampLabel || '',
      tags: page.tags || [],
      body: page.body || '',
      checklistTitle: page.checklistTitle || '',
      checklist: (page.checklist || []).map((c) => ({
        text: c.text,
        checked: c.checked,
      })),
      stickies: (page.stickies || []).map((st) => ({
        title: st.title,
        body: st.body,
      })),
    })),
  };
}

export async function requestNotebookAnalysis(
  notebook: Notebook,
  userQuestion?: string
): Promise<NotebookAssistantAnalysis> {
  const response = await fetch('/api/notebook-assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      notebook: serializeNotebookForAssistant(notebook),
      userQuestion: userQuestion?.trim() || '',
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    analysis?: NotebookAssistantAnalysis;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || `Impossible d'analyser ce carnet (${response.status}).`
    );
  }

  if (!data.analysis) {
    throw new Error("Réponse vide reçue de l'assistant du carnet.");
  }

  return data.analysis;
}
