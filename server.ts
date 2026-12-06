import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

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

      const nbObj = rawNb as Record<string, unknown>;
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
      const userQuestion =
        typeof req.body?.userQuestion === 'string'
          ? req.body.userQuestion.trim().slice(0, 500)
          : '';

      const rawPages = Array.isArray(nbObj.pages) ? nbObj.pages.slice(0, 40) : [];
      const pagesSummary = rawPages
        .map((p, idx) => {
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
            ? pageObj.checklist
                .slice(0, 25)
                .map((c) => {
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
            ? pageObj.stickies
                .slice(0, 15)
                .map((st) => {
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
        .slice(0, 28000);

      const roleInstructionsMap: Record<string, string> = {
        classic:
          "Rôle : Carnet Classique. Résume fidèlement la mémoire du carnet, identifie les grands thèmes et propose des fiches de synthèse ou listes utiles.",
        cooking:
          "Rôle : Cuisine & Recettes. Repère toutes les recettes et ingrédients présents. Propose en priorité une action de type 'checklist' contenant la liste de courses consolidée, ainsi que des idées de menus ou variantes ('new_page').",
        journal:
          "Rôle : Journal Intime. Détecte l'humeur globale et l'évolution émotionnelle dans 'moodOrTone'. Souligne les moments marquants avec tact et bienveillance, et propose des questions d'introspection ou une page bilan ('new_page' / 'note_block').",
        project:
          "Rôle : Projet / Travail. Synthétise toutes les tâches en cours et à faire (cases non cochées et tâches implicites) dans une action 'checklist' priorisée, repère les jalons ou blocages dans 'moodOrTone', et propose un plan d'action ('new_page').",
        writing:
          "Rôle : Écriture & Roman. Analyse les personnages, lieux, intrigues et ton littéraire. Signale les pistes narratives ou points de vigilance de cohérence dans 'moodOrTone', et propose des fiches personnages ou idées de scènes ('new_page').",
        custom:
          "Rôle : Assistant sur mesure. Suis en priorité absolue l'instruction personnalisée de l'utilisateur pour analyser ce carnet et proposer des actions adaptées.",
      };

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
        'Contenu complet des pages du carnet :',
        pagesSummary || '(Ce carnet est encore presque vide.)',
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
            systemInstruction: [
              "Tu es la mémoire et l'assistant dédié d'un carnet personnel dans Carnetier.",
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

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<
        string,
        unknown
      >;
      const memorySummary =
        typeof parsed.memorySummary === 'string' && parsed.memorySummary.trim()
          ? parsed.memorySummary.trim()
          : `Carnet « ${nbTitle} » analysé (${rawPages.length} pages).`;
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
