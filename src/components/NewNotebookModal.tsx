import React, { useState } from 'react';
import {
  BINDING_COLOR_STYLES,
  BindingColor,
  PaperType,
  ShelfCategory,
} from '../types';

interface NewNotebookModalProps {
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    bindingColor: BindingColor;
    defaultPaper: PaperType;
    category: ShelfCategory;
  }) => void;
}

const BINDING_CHOICES: BindingColor[] = [
  'terracotta',
  'sage',
  'ochre',
  'slate',
  'plum',
  'teal',
];

const PAPER_CHOICES: Array<{ id: PaperType; label: string; icon: string }> = [
  { id: 'dotted', label: 'Pointillé', icon: 'grid_on' },
  { id: 'lined', label: 'Ligné', icon: 'notes' },
  { id: 'blank', label: 'Vierge', icon: 'crop_portrait' },
  { id: 'canvas', label: 'Tableau libre', icon: 'dashboard' },
];

const CATEGORY_CHOICES: ShelfCategory[] = [
  'Voyages & Lectures',
  'Vie quotidienne',
  'Idées & Projets',
];

export const NewNotebookModal: React.FC<NewNotebookModalProps> = ({
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('Carnet de voyage');
  const [bindingColor, setBindingColor] = useState<BindingColor>('sage');
  const [defaultPaper, setDefaultPaper] = useState<PaperType>('dotted');
  const [category, setCategory] = useState<ShelfCategory>('Voyages & Lectures');

  const colorStyle = BINDING_COLOR_STYLES[bindingColor];
  const activePaperMeta =
    PAPER_CHOICES.find((p) => p.id === defaultPaper) || PAPER_CHOICES[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || 'Nouveau carnet';
    onCreate({
      title: cleanTitle,
      bindingColor,
      defaultPaper,
      category,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 sm:px-6 py-6 bg-light-surface-dim/80 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-new-notebook-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-6 sm:p-8 flex flex-col gap-6 my-auto"
      >
        {/* Modal Header */}
        <header className="flex items-center justify-between gap-4">
          <div>
            <h2
              id="modal-new-notebook-title"
              className="font-headline text-headline-md text-light-on-surface"
            >
              Nouveau carnet
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Personnalisez sa tranche avant de le poser sur l&apos;étagère.
            </p>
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

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          {/* Top Preview + Title Input */}
          <div className="grid grid-cols-12 gap-5 sm:gap-6 items-center bg-light-surface-container-low p-5 rounded-lg border border-light-outline-variant">
            {/* Live Spine Preview */}
            <div className="col-span-12 sm:col-span-4 flex flex-col items-center">
              <div
                className={`relative flex flex-col items-center justify-between w-16 h-44 py-3 rounded-t-sm ${colorStyle.bgClass} ${colorStyle.textClass} book-shadow overflow-hidden transition-colors`}
              >
                <div className="w-full h-1 bg-black/20 shrink-0" />
                <span
                  className={`spine-text font-headline text-label-lg whitespace-nowrap px-1 max-h-[120px] truncate ${colorStyle.textClass}`}
                >
                  {title.trim() || 'Sans titre'}
                </span>
                <span
                  className={`material-symbols-outlined text-[16px] shrink-0 ${colorStyle.textClass}`}
                >
                  {activePaperMeta.icon}
                </span>
              </div>
              <div className="w-28 h-2.5 bg-shelf-oak rounded-t-sm" />
              <div className="w-28 h-2 bg-shelf-oak-edge rounded-b-sm" />
            </div>

            {/* Title & Binding Color */}
            <div className="col-span-12 sm:col-span-8 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="notebook-title-input"
                  className="font-label text-label-lg text-light-on-surface"
                >
                  Titre du carnet
                </label>
                <input
                  id="notebook-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex : Idées de recettes, Projets..."
                  className="w-full min-h-[44px] px-4 py-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-label text-label-lg text-light-on-surface">
                  Couleur de reliure
                </span>
                <div
                  className="flex flex-wrap items-center gap-2.5"
                  role="radiogroup"
                  aria-label="Couleur de reliure"
                >
                  {BINDING_CHOICES.map((color) => {
                    const meta = BINDING_COLOR_STYLES[color];
                    const selected = bindingColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={meta.label}
                        onClick={() => setBindingColor(color)}
                        className={`w-8 h-8 rounded-full ${meta.swatchClass} transition-transform ${
                          selected
                            ? 'ring-2 ring-light-primary ring-offset-2 ring-offset-light-surface-container-low scale-105'
                            : 'border border-light-outline-variant hover:scale-105'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Paper Type Selector */}
          <div className="flex flex-col gap-2.5">
            <span className="font-label text-label-lg text-light-on-surface">
              Type de papier par défaut
            </span>
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-3"
              role="radiogroup"
              aria-label="Type de papier"
            >
              {PAPER_CHOICES.map((paper) => {
                const selected = defaultPaper === paper.id;
                return (
                  <button
                    key={paper.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setDefaultPaper(paper.id)}
                    className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-md transition-colors ${
                      selected
                        ? 'bg-light-surface-container border-2 border-light-primary text-light-on-surface'
                        : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[22px] ${
                        selected ? 'text-light-primary' : ''
                      }`}
                    >
                      {paper.icon}
                    </span>
                    <span className="font-label text-label-sm">{paper.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Shelf / Category Selector */}
          <div className="flex flex-col gap-2.5">
            <span className="font-label text-label-lg text-light-on-surface">
              Étagère
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORY_CHOICES.map((cat) => {
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategory(cat)}
                    className={`inline-flex items-center min-h-[40px] px-4 py-2 rounded-full transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                        : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-high'
                    }`}
                  >
                    <span className="font-label text-label-lg">{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Modal Footer Actions */}
          <footer className="pt-3 border-t border-light-outline-variant flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant transition-colors font-label text-label-lg"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="inline-flex items-center justify-center min-h-[44px] px-6 py-2.5 rounded-full bg-light-primary text-light-on-primary shadow-sm hover:bg-light-primary-container transition-colors font-label text-label-lg"
            >
              Poser sur l&apos;étagère
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};
