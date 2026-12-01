import React, { useRef, useState } from 'react';
import { CarnetierState, Notebook } from '../types';
import {
  computeStorageUsageLabel,
  exportCarnetArchive,
  exportMarkdownBundle,
  parseImportedCarnetArchive,
} from '../utils/storage';
import { PWAInstallButton } from './PWAInstallButton';

interface BackupExportModalProps {
  state: CarnetierState;
  onClose: () => void;
  onToggleAutoBackup: () => void;
  onImportNotebooks: (notebooks: Notebook[]) => void;
}

type ExportFormat = 'archive' | 'pdf' | 'markdown';

export const BackupExportModal: React.FC<BackupExportModalProps> = ({
  state,
  onClose,
  onToggleAutoBackup,
  onImportNotebooks,
}) => {
  const [format, setFormat] = useState<ExportFormat>('archive');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const storageUsage = computeStorageUsageLabel(state);

  const handleExport = () => {
    setErrorMessage(null);
    if (format === 'archive') {
      exportCarnetArchive(state);
      setStatusMessage('Archive .carnet téléchargée sur votre appareil.');
    } else if (format === 'markdown') {
      exportMarkdownBundle(state.notebooks);
      setStatusMessage('Fichier Markdown (.md) exporté avec succès.');
    } else {
      window.print();
      setStatusMessage('Fenêtre d’impression PDF ouverte.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const content = await file.text();
      const imported = parseImportedCarnetArchive(content);
      if (!imported) {
        setErrorMessage(
          'Ce fichier ne semble pas être une archive .carnet valide.'
        );
        return;
      }
      onImportNotebooks(imported);
      setStatusMessage(
        `${imported.length} ${imported.length > 1 ? 'carnets restaurés' : 'carnet restauré'} depuis ${file.name}.`
      );
    } catch {
      setErrorMessage('Impossible de lire le fichier sélectionné.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 sm:px-6 py-6 bg-light-surface-dim/80 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-backup-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-6 sm:p-8 flex flex-col gap-6 my-auto"
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-md bg-light-tertiary text-light-on-tertiary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">
                offline_pin
              </span>
            </div>
            <div>
              <h2
                id="modal-backup-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                Sauvegarde locale &amp; Export
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                Vos {state.notebooks.length}{' '}
                {state.notebooks.length > 1 ? 'carnets sont enregistrés' : 'carnet est enregistré'}{' '}
                sur cet appareil et accessibles sans connexion.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </header>

        {/* Local Storage Status Card */}
        <section
          aria-label="État du stockage local"
          className="p-5 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <span className="font-title text-title-md text-light-on-surface">
                Stockage sur l&apos;appareil
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                {storageUsage} · Dernière copie à {state.lastBackupTime}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sticky-mint text-light-on-surface font-label text-label-sm shrink-0">
              <span className="material-symbols-outlined text-[15px] text-light-tertiary">
                check_circle
              </span>
              <span>À jour</span>
            </span>
          </div>

          <div className="pt-3 border-t border-light-outline-variant flex items-center justify-between gap-4">
            <div>
              <p className="font-label text-label-lg text-light-on-surface">
                Copie de secours automatique
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Enregistre chaque modification localement dans le navigateur.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.autoBackup}
              aria-label="Activer la copie de secours automatique"
              onClick={onToggleAutoBackup}
              className={`relative inline-flex items-center w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
                state.autoBackup ? 'bg-light-primary' : 'bg-light-outline-variant'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full bg-light-on-primary transition-transform ${
                  state.autoBackup ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </section>

        {/* Export Format Choice */}
        <section aria-label="Format d'exportation" className="flex flex-col gap-3">
          <span className="font-label text-label-lg text-light-on-surface">
            Exporter toute l&apos;étagère
          </span>
          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            role="radiogroup"
            aria-label="Format d'export"
          >
            <button
              type="button"
              role="radio"
              aria-checked={format === 'archive'}
              onClick={() => setFormat('archive')}
              className={`flex flex-col items-start gap-1.5 p-4 rounded-md text-left transition-colors ${
                format === 'archive'
                  ? 'bg-light-surface-container border-2 border-light-primary'
                  : 'bg-light-surface-container-low border border-light-outline-variant hover:bg-light-surface-container'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[22px] ${
                  format === 'archive'
                    ? 'text-light-primary'
                    : 'text-light-on-surface-variant'
                }`}
              >
                folder_zip
              </span>
              <span className="font-title text-title-md text-light-on-surface">
                Archive
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant">
                Format complet .carnet
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={format === 'pdf'}
              onClick={() => setFormat('pdf')}
              className={`flex flex-col items-start gap-1.5 p-4 rounded-md text-left transition-colors ${
                format === 'pdf'
                  ? 'bg-light-surface-container border-2 border-light-primary'
                  : 'bg-light-surface-container-low border border-light-outline-variant hover:bg-light-surface-container'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[22px] ${
                  format === 'pdf'
                    ? 'text-light-primary'
                    : 'text-light-on-surface-variant'
                }`}
              >
                picture_as_pdf
              </span>
              <span className="font-title text-title-md text-light-on-surface">
                PDF
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant">
                Prêt à imprimer
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={format === 'markdown'}
              onClick={() => setFormat('markdown')}
              className={`flex flex-col items-start gap-1.5 p-4 rounded-md text-left transition-colors ${
                format === 'markdown'
                  ? 'bg-light-surface-container border-2 border-light-primary'
                  : 'bg-light-surface-container-low border border-light-outline-variant hover:bg-light-surface-container'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[22px] ${
                  format === 'markdown'
                    ? 'text-light-primary'
                    : 'text-light-on-surface-variant'
                }`}
              >
                description
              </span>
              <span className="font-title text-title-md text-light-on-surface">
                Texte
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant">
                Fichiers Markdown
              </span>
            </button>
          </div>
        </section>

        {/* Restore Section */}
        <section
          aria-label="Importer une sauvegarde"
          className="p-4 rounded-lg border border-dashed border-light-outline-variant flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[22px] text-light-on-surface-variant">
              upload_file
            </span>
            <div>
              <p className="font-label text-label-lg text-light-on-surface">
                Restaurer une sauvegarde
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Importer un fichier .carnet depuis cet appareil
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".carnet,.json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant transition-colors shrink-0 font-label text-label-lg"
          >
            Importer
          </button>
        </section>

        {/* Install on Device Card */}
        <PWAInstallButton variant="card" />

        {statusMessage && (
          <p className="px-4 py-2.5 rounded-md bg-sticky-mint text-light-on-surface font-body text-body-md flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-light-tertiary">
              check_circle
            </span>
            <span>{statusMessage}</span>
          </p>
        )}

        {errorMessage && (
          <p className="px-4 py-2.5 rounded-md bg-light-error-container text-light-on-error-container font-body text-body-md flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{errorMessage}</span>
          </p>
        )}

        {/* Footer */}
        <footer className="pt-3 border-t border-light-outline-variant flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant transition-colors font-label text-label-lg"
          >
            Fermer
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-full bg-light-primary text-light-on-primary shadow-sm hover:bg-light-primary-container transition-colors font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              download
            </span>
            <span>Exporter les carnets</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
