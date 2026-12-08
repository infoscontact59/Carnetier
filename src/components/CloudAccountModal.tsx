import React, { useState } from 'react';
import {
  CloudUser,
  clearStoredSession,
  loginCloudUser,
  registerCloudUser,
} from '../utils/cloudSync';

interface CloudAccountModalProps {
  isOpen: boolean;
  user: CloudUser | null;
  lastSyncTime: string | null;
  isSyncing: boolean;
  onClose: () => void;
  onUserChange: (user: CloudUser | null) => void;
  onApplyDecorToCloud?: () => void;
}

export const CloudAccountModal: React.FC<CloudAccountModalProps> = ({
  isOpen,
  user,
  lastSyncTime,
  isSyncing,
  onClose,
  onUserChange,
  onApplyDecorToCloud,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [decorNotice, setDecorNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'register') {
        const res = await registerCloudUser(email, password, displayName);
        onUserChange(res.user);
      } else {
        const res = await loginCloudUser(email, password);
        onUserChange(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    clearStoredSession();
    onUserChange(null);
  };

  const handleDecorSync = () => {
    if (onApplyDecorToCloud) {
      onApplyDecorToCloud();
      setDecorNotice('Ce décor sera désormais disponible pour vos autres appareils !');
      setTimeout(() => setDecorNotice(null), 4000);
    }
  };

  const formatLastSync = (iso: string | null) => {
    if (!iso) return 'Jamais';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-light-surface-dim/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-2xl p-6 flex flex-col gap-5 text-light-on-surface"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-light-outline-variant/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-light-primary/10 border border-light-primary/30 text-light-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                {user ? 'cloud_done' : 'cloud_sync'}
              </span>
            </div>
            <div>
              <h2 className="font-headline text-title-lg leading-tight">
                {user ? 'Mon Compte Carnetier' : 'Synchronisation Cloud'}
              </h2>
              <p className="text-[11px] text-light-on-surface-variant">
                {user ? `Connecté sur ${user.email}` : 'Synchronisez PC, tablette et smartphone'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-black/10 inline-flex items-center justify-center text-light-on-surface-variant transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* State A: User is logged in */}
        {user ? (
          <div className="flex flex-col gap-4">
            {/* Plan & Status Card */}
            <div className="p-4 rounded-xl bg-light-surface-container-low border border-light-outline-variant/80 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-medium text-body-md block">{user.display_name}</span>
                  <span className="text-[12px] text-light-on-surface-variant">{user.email}</span>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider ${
                    user.plan === 'pro' || user.plan === 'unlimited'
                      ? 'bg-light-tertiary/20 text-light-tertiary border border-light-tertiary/40'
                      : 'bg-light-surface-container-high text-light-on-surface border border-light-outline-variant'
                  }`}
                >
                  {user.plan === 'pro' ? 'Plan Pro' : user.plan === 'unlimited' ? 'Plan Illimité' : 'Plan Gratuit'}
                </span>
              </div>

              {/* AI Quota Bar */}
              <div className="flex flex-col gap-1 pt-1 border-t border-light-outline-variant/40">
                <div className="flex items-center justify-between text-[11px] text-light-on-surface-variant">
                  <span>Assistant vocal & IA Gemini :</span>
                  <span className="font-mono tabular-nums">
                    {user.ai_quota_used} / {user.ai_quota_limit} req
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-black/10 overflow-hidden">
                  <div
                    className="h-full bg-light-primary transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((user.ai_quota_used / Math.max(1, user.ai_quota_limit)) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              {/* Sync Status */}
              <div className="flex items-center justify-between text-[11px] text-light-on-surface-variant pt-1 border-t border-light-outline-variant/40">
                <span>Dernière synchro :</span>
                <span className="font-medium text-light-on-surface">
                  {isSyncing ? 'Synchronisation en cours...' : formatLastSync(lastSyncTime)}
                </span>
              </div>
            </div>

            {decorNotice && (
              <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/30 text-green-700 text-[12px] flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                <span>{decorNotice}</span>
              </div>
            )}

            {/* Auto-sync info & visual decor button */}
            <div className="flex flex-col gap-2.5">
              <div className="p-3 rounded-xl bg-light-primary/5 border border-light-primary/20 text-[12px] text-light-on-surface flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[18px] text-light-primary shrink-0 mt-0.5">
                  sync_saved_locally
                </span>
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium text-light-primary">Synchronisation automatique active</span>
                  <p className="text-[11px] text-light-on-surface-variant leading-relaxed">
                    Vos carnets, pages et post-its sont sauvegardés automatiquement en arrière-plan en continu.
                  </p>
                </div>
              </div>

              {onApplyDecorToCloud && (
                <button
                  type="button"
                  onClick={handleDecorSync}
                  className="w-full h-9 rounded-xl border border-light-outline-variant hover:border-light-primary hover:bg-light-surface-container text-light-on-surface font-label text-[12px] flex items-center justify-center gap-2 transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px] text-light-primary">
                    palette
                  </span>
                  <span>Appliquer ce décor à mes autres appareils</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleLogout}
                className="w-full h-8 text-light-on-surface-variant hover:text-light-error font-label text-[11px] hover:underline transition-colors mt-1"
              >
                Se déconnecter de cet appareil
              </button>
            </div>
          </div>
        ) : (
          /* State B: Login / Register Form */
          <div className="flex flex-col gap-4">
            {/* Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-1.5 rounded-lg text-label-sm font-medium transition-all ${
                  mode === 'login'
                    ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Se connecter
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`py-1.5 rounded-lg text-label-sm font-medium transition-all ${
                  mode === 'register'
                    ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Créer un compte
              </button>
            </div>

            <p className="text-[12px] text-light-on-surface-variant leading-relaxed">
              {mode === 'login'
                ? 'Connectez-vous pour retrouver vos carnets créés sur votre PC, tablette ou smartphone.'
                : 'Créez votre compte Carnetier pour sauvegarder et synchroniser vos étagères entre tous vos appareils.'}
            </p>

            {error && (
              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-600 text-[12px] flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px] shrink-0">error</span>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              {mode === 'register' && (
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-light-on-surface-variant">
                    Nom ou pseudonyme (facultatif)
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ex: Alexandre"
                    className="w-full h-9 px-3 rounded-lg border border-light-outline-variant bg-light-surface-container-low text-light-on-surface text-body-md focus:outline-light-primary"
                  />
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-light-on-surface-variant">
                  Adresse email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="votre.email@exemple.com"
                  className="w-full h-9 px-3 rounded-lg border border-light-outline-variant bg-light-surface-container-low text-light-on-surface text-body-md focus:outline-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-light-on-surface-variant">
                  Mot de passe
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Au moins 6 caractères"
                  className="w-full h-9 px-3 rounded-lg border border-light-outline-variant bg-light-surface-container-low text-light-on-surface text-body-md focus:outline-light-primary"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 mt-2 rounded-xl bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm font-medium flex items-center justify-center gap-2 shadow-xs transition-colors disabled:opacity-50"
              >
                {loading && <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>}
                <span>{mode === 'login' ? 'Connexion' : 'Créer mon compte'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
