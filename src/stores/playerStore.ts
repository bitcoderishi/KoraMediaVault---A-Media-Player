import { create } from "zustand";
import { tauriApi } from "../services/tauriApi";
import { useSettingsStore } from "./settingsStore";
import { useLibraryStore } from "./libraryStore";
import type { MediaItem, MediaTrack, MpvStatusSnapshot, RepeatMode } from "../types/media";

export const EQ_PRESETS: Record<string, string> = {
  Flat: "",
  "Bass Boost": "equalizer=f=60:width_type=h:width=80:g=6,equalizer=f=170:width_type=h:width=120:g=4",
  Vocal: "equalizer=f=1000:width_type=h:width=800:g=4,equalizer=f=3000:width_type=h:width=1200:g=5",
  Rock: "equalizer=f=80:width_type=h:width=80:g=5,equalizer=f=1000:width_type=h:width=500:g=-2,equalizer=f=8000:width_type=h:width=2500:g=5",
  Jazz: "equalizer=f=120:width_type=h:width=100:g=3,equalizer=f=2000:width_type=h:width=800:g=2,equalizer=f=10000:width_type=h:width=3000:g=3",
  Electronic: "equalizer=f=50:width_type=h:width=60:g=6,equalizer=f=10000:width_type=h:width=3000:g=5",
};

interface PlayerState {
  engineStatus: MpvStatusSnapshot | null;
  currentMedia: MediaItem | null;
  queue: MediaItem[];
  queueIndex: number;
  playingFromQueue: boolean;
  audioContextList: MediaItem[];
  audioContextIndex: number;
  videoPlaylist: MediaItem[];
  videoIndex: number;
  paused: boolean;
  timePos: number;
  duration: number;
  volume: number;
  muted: boolean;
  speed: number;
  shuffle: boolean;
  repeat: RepeatMode;
  tracks: MediaTrack[];
  sidecarSubtitles: string[];
  subtitleDelay: number;
  aspectRatio: string;
  abLoopA: number | null;
  abLoopB: number | null;
  eqPreset: string;
  sleepTimerEndsAt: number | null;
  isFullscreen: boolean;
  isMiniPlayer: boolean;
  queueOpen: boolean;
  videoDrawer: "sub" | "audio" | "speed" | "aspect" | null;
  lastError: string | null;
  toastMessage: string | null;

  initEngine: () => Promise<void>;
  playMedia: (
    item: MediaItem,
    contextList?: MediaItem[],
    resumeFromSaved?: boolean,
    fromQueueIndex?: number
  ) => Promise<void>;
  togglePause: () => Promise<void>;
  setPaused: (paused: boolean) => Promise<void>;
  seek: (seconds: number, relative?: boolean) => Promise<void>;
  setVolume: (vol: number) => Promise<void>;
  toggleMute: () => Promise<void>;
  setSpeed: (speed: number) => Promise<void>;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  playNext: (autoTriggered?: boolean) => Promise<void>;
  playPrevious: () => Promise<void>;
  enqueue: (items: MediaItem[], playNext?: boolean) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (from: number, to: number) => void;
  clearQueue: () => void;
  refreshTracks: () => Promise<void>;
  setAudioTrack: (trackId: number) => Promise<void>;
  setSubtitleTrack: (trackId: number | null) => Promise<void>;
  addSubtitleFile: (path: string) => Promise<void>;
  setSubtitleDelay: (delay: number) => Promise<void>;
  setAspectRatio: (ratio: string) => Promise<void>;
  setAbLoopPoint: (which: "A" | "B" | "clear") => Promise<void>;
  setEqPreset: (preset: string) => Promise<void>;
  setSleepTimer: (minutes: number | null) => void;
  takeScreenshot: () => Promise<void>;
  setQueueOpen: (open: boolean) => void;
  setVideoDrawer: (drawer: "sub" | "audio" | "speed" | "aspect" | null) => void;
  setFullscreen: (fs: boolean) => void;
  setMiniPlayer: (mini: boolean) => void;
  showToast: (msg: string) => void;
  clearError: () => void;
  onMpvProperty: (name: string, value: unknown) => void;
  onMpvFileLoaded: () => Promise<void>;
  onMpvEndFile: (eof: boolean, error: string | null) => void;
}

let lastSavedPosTime = 0;

export const usePlayerStore = create<PlayerState>((set, get) => ({
  engineStatus: null,
  currentMedia: null,
  queue: [],
  queueIndex: -1,
  playingFromQueue: false,
  audioContextList: [],
  audioContextIndex: -1,
  videoPlaylist: [],
  videoIndex: -1,
  paused: true,
  timePos: 0,
  duration: 0,
  volume: 85,
  muted: false,
  speed: 1.0,
  shuffle: false,
  repeat: "off",
  tracks: [],
  sidecarSubtitles: [],
  subtitleDelay: 0,
  aspectRatio: "-1",
  abLoopA: null,
  abLoopB: null,
  eqPreset: "Flat",
  sleepTimerEndsAt: null,
  isFullscreen: false,
  isMiniPlayer: false,
  queueOpen: false,
  videoDrawer: null,
  lastError: null,
  toastMessage: null,

  initEngine: async () => {
    try {
      const status = await tauriApi.playerInit();
      const s = useSettingsStore.getState().settings;
      set({
        engineStatus: status,
        speed: s.defaultSpeed || 1.0,
        eqPreset: s.eqPreset || "Flat",
      });
      if (status.available) {
        await tauriApi.playerSetVolume(get().volume);
        await tauriApi.playerSetSpeed(s.defaultSpeed || 1.0);
        await tauriApi.playerSetSubtitleStyle(s.subtitleFontSize, s.subtitleColor);
        const af = EQ_PRESETS[s.eqPreset || "Flat"] ?? "";
        if (af) await tauriApi.playerSetEqFilter(af);
      }
    } catch (e) {
      set({ lastError: String(e) });
    }
  },

  playMedia: async (item, contextList, resumeFromSaved = true, fromQueueIndex) => {
    const settings = useSettingsStore.getState().settings;
    let nextQueue = get().queue;
    let nextQueueIdx = get().queueIndex;
    let nextPlayingFromQueue = get().playingFromQueue;
    let nextAudioCtx = get().audioContextList;
    let nextAudioCtxIdx = get().audioContextIndex;
    let nextVideoList = get().videoPlaylist;
    let nextVideoIdx = get().videoIndex;

    if (item.mediaType === "audio") {
      if (fromQueueIndex !== undefined && fromQueueIndex >= 0 && fromQueueIndex < nextQueue.length) {
        nextPlayingFromQueue = true;
        nextQueueIdx = fromQueueIndex;
      } else {
        nextPlayingFromQueue = false;
        const audioList = contextList?.filter((i) => i.mediaType === "audio");
        if (audioList && audioList.length > 0) {
          nextAudioCtx = audioList;
          nextAudioCtxIdx = nextAudioCtx.findIndex((a) => a.path === item.path);
          if (nextAudioCtxIdx === -1) {
            nextAudioCtx = [item];
            nextAudioCtxIdx = 0;
          }
        } else {
          const found = nextAudioCtx.findIndex((a) => a.path === item.path);
          if (found >= 0) {
            nextAudioCtxIdx = found;
          } else {
            nextAudioCtx = [item];
            nextAudioCtxIdx = 0;
          }
        }
      }
    } else if (item.mediaType === "video") {
      const vidList = contextList?.filter((i) => i.mediaType === "video");
      if (vidList && vidList.length > 0) {
        nextVideoList = vidList;
        nextVideoIdx = nextVideoList.findIndex((v) => v.path === item.path);
      } else {
        const found = nextVideoList.findIndex((v) => v.path === item.path);
        if (found === -1) {
          nextVideoList = [item];
          nextVideoIdx = 0;
        } else {
          nextVideoIdx = found;
        }
      }
    }

    let startSec: number | null = null;
    if (resumeFromSaved && settings.resumePlayback) {
      try {
        const saved = await tauriApi.getPosition(item.path);
        if (saved && saved > 3 && (!item.duration || saved < item.duration - 5)) {
          startSec = saved;
        }
      } catch {
        // ignore
      }
    }

    set({
      currentMedia: item,
      queue: nextQueue,
      queueIndex: nextQueueIdx,
      playingFromQueue: nextPlayingFromQueue,
      audioContextList: nextAudioCtx,
      audioContextIndex: nextAudioCtxIdx,
      videoPlaylist: nextVideoList,
      videoIndex: nextVideoIdx,
      paused: false,
      timePos: startSec ?? 0,
      duration: item.duration ?? 0,
      abLoopA: null,
      abLoopB: null,
      subtitleDelay: 0,
      videoDrawer: null,
      lastError: null,
    });

    if (item.mediaType === "video") {
      useLibraryStore.getState().setActiveView("player");
    }

    try {
      if (get().engineStatus?.available) {
        await tauriApi.playerLoad({
          path: item.path,
          startSeconds: startSec,
          isAudio: item.mediaType === "audio",
          title: item.title,
          artist: item.artist,
          album: item.album,
          duration: item.duration,
          coverPath: item.coverPath,
        });
        await tauriApi.playerSetSpeed(get().speed);
        const sidecars =
          item.mediaType === "video" ? await tauriApi.detectSidecarSubtitles(item.path) : [];
        set({ sidecarSubtitles: sidecars });
        setTimeout(() => {
          get().refreshTracks();
          // Apply preferred audio language if available
          const prefLang = settings.preferredAudioLang.trim().toLowerCase();
          if (prefLang) {
            const match = get().tracks.find(
              (t) => t.trackType === "audio" && t.lang?.toLowerCase().startsWith(prefLang)
            );
            if (match && !match.selected) {
              get().setAudioTrack(match.id);
            }
          }
        }, 350);
      }
      useLibraryStore.getState().refreshHistory();
    } catch (e) {
      set({ lastError: String(e), paused: true });
    }
  },

  togglePause: async () => {
    const next = !get().paused;
    set({ paused: next });
    if (get().engineStatus?.available) {
      await tauriApi.playerSetPaused(next).catch((e) => set({ lastError: String(e) }));
    }
  },

  setPaused: async (paused) => {
    set({ paused });
    if (get().engineStatus?.available) {
      await tauriApi.playerSetPaused(paused).catch((e) => set({ lastError: String(e) }));
    }
  },

  seek: async (seconds, relative = false) => {
    const cur = get().timePos;
    const dur = get().duration;
    const next = relative ? Math.max(0, Math.min(dur || 99999, cur + seconds)) : seconds;
    set({ timePos: next });
    if (get().engineStatus?.available) {
      await tauriApi.playerSeek(seconds, relative).catch((e) => set({ lastError: String(e) }));
    }
  },

  setVolume: async (vol) => {
    const clamped = Math.max(0, Math.min(150, vol));
    set({ volume: clamped, muted: clamped === 0 });
    if (get().engineStatus?.available) {
      await tauriApi.playerSetVolume(clamped).catch(console.error);
    }
  },

  toggleMute: async () => {
    const next = !get().muted;
    set({ muted: next });
    if (get().engineStatus?.available) {
      await tauriApi.playerSetMute(next).catch(console.error);
    }
  },

  setSpeed: async (speed) => {
    const clamped = Math.max(0.25, Math.min(3.0, Number(speed.toFixed(2))));
    set({ speed: clamped });
    if (get().engineStatus?.available) {
      await tauriApi.playerSetSpeed(clamped).catch(console.error);
    }
  },

  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),

  cycleRepeat: () =>
    set((s) => ({
      repeat: s.repeat === "off" ? "all" : s.repeat === "all" ? "one" : "off",
    })),

  playNext: async (autoTriggered = false) => {
    const {
      queue,
      queueIndex,
      playingFromQueue,
      audioContextList,
      audioContextIndex,
      videoPlaylist,
      videoIndex,
      shuffle,
      repeat,
      currentMedia,
    } = get();

    if (currentMedia?.mediaType === "video") {
      if (videoPlaylist.length === 0) return;
      if (autoTriggered && repeat === "one") {
        await get().playMedia(currentMedia, undefined, false);
        return;
      }
      const nextVid = videoIndex + 1;
      if (nextVid < videoPlaylist.length) {
        await get().playMedia(videoPlaylist[nextVid], undefined, false);
      } else if (repeat === "all") {
        await get().playMedia(videoPlaylist[0], undefined, false);
      } else {
        set({ paused: true });
      }
      return;
    }

    if (autoTriggered && repeat === "one" && currentMedia) {
      await get().playMedia(currentMedia, undefined, false, playingFromQueue ? queueIndex : undefined);
      return;
    }

    // 1. If playing from user's custom Audio Queue, advance through it
    if (playingFromQueue && queue.length > 0) {
      const nextQ = queueIndex + 1;
      if (nextQ < queue.length) {
        await get().playMedia(queue[nextQ], undefined, false, nextQ);
        return;
      }
      if (repeat === "all") {
        await get().playMedia(queue[0], undefined, false, 0);
        return;
      }
      // If user queue ended and there's no folder context, stop cleanly
      if (audioContextList.length === 0) {
        set({ paused: true, playingFromQueue: false });
        return;
      }
    } else if (!playingFromQueue && queue.length > 0) {
      // User added tracks to their queue while listening to a track -> play next queued track
      const nextQ = queueIndex + 1 < queue.length ? queueIndex + 1 : 0;
      if (queue[nextQ]) {
        await get().playMedia(queue[nextQ], undefined, false, nextQ);
        return;
      }
    }

    // 2. Sequential playback through the audio list until the end
    if (audioContextList.length === 0) {
      set({ paused: true });
      return;
    }

    let nextIdx = audioContextIndex + 1;
    if (shuffle && audioContextList.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * audioContextList.length);
      } while (nextIdx === audioContextIndex);
    } else if (nextIdx >= audioContextList.length) {
      if (repeat === "all") {
        nextIdx = 0;
      } else {
        set({ paused: true });
        return;
      }
    }

    const target = audioContextList[nextIdx];
    if (target) {
      await get().playMedia(target, audioContextList, false);
    }
  },

  playPrevious: async () => {
    const {
      queue,
      queueIndex,
      playingFromQueue,
      audioContextList,
      audioContextIndex,
      videoPlaylist,
      videoIndex,
      currentMedia,
      timePos,
    } = get();

    if (timePos > 3) {
      await get().seek(0, false);
      return;
    }
    if (currentMedia?.mediaType === "video") {
      if (videoPlaylist.length === 0) return;
      const prevVid = videoIndex > 0 ? videoIndex - 1 : videoPlaylist.length - 1;
      await get().playMedia(videoPlaylist[prevVid], undefined, false);
      return;
    }
    if (playingFromQueue && queue.length > 0) {
      const prevQ = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
      if (queue[prevQ]) {
        await get().playMedia(queue[prevQ], undefined, false, prevQ);
      }
      return;
    }
    if (audioContextList.length === 0) return;
    const prevIdx = audioContextIndex > 0 ? audioContextIndex - 1 : audioContextList.length - 1;
    const target = audioContextList[prevIdx];
    if (target) {
      await get().playMedia(target, audioContextList, false);
    }
  },

  enqueue: (items, playNext = false) => {
    const audioItems = items.filter((i) => i.mediaType === "audio");
    if (audioItems.length === 0) return;
    set((s) => {
      if (playNext) {
        const copy = [...s.queue];
        const insertAt = s.playingFromQueue && s.queueIndex >= 0 ? s.queueIndex + 1 : 0;
        copy.splice(insertAt, 0, ...audioItems);
        return { queue: copy };
      }
      return { queue: [...s.queue, ...audioItems] };
    });
    if (playNext && audioItems.length === 1) {
      get().showToast(`Playing next: ${audioItems[0].title || audioItems[0].filename}`);
    } else {
      get().showToast(`Added ${audioItems.length} audio track(s) to your queue`);
    }
  },

  removeFromQueue: (index) => {
    set((s) => {
      const next = s.queue.filter((_, i) => i !== index);
      let nextIdx = s.queueIndex;
      if (index < nextIdx) nextIdx -= 1;
      if (nextIdx >= next.length) nextIdx = next.length - 1;
      return { queue: next, queueIndex: nextIdx };
    });
  },

  moveQueueItem: (from, to) => {
    set((s) => {
      if (from < 0 || to < 0 || from >= s.queue.length || to >= s.queue.length) return s;
      const next = [...s.queue];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      const curPath = s.currentMedia?.path;
      const nextIdx = curPath ? next.findIndex((i) => i.path === curPath) : s.queueIndex;
      return { queue: next, queueIndex: nextIdx };
    });
  },

  clearQueue: () => set({ queue: [], queueIndex: -1, playingFromQueue: false }),

  refreshTracks: async () => {
    if (!get().engineStatus?.available) return;
    try {
      const tracks = await tauriApi.playerGetTracks();
      set({ tracks });
    } catch {
      // ignore
    }
  },

  setAudioTrack: async (trackId) => {
    await tauriApi.playerSetAudioTrack(trackId);
    await get().refreshTracks();
  },

  setSubtitleTrack: async (trackId) => {
    await tauriApi.playerSetSubtitleTrack(trackId);
    await get().refreshTracks();
  },

  addSubtitleFile: async (path) => {
    await tauriApi.playerAddSubtitle(path);
    await get().refreshTracks();
    get().showToast("Subtitle loaded");
  },

  setSubtitleDelay: async (delay) => {
    const next = Number(delay.toFixed(2));
    set({ subtitleDelay: next });
    await tauriApi.playerSetSubtitleDelay(next);
  },

  setAspectRatio: async (ratio) => {
    set({ aspectRatio: ratio });
    await tauriApi.playerSetAspectRatio(ratio);
  },

  setAbLoopPoint: async (which) => {
    const { timePos, abLoopA, abLoopB } = get();
    if (which === "clear") {
      set({ abLoopA: null, abLoopB: null });
      await tauriApi.playerSetAbLoop(null, null);
      get().showToast("A-B Loop cleared");
      return;
    }
    if (which === "A") {
      set({ abLoopA: timePos });
      await tauriApi.playerSetAbLoop(timePos, abLoopB);
      get().showToast(`Loop A set at ${timePos.toFixed(1)}s`);
    } else {
      set({ abLoopB: timePos });
      await tauriApi.playerSetAbLoop(abLoopA, timePos);
      get().showToast(`Loop B set at ${timePos.toFixed(1)}s`);
    }
  },

  setEqPreset: async (preset) => {
    set({ eqPreset: preset });
    const af = EQ_PRESETS[preset] ?? "";
    if (get().engineStatus?.available) {
      await tauriApi.playerSetEqFilter(af).catch(console.error);
    }
    useSettingsStore.getState().updateSettings({ eqPreset: preset });
  },

  setSleepTimer: (minutes) => {
    if (minutes === null || minutes <= 0) {
      set({ sleepTimerEndsAt: null });
      get().showToast("Sleep timer cancelled");
    } else {
      set({ sleepTimerEndsAt: Date.now() + minutes * 60_000 });
      get().showToast(`Sleep timer set for ${minutes} min`);
    }
  },

  takeScreenshot: async () => {
    try {
      const path = await tauriApi.playerScreenshot();
      get().showToast(`Screenshot saved: ${path}`);
    } catch (e) {
      set({ lastError: String(e) });
    }
  },

  setQueueOpen: (open) => set({ queueOpen: open }),
  setVideoDrawer: (videoDrawer) => set({ videoDrawer }),
  setFullscreen: (fs) => set({ isFullscreen: fs }),
  setMiniPlayer: (mini) => set({ isMiniPlayer: mini }),

  showToast: (msg) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      if (get().toastMessage === msg) {
        set({ toastMessage: null });
      }
    }, 2800);
  },

  clearError: () => set({ lastError: null }),

  onMpvProperty: (name, value) => {
    if (name === "pause" && typeof value === "boolean") {
      set({ paused: value });
    } else if (name === "time-pos" && typeof value === "number") {
      set({ timePos: value });
      const now = Date.now();
      const media = get().currentMedia;
      if (media && now - lastSavedPosTime > 4000) {
        lastSavedPosTime = now;
        tauriApi.savePosition(media.path, value, get().duration || media.duration).catch(() => {});
      }
    } else if (name === "duration" && typeof value === "number") {
      set({ duration: value });
    } else if (name === "mute" && typeof value === "boolean") {
      set({ muted: value });
    } else if (name === "speed" && typeof value === "number") {
      set({ speed: value });
    } else if (name === "track-list" && Array.isArray(value)) {
      const tracks: MediaTrack[] = value.map((t: Record<string, unknown>) => ({
        id: Number(t.id ?? 0),
        trackType: String(t.type ?? ""),
        title: typeof t.title === "string" ? t.title : null,
        lang: typeof t.lang === "string" ? t.lang : null,
        codec: typeof t.codec === "string" ? t.codec : null,
        selected: Boolean(t.selected),
        external: Boolean(t.external),
      }));
      set({ tracks });
    }
  },

  onMpvFileLoaded: async () => {
    const { currentMedia, sidecarSubtitles, engineStatus } = get();
    if (!currentMedia || currentMedia.mediaType !== "video" || !engineStatus?.available) {
      return;
    }
    const autoLoad = useSettingsStore.getState().settings.subtitleAutoLoad;
    let subs = sidecarSubtitles;
    if (subs.length === 0) {
      try {
        subs = await tauriApi.detectSidecarSubtitles(currentMedia.path);
        set({ sidecarSubtitles: subs });
      } catch {
        subs = [];
      }
    }
    if (subs.length > 0 && autoLoad) {
      let loadedCount = 0;
      for (let i = 0; i < subs.length; i++) {
        try {
          await tauriApi.playerAddSubtitle(subs[i], i === 0);
          loadedCount++;
        } catch {
          // ignore individual invalid subtitle file
        }
      }
      await get().refreshTracks();
      if (loadedCount > 0) {
        get().showToast(`Auto-loaded ${loadedCount} subtitle file(s) from folder`);
      }
    }
  },

  onMpvEndFile: (eof, error) => {
    if (error) {
      set({ lastError: `Playback error: ${error}`, paused: true });
      return;
    }
    if (eof) {
      const media = get().currentMedia;
      if (media) {
        tauriApi.savePosition(media.path, 0, get().duration || media.duration).catch(() => {});
      }
      get().playNext(true);
    }
  },
}));
