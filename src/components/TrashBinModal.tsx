import React, { useState } from 'react';
import { TrashedNotebookItem, BINDING_COLOR_STYLES } from '../types';

interface TrashBinModalProps {
  isOpen: boolean;
  trashedNotebooks: TrashedNotebookItem[];
  onClose: () => void;
  onRestoreNotebook: (notebookId: string) => void;
  onPermanentDeleteNotebook: (notebookId: string) => void;
  onEmptyTrash: () => void;
}

export const TrashBinModal: React.FC<TrashBinModalProps> = ({
  isOpen,
  trashedNotebooks,
  onClose,
  onRestoreNotebook,
  onPermanentDeleteNotebook,
  onEmptyTrash,
}) => {
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  if (!isOpen) return null;

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-light-surface-dim/75 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl bg-[#FBF8F2] border border-[#D5C2AA] shadow-2xl text-[#2F241D] overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E7DAC7] flex items-center justify-between bg-[#F5ECE0]/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#98391D]/10 border border-[#98391D]/25 text-[#98391D] flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">delete</span>
            </div>
            <div>
              <h2 className="font-headline text-title-md font-bold text-[#2A1E17] leading-tight">
                Corbeille des carnets
              </h2>
              <p className="text-[12px] text-[#7B6A5E]">
                Restaurez vos carnets supprimés ou effacez-les définitivement
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/10 inline-flex items-center justify-center text-[#7B6A5E] hover:text-[#2A1E17] transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* List or Empty State */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-3">
          {trashedNotebooks.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-16 h-16 rounded-full bg-[#EFE4D6] flex items-center justify-center text-[#A69384]">
                <span className="material-symbols-outlined text-[32px]">delete_sweep</span>
              </div>
              <div className="flex flex-col gap-1 max-w-xs">
                <span className="font-headline text-[15px] font-semibold text-[#2A1E17]">
                  La corbeille est vide
                </span>
                <p className="text-[12px] text-[#7B6A5E]">
                  Aucun carnet n'a été supprimé. Lorsque vous supprimez un carnet de votre étagère, il est mis en sécurité ici pour éviter toute perte accidentelle.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-[12px] text-[#7B6A5E] px-1">
                <span>
                  {trashedNotebooks.length} carnet{trashedNotebooks.length > 1 ? 's' : ''} en corbeille
                </span>
                {trashedNotebooks.length > 0 && !confirmEmpty && (
                  <button
                    type="button"
                    onClick={() => setConfirmEmpty(true)}
                    className="text-[#98391D] hover:underline flex items-center gap-1 font-medium"
                  >
                    <span className="material-symbols-outlined text-[15px]">delete_forever</span>
                    <span>Vider la corbeille</span>
                  </button>
                )}
              </div>

              {confirmEmpty && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[12px] text-red-900">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-red-600 shrink-0">
                      warning
                    </span>
                    <span>Voulez-vous supprimer définitivement tous les carnets de la corbeille ?</span>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmEmpty(false)}
                      className="px-2.5 py-1 rounded-lg border border-[#D5C2AA] bg-white text-[#5A483E] text-[11px]"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onEmptyTrash();
                        setConfirmEmpty(false);
                      }}
                      className="px-3 py-1 rounded-lg bg-red-600 text-white font-medium text-[11px] hover:bg-red-700"
                    >
                      Tout effacer
                    </button>
                  </div>
                </div>
              )}

              {trashedNotebooks.map(({ notebook, deletedAt }) => {
                const colorStyle = BINDING_COLOR_STYLES[notebook.bindingColor] || BINDING_COLOR_STYLES.terracotta;
                return (
                  <div
                    key={notebook.id}
                    className="p-3.5 rounded-xl bg-white border border-[#DAC6B0] shadow-xs hover:border-[#98391D]/50 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    {/* Notebook mini spine / preview & info */}
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-14 rounded-r-md rounded-l-xs shadow-sm flex items-center justify-center text-white shrink-0 relative overflow-hidden border border-black/15"
                        style={{ backgroundColor: colorStyle.accentHex }}
                      >
                        <div className="absolute left-1 inset-y-0 w-0.5 bg-black/20" />
                        <span className="material-symbols-outlined text-[16px] opacity-80">
                          auto_stories
                        </span>
                      </div>

                      <div className="flex flex-col">
                        <span className="font-headline text-[14px] font-bold text-[#2A1E17] leading-tight">
                          {notebook.title || 'Carnet sans titre'}
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-[#7B6A5E] mt-0.5">
                          <span className="px-1.5 py-0.5 rounded bg-[#F2E5D4] text-[#5A483E]">
                            {notebook.category}
                          </span>
                          <span>•</span>
                          <span>{notebook.pages.length} page{notebook.pages.length > 1 ? 's' : ''}</span>
                        </div>
                        <span className="text-[10px] text-[#9F8F82] mt-0.5">
                          Supprimé le {formatDate(deletedAt)}
                        </span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => onRestoreNotebook(notebook.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#98391D] text-white hover:bg-[#7D2E17] text-[12px] font-medium flex items-center gap-1.5 shadow-2xs transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px]">restore</span>
                        <span>Restaurer</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPermanentDeleteNotebook(notebook.id)}
                        title="Supprimer définitivement"
                        className="w-8 h-8 rounded-lg hover:bg-red-500/10 text-[#8C7B6F] hover:text-red-600 flex items-center justify-center transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px]">delete_forever</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#E7DAC7] bg-[#FAF4EA] flex items-center justify-between text-[11px] text-[#8C7B6F]">
          <span>Carnetier — Sauvegarde sécurisée</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-[#D5C2AA] hover:bg-[#F2E5D4] text-[#5A483E] font-medium transition-colors"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
