import { create } from "zustand";

const AUTH_STORAGE_KEY = "newsroom.auth.tokens";

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  hydrated: boolean;
  hydrate: () => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  clearTokens: () => void;
}

function readStoredTokens(): StoredTokens | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredTokens>;
    if (
      typeof parsed.accessToken === "string" &&
      typeof parsed.refreshToken === "string"
    ) {
      return {
        accessToken: parsed.accessToken,
        refreshToken: parsed.refreshToken,
      };
    }
  } catch {
    // Ignore malformed local storage
  }
  return null;
}

function writeStoredTokens(tokens: StoredTokens | null): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (tokens === null) {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(tokens));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: null,
  refreshToken: null,
  hydrated: false,

  hydrate: () => {
    if (get().hydrated) {
      return;
    }
    const stored = readStoredTokens();
    set({
      accessToken: stored?.accessToken ?? null,
      refreshToken: stored?.refreshToken ?? null,
      hydrated: true,
    });
  },

  setTokens: (accessToken, refreshToken) => {
    writeStoredTokens({ accessToken, refreshToken });
    set({ accessToken, refreshToken, hydrated: true });
  },

  clearTokens: () => {
    writeStoredTokens(null);
    set({ accessToken: null, refreshToken: null, hydrated: true });
  },
}));
