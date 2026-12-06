import React, { useRef, useState } from 'react';
import {
  BINDING_COLOR_STYLES,
  BINDING_MATERIAL_OPTIONS,
  BindingColor,
  BindingMaterial,
  NotebookPersonalityId,
  PaperType,
  ShelfCategory,
} from '../types';
import {
  NOTEBOOK_PERSONALITIES,
  getPersonalityMeta,
} from '../utils/notebookAssistant';
import {
  DEFAULT_MATERIAL_BY_COLOR,
  getOakPlankEdgeStyle,
  getOakPlankTopStyle,
  getSpinePhotoStyle,
} from '../utils/materials';
import { compressImageFileToDataUrl } from '../utils/storage';

interface NewNotebookModalProps {
  categories: string[];
  defaultCategory?: ShelfCategory;
  onAddCategory: (name: string) => void;
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    bindingColor: BindingColor;
    bindingMaterial: BindingMaterial;
    coverPhotoDataUrl?: string;
    defaultPaper: PaperType;
    category: ShelfCategory;
    startCompletelyBlank: boolean;
    personalityId: NotebookPersonalityId;
    customInstruction: string;
  }) => void;
}

const BINDING_CHOICES: BindingColor[] = [
  'terracotta',
  'sage',
  'ochre',
  'slate',
  'plum',
  'teal',
  'cream',
];

const PAPER_CHOICES: Array<{ id: PaperType; label: string; icon: string }> = [
  { id: 'dotted', label: 'Pointillé', icon: 'grid_on' },
  { id: 'lined', label: 'Ligné', icon: 'notes' },
  { id: 'blank', label: 'Vierge', icon: 'crop_portrait' },
];

export const NewNotebookModal: React.FC<NewNotebookModalProps> = ({
  categories,
  defaultCategory,
  onAddCategory,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('Carnet de voyage');
  const [bindingColor, setBindingColor] = useState<BindingColor>('sage');
  const [bindingMaterial, setBindingMaterial] = useState<BindingMaterial>('linen');
  const [hasManualMaterial, setHasManualMaterial] = useState(false);
  const [coverPhotoDataUrl, setCoverPhotoDataUrl] = useState<string | undefined>(
    undefined
  );
  const [coverPhotoError, setCoverPhotoError] = useState<string | null>(null);
  const [defaultPaper, setDefaultPaper] = useState<PaperType>('dotted');
  const [category, setCategory] = useState<ShelfCategory>(
    defaultCategory && categories.includes(defaultCategory)
      ? defaultCategory
      : categories[0] || ''
  );
  const [startCompletelyBlank, setStartCompletelyBlank] = useState<boolean>(false);
  const [personalityId, setPersonalityId] =
    useState<NotebookPersonalityId>('classic');
  const [customInstruction, setCustomInstruction] = useState('');
  const [addingShelf, setAddingShelf] = useState(false);
  const [newShelfName, setNewShelfName] = useState('');
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const activePersonalityMeta = getPersonalityMeta(personalityId);

  const colorStyle = BINDING_COLOR_STYLES[bindingColor];
  const activePaperMeta =
    PAPER_CHOICES.find((p) => p.id === defaultPaper) || PAPER_CHOICES[0];

  const useBookplate =
    Boolean(coverPhotoDataUrl) ||
    bindingMaterial !== 'smooth' ||
    bindingColor === 'sage' ||
    bindingColor === 'slate' ||
    bindingColor === 'ochre';

  const handleColorPick = (color: BindingColor) => {
    setBindingColor(color);
    setCoverPhotoDataUrl(undefined);
    if (!hasManualMaterial) {
      setBindingMaterial(DEFAULT_MATERIAL_BY_COLOR[color]);
    }
  };

  const handleMaterialPick = (material: BindingMaterial) => {
    setHasManualMaterial(true);
    setCoverPhotoDataUrl(undefined);
    setBindingMaterial(material);
  };

  const handleCoverPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCoverPhotoError(null);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 480, 0.8);
      setCoverPhotoDataUrl(dataUrl);
    } catch {
      setCoverPhotoError('Impossible de charger cette photo.');
    }
  };

  const handlePaperSelect = (paperId: PaperType) => {
    setDefaultPaper(paperId);
    if (paperId === 'blank') {
      setStartCompletelyBlank(true);
    }
  };

  const handleCreateShelf = () => {
    const clean = newShelfName.trim();
    if (!clean) return;
    onAddCategory(clean);
    setCategory(clean);
    setNewShelfName('');
    setAddingShelf(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || 'Nouveau carnet';
    onCreate({
      title: cleanTitle,
      bindingColor,
      bindingMaterial,
      coverPhotoDataUrl,
      defaultPaper,
      category,
      startCompletelyBlank,
      personalityId,
      customInstruction: customInstruction.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 sm:px-6 py-6 bg-light-surface-dim/80 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <input
        ref={coverFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleCoverPhotoChange}
        className="hidden"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-new-notebook-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-6 sm:p-8 flex flex-col gap-5 my-auto"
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
              Personnalisez sa reliure avant de le poser sur l&apos;étagère.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {/* Top Preview + Title Input */}
          <div className="grid grid-cols-12 gap-5 sm:gap-6 items-center bg-light-surface-container-low p-5 rounded-lg border border-light-outline-variant">
            {/* Live Photorealistic Spine Preview */}
            <div className="col-span-12 sm:col-span-4 flex flex-col items-center">
              <div
                style={getSpinePhotoStyle(bindingColor, bindingMaterial, coverPhotoDataUrl)}
                className={`relative flex flex-col items-center justify-between w-16 h-48 pt-2 pb-2 rounded-t-[6px] rounded-b-[2px] ${colorStyle.textClass} ${
                  colorStyle.hasBorder
                    ? 'border border-light-outline-variant'
                    : 'border-l border-white/20 border-r border-black/25'
                } book-shadow transition-all`}
              >
                <span
                  aria-hidden="true"
                  className="book-pages-top w-[82%] h-2 -mt-3 mb-1 rounded-t-[2px] border-x border-t border-black/15 shrink-0"
                />
                <span
                  aria-hidden="true"
                  className="book-spine-3d pointer-events-none absolute inset-0 rounded-t-[6px] rounded-b-[2px]"
                />
                <span
                  aria-hidden="true"
                  className="relative z-10 w-full h-1 border-y border-black/20 bg-white/15 shrink-0"
                />

                <div className="relative z-10 flex-1 w-full flex items-center justify-center py-1 px-1 overflow-hidden">
                  {useBookplate ? (
                    <span className="inline-flex items-center justify-center px-1 py-2 rounded-[3px] bg-light-surface/95 text-light-on-surface border border-shelf-oak-edge/60 shadow-inner max-h-[116px]">
                      <span className="spine-text font-headline text-label-sm whitespace-nowrap max-h-[104px] truncate">
                        {title.trim() || 'Sans titre'}
                      </span>
                    </span>
                  ) : (
                    <span
                      className={`spine-text font-headline text-label-lg whitespace-nowrap px-1 max-h-[116px] truncate ${colorStyle.textClass}`}
                    >
                      {title.trim() || 'Sans titre'}
                    </span>
                  )}
                </div>

                <div className="relative z-10 w-full flex flex-col items-center gap-1 shrink-0">
                  <span
                    className={`material-symbols-outlined text-[15px] ${
                      coverPhotoDataUrl
                        ? 'text-white drop-shadow'
                        : bindingColor === 'cream'
                          ? 'text-light-on-surface-variant'
                          : colorStyle.textClass
                    }`}
                  >
                    {activePaperMeta.icon}
                  </span>
                  <span
                    aria-hidden="true"
                    className="w-full h-1 border-y border-black/20 bg-white/15"
                  />
                </div>
              </div>
              <div
                style={getOakPlankTopStyle()}
                className="w-32 h-3 rounded-t-sm border-t border-white/30"
              />
              <div
                style={getOakPlankEdgeStyle()}
                className="w-32 h-2 rounded-b-sm shelf-shadow"
              />
            </div>

            {/* Title, Color, Material & Photo */}
            <div className="col-span-12 sm:col-span-8 flex flex-col gap-3.5">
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
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface">
                  Couleur de reliure
                </span>
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="radiogroup"
                  aria-label="Couleur de reliure"
                >
                  {BINDING_CHOICES.map((color) => {
                    const meta = BINDING_COLOR_STYLES[color];
                    const selected = !coverPhotoDataUrl && bindingColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={meta.label}
                        title={meta.label}
                        onClick={() => handleColorPick(color)}
                        className={`w-7 h-7 rounded-full ${meta.swatchClass} transition-transform ${
                          selected
                            ? 'ring-2 ring-light-primary ring-offset-2 ring-offset-light-surface-container-low scale-105'
                            : 'border border-light-outline-variant hover:scale-105'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Matière &amp; photo
                  </span>
                  {coverPhotoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverPhotoDataUrl(undefined)}
                      className="font-label text-xs text-light-error hover:underline"
                    >
                      Retirer la photo
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {BINDING_MATERIAL_OPTIONS.map((mat) => {
                    const selected = !coverPhotoDataUrl && bindingMaterial === mat.id;
                    return (
                      <button
                        key={mat.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleMaterialPick(mat.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-xs transition-colors ${
                          selected
                            ? 'bg-light-inverse-surface text-light-inverse-on-surface'
                            : 'bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:border-light-primary'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          {mat.icon}
                        </span>
                        <span>{mat.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => coverFileInputRef.current?.click()}
                    title="Importer une photo personnelle pour la tranche"
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label text-xs transition-colors ${
                      coverPhotoDataUrl
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:border-light-primary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      add_photo_alternate
                    </span>
                    <span>Photo...</span>
                  </button>
                </div>
                {coverPhotoError && (
                  <p className="font-body text-xs text-light-error">{coverPhotoError}</p>
                )}
              </div>
            </div>
          </div>

          {/* Paper Type Selector */}
          <div className="flex flex-col gap-2.5">
            <span className="font-label text-label-lg text-light-on-surface">
              Type de papier par défaut
            </span>
            <div
              className="grid grid-cols-3 gap-3"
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
                    onClick={() => handlePaperSelect(paper.id)}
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

            {/* Option: Pure blank page without pre-filled blocks */}
            <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={startCompletelyBlank}
                onChange={(e) => setStartCompletelyBlank(e.target.checked)}
                className="w-4 h-4 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
              />
              <span className="font-body text-body-md text-light-on-surface-variant">
                Page de départ complètement vierge (sans tuiles « À noter », « Croquis » ou Post-it)
              </span>
            </label>
          </div>

          {/* Notebook Personality Selector */}
          <div className="flex flex-col gap-2.5 bg-light-surface-container-low p-4 rounded-lg border border-light-outline-variant">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-lg text-light-on-surface inline-flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[18px] text-light-primary">
                  psychology
                </span>
                <span>Personnalité du carnet (Rôle / Assistant)</span>
              </span>
            </div>
            <div
              className="grid grid-cols-2 sm:grid-cols-3 gap-2"
              role="radiogroup"
              aria-label="Personnalité du carnet"
            >
              {NOTEBOOK_PERSONALITIES.map((role) => {
                const selected = personalityId === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPersonalityId(role.id)}
                    title={role.shortDesc}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                      selected
                        ? 'bg-light-inverse-surface text-light-inverse-on-surface shadow-xs'
                        : 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary'
                    }`}
                  >
                    <span
                      className="material-symbols-outlined text-[17px] shrink-0"
                      style={{ color: selected ? undefined : role.accentHex }}
                    >
                      {role.icon}
                    </span>
                    <span className="font-label text-xs truncate">{role.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="font-body text-xs text-light-on-surface-variant">
              {activePersonalityMeta.shortDesc}
            </p>
            <textarea
              rows={2}
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder={activePersonalityMeta.placeholderInstruction}
              aria-label="Instruction personnalisée pour l'assistant de ce carnet"
              className="w-full px-3 py-2 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-body text-xs sm:text-sm text-light-on-surface placeholder:text-light-outline focus:outline-none focus:border-light-primary resize-none"
            />
          </div>

          {/* Shelf / Category Selector */}
          <div className="flex flex-col gap-2.5">
            <span className="font-label text-label-lg text-light-on-surface">
              Étagère
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {categories.map((cat) => {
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

              {addingShelf ? (
                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newShelfName}
                    onChange={(e) => setNewShelfName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCreateShelf();
                      }
                    }}
                    placeholder="Nom de l'étagère..."
                    className="h-10 w-40 px-3.5 rounded-full bg-light-surface-container-lowest border border-light-primary font-body text-body-md text-light-on-surface focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCreateShelf}
                    className="h-10 px-3.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingShelf(true)}
                  className="inline-flex items-center gap-1 min-h-[40px] px-3.5 py-2 rounded-full border border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary transition-colors font-label text-label-sm"
                >
                  <span className="material-symbols-outlined text-[16px]">add</span>
                  <span>Nouvelle étagère</span>
                </button>
              )}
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
