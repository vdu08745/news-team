import { create } from "zustand";

const ACTIVE_PROJECT_KEY = "newsroom.activeProjectId";

interface WorkspaceState {
  activeProjectId: string | null;
  sidebarCollapsed: boolean;
  hydrateProject: () => void;
  setActiveProjectId: (projectId: string | null) => void;
  toggleSidebar: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  activeProjectId: null,
  sidebarCollapsed: false,

  hydrateProject: () => {
    if (typeof window === "undefined") {
      return;
    }
    try {
      const saved = window.localStorage.getItem(ACTIVE_PROJECT_KEY);
      if (saved) {
        set({ activeProjectId: saved });
      }
    } catch {
      // Ignore storage access errors
    }
  },

  setActiveProjectId: (projectId) => {
    if (typeof window !== "undefined") {
      try {
        if (projectId) {
          window.localStorage.setItem(ACTIVE_PROJECT_KEY, projectId);
        } else {
          window.localStorage.removeItem(ACTIVE_PROJECT_KEY);
        }
      } catch {
        // Ignore storage access errors
      }
    }
    set({ activeProjectId: projectId });
  },

  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
}));
