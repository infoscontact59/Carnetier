import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'inline' | 'card';
  iconOnly?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'inline',
  iconOnly = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const shareUrl =
    typeof window !== 'undefined'
      ? window.location.origin.replace('ais-dev-', 'ais-pre-')
      : 'https://ais-pre-vyevobiyjhdh7phvel3iro-48301418657.europe-west3.run.app';

  const shareText = `Bonjour ! Voici l'application Carnetier pour prendre des notes et faire des croquis.\n\n1. Clique sur ce lien pour l'ouvrir :\n${shareUrl}\n\n2. Pour l'avoir comme une vraie application sur ton écran (sans rien télécharger) :\n• Sur iPhone ou iPad : ouvre le lien dans Safari, appuie sur le bouton Partager (carré avec une flèche vers le haut), puis choisis « Sur l'écran d'accueil ».\n• Sur téléphone ou tablette Android : ouvre le lien dans Chrome, appuie sur les 3 petits points (⋮) en haut à droite, puis « Ajouter à l'écran d'accueil » ou « Installer l'application ».\n• Sur ordinateur (Windows ou Mac) : ouvre le lien dans Chrome ou Edge, puis clique sur la petite flèche/écran en haut à droite de la barre d'adresse (« Installer »).\n\nAstuce : si le lien s'ouvre dans WhatsApp, SMS ou ta messagerie, appuie d'abord sur « Ouvrir dans le navigateur / Safari / Chrome ».`;

  const handleCopyShareGuide = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareText);
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2600);
      }
    } catch {
      // Ignore clipboard failures
    }
  };

  if (isInstalled && variant === 'card') {
    return (
      <div className="p-4 rounded-lg bg-sticky-mint border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-[22px] text-light-tertiary">
            verified
          </span>
          <p className="font-body text-body-md text-light-on-surface">
            Carnetier est installé sur cet appareil.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-on-surface"
        >
          <span className="material-symbols-outlined text-[16px]">share</span>
          <span>Partager &amp; Mode d&apos;emploi</span>
        </button>
      </div>
    );
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'inline' ? (
        <button
          type="button"
          onClick={isInstallable ? handleAction : () => setShowGuide(true)}
          title={
            isInstallable
              ? "Installer l'application"
              : isInstalled
                ? "Partager l'application"
                : "Installer ou partager l'application"
          }
          aria-label={
            isInstallable
              ? "Installer l'application"
              : isInstalled
                ? "Partager l'application"
                : "Installer ou partager l'application"
          }
          className={
            iconOnly
              ? 'inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary transition-colors shrink-0'
              : 'inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary font-label text-label-sm transition-colors whitespace-nowrap shrink-0'
          }
        >
          <span className="material-symbols-outlined text-[16px]">
            {isInstalled ? 'menu_book' : 'install_desktop'}
          </span>
          {!iconOnly && (
            <span>
              {isInstallable
                ? "Installer l'app"
                : isInstalled
                  ? "Partager l'app"
                  : "Installer / Aide"}
            </span>
          )}
        </button>
      ) : (
        <div className="p-4 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[22px] text-light-primary">
              install_mobile
            </span>
            <div>
              <p className="font-label text-label-lg text-light-on-surface">
                Installer ou partager l&apos;application
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Accès hors ligne, icône dédiée et mode d&apos;emploi facile à envoyer.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center justify-center min-h-[44px] px-4 py-2.5 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary transition-colors font-label text-label-sm whitespace-nowrap"
            >
              Mode d&apos;emploi
            </button>
            {isInstallable && (
              <button
                type="button"
                onClick={handleAction}
                className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors font-label text-label-lg whitespace-nowrap"
              >
                Installer
              </button>
            )}
          </div>
        </div>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-light-surface-dim/80 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-6 flex flex-col gap-4 my-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="pwa-guide-title"
                  className="font-headline text-headline-md text-light-on-surface"
                >
                  Mode d&apos;emploi &amp; Partage facile
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Aucun fichier à télécharger : il suffit d&apos;ouvrir le lien.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low border border-light-outline-variant shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2">
              <span className="font-label text-label-sm text-light-primary">
                Partager à un proche (par SMS, WhatsApp ou e-mail)
              </span>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Copiez ce message tout prêt contenant le lien et les 3 étapes simples :
              </p>
              <button
                type="button"
                onClick={handleCopyShareGuide}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-full bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {copiedShare ? 'check' : 'content_copy'}
                </span>
                <span>
                  {copiedShare
                    ? 'Lien et mode d’emploi copiés !'
                    : 'Copier le lien + mode d’emploi'}
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-3 font-body text-body-md text-light-on-surface-variant">
              {isIOS ? (
                <div className="p-3.5 rounded-lg bg-sticky-butter/60 border border-light-outline-variant">
                  <p className="font-label text-label-lg text-light-on-surface mb-1">
                    Sur votre iPhone ou iPad (Safari) :
                  </p>
                  <ol className="flex flex-col gap-1.5 list-decimal pl-5">
                    <li>
                      Appuyez sur le bouton <strong>Partager</strong> (carré avec une
                      flèche vers le haut).
                    </li>
                    <li>
                      Descendez dans la liste et touchez{' '}
                      <strong>Sur l&apos;écran d&apos;accueil</strong>.
                    </li>
                    <li>
                      Touchez <strong>Ajouter</strong> en haut à droite.
                    </li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="p-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant">
                    <p>
                      <strong>1. iPhone / iPad (Safari) :</strong> appuyez sur{' '}
                      <strong>Partager</strong> (carré avec une flèche) puis{' '}
                      <strong>Sur l&apos;écran d&apos;accueil</strong>.
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant">
                    <p>
                      <strong>2. Mobile / Tablette Android (Chrome) :</strong> appuyez sur
                      les 3 points <strong>⋮</strong> en haut à droite, puis{' '}
                      <strong>Installer l&apos;application</strong> ou{' '}
                      <strong>Ajouter à l&apos;écran d&apos;accueil</strong>.
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant">
                    <p>
                      <strong>3. Ordinateur PC / Mac (Chrome ou Edge) :</strong> cliquez
                      sur l&apos;icône d&apos;installation tout à droite dans la barre
                      d&apos;adresse (en haut), puis sur <strong>Installer</strong>.
                    </p>
                  </div>
                </>
              )}
              <p className="font-body text-label-sm text-light-on-surface-variant">
                Astuce : si le lien s&apos;ouvre dans WhatsApp, SMS ou votre boîte mail,
                touchez d&apos;abord « Ouvrir dans Safari / Chrome ».
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-1 w-full min-h-[44px] rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-variant transition-colors"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  );
};
