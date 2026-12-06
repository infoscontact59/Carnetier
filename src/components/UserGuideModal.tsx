import React, { useEffect, useState } from 'react';

interface UserGuideModalProps {
  onClose: () => void;
  onOpenNewNotebook?: () => void;
}

interface GuideStep {
  icon: string;
  title: string;
  description: string;
  tip?: string;
}

interface GuideChapter {
  id: string;
  label: string;
  icon: string;
  heading: string;
  intro: string;
  steps: GuideStep[];
}

const GUIDE_CHAPTERS: GuideChapter[] = [
  {
    id: 'shelf',
    label: 'Étagère',
    icon: 'menu_book',
    heading: "Prendre en main vos étagères",
    intro:
      'Votre bibliothèque présente toutes vos étagères en chêne classées par thème. Touchez un carnet pour ouvrir ses fiches et ses commandes principales.',
    steps: [
      {
        icon: 'bookmarks',
        title: 'Nouvelle étagère et nouveaux carnets',
        description:
          'Le bouton « + » en haut à droite crée une nouvelle étagère. Pour poser un nouveau carnet sur une étagère précise, touchez l’emplacement en pointillés « + » directement sur sa planche.',
      },
      {
        icon: 'touch_app',
        title: 'Ouvrir un carnet et Principales commandes',
        description:
          'Touchez un carnet pour afficher ses fiches et la barre « Principales commandes » (déplaçable par sa poignée et réductible avec la flèche du haut). Double-cliquez sur un carnet pour ouvrir directement sa page.',
        tip: 'Cliquez sur × à côté du titre du carnet pour le refermer et retrouver toutes vos étagères.',
      },
      {
        icon: 'swap_horiz',
        title: 'Réorganiser les carnets et ajuster la largeur',
        description:
          'Maintenez la tranche d’un carnet pour le déplacer vers la gauche ou la droite. Quand un carnet est ouvert, glissez le bord droit de son étagère pour ajuster sa largeur.',
      },
      {
        icon: 'palette',
        title: 'Reliures, fond par étagère et fond de l’appli',
        description:
          'L’icône palette dans Principales commandes personnalise la reliure d’un carnet (matière photo ou photo personnelle). Cliquez sur l’icône image sous chaque étagère pour lui donner son propre fond, et ouvrez Réglages en haut pour choisir le fond de l’application.',
      },
      {
        icon: 'auto_awesome',
        title: 'Post-its en vrac et classement intelligent',
        description:
          'Sous vos étagères, créez plusieurs Post-its rapides au clavier ou au stylet puis cliquez sur « Classer dans mes carnets ». Chaque note s’envole automatiquement à la fin du carnet le plus pertinent, avec une option d’annulation pendant 5 secondes.',
      },
    ],
  },
  {
    id: 'page',
    label: 'Carnet',
    icon: 'edit_note',
    heading: 'Écrire, épingler et dessiner dans une page',
    intro:
      'Le mode Carnet réunit vos notes rapides, Post-its colorés, listes à cocher et croquis au stylet dans une interface épurée à base d’icônes.',
    steps: [
      {
        icon: 'sticky_note_2',
        title: 'Post-its, listes et croquis mobiles',
        description:
          'Ajoutez un Post-it coloré, une liste à cocher ou une zone de croquis depuis la barre du bas, puis saisissez leur poignée pour les déplacer librement sur la feuille.',
        tip: 'Survolez une icône avec la souris pour afficher son nom exact.',
      },
      {
        icon: 'draw',
        title: 'Stylet, surligneur et gomme',
        description:
          'Sélectionnez Stylo, Surligneur ou Gomme dans la barre du bas pour annoter ou dessiner directement par-dessus toute la page.',
      },
      {
        icon: 'open_in_full',
        title: 'Papier, dimensions et import intelligent',
        description:
          'Alternez entre papier Pointillé, Ligné ou Vierge, élargissez la feuille depuis la barre du haut et importez un ou plusieurs documents (.pdf, .txt, .docx, .md). Gemini crée automatiquement une fiche cartonnée de synthèse en début de carnet (3 points clés, dates, Q&R) avec un mini-chat limité à ces documents.',
      },
      {
        icon: 'drag_indicator',
        title: 'Barre d’outils déplaçable',
        description:
          'Attrapez la poignée à points de la barre du bas pour la poser où vous voulez sur la page, puis utilisez l’icône Ancre pour la remettre en place.',
      },
      {
        icon: 'psychology',
        title: 'Personnalité et Assistant du carnet',
        description:
          'Attribuez un rôle à chaque carnet (Cuisine, Journal, Projet, Roman, ou consigne sur mesure) puis ouvrez « Assistant du carnet » en haut pour analyser toutes ses pages, appliquer des actions (liste de courses, tâches...) et faire apparaître ses marque-pages colorés sur l’étagère.',
      },
    ],
  },
  {
    id: 'courrier',
    label: 'Courrier',
    icon: 'article',
    heading: 'Mettre en page un courrier A4',
    intro:
      'Besoin d’un vrai traitement de texte ? Basculez en un clic sur Courrier pour composer et mettre en forme un document A4 prêt à partager.',
    steps: [
      {
        icon: 'format_bold',
        title: 'Ruban complet de mise en forme',
        description:
          'Choisissez les titres, la police, la taille, l’alignement, les listes à puces ou numérotées, le gras, l’italique, le souligné et les couleurs d’encre ou de surlignage.',
      },
      {
        icon: 'mark_email_read',
        title: 'Modèle courrier & synchronisation',
        description:
          'Utilisez les icônes Modèle courrier pour insérer Expéditeur, Destinataire et date du jour, ou Réimporter notes pour actualiser le document à partir de votre fiche Carnet.',
      },
      {
        icon: 'picture_as_pdf',
        title: 'Exporter en .doc, PDF ou imprimer',
        description:
          'Téléchargez directement un fichier Word (.doc), un PDF A4 propre, lancez l’impression ou ouvrez un brouillon d’e-mail depuis les icônes de la barre du haut.',
      },
    ],
  },
  {
    id: 'voice',
    label: 'Voix & Hors-ligne',
    icon: 'volume_up',
    heading: 'Lecture vocale, dictée et sauvegarde',
    intro:
      'Gagnez du temps avec la voix de votre navigateur et gardez la main sur vos données, même sans connexion.',
    steps: [
      {
        icon: 'volume_up',
        title: 'Écouter et dicter au micro',
        description:
          'En mode Carnet ou Courrier, touchez l’icône haut-parleur pour écouter votre texte à voix haute en français, ou l’icône micro pour écrire en parlant.',
        tip: 'Ces fonctions utilisent les outils vocaux intégrés à votre navigateur (Chrome, Edge, Safari...).',
      },
      {
        icon: 'offline_pin',
        title: 'Sauvegarde automatique dans le navigateur',
        description:
          'Vos carnets sont enregistrés automatiquement en temps réel dans la mémoire locale de votre navigateur sur cet appareil (accessible hors connexion). Vous pouvez aussi installer Carnetier depuis les Réglages.',
        tip: 'Attention : effacer « Cookies et autres données de site » dans votre navigateur remet cette mémoire locale à zéro (vider uniquement le cache ou l’historique conserve vos carnets).',
      },
      {
        icon: 'folder_zip',
        title: 'Archive de secours (.carnet) dans Téléchargements',
        description:
          'Ouvrez Sauvegarde et export pour enregistrer un vrai fichier de secours (.carnet ou Markdown) dans votre dossier Téléchargements. Conservez-le avant tout grand nettoyage du navigateur ou changement d’appareil pour tout restaurer en un clic.',
      },
    ],
  },
];

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  onClose,
  onOpenNewNotebook,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const currentChapter = GUIDE_CHAPTERS[activeIndex];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-3 sm:px-6 py-4 bg-light-surface-dim/80 backdrop-blur-xs overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-guide-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-5 sm:p-7 flex flex-col gap-5 my-auto"
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[21px]">
                menu_book
              </span>
            </div>
            <div className="min-w-0">
              <h2
                id="modal-guide-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                Mode d&apos;emploi de Carnetier
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                L&apos;essentiel en 4 étapes pour écrire, organiser et exporter vos carnets.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le mode d'emploi"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-low text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </header>

        {/* Chapter Navigation Tabs */}
        <nav
          aria-label="Chapitres du mode d'emploi"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-light-outline-variant/70"
        >
          {GUIDE_CHAPTERS.map((chapter, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={chapter.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-current={isActive ? 'step' : undefined}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg font-label text-label-sm whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary shadow-xs'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {chapter.icon}
                </span>
                <span>
                  {idx + 1}. {chapter.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Active Chapter Body */}
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h3 className="font-headline text-title-lg text-light-on-surface">
              0{activeIndex + 1}. {currentChapter.heading}
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              {currentChapter.intro}
            </p>
          </div>

          <ul className="flex flex-col divide-y divide-light-outline-variant/50 rounded-lg bg-light-surface-container-low border border-light-outline-variant/80">
            {currentChapter.steps.map((step) => (
              <li key={step.title} className="p-3.5 sm:p-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-primary flex items-center justify-center shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {step.icon}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <h4 className="font-title text-title-md text-light-on-surface">
                    {step.title}
                  </h4>
                  <p className="font-body text-body-md text-light-on-surface-variant leading-snug text-pretty">
                    {step.description}
                  </p>
                  {step.tip && (
                    <p className="font-mono text-[12px] text-light-tertiary pt-1">
                      Astuce : {step.tip}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Footer Pagination & Quick Action */}
        <footer className="pt-2 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 min-h-[40px] px-3.5 py-2 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant disabled:opacity-35 font-label text-label-sm transition-colors whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                chevron_left
              </span>
              <span>Précédent</span>
            </button>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums px-1">
              {activeIndex + 1} / {GUIDE_CHAPTERS.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onOpenNewNotebook && activeIndex === 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewNotebook();
                }}
                className="inline-flex items-center gap-1 min-h-[40px] px-4 py-2 rounded-full bg-light-surface-container-low text-light-primary border border-light-outline-variant hover:border-light-primary font-label text-label-sm transition-colors whitespace-nowrap shrink-0"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  add
                </span>
                <span>Créer un carnet</span>
              </button>
            )}

            {activeIndex < GUIDE_CHAPTERS.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setActiveIndex((i) => Math.min(GUIDE_CHAPTERS.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1 min-h-[40px] px-5 py-2 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm transition-colors whitespace-nowrap shrink-0"
              >
                <span>Suivant</span>
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  chevron_right
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 min-h-[40px] px-5 py-2 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm transition-colors whitespace-nowrap shrink-0"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  check
                </span>
                <span>Compris, c&apos;est parti</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};
