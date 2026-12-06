import {
  Notebook,
  NotebookDetectedTheme,
  NotebookPersonalityId,
  WebSourceLink,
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
    id: 'admin',
    label: 'Administratif & Courriers',
    shortDesc: 'Courriers officiels, démarches, conditions et échéances.',
    icon: 'description',
    accentHex: '#374B63',
    placeholderInstruction:
      'Ex : Rédige avec un ton formel, relève les numéros de dossier et délais légaux.',
  },
  {
    id: 'project',
    label: 'Projets & Travail',
    shortDesc: 'Tâches à faire, priorités, décisions et jalons.',
    icon: 'task_alt',
    accentHex: '#00616B',
    placeholderInstruction:
      'Ex : Regroupe les actions par priorité et signale ce qui bloque.',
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
  sources?: WebSourceLink[];
}

export interface NotebookAssistantAnalysis {
  memorySummary: string;
  moodOrTone: string;
  detectedThemes: NotebookDetectedTheme[];
  contextualActions: NotebookAssistantAction[];
  sources?: WebSourceLink[];
}

export interface QuickActionShortcut {
  id: string;
  label: string;
  icon: string;
  instruction: string;
  preferDocumentMode?: boolean;
}

export interface NotebookQuickActionResponse {
  title: string;
  answer: string;
  sources?: WebSourceLink[];
}

const QUICK_ACTIONS_BY_ROLE: Record<
  NotebookPersonalityId,
  QuickActionShortcut[]
> = {
  cooking: [
    {
      id: 'cook-shopping-list',
      label: 'Générer la liste de courses',
      icon: 'shopping_cart',
      instruction:
        'Analyse toutes les recettes et notes de ce carnet et génère une liste de courses consolidée, organisée par rayon (fruits et légumes, frais, épicerie...), avec les quantités totales.',
    },
    {
      id: 'cook-scale-quantities',
      label: 'Adapter les quantités',
      icon: 'balance',
      instruction:
        'Repère les recettes ou préparations du carnet et adapte proprement leurs quantités (par exemple pour 2, 4 et 6 personnes dans un tableau ou une liste très claire).',
    },
    {
      id: 'cook-recipe-idea',
      label: 'Idée recette avec mes ingrédients',
      icon: 'skillet',
      instruction:
        'À partir des ingrédients, envies ou restes mentionnés dans ce carnet, propose une recette complète, savoureuse et facile à réaliser étape par étape.',
    },
  ],
  admin: [
    {
      id: 'admin-official-letter',
      label: 'Rédiger un courrier officiel',
      icon: 'mail',
      instruction:
        'Rédige un courrier officiel complet, structuré et prêt à être envoyé en français (Expéditeur, Destinataire, Lieu et date, Objet, référence de dossier si présente, corps formel et formule de politesse) à partir des éléments du carnet.',
      preferDocumentMode: true,
    },
    {
      id: 'admin-summarize-terms',
      label: 'Résumer les conditions',
      icon: 'policy',
      instruction:
        'Résume de façon claire et structurée les conditions principales, engagements, montants, garanties, clauses importantes et points de vigilance issus des pages et documents importés.',
    },
    {
      id: 'admin-list-deadlines',
      label: 'Lister les échéances',
      icon: 'event_upcoming',
      instruction:
        'Extrais et classe chronologiquement toutes les dates limites, échéances, délais de préavis, renouvellements et démarches à effectuer avec un rappel concret pour chaque date.',
    },
  ],
  project: [
    {
      id: 'project-extract-todos',
      label: 'Extraire les tâches (To-Do)',
      icon: 'checklist',
      instruction:
        'Extrais toutes les tâches à réaliser (explicites ou implicites) présentes dans ce carnet, organise-les par ordre de priorité (Urgent / À planifier / En attente) sous forme de liste actionnable.',
    },
    {
      id: 'project-summary-email',
      label: 'Rédiger un mail de synthèse',
      icon: 'forward_to_inbox',
      instruction:
        'Rédige un e-mail professionnel de synthèse prêt à envoyer (Objet clair, contexte, avancement, décisions prises et prochaines étapes) résumant le contenu de ce carnet.',
      preferDocumentMode: true,
    },
    {
      id: 'project-challenge',
      label: 'Challenger mon projet',
      icon: 'psychology_alt',
      instruction:
        'Adopte un regard constructif et exigeant sur ce projet : identifie les angles morts, risques possibles, questions clés à trancher et propose 3 améliorations concrètes à fort impact.',
    },
  ],
  journal: [
    {
      id: 'journal-mood-review',
      label: 'Bilan de mon humeur',
      icon: 'mood',
      instruction:
        'Fais un bilan bienveillant et nuancé de l’humeur, du niveau d’énergie et des émotions qui ressortent au fil des pages de ce journal, sans jugement.',
    },
    {
      id: 'journal-highlights',
      label: 'Mes moments forts',
      icon: 'star',
      instruction:
        'Mets en lumière les moments marquants, belles réussites, déclics ou petits bonheurs présents dans ce journal, classés de manière agréable à relire.',
    },
    {
      id: 'journal-ask-question',
      label: 'Me poser une question',
      icon: 'help',
      instruction:
        'En t’appuyant sur ce que je viens de vivre et d’écrire, formule 1 question d’introspection profonde et bienveillante (accompagnée de 2 pistes de réflexion douces) pour m’aider à prolonger mon écriture.',
    },
  ],
  classic: [
    {
      id: 'classic-summarize',
      label: 'Résumer ce carnet',
      icon: 'summarize',
      instruction:
        'Rédige un résumé structuré, clair et fidèle de l’ensemble de ce carnet en mettant en valeur les idées essentielles et les points clés par thème.',
    },
    {
      id: 'classic-proofread',
      label: 'Corriger et reformuler',
      icon: 'spellcheck',
      instruction:
        'Corrige l’orthographe, la grammaire et améliore la fluidité des notes de ce carnet pour proposer une version propre, claire et agréable à lire sans en dénaturer le sens.',
      preferDocumentMode: true,
    },
    {
      id: 'classic-action-plan',
      label: "Transformer en plan d'action",
      icon: 'route',
      instruction:
        'Transforme les notes et idées de ce carnet en un plan d’action concret par étapes numérotées, avec des actions claires et immédiatement réalisables.',
    },
  ],
  writing: [
    {
      id: 'writing-characters',
      label: 'Fiche des personnages',
      icon: 'groups',
      instruction:
        'Recense les personnages, lieux ou thèmes présents dans ce carnet et dresse une fiche synthétique de chacun (rôle, traits, liens, enjeux).',
    },
    {
      id: 'writing-polish',
      label: 'Corriger et enrichir le style',
      icon: 'edit_note',
      instruction:
        'Relis les passages de ce carnet, corrige les coquilles et propose une version littéraire retravaillée au style plus fluide et expressif.',
      preferDocumentMode: true,
    },
    {
      id: 'writing-next-scene',
      label: 'Proposer la suite',
      icon: 'auto_stories',
      instruction:
        'En respectant le ton et les éléments déjà posés dans ce carnet, propose 2 pistes de suite ou un début de nouvelle scène captivante.',
    },
  ],
  custom: [
    {
      id: 'custom-apply-role',
      label: 'Appliquer ma consigne',
      icon: 'tune',
      instruction:
        'Applique en priorité mon instruction personnalisée sur tout le contenu de ce carnet et fournis une réponse complète et directement exploitable.',
    },
    {
      id: 'custom-summarize',
      label: 'Résumer ce carnet',
      icon: 'summarize',
      instruction:
        'Rédige une synthèse claire de tout ce qui figure dans ce carnet en tenant compte de ma consigne personnalisée.',
    },
    {
      id: 'custom-action-plan',
      label: "Transformer en plan d'action",
      icon: 'route',
      instruction:
        'Propose un plan d’action concret et structuré à partir des notes de ce carnet selon mon objectif.',
    },
  ],
};

function inferRoleFromNotebookContent(notebook: Notebook): NotebookPersonalityId {
  const sampleParts = [
    notebook.title || '',
    notebook.category || '',
    ...(notebook.importedDocuments || []).map((d) => `${d.name} ${d.extractedText.slice(0, 400)}`),
    ...notebook.pages.slice(0, 8).map((p) => `${p.title} ${p.body.slice(0, 400)}`),
  ];
  const text = sampleParts.join(' ').toLowerCase();

  if (
    /\b(recette|ingr[eé]dient|cuisson|four|grammes?|farine|cuisine|repas|dessert|d[iî]ner)\b/.test(
      text
    )
  ) {
    return 'cooking';
  }
  if (
    /\b(facture|contrat|courrier|attestation|r[eé]siliation|pr[eé]avis|imp[oô]t|assurance|banque|administration|conditions g[eé]n[eé]rales|dossier|recommand[eé])\b/.test(
      text
    )
  ) {
    return 'admin';
  }
  if (
    /\b(projet|t[aâ]che|to-do|r[eé]union|livrable|client|budget|planning|objectif|deadline|jalon)\b/.test(
      text
    )
  ) {
    return 'project';
  }
  if (
    /\b(journal|humeur|aujourd['’]hui j|ressenti|gratitude|[eé]motion|intime)\b/.test(
      text
    )
  ) {
    return 'journal';
  }
  return 'classic';
}

export function getQuickActionsForNotebook(
  notebook: Notebook
): QuickActionShortcut[] {
  const explicitRole = notebook.personalityId || 'classic';
  if (explicitRole === 'classic') {
    const inferred = inferRoleFromNotebookContent(notebook);
    return QUICK_ACTIONS_BY_ROLE[inferred];
  }
  return QUICK_ACTIONS_BY_ROLE[explicitRole] || QUICK_ACTIONS_BY_ROLE.classic;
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
    haystack.includes('admin') ||
    haystack.includes('courrier') ||
    haystack.includes('facture') ||
    haystack.includes('contrat') ||
    haystack.includes('impôt') ||
    haystack.includes('banque') ||
    haystack.includes('démarche')
  ) {
    return 'admin';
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
  const MAX_RECENT_PAGES = 12;
  const totalPages = notebook.pages.length;
  const splitIdx = Math.max(0, totalPages - MAX_RECENT_PAGES);

  return {
    id: notebook.id,
    title: notebook.title,
    category: notebook.category || '',
    personalityId: notebook.personalityId || 'classic',
    customInstruction: (notebook.customInstruction || '').slice(0, 800),
    memorySummary: (notebook.assistantMemorySummary || '').slice(0, 500),
    importedDocuments: (notebook.importedDocuments || [])
      .slice(-5)
      .map((d) => ({
        name: d.name,
        extractedText: d.extractedText.slice(0, 1500),
      })),
    pages: notebook.pages.map((page, index) => {
      const isRecent = index >= splitIdx;
      if (!isRecent) {
        return {
          pageNumber: page.pageNumber,
          title: (page.title || `Page ${page.pageNumber}`).slice(0, 100),
          timestampLabel: '',
          tags: [],
          body: '',
          checklistTitle: '',
          checklist: [],
          stickies: [],
        };
      }
      return {
        pageNumber: page.pageNumber,
        title: (page.title || `Page ${page.pageNumber}`).slice(0, 120),
        timestampLabel: (page.timestampLabel || '').slice(0, 60),
        tags: (page.tags || []).slice(0, 6),
        body: (page.body || '').trim().slice(0, 1200),
        checklistTitle: (page.checklistTitle || '').slice(0, 80),
        checklist: (page.checklist || []).slice(0, 15).map((c) => ({
          text: c.text.slice(0, 140),
          checked: c.checked,
        })),
        stickies: (page.stickies || []).slice(0, 8).map((st) => ({
          title: st.title.slice(0, 80),
          body: st.body.slice(0, 180),
        })),
      };
    }),
  };
}

async function postJsonWithTimeout(
  url: string,
  body: unknown,
  timeoutMs = 45_000
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'La recherche a pris plus de 45 secondes. Veuillez réessayer.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function requestNotebookAnalysis(
  notebook: Notebook,
  userQuestion?: string
): Promise<NotebookAssistantAnalysis> {
  const response = await postJsonWithTimeout('/api/notebook-assistant', {
    notebook: serializeNotebookForAssistant(notebook),
    userQuestion: userQuestion?.trim() || '',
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

export async function requestNotebookQuickAction(
  notebook: Notebook,
  shortcut: QuickActionShortcut
): Promise<NotebookQuickActionResponse> {
  const response = await postJsonWithTimeout('/api/notebook-quick-action', {
    notebook: serializeNotebookForAssistant(notebook),
    actionLabel: shortcut.label,
    instruction: shortcut.instruction,
  });

  const data = (await response.json().catch(() => ({}))) as {
    title?: string;
    answer?: string;
    sources?: WebSourceLink[];
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || `Impossible d'exécuter ce raccourci (${response.status}).`
    );
  }

  if (!data.answer || !data.answer.trim()) {
    throw new Error("Réponse vide reçue de l'assistant du carnet.");
  }

  const validSources = Array.isArray(data.sources)
    ? data.sources
        .filter(
          (s): s is WebSourceLink =>
            Boolean(s) &&
            typeof s === 'object' &&
            typeof s.uri === 'string' &&
            (s.uri.startsWith('https://') || s.uri.startsWith('http://'))
        )
        .slice(0, 4)
    : [];

  return {
    title: data.title?.trim() || shortcut.label,
    answer: data.answer.trim(),
    sources: validSources,
  };
}
