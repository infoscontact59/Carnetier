import React, { useState, useMemo } from 'react';

export interface CuratedImage {
  id: string;
  url: string;
  thumbnailUrl: string;
  title: string;
  category: string;
  photographer: string;
}

const CURATED_GALLERY: CuratedImage[] = [
  // Bois & Bibliothèque
  {
    id: 'wood-shelf-1',
    url: 'https://images.unsplash.com/photo-1507842229451-774b055375ec?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1507842229451-774b055375ec?auto=format&fit=crop&w=400&q=70',
    title: 'Bibliothèque ancienne en chêne massif',
    category: 'Bibliothèque & Bois',
    photographer: 'Alfons Morales',
  },
  {
    id: 'wood-texture-2',
    url: 'https://images.unsplash.com/photo-1546484396-fb3fc6f95f98?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1546484396-fb3fc6f95f98?auto=format&fit=crop&w=400&q=70',
    title: 'Planches de bois patiné rustique',
    category: 'Bibliothèque & Bois',
    photographer: 'Denise Jans',
  },
  {
    id: 'library-hall-3',
    url: 'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=400&q=70',
    title: 'Rayonnages de bibliothèque classique',
    category: 'Bibliothèque & Bois',
    photographer: 'Giammarco Boscaro',
  },

  // Papier Japonais & Washi
  {
    id: 'washi-paper-1',
    url: 'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=400&q=70',
    title: 'Texture papier artisanal fait-main',
    category: 'Papier japonais & Washi',
    photographer: 'Annie Spratt',
  },
  {
    id: 'craft-paper-2',
    url: 'https://images.unsplash.com/photo-1607344645866-009c320b5ab8?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1607344645866-009c320b5ab8?auto=format&fit=crop&w=400&q=70',
    title: 'Feuille de papier texturé crème',
    category: 'Papier japonais & Washi',
    photographer: 'Kelly Sikkema',
  },

  // Nature & Botanique
  {
    id: 'forest-nature-1',
    url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=400&q=70',
    title: 'Forêt verdoyante et rayons de soleil',
    category: 'Nature & Forêt',
    photographer: 'Sebastian Unrau',
  },
  {
    id: 'eucalyptus-leaves-2',
    url: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?auto=format&fit=crop&w=400&q=70',
    title: 'Feuillage d eucalyptus doux',
    category: 'Nature & Forêt',
    photographer: 'Evie S.',
  },
  {
    id: 'pressed-flowers-3',
    url: 'https://images.unsplash.com/photo-1508615039623-a25605d2b022?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1508615039623-a25605d2b022?auto=format&fit=crop&w=400&q=70',
    title: 'Herbier et fleurs séchées',
    category: 'Fleurs & Botanique',
    photographer: 'Scott Webb',
  },

  // Cuir & Reliure
  {
    id: 'leather-binding-1',
    url: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=400&q=70',
    title: 'Carnet relié en cuir ancien ouvert',
    category: 'Cuir & Reliure',
    photographer: 'Aaron Burden',
  },
  {
    id: 'vintage-leather-2',
    url: 'https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=400&q=70',
    title: 'Collection de livres anciens reliés',
    category: 'Cuir & Reliure',
    photographer: 'Jaredd Craig',
  },

  // Aquarelle & Art
  {
    id: 'watercolor-splash-1',
    url: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=400&q=70',
    title: 'Peinture aquarelle or et bleu nuit',
    category: 'Aquarelle & Art',
    photographer: 'Steve Johnson',
  },
  {
    id: 'abstract-terracotta-2',
    url: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?auto=format&fit=crop&w=400&q=70',
    title: 'Nuances terracotta et terre cuite',
    category: 'Aquarelle & Art',
    photographer: 'Geordanna Cordero',
  },

  // Bureau vintage & Écriture
  {
    id: 'vintage-desk-1',
    url: 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=400&q=70',
    title: 'Plume et encrier sur table d écrivain',
    category: 'Bureau vintage',
    photographer: 'Clark Young',
  },
  {
    id: 'coffee-notebook-2',
    url: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=400&q=70',
    title: 'Tasse de café chaud et notes matinales',
    category: 'Bureau vintage',
    photographer: 'Sixteen Miles Out',
  },

  // Voyage & Montagne
  {
    id: 'misty-mountain-1',
    url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=400&q=70',
    title: 'Sommets alpins dans la brume matinale',
    category: 'Montagne & Brume',
    photographer: 'Kalon',
  },
  {
    id: 'vintage-map-2',
    url: 'https://images.unsplash.com/photo-1524654458049-e36be0721fa2?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1524654458049-e36be0721fa2?auto=format&fit=crop&w=400&q=70',
    title: 'Carte du monde ancienne et boussole',
    category: 'Bureau vintage',
    photographer: 'Tamas Tuzes-Katai',
  },

  // Marbre & Minéral
  {
    id: 'marble-stone-1',
    url: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=1600&q=80',
    thumbnailUrl: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=400&q=70',
    title: 'Marbre veiné blanc et gris noble',
    category: 'Marbre & Dorures',
    photographer: 'Henry & Co.',
  },
];

const PRESET_CHIPS = [
  'Tous',
  'Bibliothèque & Bois',
  'Papier japonais & Washi',
  'Nature & Forêt',
  'Cuir & Reliure',
  'Aquarelle & Art',
  'Bureau vintage',
  'Fleurs & Botanique',
  'Montagne & Brume',
];

interface OnlineImageSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectImage: (imageUrl: string, caption?: string) => void;
  title?: string;
  context?: 'wallpaper' | 'cover' | 'illustration';
}

export const OnlineImageSearchModal: React.FC<OnlineImageSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectImage,
  title = 'Chercher une image en ligne',
  context = 'illustration',
}) => {
  const [selectedChip, setSelectedChip] = useState('Tous');
  const [searchQuery, setSearchQuery] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [previewError, setPreviewError] = useState(false);
  const [activeTab, setActiveTab] = useState<'gallery' | 'url'>('gallery');

  const filteredImages = useMemo(() => {
    let list = CURATED_GALLERY;

    if (selectedChip !== 'Tous') {
      list = list.filter((img) => img.category === selectedChip);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (img) =>
          img.title.toLowerCase().includes(q) ||
          img.category.toLowerCase().includes(q) ||
          img.photographer.toLowerCase().includes(q)
      );
    }

    return list;
  }, [selectedChip, searchQuery]);

  if (!isOpen) return null;

  const handleSelect = (url: string, caption?: string) => {
    onSelectImage(url, caption);
    onClose();
  };

  const handleCustomUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    handleSelect(customUrl.trim(), 'Image web importée');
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
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-[#FBF8F2] border border-[#D5C2AA] shadow-2xl text-[#2F241D] overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E7DAC7] flex items-center justify-between bg-[#F5ECE0]/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#98391D]/10 border border-[#98391D]/25 text-[#98391D] flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                {context === 'wallpaper' ? 'wallpaper' : context === 'cover' ? 'menu_book' : 'image'}
              </span>
            </div>
            <div>
              <h2 className="font-headline text-title-md font-bold text-[#2A1E17] leading-tight">
                {title}
              </h2>
              <p className="text-[12px] text-[#7B6A5E]">
                Photos haute résolution libres de droits (Unsplash, Wikimedia) ou lien direct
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

        {/* Tab switch */}
        <div className="px-5 pt-3 flex items-center justify-between border-b border-[#E7DAC7]/70 bg-[#FAF4EA]">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('gallery')}
              className={`pb-2.5 px-3 text-[13px] font-medium border-b-2 flex items-center gap-1.5 transition-colors ${
                activeTab === 'gallery'
                  ? 'border-[#98391D] text-[#98391D]'
                  : 'border-transparent text-[#7B6A5E] hover:text-[#2A1E17]'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">photo_library</span>
              <span>Galerie thématique</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('url')}
              className={`pb-2.5 px-3 text-[13px] font-medium border-b-2 flex items-center gap-1.5 transition-colors ${
                activeTab === 'url'
                  ? 'border-[#98391D] text-[#98391D]'
                  : 'border-transparent text-[#7B6A5E] hover:text-[#2A1E17]'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">link</span>
              <span>Lien URL direct</span>
            </button>
          </div>
          <span className="text-[11px] text-[#8C7B6F] hidden sm:inline">Libre de droits</span>
        </div>

        {/* Tab Content */}
        {activeTab === 'gallery' ? (
          <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
            {/* Search Input & Chips */}
            <div className="flex flex-col gap-2.5">
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-[#8C7B6F]">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher par mot-clé (ex: bois, cuir, papier, aquarelle, forêt...)"
                  className="w-full h-10 pl-9 pr-8 rounded-xl border border-[#D5C2AA] bg-white text-[13px] text-[#2F241D] placeholder:text-[#9F8F82] focus:outline-none focus:border-[#98391D] focus:ring-1 focus:ring-[#98391D] shadow-inner"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C7B6F] hover:text-[#2F241D]"
                  >
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                )}
              </div>

              {/* Chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-[12px]">
                {PRESET_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setSelectedChip(chip);
                      setSearchQuery('');
                    }}
                    className={`px-3 py-1 rounded-full whitespace-nowrap transition-colors border ${
                      selectedChip === chip
                        ? 'bg-[#98391D] text-white border-[#98391D] shadow-xs'
                        : 'bg-white/80 hover:bg-[#F2E5D4] text-[#5A483E] border-[#DAC6B0]'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Images Grid */}
            {filteredImages.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
                <span className="material-symbols-outlined text-[40px] text-[#BBA999]">
                  image_not_supported
                </span>
                <p className="text-[13px] text-[#7B6A5E]">
                  Aucune photo ne correspond à votre recherche "{searchQuery}".
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedChip('Tous');
                  }}
                  className="text-[12px] text-[#98391D] font-medium hover:underline"
                >
                  Réinitialiser les filtres
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {filteredImages.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => handleSelect(img.url, img.title)}
                    className="group relative flex flex-col rounded-xl overflow-hidden border border-[#DAC6B0] bg-white hover:border-[#98391D] hover:shadow-md transition-all text-left focus:outline-none focus:ring-2 focus:ring-[#98391D]"
                  >
                    <div className="w-full aspect-4/3 overflow-hidden bg-[#E9DDD0] relative">
                      <img
                        src={img.thumbnailUrl}
                        alt={img.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                        <span className="px-2.5 py-1 rounded-full bg-white/95 text-[#2A1E17] text-[11px] font-medium shadow-md flex items-center gap-1">
                          <span className="material-symbols-outlined text-[14px] text-[#98391D]">
                            check
                          </span>
                          Choisir
                        </span>
                      </div>
                    </div>
                    <div className="p-2 flex flex-col">
                      <span className="text-[11px] font-medium text-[#2A1E17] line-clamp-1">
                        {img.title}
                      </span>
                      <span className="text-[10px] text-[#8C7B6F]">Photo par {img.photographer}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Direct URL tab */
          <div className="p-6 flex flex-col gap-4">
            <p className="text-[13px] text-[#5A483E] leading-relaxed">
              Collez l'adresse web directe d'une image hébergée en ligne (format PNG, JPG ou WebP) :
            </p>

            <form onSubmit={handleCustomUrlSubmit} className="flex flex-col gap-3">
              <div className="flex gap-2">
                <input
                  type="url"
                  required
                  value={customUrl}
                  onChange={(e) => {
                    setCustomUrl(e.target.value);
                    setPreviewError(false);
                  }}
                  placeholder="https://images.unsplash.com/... ou https://exemple.com/photo.jpg"
                  className="flex-1 h-10 px-3.5 rounded-xl border border-[#D5C2AA] bg-white text-[13px] text-[#2F241D] placeholder:text-[#9F8F82] focus:outline-none focus:border-[#98391D]"
                />
                <button
                  type="submit"
                  disabled={!customUrl.trim() || previewError}
                  className="px-4 h-10 rounded-xl bg-[#98391D] text-white hover:bg-[#7D2E17] text-[12px] font-medium shadow-xs disabled:opacity-40 transition-colors shrink-0"
                >
                  Utiliser cette image
                </button>
              </div>

              {customUrl.trim() && (
                <div className="mt-2 p-3 rounded-xl border border-[#DAC6B0] bg-white flex flex-col gap-2">
                  <span className="text-[11px] font-medium text-[#7B6A5E]">Aperçu du lien :</span>
                  <div className="max-h-48 overflow-hidden rounded-lg bg-[#F5ECE0] flex items-center justify-center">
                    <img
                      src={customUrl}
                      alt="Aperçu personnalisé"
                      onError={() => setPreviewError(true)}
                      onLoad={() => setPreviewError(false)}
                      className="max-h-48 w-auto object-contain"
                    />
                  </div>
                  {previewError && (
                    <span className="text-[11px] text-red-600 flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">error</span>
                      Impossible de charger l'image depuis cette URL. Vérifiez le lien.
                    </span>
                  )}
                </div>
              )}
            </form>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#E7DAC7] bg-[#FAF4EA] flex items-center justify-between text-[11px] text-[#8C7B6F]">
          <span>Images libres de droit Unsplash & Wikimedia</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-[#D5C2AA] hover:bg-[#F2E5D4] text-[#5A483E] transition-colors"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
