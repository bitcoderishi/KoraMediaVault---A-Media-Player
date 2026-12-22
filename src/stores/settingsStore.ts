import { create } from "zustand";
import { tauriApi } from "../services/tauriApi";
import type { AppSettings } from "../types/media";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "light",
  defaultSpeed: 1.0,
  subtitleFontSize: 42,
  subtitleColor: "#FFFFFF",
  subtitleAutoLoad: true,
  preferredAudioLang: "eng",
  resumePlayback: true,
  eqPreset: "Flat",
  hasScannedPc: false,
};

interface SettingsState {
  settings: AppSettings;
  loaded: boolean;
  loadSettings: () => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

function applyLightTheme() {
  const root = document.documentElement;
  root.classList.remove("dark");
  root.setAttribute("data-theme", "light");
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,

  loadSettings: async () => {
    applyLightTheme();
    try {
      const s = await tauriApi.getSettings();
      set({ settings: { ...s, theme: "light" }, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  updateSettings: async (partial) => {
    applyLightTheme();
    const next: AppSettings = { ...get().settings, ...partial, theme: "light" };
    set({ settings: next });
    try {
      await tauriApi.saveSettings(next);
    } catch (e) {
      console.error("Failed to save settings:", e);
    }
  },
}));
