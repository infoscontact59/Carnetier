import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GenerateContentResponse,
  GoogleGenAI,
  ThinkingLevel,
  Type,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface NotebookSummaryInput {
  id: string;
  title: string;
  category: string;
  description: string;
}

interface StickyInput {
  id: string;
  text: string;
  imageBase64?: string;
}

interface StickyClassificationOutput {
  stickyId: string;
  targetNotebookId: string;
  suggestedTitle: string;
  cleanedText: string;
}

const VALID_IMAGE_DATA_URL_RE =
  /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

function createGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseNotebooksInput(raw: unknown): NotebookSummaryInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 100)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
      const title =
        typeof obj.title === 'string' ? obj.title.trim().slice(0, 160) : '';
      const category =
        typeof obj.category === 'string'
          ? obj.category.trim().slice(0, 100)
          : '';
      const description =
        typeof obj.description === 'string'
          ? obj.description.trim().slice(0, 600)
          : '';
      if (!id || !title) return null;
      return { id, title, category, description };
    })
    .filter((n): n is NotebookSummaryInput => n !== null);
}

function parseStickiesInput(raw: unknown): StickyInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 30)
    .map((item): StickyInput | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
      const text =
        typeof obj.text === 'string' ? obj.text.trim().slice(0, 4000) : '';
      const imageBase64 =
        typeof obj.imageBase64 === 'string' &&
        obj.imageBase64.length <= 2_500_000 &&
        VALID_IMAGE_DATA_URL_RE.test(obj.imageBase64)
          ? obj.imageBase64
          : undefined;
      if (!id || (!text && !imageBase64)) return null;
      return { id, text, imageBase64 };
    })
    .filter((s): s is StickyInput => s !== null);
}

async function generateWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 0;
      const retriable = status === 500 || status === 502 || status === 503;
      if (!retriable || attempt === 2) break;
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

interface WebSourceOutput {
  title: string;
  uri: string;
}

function extractGroundingSources(
  response: GenerateContentResponse
): WebSourceOutput[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks) || chunks.length === 0) return [];

  const seen = new Set<string>();
  const sources: WebSourceOutput[] = [];

  for (const chunk of chunks) {
    const uri =
      typeof chunk?.web?.uri === 'string' ? chunk.web.uri.trim() : '';
    if (!uri || (!uri.startsWith('https://') && !uri.startsWith('http://'))) {
      continue;
    }
    if (seen.has(uri)) continue;
    seen.add(uri);

    let title =
      typeof chunk?.web?.title === 'string' ? chunk.web.title.trim() : '';
    if (!title) {
      try {
        title = new URL(uri).hostname.replace(/^www\./, '');
      } catch {
        title = 'Source web';
      }
    }

    sources.push({
      title: title.slice(0, 120),
      uri,
    });
    if (sources.length >= 4) break;
  }

  return sources;
}

function parseSafeJsonObject(raw?: string): Record<string, unknown> {
  const text = (raw ?? '{}').trim();
  const unwrapped = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(unwrapped || '{}') as Record<string, unknown>;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '35mb' }));

  app.post('/api/sort-stickies', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error:
            "Clé API Gemini manquante dans les secrets du serveur (Settings > Secrets).",
        });
        return;
      }

      const notebooks = parseNotebooksInput(req.body?.notebooks);
      const stickies = parseStickiesInput(req.body?.stickies);

      if (notebooks.length === 0) {
        res.status(400).json({
          error: "Aucun carnet disponible sur l'étagère pour classer les Post-it.",
        });
        return;
      }

      if (stickies.length === 0) {
        res.status(400).json({
          error: 'Aucun Post-it avec du texte ou un tracé au stylet à classer.',
        });
        return;
      }

      const validNotebookIds = new Set(notebooks.map((n) => n.id));
      const fallbackNotebookId = notebooks[0].id;

      const notebookCatalogText = notebooks
        .map(
          (nb, idx) =>
            `${idx + 1}. ID="${nb.id}" | Titre="${nb.title}" | Étagère="${nb.category || 'Général'}" | Aperçu="${nb.description || 'Carnet personnel'}"`
        )
        .join('\n');

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          text: [
            "Voici la liste des carnets disponibles sur l'étagère :",
            notebookCatalogText,
            '',
            'Voici maintenant les Post-it en vrac à analyser et classer (chacun avec son stickyId) :',
          ].join('\n'),
        },
      ];

      for (let i = 0; i < stickies.length; i++) {
        const s = stickies[i];
        parts.push({
          text: `\n--- Post-it #${i + 1} | stickyId="${s.id}" ---\nContenu texte : ${s.text ? s.text : '(aucun texte saisi au clavier — lire attentivement le tracé manuscrit sur l’image ci-dessous)'}`,
        });
        if (s.imageBase64) {
          const match = VALID_IMAGE_DATA_URL_RE.exec(s.imageBase64);
          if (match) {
            parts.push({
              inlineData: {
                mimeType: match[1],
                data: match[2],
              },
            });
          }
        }
      }

      const ai = createGeminiClient();
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: [
              'Tu es l’assistant de classement intelligent de Carnetier.',
              'Pour CHAQUE Post-it fourni, tu dois :',
              '1. Choisir targetNotebookId parmi les ID exacts des carnets fournis.',
              '2. Proposer un suggestedTitle court, clair et naturel en français pour la nouvelle section (3 à 7 mots maximum).',
              '3. Produire cleanedText : texte rédigé proprement en français (orthographe, ponctuation et listes à puces si pertinent ; si le Post-it contient une écriture manuscrite au stylet sur image, transcris-la fidèlement et nettoie-la).',
              'Retourne STRICTEMENT un tableau JSON contenant un objet par stickyId fourni, sans rien omettre.',
            ].join('\n'),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  stickyId: {
                    type: Type.STRING,
                    description: 'Identifiant exact du Post-it analysé.',
                  },
                  targetNotebookId: {
                    type: Type.STRING,
                    description:
                      'ID exact du carnet de destination le plus pertinent parmi ceux listés.',
                  },
                  suggestedTitle: {
                    type: Type.STRING,
                    description:
                      'Titre court et pertinent suggéré pour cette nouvelle section.',
                  },
                  cleanedText: {
                    type: Type.STRING,
                    description:
                      'Texte nettoyé, structuré et lisible prêt à être ajouté à la fin du carnet.',
                  },
                },
                required: [
                  'stickyId',
                  'targetNotebookId',
                  'suggestedTitle',
                  'cleanedText',
                ],
              },
            },
          },
        })
      );

      const rawJson = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawJson) as unknown;
      if (!Array.isArray(parsed)) {
        res.status(502).json({
          error: 'Réponse JSON invalide reçue de Gemini.',
        });
        return;
      }

      const byStickyId = new Map<string, StickyClassificationOutput>();
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const row = item as Record<string, unknown>;
        const stickyId =
          typeof row.stickyId === 'string' ? row.stickyId.trim() : '';
        const rawTarget =
          typeof row.targetNotebookId === 'string'
            ? row.targetNotebookId.trim()
            : '';
        const suggestedTitle =
          typeof row.suggestedTitle === 'string'
            ? row.suggestedTitle.trim()
            : '';
        const cleanedText =
          typeof row.cleanedText === 'string' ? row.cleanedText.trim() : '';
        if (!stickyId) continue;

        byStickyId.set(stickyId, {
          stickyId,
          targetNotebookId: validNotebookIds.has(rawTarget)
            ? rawTarget
            : fallbackNotebookId,
          suggestedTitle: suggestedTitle || 'Note classée',
          cleanedText,
        });
      }

      const results: StickyClassificationOutput[] = stickies.map((s) => {
        const hit = byStickyId.get(s.id);
        if (hit) {
          return {
            ...hit,
            cleanedText:
              hit.cleanedText || s.text || 'Note manuscrite ajoutée au stylet.',
          };
        }
        return {
          stickyId: s.id,
          targetNotebookId: fallbackNotebookId,
          suggestedTitle: 'Note classée',
          cleanedText: s.text || 'Note manuscrite ajoutée au stylet.',
        };
      });

      res.json({ results });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 500;
      const message =
        err instanceof Error ? err.message : 'Erreur serveur inattendue.';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            "Clé API Gemini invalide ou refusée. Vérifiez la clé dans Settings > Secrets.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Limite de requêtes Gemini atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(500).json({
        error: `Impossible de classer les Post-it pour le moment : ${message}`,
      });
    }
  });

  const ALLOWED_PERSONALITIES = new Set([
    'classic',
    'cooking',
    'admin',
    'journal',
    'project',
    'writing',
    'custom',
  ]);
  const ALLOWED_THEME_COLORS = [
    '#98391D',
    '#2F5D50',
    '#B87A24',
    '#374B63',
    '#6B3A4E',
    '#00616B',
  ];

  const roleInstructionsMap: Record<string, string> = {
    classic:
      "Rôle : Carnet Classique. Résume fidèlement la mémoire du carnet, identifie les grands thèmes et propose des fiches de synthèse ou listes utiles.",
    cooking:
      "Rôle : Cuisine & Recettes. Repère toutes les recettes et ingrédients présents. Propose en priorité une action de type 'checklist' contenant la liste de courses consolidée, ainsi que des idées de menus ou variantes ('new_page').",
    admin:
      "Rôle : Administratif & Courriers. Analyse les démarches, contrats, conditions, dates limites et références de dossiers. Adopte un ton rigoureux, structuré et formel lorsque tu rédiges des courriers ou synthétises des échéances.",
    journal:
      "Rôle : Journal Intime. Détecte l'humeur globale et l'évolution émotionnelle dans 'moodOrTone'. Souligne les moments marquants avec tact et bienveillance, et propose des questions d'introspection ou une page bilan ('new_page' / 'note_block').",
    project:
      "Rôle : Projet / Travail. Synthétise toutes les tâches en cours et à faire (cases non cochées et tâches implicites) dans une action 'checklist' priorisée, repère les jalons ou blocages dans 'moodOrTone', et propose un plan d'action ('new_page').",
    writing:
      "Rôle : Écriture & Roman. Analyse les personnages, lieux, intrigues et ton littéraire. Signale les pistes narratives ou points de vigilance de cohérence dans 'moodOrTone', et propose des fiches personnages ou idées de scènes ('new_page').",
    custom:
      "Rôle : Assistant sur mesure. Suis en priorité absolue l'instruction personnalisée de l'utilisateur pour analyser ce carnet et proposer des actions adaptées.",
  };

  function buildNotebookContextSummary(nbObj: Record<string, unknown>): {
    nbTitle: string;
    nbCategory: string;
    personalityId: string;
    customInstruction: string;
    pageCount: number;
    contentSummary: string;
  } {
    const nbTitle =
      typeof nbObj.title === 'string' ? nbObj.title.trim().slice(0, 160) : 'Carnet';
    const nbCategory =
      typeof nbObj.category === 'string'
        ? nbObj.category.trim().slice(0, 100)
        : '';
    const rawPersonality =
      typeof nbObj.personalityId === 'string' ? nbObj.personalityId.trim() : '';
    const personalityId = ALLOWED_PERSONALITIES.has(rawPersonality)
      ? rawPersonality
      : 'classic';
    const customInstruction =
      typeof nbObj.customInstruction === 'string'
        ? nbObj.customInstruction.trim().slice(0, 800)
        : '';

    const rawPages: unknown[] = Array.isArray(nbObj.pages)
      ? (nbObj.pages as unknown[]).slice(0, 40)
      : [];
    const pagesSummary = rawPages
      .map((p: unknown, idx: number) => {
        if (!p || typeof p !== 'object') return '';
        const pageObj = p as Record<string, unknown>;
        const num =
          typeof pageObj.pageNumber === 'number' ? pageObj.pageNumber : idx + 1;
        const pTitle =
          typeof pageObj.title === 'string'
            ? pageObj.title.trim().slice(0, 160)
            : `Page ${num}`;
        const pDate =
          typeof pageObj.timestampLabel === 'string'
            ? pageObj.timestampLabel.trim().slice(0, 80)
            : '';
        const tags = Array.isArray(pageObj.tags)
          ? pageObj.tags
              .filter((t): t is string => typeof t === 'string')
              .slice(0, 8)
              .join(', ')
          : '';
        const body =
          typeof pageObj.body === 'string'
            ? pageObj.body.trim().slice(0, 2200)
            : '';
        const checklist = Array.isArray(pageObj.checklist)
          ? (pageObj.checklist as unknown[])
              .slice(0, 25)
              .map((c: unknown) => {
                if (!c || typeof c !== 'object') return '';
                const cObj = c as Record<string, unknown>;
                const txt =
                  typeof cObj.text === 'string' ? cObj.text.trim().slice(0, 200) : '';
                if (!txt) return '';
                return `${cObj.checked ? '[x]' : '[ ]'} ${txt}`;
              })
              .filter(Boolean)
              .join(' ; ')
          : '';
        const stickies = Array.isArray(pageObj.stickies)
          ? (pageObj.stickies as unknown[])
              .slice(0, 15)
              .map((st: unknown) => {
                if (!st || typeof st !== 'object') return '';
                const stObj = st as Record<string, unknown>;
                const stTitle =
                  typeof stObj.title === 'string' ? stObj.title.trim().slice(0, 100) : '';
                const stBody =
                  typeof stObj.body === 'string' ? stObj.body.trim().slice(0, 300) : '';
                return [stTitle, stBody].filter(Boolean).join(': ');
              })
              .filter(Boolean)
              .join(' | ')
          : '';

        return [
          `=== Page ${num} : ${pTitle} ${pDate ? `(${pDate})` : ''} ===`,
          tags ? `Mots-clés : ${tags}` : '',
          body ? `Texte :\n${body}` : '(page sans texte libre)',
          checklist ? `Liste à cocher : ${checklist}` : '',
          stickies ? `Post-its : ${stickies}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      })
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 26000);

    const rawImportedDocs: unknown[] = Array.isArray(nbObj.importedDocuments)
      ? (nbObj.importedDocuments as unknown[]).slice(0, 10)
      : [];
    const importedDocsSummary = rawImportedDocs
      .map((d: unknown) => {
        if (!d || typeof d !== 'object') return '';
        const dObj = d as Record<string, unknown>;
        const name =
          typeof dObj.name === 'string' ? dObj.name.trim().slice(0, 160) : '';
        const text =
          typeof dObj.extractedText === 'string'
            ? dObj.extractedText.trim().slice(0, 4000)
            : '';
        return name && text ? `=== Document importé : ${name} ===\n${text}` : '';
      })
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 10000);

    const contentSummary = [pagesSummary, importedDocsSummary]
      .filter(Boolean)
      .join('\n\n');

    return {
      nbTitle,
      nbCategory,
      personalityId,
      customInstruction,
      pageCount: rawPages.length,
      contentSummary,
    };
  }

  app.post('/api/notebook-assistant', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error:
            "Clé API Gemini manquante dans les secrets du serveur (Settings > Secrets).",
        });
        return;
      }

      const rawNb = req.body?.notebook;
      if (!rawNb || typeof rawNb !== 'object') {
        res.status(400).json({ error: 'Données du carnet invalides.' });
        return;
      }

      const {
        nbTitle,
        nbCategory,
        personalityId,
        customInstruction,
        pageCount,
        contentSummary,
      } = buildNotebookContextSummary(rawNb as Record<string, unknown>);
      const userQuestion =
        typeof req.body?.userQuestion === 'string'
          ? req.body.userQuestion.trim().slice(0, 500)
          : '';

      const promptText = [
        `Carnet : "${nbTitle}" (Étagère : "${nbCategory || 'Général'}")`,
        roleInstructionsMap[personalityId],
        customInstruction
          ? `Instruction personnalisée de l'utilisateur : "${customInstruction}"`
          : '',
        userQuestion
          ? `Demande spécifique actuelle de l'utilisateur : "${userQuestion}"`
          : '',
        '',
        'Contenu complet des pages et documents du carnet :',
        contentSummary || '(Ce carnet est encore presque vide.)',
      ]
        .filter(Boolean)
        .join('\n');

      const ai = createGeminiClient();
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: promptText,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
            systemInstruction: [
              "Tu es la mémoire et l'assistant dédié d'un carnet personnel dans Carnetier.",
              'Tu disposes aussi de Google Search pour compléter avec des informations fiables si la demande de l’utilisateur porte sur des connaissances externes, recettes ou références web.',
              'Réponds uniquement en français clair, chaleureux et concret.',
              'Analyse toutes les pages fournies puis retourne STRICTEMENT un objet JSON avec :',
              '- memorySummary : résumé synthétique de ce que contient le carnet (2 à 4 phrases).',
              "- moodOrTone : indicateur synthétique adapté au rôle (ex: humeur détectée pour un journal, état d'avancement pour un projet, style pour un roman, équilibre culinaire pour cuisine).",
              `- detectedThemes : entre 1 et 5 grands thèmes ou sections détectés dans le carnet, chacun avec un label court (2 à 4 mots) et colorHex choisi EXCLUSIVEMENT parmi : ${ALLOWED_THEME_COLORS.join(', ')}.`,
              "- contextualActions : entre 2 et 4 actions concrètes directement applicables au carnet. Chaque action a id, kind ('checklist' | 'new_page' | 'note_block'), title, description (1 phrase), items (tableau non vide si kind='checklist'), et content (texte complet prêt à insérer si kind='new_page' ou 'note_block').",
            ].join('\n'),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                memorySummary: { type: Type.STRING },
                moodOrTone: { type: Type.STRING },
                detectedThemes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      colorHex: { type: Type.STRING },
                    },
                    required: ['label', 'colorHex'],
                  },
                },
                contextualActions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      kind: { type: Type.STRING },
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      items: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      content: { type: Type.STRING },
                    },
                    required: ['id', 'kind', 'title', 'description', 'items', 'content'],
                  },
                },
              },
              required: [
                'memorySummary',
                'moodOrTone',
                'detectedThemes',
                'contextualActions',
              ],
            },
          },
        })
      );

      const sources = extractGroundingSources(response);
      const parsed = parseSafeJsonObject(response.text);
      const memorySummary =
        typeof parsed.memorySummary === 'string' && parsed.memorySummary.trim()
          ? parsed.memorySummary.trim()
          : `Carnet « ${nbTitle} » analysé (${pageCount} pages).`;
      const moodOrTone =
        typeof parsed.moodOrTone === 'string' ? parsed.moodOrTone.trim() : '';

      const rawThemes = Array.isArray(parsed.detectedThemes)
        ? parsed.detectedThemes
        : [];
      const detectedThemes = rawThemes
        .slice(0, 5)
        .map((t, idx) => {
          if (!t || typeof t !== 'object') return null;
          const tObj = t as Record<string, unknown>;
          const label =
            typeof tObj.label === 'string' ? tObj.label.trim().slice(0, 48) : '';
          const rawColor =
            typeof tObj.colorHex === 'string' ? tObj.colorHex.trim() : '';
          const colorHex = ALLOWED_THEME_COLORS.includes(rawColor)
            ? rawColor
            : ALLOWED_THEME_COLORS[idx % ALLOWED_THEME_COLORS.length];
          if (!label) return null;
          return { label, colorHex };
        })
        .filter((x): x is { label: string; colorHex: string } => x !== null);

      const rawActions = Array.isArray(parsed.contextualActions)
        ? parsed.contextualActions
        : [];
      const contextualActions = rawActions
        .slice(0, 4)
        .map((a, idx) => {
          if (!a || typeof a !== 'object') return null;
          const aObj = a as Record<string, unknown>;
          const rawKind = typeof aObj.kind === 'string' ? aObj.kind.trim() : '';
          const kind =
            rawKind === 'checklist' || rawKind === 'new_page' || rawKind === 'note_block'
              ? rawKind
              : 'note_block';
          const title =
            typeof aObj.title === 'string' && aObj.title.trim()
              ? aObj.title.trim().slice(0, 120)
              : `Suggestion ${idx + 1}`;
          const description =
            typeof aObj.description === 'string'
              ? aObj.description.trim().slice(0, 260)
              : '';
          const items = Array.isArray(aObj.items)
            ? aObj.items
                .filter((it): it is string => typeof it === 'string' && Boolean(it.trim()))
                .map((it) => it.trim().slice(0, 180))
                .slice(0, 20)
            : [];
          const content =
            typeof aObj.content === 'string'
              ? aObj.content.trim().slice(0, 4000)
              : '';
          return {
            id:
              typeof aObj.id === 'string' && aObj.id.trim()
                ? aObj.id.trim().slice(0, 60)
                : `action-${idx + 1}`,
            kind,
            title,
            description,
            items,
            content,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      res.json({
        analysis: {
          memorySummary,
          moodOrTone,
          detectedThemes,
          contextualActions,
          sources,
        },
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 500;
      const message =
        err instanceof Error ? err.message : 'Erreur serveur inattendue.';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            "Clé API Gemini invalide ou refusée. Vérifiez la clé dans Settings > Secrets.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Limite de requêtes Gemini atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(500).json({
        error: `Impossible d'analyser ce carnet pour le moment : ${message}`,
      });
    }
  });

  app.post('/api/notebook-quick-action', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error:
            "Clé API Gemini manquante dans les secrets du serveur (Settings > Secrets).",
        });
        return;
      }

      const rawNb = req.body?.notebook;
      if (!rawNb || typeof rawNb !== 'object') {
        res.status(400).json({ error: 'Données du carnet invalides.' });
        return;
      }

      const actionLabel =
        typeof req.body?.actionLabel === 'string'
          ? req.body.actionLabel.trim().slice(0, 120)
          : '';
      const instruction =
        typeof req.body?.instruction === 'string'
          ? req.body.instruction.trim().slice(0, 1000)
          : '';

      if (!actionLabel || !instruction) {
        res.status(400).json({ error: 'Action rapide invalide.' });
        return;
      }

      const {
        nbTitle,
        nbCategory,
        personalityId,
        customInstruction,
        contentSummary,
      } = buildNotebookContextSummary(rawNb as Record<string, unknown>);

      const promptText = [
        `Carnet : "${nbTitle}" (Étagère : "${nbCategory || 'Général'}")`,
        roleInstructionsMap[personalityId],
        customInstruction
          ? `Instruction personnalisée de l'utilisateur : "${customInstruction}"`
          : '',
        '',
        `ACTION RAPIDE DEMANDÉE : ${actionLabel}`,
        `CONSIGNE : ${instruction}`,
        '',
        'CONTENU DU CARNET :',
        contentSummary || '(Ce carnet ne contient pas encore de texte.)',
      ]
        .filter(Boolean)
        .join('\n');

      const ai = createGeminiClient();
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: promptText,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
            systemInstruction: [
              "Tu es l'assistant intégré à Carnetier.",
              'Tu disposes de Google Search pour vérifier ou enrichir ta réponse si cela apporte une information utile (recette, démarche, définition).',
              "Réponds en français clair, directement exploitable pour être inséré sur une page de carnet ou ouvert dans un traitement de texte (sans balises HTML ni introduction superflue du type 'Voici votre résultat :').",
              'Structure ta réponse proprement avec des titres courts, des puces (-) ou des paragraphes aérés selon le besoin.',
              "Appuie-toi fidèlement sur le contenu du carnet fourni (et signale poliment si le carnet est trop vide pour une donnée précise).",
            ].join('\n'),
          },
        })
      );

      const answer = (response.text ?? '').trim();
      if (!answer) {
        res.status(502).json({ error: 'Aucune réponse reçue de Gemini.' });
        return;
      }

      const sources = extractGroundingSources(response);
      res.json({ title: actionLabel, answer, sources });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 500;
      const message =
        err instanceof Error ? err.message : 'Erreur serveur inattendue.';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            "Clé API Gemini invalide ou refusée. Vérifiez la clé dans Settings > Secrets.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Limite de requêtes Gemini atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(500).json({
        error: `Impossible d'exécuter cette action rapide : ${message}`,
      });
    }
  });

  const VALID_PDF_DATA_URL_RE =
    /^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/;

  app.post('/api/synthesize-documents', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error:
            "Clé API Gemini manquante dans les secrets du serveur (Settings > Secrets).",
        });
        return;
      }

      const notebookTitle =
        typeof req.body?.notebookTitle === 'string'
          ? req.body.notebookTitle.trim().slice(0, 160)
          : 'Carnet';

      interface ParsedNewDoc {
        id: string;
        name: string;
        text: string;
        pdfBase64Data?: string;
      }
      interface ParsedExistingDoc {
        id: string;
        name: string;
        text: string;
      }

      const rawNewDocs: unknown[] = Array.isArray(req.body?.documents)
        ? (req.body.documents as unknown[]).slice(0, 5)
        : [];
      const rawExistingDocs: unknown[] = Array.isArray(req.body?.existingDocuments)
        ? (req.body.existingDocuments as unknown[]).slice(0, 15)
        : [];

      const parsedNewDocs = rawNewDocs
        .map((item: unknown): ParsedNewDoc | null => {
          if (!item || typeof item !== 'object') return null;
          const obj = item as Record<string, unknown>;
          const id =
            typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
          const name =
            typeof obj.name === 'string'
              ? obj.name.trim().slice(0, 200)
              : 'Document';
          const text =
            typeof obj.text === 'string' ? obj.text.trim().slice(0, 24000) : '';
          let pdfBase64Data: string | undefined;
          if (
            typeof obj.pdfBase64 === 'string' &&
            obj.pdfBase64.length <= 15_000_000
          ) {
            const match = VALID_PDF_DATA_URL_RE.exec(obj.pdfBase64);
            if (match) {
              pdfBase64Data = match[1];
            }
          }
          if (!id || (!text && !pdfBase64Data)) return null;
          return { id, name, text, pdfBase64Data };
        })
        .filter((d): d is ParsedNewDoc => d !== null);

      if (parsedNewDocs.length === 0) {
        res.status(400).json({
          error:
            'Aucun document PDF ou texte exploitable trouvé pour la synthèse.',
        });
        return;
      }

      const parsedExisting = rawExistingDocs
        .map((item: unknown): ParsedExistingDoc | null => {
          if (!item || typeof item !== 'object') return null;
          const obj = item as Record<string, unknown>;
          const id =
            typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
          const name =
            typeof obj.name === 'string' ? obj.name.trim().slice(0, 200) : '';
          const text =
            typeof obj.text === 'string' ? obj.text.trim().slice(0, 12000) : '';
          if (!id || !name || !text) return null;
          return { id, name, text };
        })
        .filter((d): d is ParsedExistingDoc => d !== null);

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          text: `Carnet cible : "${notebookTitle}". Voici les documents importés à analyser pour créer la Page de garde de synthèse.`,
        },
      ];

      if (parsedExisting.length > 0) {
        parts.push({
          text:
            'Documents déjà présents dans ce carnet :\n' +
            parsedExisting
              .map((d: ParsedExistingDoc) => `--- ${d.name} ---\n${d.text}`)
              .join('\n\n'),
        });
      }

      for (let i = 0; i < parsedNewDocs.length; i++) {
        const doc = parsedNewDocs[i];
        parts.push({
          text: `\n=== Nouveau document #${i + 1} | id="${doc.id}" | nom="${doc.name}" ===\n${doc.text ? doc.text : '(Document PDF joint ci-dessous — lire toutes les pages attentivement)'}`,
        });
        if (doc.pdfBase64Data) {
          parts.push({
            inlineData: {
              mimeType: 'application/pdf',
              data: doc.pdfBase64Data,
            },
          });
        }
      }

      const ai = createGeminiClient();
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: [
              'Tu es un assistant documentaliste pour Carnetier.',
              'À partir EXCLUSIVEMENT des documents fournis, génère STRICTEMENT un objet JSON en français avec :',
              '1. keyPoints : exactement 3 points clés concis, clairs et factuels qui résument l’essentiel des documents.',
              '2. importantDates : liste des dates importantes, échéances ou repères temporels trouvés (tableau vide si aucune date n’est mentionnée). Chaque objet a { date, event }.',
              '3. quickQa : liste de 3 à 5 questions-réponses rapides ({ question, answer }) utiles pour retrouver immédiatement les informations majeures.',
              '4. extractedDocs : pour CHAQUE nouveau document fourni (avec son id exact), un extrait textuel complet et structuré ({ id, extractedText }) contenant les faits, chiffres, noms, dates et sections essentiels afin que le mini-chat puisse y répondre fidèlement plus tard.',
            ].join('\n'),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                keyPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                importantDates: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      date: { type: Type.STRING },
                      event: { type: Type.STRING },
                    },
                    required: ['date', 'event'],
                  },
                },
                quickQa: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question: { type: Type.STRING },
                      answer: { type: Type.STRING },
                    },
                    required: ['question', 'answer'],
                  },
                },
                extractedDocs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      extractedText: { type: Type.STRING },
                    },
                    required: ['id', 'extractedText'],
                  },
                },
              },
              required: [
                'keyPoints',
                'importantDates',
                'quickQa',
                'extractedDocs',
              ],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<
        string,
        unknown
      >;

      const keyPoints = (
        Array.isArray(parsed.keyPoints) ? parsed.keyPoints : []
      )
        .filter((pt): pt is string => typeof pt === 'string' && Boolean(pt.trim()))
        .map((pt) => pt.trim().slice(0, 500))
        .slice(0, 3);
      while (keyPoints.length < 3) {
        keyPoints.push(
          keyPoints.length === 0
            ? 'Synthèse générée à partir des documents importés.'
            : 'Consultez les questions-réponses ou le mini-chat pour plus de détails.'
        );
      }

      const importantDates = (
        Array.isArray(parsed.importantDates) ? parsed.importantDates : []
      )
        .slice(0, 12)
        .map((d) => {
          if (!d || typeof d !== 'object') return null;
          const dObj = d as Record<string, unknown>;
          const date =
            typeof dObj.date === 'string' ? dObj.date.trim().slice(0, 80) : '';
          const event =
            typeof dObj.event === 'string' ? dObj.event.trim().slice(0, 260) : '';
          if (!date || !event) return null;
          return { date, event };
        })
        .filter((x): x is { date: string; event: string } => x !== null);

      const quickQa = (Array.isArray(parsed.quickQa) ? parsed.quickQa : [])
        .slice(0, 6)
        .map((qa) => {
          if (!qa || typeof qa !== 'object') return null;
          const qObj = qa as Record<string, unknown>;
          const question =
            typeof qObj.question === 'string'
              ? qObj.question.trim().slice(0, 240)
              : '';
          const answer =
            typeof qObj.answer === 'string'
              ? qObj.answer.trim().slice(0, 600)
              : '';
          if (!question || !answer) return null;
          return { question, answer };
        })
        .filter((x): x is { question: string; answer: string } => x !== null);

      const extractedById = new Map<string, string>();
      const rawExtracted = Array.isArray(parsed.extractedDocs)
        ? parsed.extractedDocs
        : [];
      for (const ex of rawExtracted) {
        if (!ex || typeof ex !== 'object') continue;
        const exObj = ex as Record<string, unknown>;
        const id = typeof exObj.id === 'string' ? exObj.id.trim() : '';
        const extractedText =
          typeof exObj.extractedText === 'string'
            ? exObj.extractedText.trim().slice(0, 18000)
            : '';
        if (id && extractedText) {
          extractedById.set(id, extractedText);
        }
      }

      const extractedDocs = parsedNewDocs.map((doc: ParsedNewDoc) => ({
        id: doc.id,
        name: doc.name,
        extractedText:
          doc.text ||
          extractedById.get(doc.id) ||
          `Document PDF : ${doc.name}`,
      }));

      const allDocumentNames = Array.from(
        new Set([
          ...parsedExisting.map((d: ParsedExistingDoc) => d.name),
          ...parsedNewDocs.map((d: ParsedNewDoc) => d.name),
        ])
      );

      const nowDate = new Date();
      const generatedAtLabel = nowDate.toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

      res.json({
        synthesis: {
          documentNames: allDocumentNames,
          generatedAtLabel,
          keyPoints,
          importantDates,
          quickQa,
        },
        extractedDocs,
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 500;
      const message =
        err instanceof Error ? err.message : 'Erreur serveur inattendue.';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            "Clé API Gemini invalide ou refusée. Vérifiez la clé dans Settings > Secrets.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Limite de requêtes Gemini atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(500).json({
        error: `Impossible de synthétiser ces documents : ${message}`,
      });
    }
  });

  app.post('/api/document-chat', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error:
            "Clé API Gemini manquante dans les secrets du serveur (Settings > Secrets).",
        });
        return;
      }

      const notebookTitle =
        typeof req.body?.notebookTitle === 'string'
          ? req.body.notebookTitle.trim().slice(0, 160)
          : 'Carnet';
      const question =
        typeof req.body?.question === 'string'
          ? req.body.question.trim().slice(0, 1000)
          : '';

      if (!question) {
        res.status(400).json({ error: 'Veuillez saisir une question.' });
        return;
      }

      interface ChatDocItem {
        name: string;
        text: string;
      }

      const rawDocs: unknown[] = Array.isArray(req.body?.documents)
        ? (req.body.documents as unknown[]).slice(0, 20)
        : [];
      const docs = rawDocs
        .map((d: unknown): ChatDocItem | null => {
          if (!d || typeof d !== 'object') return null;
          const dObj = d as Record<string, unknown>;
          const name =
            typeof dObj.name === 'string' ? dObj.name.trim().slice(0, 200) : '';
          const text =
            typeof dObj.text === 'string' ? dObj.text.trim().slice(0, 16000) : '';
          if (!name || !text) return null;
          return { name, text };
        })
        .filter((d): d is ChatDocItem => d !== null);

      if (docs.length === 0) {
        res.status(400).json({
          error: 'Aucun document importé dans ce carnet à interroger.',
        });
        return;
      }

      const rawHistory: unknown[] = Array.isArray(req.body?.history)
        ? (req.body.history as unknown[]).slice(-10)
        : [];
      const historyText = rawHistory
        .map((m: unknown) => {
          if (!m || typeof m !== 'object') return '';
          const mObj = m as Record<string, unknown>;
          const role = mObj.role === 'assistant' ? 'Assistant' : 'Utilisateur';
          const txt =
            typeof mObj.text === 'string' ? mObj.text.trim().slice(0, 1000) : '';
          return txt ? `${role} : ${txt}` : '';
        })
        .filter(Boolean)
        .join('\n');

      const docsBundle = docs
        .map((d: ChatDocItem, i: number) => `=== Document #${i + 1} : ${d.name} ===\n${d.text}`)
        .join('\n\n')
        .slice(0, 32000);

      const prompt = [
        `Carnet : "${notebookTitle}"`,
        '',
        'DOCUMENTS IMPORTÉS DU CARNET (SOURCE EXCLUSIVE) :',
        docsBundle,
        '',
        historyText ? `HISTORIQUE RÉCENT :\n${historyText}\n` : '',
        `QUESTION DE L'UTILISATEUR :\n${question}`,
      ]
        .filter(Boolean)
        .join('\n');

      const ai = createGeminiClient();
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: [
              'Tu es le mini-chat documentaire intégré à une Page de garde de synthèse dans Carnetier.',
              'RÈGLE ABSOLUE : Tu dois répondre UNIQUEMENT à partir des documents importés de ce carnet fournis ci-dessus.',
              "N'utilise aucune connaissance extérieure, n'extrapole pas et n'invente jamais de faits ou de chiffres.",
              "Si la réponse ne se trouve pas dans ces documents, réponds exactement et poliment : « Cette information ne figure pas dans les documents importés de ce carnet. »",
              'Cite le nom du document concerné quand c’est utile. Réponds en français clair et concis.',
            ].join('\n'),
          },
        })
      );

      const answer = (response.text ?? '').trim();
      if (!answer) {
        res.status(502).json({ error: 'Aucune réponse reçue de Gemini.' });
        return;
      }

      res.json({ answer });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 500;
      const message =
        err instanceof Error ? err.message : 'Erreur serveur inattendue.';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            "Clé API Gemini invalide ou refusée. Vérifiez la clé dans Settings > Secrets.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Limite de requêtes Gemini atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(500).json({
        error: `Impossible de répondre pour le moment : ${message}`,
      });
    }
  });

  app.post('/api/voice-conversation', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error:
            "Clé API Gemini manquante dans les secrets du serveur (Settings > Secrets).",
        });
        return;
      }

      const transcript =
        typeof req.body?.transcript === 'string'
          ? req.body.transcript.trim().slice(0, 4000)
          : '';
      if (!transcript) {
        res.status(400).json({ error: 'Aucune parole détectée à traiter.' });
        return;
      }

      const currentText =
        typeof req.body?.currentText === 'string'
          ? req.body.currentText.slice(0, 30000)
          : '';
      const currentTitle =
        typeof req.body?.currentTitle === 'string'
          ? req.body.currentTitle.trim().slice(0, 160)
          : '';
      const mode = req.body?.mode === 'document' ? 'document' : 'page';
      const notebookTitle =
        typeof req.body?.notebookTitle === 'string'
          ? req.body.notebookTitle.trim().slice(0, 160)
          : 'Carnet';
      const rawPersonality =
        typeof req.body?.personalityId === 'string'
          ? req.body.personalityId.trim()
          : '';
      const personalityId = ALLOWED_PERSONALITIES.has(rawPersonality)
        ? rawPersonality
        : 'classic';
      const customInstruction =
        typeof req.body?.customInstruction === 'string'
          ? req.body.customInstruction.trim().slice(0, 800)
          : '';

      const promptText = [
        `Carnet : "${notebookTitle}" | Mode : ${
          mode === 'document'
            ? 'Courrier / Traitement de texte A4'
            : 'Fiche Carnet'
        }`,
        roleInstructionsMap[personalityId],
        customInstruction
          ? `Instruction personnalisée du carnet : "${customInstruction}"`
          : '',
        currentTitle ? `Titre actuel de la page : "${currentTitle}"` : '',
        '',
        'TEXTE ACTUEL DE LA PAGE :',
        currentText.trim() || '(Page encore vierge)',
        '',
        'PAROLES / INSTRUCTIONS DICTÉES PAR L’UTILISATEUR :',
        transcript,
      ]
        .filter(Boolean)
        .join('\n');

      const ai = createGeminiClient();
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: promptText,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
            systemInstruction: [
              'Tu es un co-auteur vocal bienveillant dans Carnetier (mode Rédaction vocale conversationnelle mains libres).',
              "L'utilisateur te parle à voix haute pour dicter des idées en vrac, poser une question, ou demander de modifier, corriger, compléter ou réorganiser la note ou le courrier en cours.",
              'IMPORTANT : Tu as désormais accès à Google Search en direct. Si l’utilisateur demande une recette, une définition, une information pratique, des idées ou des faits vérifiés sur internet, utilise Google Search puis rédige-les proprement directement dans la note.',
              'Retourne STRICTEMENT un objet JSON en français avec exactement deux champs :',
              '1. "texte_mis_a_jour" : le texte COMPLET mis au propre et mis à jour de la page selon ce que vient de dire l’utilisateur (y compris les informations recherchées sur le web le cas échéant). Conserve les éléments existants pertinents sauf si l’utilisateur demande de modifier, supprimer ou réécrire. Écris en texte propre bien structuré (paragraphes aérés, puces simples "-" si utile), sans balises HTML ni dièses/astérisques Markdown.',
              '2. "reponse_vocale" : une réponse orale très courte, chaleureuse et naturelle (1 à 2 phrases maximum, sans aucun symbole Markdown), destinée à être lue à voix haute pour confirmer la modification effectuée et proposer une suite fluide.',
            ].join('\n'),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                texte_mis_a_jour: { type: Type.STRING },
                reponse_vocale: { type: Type.STRING },
              },
              required: ['texte_mis_a_jour', 'reponse_vocale'],
            },
          },
        })
      );

      const sources = extractGroundingSources(response);
      const parsed = parseSafeJsonObject(response.text);
      const updatedText =
        typeof parsed.texte_mis_a_jour === 'string' &&
        parsed.texte_mis_a_jour.trim()
          ? parsed.texte_mis_a_jour.trim()
          : currentText.trim()
            ? `${currentText.trim()}\n\n${transcript}`
            : transcript;
      const voiceReply =
        typeof parsed.reponse_vocale === 'string' && parsed.reponse_vocale.trim()
          ? parsed.reponse_vocale.trim().slice(0, 320)
          : "C'est noté et mis au propre. Souhaitez-vous ajouter autre chose ?";

      res.json({
        texte_mis_a_jour: updatedText,
        reponse_vocale: voiceReply,
        sources,
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 500;
      const message =
        err instanceof Error ? err.message : 'Erreur serveur inattendue.';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            "Clé API Gemini invalide ou refusée. Vérifiez la clé dans Settings > Secrets.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Limite de requêtes Gemini atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(500).json({
        error: `Impossible de traiter la rédaction vocale : ${message}`,
      });
    }
  });

  app.post('/api/shelf-voice-assistant', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error:
            "Clé API Gemini manquante dans les secrets du serveur (Settings > Secrets).",
        });
        return;
      }

      const transcript =
        typeof req.body?.transcript === 'string'
          ? req.body.transcript.trim().slice(0, 4000)
          : '';
      if (!transcript) {
        res.status(400).json({ error: 'Aucune parole détectée à traiter.' });
        return;
      }

      const rawNotebooks = Array.isArray(req.body?.notebooks)
        ? req.body.notebooks
        : [];
      const notebooks = rawNotebooks
        .filter(
          (n: unknown): n is Record<string, unknown> =>
            Boolean(n) && typeof n === 'object'
        )
        .slice(0, 80)
        .map((n: Record<string, unknown>) => ({
          id: String(n.id ?? '').trim().slice(0, 120),
          title: String(n.title ?? '').trim().slice(0, 160),
          category: String(n.category ?? '').trim().slice(0, 120),
          personalityId: String(n.personalityId ?? 'classic')
            .trim()
            .slice(0, 40),
          description: String(n.description ?? '').trim().slice(0, 1200),
        }))
        .filter((n: { id: string; title: string }) => Boolean(n.id && n.title));

      const validNotebookIds = new Set(notebooks.map((n: { id: string }) => n.id));

      const catalogText =
        notebooks.length > 0
          ? notebooks
              .map(
                (n: {
                  id: string;
                  title: string;
                  category: string;
                  personalityId: string;
                  description: string;
                }) =>
                  `- ID: ${n.id} | Titre: "${n.title}" | Étagère: "${n.category}" | Rôle: ${n.personalityId}${
                    n.description ? ` | Contenu/Aperçu: ${n.description}` : ''
                  }`
              )
              .join('\n')
          : '(Aucun carnet existant sur les étagères pour le moment)';

      const promptText = [
        'LISTE DES CARNETS SUR LES ÉTAGÈRES DE CARNETIER :',
        catalogText,
        '',
        "PAROLES DE L'UTILISATEUR :",
        transcript,
      ].join('\n');

      const ai = createGeminiClient();
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: promptText,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
            systemInstruction: [
              "Tu es l'assistant vocal mains libres de Carnetier sur l'écran principal des étagères.",
              "L'utilisateur peut : (1) dicter une note rapide ou démarrer un texte à ranger dans un carnet ou sur un Post-it, (2) demander de chercher des idées, recettes, définitions ou informations en direct sur internet puis les noter proprement dans un carnet ou un Post-it, OU (3) poser une question sur ses carnets ou sur l'actualité/le web.",
              'IMPORTANT : Tu as désormais accès à Google Search en direct. Utilise Google Search dès que la demande nécessite une recherche sur Internet (ex : trouver une recette, une définition, des horaires, des idées, des faits), puis rédige le résultat proprement dans le carnet ou le Post-it demandé.',
              'Retourne STRICTEMENT un objet JSON en français avec exactement ces 4 champs :',
              '- "action" : "ajouter_note" si l’utilisateur dicte une note, une idée, une recette, une tâche, un mémo ou demande de chercher et noter/écrire quelque chose dans un carnet ou Post-it ; "repondre_question" si l’utilisateur pose simplement une question sur ses carnets ou sur le web sans demander de l’enregistrer.',
              '- "carnet_id" : pour "ajouter_note", l’ID exact du carnet le plus pertinent parmi la liste fournie, OU null (ou chaîne vide "") s’il n’y a aucun carnet pertinent ou s’il vaut mieux créer un Post-it en vrac sur l’espace de travail. Pour "repondre_question", mets l’ID du carnet principal concerné si applicable, sinon "".',
              '- "contenu_note" : pour "ajouter_note", le texte complet, propre, structuré et directement utilisable (sans balises HTML ni Markdown complexe) prêt à être ajouté dans le carnet ou sur le Post-it. Pour "repondre_question", mets "".',
              '- "reponse_vocale" : une réponse orale courte, chaleureuse et naturelle (1 à 2 phrases maximum, sans symboles Markdown), lue à voix haute pour confirmer dans quel carnet (ou Post-it) la note a été ajoutée, ou pour répondre directement à la question, en proposant de continuer.',
            ].join('\n'),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                action: {
                  type: Type.STRING,
                  enum: ['ajouter_note', 'repondre_question'],
                },
                carnet_id: {
                  type: Type.STRING,
                },
                contenu_note: {
                  type: Type.STRING,
                },
                reponse_vocale: {
                  type: Type.STRING,
                },
              },
              required: [
                'action',
                'carnet_id',
                'contenu_note',
                'reponse_vocale',
              ],
            },
          },
        })
      );

      const sources = extractGroundingSources(response);
      const parsed = parseSafeJsonObject(response.text);

      const action: 'ajouter_note' | 'repondre_question' =
        parsed.action === 'repondre_question'
          ? 'repondre_question'
          : 'ajouter_note';

      const rawCarnetId =
        typeof parsed.carnet_id === 'string' ? parsed.carnet_id.trim() : '';
      const resolvedCarnetId =
        rawCarnetId &&
        rawCarnetId.toLowerCase() !== 'null' &&
        validNotebookIds.has(rawCarnetId)
          ? rawCarnetId
          : null;

      const noteContent =
        action === 'ajouter_note'
          ? typeof parsed.contenu_note === 'string' &&
            parsed.contenu_note.trim()
            ? parsed.contenu_note.trim()
            : transcript
          : '';

      const fallbackReply =
        action === 'repondre_question'
          ? "Voici ce que j'ai trouvé. Souhaitez-vous autre chose ?"
          : resolvedCarnetId
            ? `C'est noté dans votre carnet. Souhaitez-vous ajouter autre chose ?`
            : `J'ai créé un Post-it sur votre espace de travail. Souhaitez-vous ajouter autre chose ?`;

      const voiceReply =
        typeof parsed.reponse_vocale === 'string' &&
        parsed.reponse_vocale.trim()
          ? parsed.reponse_vocale.trim().slice(0, 360)
          : fallbackReply;

      res.json({
        action,
        carnet_id: resolvedCarnetId,
        contenu_note: noteContent,
        reponse_vocale: voiceReply,
        sources,
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 500;
      const message =
        err instanceof Error ? err.message : 'Erreur serveur inattendue.';

      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error:
            "Clé API Gemini invalide ou refusée. Vérifiez la clé dans Settings > Secrets.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Limite de requêtes Gemini atteinte. Réessayez dans quelques instants.',
        });
        return;
      }
      res.status(500).json({
        error: `Impossible de traiter la demande vocale : ${message}`,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Application non compilée (dist/ manquant).');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Carnetier server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Carnetier server:', err);
  process.exit(1);
});
