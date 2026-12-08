/**
 * CARNETIER - Client de Synchronisation Cloud & Authentification Multi-utilisateurs
 * Compatible avec l'API PHP 8.4 Obambu (https://carnetier.placevendonne.fr/api)
 * et le serveur local de développement.
 */

import { LooseStickyNote, Notebook } from '../types';

export interface CloudUser {
  id: string;
  email: string;
  display_name: string;
  plan: 'free' | 'pro' | 'unlimited';
  ai_quota_used: number;
  ai_quota_limit: number;
  created_at?: string;
}

const TOKEN_KEY = 'carnetier_auth_token_v1';
const USER_KEY = 'carnetier_auth_user_v1';
const LAST_SYNC_KEY = 'carnetier_last_cloud_sync_v1';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): CloudUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredSession(token: string, user: CloudUser): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (err) {
    console.warn('Impossible de sauvegarder la session locale:', err);
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(LAST_SYNC_KEY);
  } catch {
    // Ignore
  }
}

export function getLastSyncTime(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

export function setLastSyncTime(isoDate: string): void {
  try {
    localStorage.setItem(LAST_SYNC_KEY, isoDate);
  } catch {
    // Ignore
  }
}

// 1. Inscription d'un nouvel utilisateur
export async function registerCloudUser(
  email: string,
  password: string,
  displayName?: string
): Promise<{ user: CloudUser; token: string }> {
  const res = await fetch('/api/auth.php?action=register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, display_name: displayName }),
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Erreur lors de la création du compte.');
  }

  setStoredSession(data.token, data.user);
  return { user: data.user, token: data.token };
}

// 2. Connexion d'un utilisateur existant
export async function loginCloudUser(
  email: string,
  password: string
): Promise<{ user: CloudUser; token: string }> {
  const res = await fetch('/api/auth.php?action=login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Email ou mot de passe incorrect.');
  }

  setStoredSession(data.token, data.user);
  return { user: data.user, token: data.token };
}

// 3. Récupérer les données depuis le Cloud (Pull)
export async function fetchCloudNotebooks(): Promise<{
  notebooks: Notebook[];
  looseStickies: LooseStickyNote[];
  settings?: any;
  user: CloudUser;
}> {
  const token = getStoredToken();
  if (!token) {
    throw new Error('Non connecté.');
  }

  const res = await fetch('/api/sync.php', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    if (res.status === 401) {
      clearStoredSession();
    }
    throw new Error(data.error || 'Erreur de synchronisation Cloud.');
  }

  if (data.user) {
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
  }
  setLastSyncTime(data.syncedAt || new Date().toISOString());

  return {
    notebooks: data.notebooks || [],
    looseStickies: data.looseStickies || [],
    settings: data.settings || null,
    user: data.user,
  };
}

// 4. Envoyer les données vers le Cloud (Push)
export async function pushCloudNotebooks(
  notebooks: Notebook[],
  looseStickies: LooseStickyNote[],
  settings?: any
): Promise<string> {
  const token = getStoredToken();
  if (!token) {
    return '';
  }

  const res = await fetch('/api/sync.php', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      notebooks,
      looseStickies,
      settings,
    }),
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    if (res.status === 401) {
      clearStoredSession();
    }
    throw new Error(data.error || 'Erreur lors de la sauvegarde Cloud.');
  }

  const syncTime = data.syncedAt || new Date().toISOString();
  setLastSyncTime(syncTime);
  return syncTime;
}

// 5. Envoyer uniquement les préférences visuelles (Décor) vers le Cloud
export async function pushCloudSettings(settings: any): Promise<string> {
  const token = getStoredToken();
  if (!token) return '';

  const res = await fetch('/api/sync.php', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ settings }),
  });

  const data = await res.json();
  if (!res.ok || !data.success) {
    if (res.status === 401) {
      clearStoredSession();
    }
    throw new Error(data.error || 'Erreur lors de la sauvegarde du décor.');
  }

  return data.syncedAt || new Date().toISOString();
}
