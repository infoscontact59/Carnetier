import {
  DocumentChatMessage,
  ImportedDocumentRecord,
  SynthesisCoverData,
} from '../types';
import { importExternalDocument } from './storage';

export interface PreparedImportFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  isPdf: boolean;
  title: string;
  html: string;
  plain: string;
  pdfBase64?: string;
}

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 Mo
export const MAX_IMPORT_FILES = 5;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () =>
      reject(new Error(`Impossible de lire le fichier « ${file.name} ».`));
    reader.readAsDataURL(file);
  });
}

export async function prepareImportableDocuments(
  fileList: File[]
): Promise<PreparedImportFile[]> {
  const files = fileList.slice(0, MAX_IMPORT_FILES);
  const prepared: PreparedImportFile[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const isPdf = ext === 'pdf' || file.type === 'application/pdf';
    const baseName =
      file.name.replace(/\.[^.]+$/, '').trim() || 'Document importé';
    const id = `doc-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;

    if (isPdf) {
      if (file.size > MAX_PDF_BYTES) {
        throw new Error(
          `Le fichier PDF « ${file.name} » dépasse la limite de 10 Mo.`
        );
      }
      const dataUrl = await readFileAsDataUrl(file);
      prepared.push({
        id,
        name: file.name,
        mimeType: 'application/pdf',
        sizeBytes: file.size,
        isPdf: true,
        title: baseName,
        html: '',
        plain: '',
        pdfBase64: dataUrl,
      });
    } else {
      const imported = await importExternalDocument(file);
      prepared.push({
        id,
        name: file.name,
        mimeType: file.type || 'text/plain',
        sizeBytes: file.size,
        isPdf: false,
        title: imported.title || baseName,
        html: imported.html,
        plain: imported.plain,
      });
    }
  }

  return prepared;
}

export function buildSynthesisPlainSummary(data: SynthesisCoverData): string {
  const parts: string[] = [
    `Documents analysés : ${data.documentNames.join(', ')}`,
    '',
    '3 POINTS CLÉS :',
    ...data.keyPoints.map((pt, i) => `${i + 1}. ${pt}`),
  ];

  if (data.importantDates.length > 0) {
    parts.push('', 'DATES IMPORTANTES :');
    for (const d of data.importantDates) {
      parts.push(`• ${d.date} — ${d.event}`);
    }
  }

  if (data.quickQa.length > 0) {
    parts.push('', 'QUESTIONS-RÉPONSES RAPIDES :');
    for (const qa of data.quickQa) {
      parts.push(`Q : ${qa.question}\nR : ${qa.answer}`);
    }
  }

  return parts.join('\n');
}

export async function requestDocumentSynthesis(
  notebookTitle: string,
  newFiles: PreparedImportFile[],
  existingDocs: ImportedDocumentRecord[] = []
): Promise<{
  synthesis: SynthesisCoverData;
  extractedDocs: Array<{ id: string; name: string; extractedText: string }>;
}> {
  const response = await fetch('/api/synthesize-documents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      notebookTitle,
      documents: newFiles.map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        text: f.plain.slice(0, 14000),
        pdfBase64: f.isPdf ? f.pdfBase64 : undefined,
      })),
      existingDocuments: existingDocs.slice(-6).map((d) => ({
        id: d.id,
        name: d.name,
        text: d.extractedText.slice(0, 4500),
      })),
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    synthesis?: SynthesisCoverData;
    extractedDocs?: Array<{ id: string; name: string; extractedText: string }>;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || `Erreur lors de la synthèse (${response.status}).`
    );
  }

  if (!data.synthesis) {
    throw new Error('Synthèse vide reçue depuis Gemini.');
  }

  return {
    synthesis: data.synthesis,
    extractedDocs: Array.isArray(data.extractedDocs) ? data.extractedDocs : [],
  };
}

export async function requestDocumentChatReply(
  notebookTitle: string,
  importedDocs: ImportedDocumentRecord[],
  history: DocumentChatMessage[],
  question: string
): Promise<string> {
  const response = await fetch('/api/document-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      notebookTitle,
      documents: importedDocs.slice(0, 8).map((d) => ({
        name: d.name,
        text: d.extractedText.slice(0, 6000),
      })),
      history: history.slice(-6).map((m) => ({
        role: m.role,
        text: m.text.slice(0, 600),
      })),
      question: question.trim(),
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    answer?: string;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || `Erreur du chat documentaire (${response.status}).`
    );
  }

  if (!data.answer || !data.answer.trim()) {
    throw new Error('Réponse vide reçue de Gemini.');
  }

  return data.answer.trim();
}
