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
    heading: "Prendre en main l'étagère",
    intro:
      'Votre bibliothèque réunit tous vos carnets au même endroit. Rangez-les, classez-les et gardez l’écran épuré quand tout est fermé.',
    steps: [
      {
        icon: 'touch_app',
        title: 'Ouvrir ou refermer un carnet',
        description:
          'Touchez un carnet pour afficher ses fiches et ses actions, ou double-cliquez dessus pour entrer directement en écriture. Cliquez sur × près du titre pour le ranger sur l’étagère.',
        tip: 'Lorsque tous les carnets sont fermés, seule l’étagère reste visible.',
      },
      {
        icon: 'swap_horiz',
        title: 'Réorganiser vos carnets',
        description:
          'Maintenez la tranche d’un carnet et faites-la glisser vers la gauche ou la droite pour changer sa place sur la planche en bois.',
      },
      {
        icon: 'tune',
        title: 'Fond du mur, largeur et mini-étagère',
        description:
          'Tirez la discrète poignée sur le bord droit de l’étagère pour ajuster sa largeur. Ouvrez le menu Réglages pour personnaliser le fond du mur (couleur, lambris ou photo) ou activer la mini-étagère.',
      },
      {
        icon: 'bookmarks',
        title: 'Étagères par thème',
        description:
          'Créez vos propres étagères avec « + Étagère ». Pour supprimer une étagère avec ×, une confirmation vous propose de déplacer d’abord les carnets qu’elle contient.',
      },
    ],
  },
  {
    id: 'page',
    label: 'Notes',
    icon: 'edit_note',
    heading: 'Écrire et dessiner dans une fiche',
    intro:
      'Chaque page combine traitement de texte rapide, dessin au stylet ou au doigt, listes à cocher et fiches croquis.',
    steps: [
      {
        icon: 'format_bold',
        title: 'Mise en forme du texte',
        description:
          'Écrivez librement sur la feuille puis utilisez le ruban pour mettre en gras, italique, souligner, surligner, changer la police, la taille ou la couleur d’encre.',
      },
      {
        icon: 'draw',
        title: 'Stylet, surligneur et gomme',
        description:
          'Sélectionnez Stylo, Surligneur ou Gomme dans la barre du bas pour annoter ou dessiner directement par-dessus toute la feuille.',
      },
      {
        icon: 'checklist',
        title: 'Listes à cocher et croquis mobiles',
        description:
          'Ajoutez une liste à cocher ou une zone de croquis, puis saisissez leur poignée pour les déplacer sur la feuille. Vous pouvez aussi agrandir la feuille en largeur ou vers le bas.',
      },
      {
        icon: 'upload_file',
        title: 'Style de papier et import',
        description:
          'Alternez entre papier Pointillé, Ligné ou Vierge, et importez un document existant (.txt, .docx, .doc, .html, .rtf) directement dans la page.',
      },
    ],
  },
  {
    id: 'courrier',
    label: 'Courrier',
    icon: 'article',
    heading: 'Mettre en page un courrier A4',
    intro:
      'Le mode Courrier transforme vos notes en véritable document A4 prêt à être envoyé, téléchargé ou imprimé.',
    steps: [
      {
        icon: 'mark_email_read',
        title: 'Modèle courrier en un clic',
        description:
          'Cliquez sur « Modèle courrier » dans le ruban pour insérer automatiquement les mentions Expéditeur, Destinataire, la date du jour et la formule de politesse.',
      },
      {
        icon: 'sync',
        title: 'Synchroniser avec vos notes',
        description:
          'À tout moment, cliquez sur « Réimporter notes » pour actualiser votre courrier à partir du texte écrit dans la fiche.',
      },
      {
        icon: 'picture_as_pdf',
        title: 'Exporter en .doc, PDF ou imprimer',
        description:
          'Téléchargez directement un fichier Word (.doc), un PDF prêt à partager, lancez l’impression ou préparez un e-mail depuis la barre du haut.',
      },
    ],
  },
  {
    id: 'canvas',
    label: 'Tableau libre',
    icon: 'dashboard',
    heading: 'Organiser vos idées sur le Tableau libre',
    intro:
      'Un espace visuel pour épingler des post-its, poser des blocs de texte et tracer des schémas librement.',
    steps: [
      {
        icon: 'sticky_note_2',
        title: 'Post-its et blocs de texte',
        description:
          'Ajoutez des post-its (changez leur couleur avec la palette) et des blocs de note depuis la barre du bas.',
      },
      {
        icon: 'open_with',
        title: 'Déplacer librement les éléments',
        description:
          'Attrapez la barre « Déplacer » en haut d’un post-it, ou activez l’outil Déplacement libre dans la barre du bas pour réorganiser tout le tableau au doigt.',
      },
      {
        icon: 'drag_indicator',
        title: 'Barres d’outils déplaçables',
        description:
          'Dans tous les éditeurs, saisissez la poignée à points d’une barre ou d’un ruban pour le poser où vous voulez sur l’écran, puis utilisez l’ancre pour le remettre en place.',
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
          'En mode Page ou Courrier, cliquez sur « Lire » pour écouter votre texte à voix haute en français, ou sur « Dicter » pour écrire en parlant.',
        tip: 'Ces fonctions utilisent les outils vocaux intégrés à votre navigateur (Chrome, Edge, Safari...).',
      },
      {
        icon: 'offline_pin',
        title: 'Fonctionne hors connexion',
        description:
          'Vos carnets sont sauvegardés automatiquement sur votre appareil. Vous pouvez aussi installer Carnetier sur votre téléphone ou ordinateur depuis les réglages.',
      },
      {
        icon: 'folder_zip',
        title: 'Archive de secours (.carnet)',
        description:
          'Dans Sauvegarde & export, téléchargez une copie complète au format .carnet pour la conserver en sécurité ou la restaurer sur un autre appareil.',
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
                L&apos;essentiel en 5 étapes pour écrire, organiser et exporter vos carnets.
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
