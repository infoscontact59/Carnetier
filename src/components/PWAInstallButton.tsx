import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'inline' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'inline',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="p-4 rounded-lg bg-sticky-mint border border-light-outline-variant flex items-center gap-3">
          <span className="material-symbols-outlined text-[22px] text-light-tertiary">
            verified
          </span>
          <p className="font-body text-body-md text-light-on-surface">
            Carnetier est déjà installé comme application sur cet appareil.
          </p>
        </div>
      );
    }
    return null;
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
        isInstallable || isIOS ? (
          <button
            type="button"
            onClick={handleAction}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:border-light-primary hover:text-light-primary font-label text-label-sm transition-colors whitespace-nowrap shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]">
              install_desktop
            </span>
            <span>Installer l&apos;app</span>
          </button>
        ) : null
      ) : (
        <div className="p-4 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[22px] text-light-primary">
              install_mobile
            </span>
            <div>
              <p className="font-label text-label-lg text-light-on-surface">
                Installer sur cet appareil
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Accès hors ligne et icône dédiée sur PC, tablette ou mobile.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAction}
            className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-full bg-light-surface-container-high text-light-on-surface border border-light-outline-variant hover:bg-light-surface-variant transition-colors shrink-0 font-label text-label-lg whitespace-nowrap"
          >
            {isInstallable ? 'Installer' : 'Voir comment faire'}
          </button>
        </div>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-light-surface-dim/80 backdrop-blur-xs p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant shadow-xl p-6 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h3
                id="pwa-guide-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                Installer Carnetier
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low border border-light-outline-variant"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {isIOS ? (
              <ol className="flex flex-col gap-2 font-body text-body-md text-light-on-surface-variant list-decimal pl-5">
                <li>
                  Touchez le bouton <strong>Partager</strong> dans la barre de
                  Safari.
                </li>
                <li>
                  Faites défiler vers le bas et choisissez{' '}
                  <strong>Sur l&apos;écran d&apos;accueil</strong>.
                </li>
                <li>
                  Touchez <strong>Ajouter</strong> en haut à droite.
                </li>
              </ol>
            ) : (
              <div className="flex flex-col gap-3 font-body text-body-md text-light-on-surface-variant">
                <p>
                  <strong>Sur PC (Chrome ou Edge) :</strong> cliquez sur l&apos;icône
                  d&apos;installation dans la barre d&apos;adresse (en haut à droite) ou
                  ouvrez le menu du navigateur puis{' '}
                  <strong>Installer Carnetier</strong>.
                </p>
                <p>
                  <strong>Sur Android (Chrome) :</strong> ouvrez le menu ⋮ puis
                  touchez <strong>Ajouter à l&apos;écran d&apos;accueil</strong> ou{' '}
                  <strong>Installer l&apos;application</strong>.
                </p>
                <p>
                  <strong>Sur iPad / iPhone (Safari) :</strong> touchez{' '}
                  <strong>Partager</strong> puis{' '}
                  <strong>Sur l&apos;écran d&apos;accueil</strong>.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-1 w-full min-h-[44px] rounded-full bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};
