import { create } from "zustand";
import { tauriApi } from "../services/tauriApi";
import { useSettingsStore } from "./settingsStore";
import { usePlayerStore } from "./playerStore";
import type {
  ActiveView,
  FolderCounts,
  MediaItem,
  MediaType,
  PcScanProgressEvent,
  PlaySpaceFolder,
  RecentlyPlayedItem,
  ScanProgressEvent,
  SortField,
  ViewMode,
} from "../types/media";

interface LibraryState {
  folders: PlaySpaceFolder[];
  selectedFolderId: number | null;
  selectedVideoFolderId: number | null;
  typeFilter: MediaType | null;
  folderCounts: FolderCounts;
  items: MediaItem[];
  currentPhoto: MediaItem | null;
  photoList: MediaItem[];
  recentlyPlayed: RecentlyPlayedItem[];
  resumeItems: MediaItem[];
  folderSearch: string;
  globalSearch: string;
  sortBy: SortField;
  sortDesc: boolean;
  viewMode: ViewMode;
  activeView: ActiveView;
  leftPaneCollapsed: boolean;
  rightPaneCollapsed: boolean;
  scanProgress: Record<number, ScanProgressEvent>;
  pcScanProgress: PcScanProgressEvent | null;
  loading: boolean;
  error: string | null;

  setActiveView: (view: ActiveView) => void;
  toggleLeftPane: () => void;
  toggleRightPane: () => void;
  setRightPaneCollapsed: (collapsed: boolean) => void;
  openPhoto: (photo: MediaItem, list?: MediaItem[]) => void;
  setSelectedFolderId: (id: number | null) => Promise<void>;
  setSelectedVideoFolderId: (id: number | null) => void;
  setTypeFilter: (type: MediaType | null, force?: boolean) => Promise<void>;
  setFolderSearch: (q: string) => Promise<void>;
  setGlobalSearch: (q: string) => Promise<void>;
  setSort: (sortBy: SortField, sortDesc?: boolean) => Promise<void>;
  setViewMode: (mode: ViewMode) => void;
  setScanProgress: (ev: ScanProgressEvent) => void;
  setPcScanProgress: (ev: PcScanProgressEvent) => void;

  loadFolders: () => Promise<void>;
  scanPc: () => Promise<void>;
  cancelPcScan: () => Promise<void>;
  removeFile: (path: string) => Promise<void>;
  clearLibrary: () => Promise<void>;
  refreshItems: () => Promise<void>;
  refreshHistory: () => Promise<void>;
  clearError: () => void;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  folders: [],
  selectedFolderId: null,
  selectedVideoFolderId: null,
  typeFilter: null,
  folderCounts: { audioCount: 0, videoCount: 0, photoCount: 0 },
  items: [],
  currentPhoto: null,
  photoList: [],
  recentlyPlayed: [],
  resumeItems: [],
  folderSearch: "",
  globalSearch: "",
  sortBy: "name",
  sortDesc: false,
  viewMode: "grid",
  activeView: "library",
  leftPaneCollapsed: false,
  rightPaneCollapsed: true,
  scanProgress: {},
  pcScanProgress: null,
  loading: false,
  error: null,

  setActiveView: (view) => set({ activeView: view }),
  toggleLeftPane: () => set((s) => ({ leftPaneCollapsed: !s.leftPaneCollapsed })),
  toggleRightPane: () => set((s) => ({ rightPaneCollapsed: !s.rightPaneCollapsed })),
  setRightPaneCollapsed: (collapsed) => set({ rightPaneCollapsed: collapsed }),

  openPhoto: (photo, list) => {
    const allPhotos =
      list?.filter((i) => i.mediaType === "photo") ??
      get().items.filter((i) => i.mediaType === "photo");
    set({
      currentPhoto: photo,
      photoList: allPhotos.length > 0 ? allPhotos : [photo],
      activeView: "photo",
    });
  },

  setSelectedFolderId: async (id) => {
    set({ selectedFolderId: id, typeFilter: null, selectedVideoFolderId: null, activeView: "library" });
    await get().refreshItems();
  },

  setSelectedVideoFolderId: (id) => set({ selectedVideoFolderId: id }),

  setTypeFilter: async (type, force = false) => {
    const current = get().typeFilter;
    const next = force ? type : current === type ? null : type;
    set({ typeFilter: next, selectedVideoFolderId: null, activeView: "library" });
    await get().refreshItems();
  },

  setFolderSearch: async (q) => {
    set({ folderSearch: q });
    await get().refreshItems();
  },

  setGlobalSearch: async (q) => {
    set({ globalSearch: q });
    if (q.trim().length > 0) {
      set({ activeView: "library", selectedVideoFolderId: null });
    }
    await get().refreshItems();
  },

  setSort: async (sortBy, sortDesc) => {
    const cur = get();
    const nextDesc = sortDesc !== undefined ? sortDesc : cur.sortBy === sortBy ? !cur.sortDesc : false;
    set({ sortBy, sortDesc: nextDesc });
    await get().refreshItems();
  },

  setViewMode: (mode) => set({ viewMode: mode }),

  setScanProgress: (ev) => {
    set((state) => {
      const next = { ...state.scanProgress };
      if (ev.done) {
        delete next[ev.folderId];
      } else {
        next[ev.folderId] = ev;
      }
      return { scanProgress: next };
    });
  },

  setPcScanProgress: (ev) => {
    if (ev.done) {
      set({ pcScanProgress: null });
      useSettingsStore.getState().loadSettings();
      get().loadFolders();
      usePlayerStore
        .getState()
        .showToast(
          ev.newAdded > 0
            ? `Sync complete: added ${ev.newAdded} new file(s)`
            : "Media Vault is up to date."
        );
    } else {
      set({ pcScanProgress: ev });
    }
  },

  scanPc: async () => {
    try {
      set({
        activeView: "library",
        pcScanProgress: {
          scanning: true,
          checked: 0,
          audioFound: 0,
          videoFound: 0,
          photoFound: 0,
          newAdded: 0,
          currentPath: "Preparing PC scan...",
          done: false,
        },
      });
      await tauriApi.scanPc();
    } catch (e) {
      set({ error: String(e), pcScanProgress: null });
    }
  },

  cancelPcScan: async () => {
    try {
      await tauriApi.cancelPcScan();
    } catch (e) {
      set({ error: String(e) });
    }
  },

  removeFile: async (path) => {
    try {
      await tauriApi.removeFile(path);
      await get().refreshItems();
    } catch (e) {
      set({ error: String(e) });
    }
  },

  clearLibrary: async () => {
    try {
      await tauriApi.clearLibrary();
      await useSettingsStore.getState().updateSettings({ hasScannedPc: false });
      await get().loadFolders();
    } catch (e) {
      set({ error: String(e) });
    }
  },

  loadFolders: async () => {
    try {
      const folders = await tauriApi.listFolders();
      set({ folders, selectedFolderId: null });
      await get().refreshItems();
    } catch (e) {
      set({ error: String(e) });
    }
  },

  refreshItems: async () => {
    const { typeFilter, folderSearch, globalSearch, sortBy, sortDesc } = get();
    const isGlobal = globalSearch.trim().length > 0;
    const effectiveSearch = isGlobal ? globalSearch : folderSearch;

    set({ loading: true });
    try {
      const [items, counts] = await Promise.all([
        tauriApi.queryMedia({
          folderId: null,
          mediaType: typeFilter,
          search: effectiveSearch,
          sortBy,
          sortDesc,
        }),
        tauriApi.getFolderCounts(null),
      ]);
      set({ items, folderCounts: counts, loading: false });
    } catch (e) {
      set({ error: String(e), loading: false });
    }
  },

  refreshHistory: async () => {
    try {
      const [recentlyPlayed, resumeItems] = await Promise.all([
        tauriApi.getRecentlyPlayed(50),
        tauriApi.getResumeItems(15),
      ]);
      set({ recentlyPlayed, resumeItems });
    } catch (e) {
      set({ error: String(e) });
    }
  },

  clearError: () => set({ error: null }),
}));
