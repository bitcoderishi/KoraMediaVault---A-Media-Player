import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import type {
  AppSettings,
  AudioTrackDetails,
  FolderCounts,
  FolderExtraFile,
  MediaItem,
  MediaTrack,
  MediaType,
  MpvStatusSnapshot,
  PlaySpaceFolder,
  RecentlyPlayedItem,
} from "../types/media";

export function toAssetUrl(filePath: string | null | undefined): string | null {
  if (!filePath) return null;
  return convertFileSrc(filePath);
}

export const tauriApi = {
  // Player commands
  playerInit: () => invoke<MpvStatusSnapshot>("player_init"),
  playerLoad: (params: {
    path: string;
    startSeconds: number | null;
    isAudio: boolean;
    title?: string | null;
    artist?: string | null;
    album?: string | null;
    duration?: number | null;
    coverPath?: string | null;
  }) => invoke<void>("player_load", params),
  playerSetPaused: (paused: boolean) => invoke<void>("player_set_paused", { paused }),
  playerUpdateOsPlayback: (playing: boolean, position: number | null) =>
    invoke<void>("player_update_os_playback", { playing, position }),
  playerSeek: (seconds: number, relative = false) =>
    invoke<void>("player_seek", { seconds, relative }),
  playerSetVolume: (volume: number) => invoke<void>("player_set_volume", { volume }),
  playerSetMute: (mute: boolean) => invoke<void>("player_set_mute", { mute }),
  playerSetSpeed: (speed: number) => invoke<void>("player_set_speed", { speed }),
  playerSetViewport: (x: number, y: number, width: number, height: number, visible: boolean) =>
    invoke<void>("player_set_viewport", { x, y, width, height, visible }),
  playerGetTracks: () => invoke<MediaTrack[]>("player_get_tracks"),
  playerGetAudioDetails: (path: string) =>
    invoke<AudioTrackDetails>("player_get_audio_details", { path }),
  playerSetAudioTrack: (trackId: number) =>
    invoke<void>("player_set_audio_track", { trackId }),
  playerSetSubtitleTrack: (trackId: number | null) =>
    invoke<void>("player_set_subtitle_track", { trackId }),
  playerAddSubtitle: (path: string, select = true) =>
    invoke<void>("player_add_subtitle", { path, select }),
  playerSetSubtitleDelay: (seconds: number) =>
    invoke<void>("player_set_subtitle_delay", { seconds }),
  playerSetSubtitleStyle: (fontSize: number, color: string) =>
    invoke<void>("player_set_subtitle_style", { fontSize, color }),
  playerSetAspectRatio: (ratio: string) =>
    invoke<void>("player_set_aspect_ratio", { ratio }),
  playerScreenshot: () => invoke<string>("player_screenshot"),
  playerSetAbLoop: (a: number | null, b: number | null) =>
    invoke<void>("player_set_ab_loop", { a, b }),
  playerSetEqFilter: (afValue: string) => invoke<void>("player_set_eq_filter", { afValue }),
  detectSidecarSubtitles: (mediaPath: string) =>
    invoke<string[]>("detect_sidecar_subtitles", { mediaPath }),

  // PlaySpace Library commands
  addFiles: (paths: string[]) => invoke<MediaItem[]>("library_add_files", { paths }),
  removeFile: (path: string) => invoke<void>("library_remove_file", { path }),
  clearLibrary: () => invoke<void>("library_clear_all"),
  scanPc: () => invoke<void>("library_scan_pc"),
  cancelPcScan: () => invoke<void>("library_cancel_pc_scan"),
  listFolderOtherFiles: (folderPath: string) =>
    invoke<FolderExtraFile[]>("library_list_folder_other_files", { folderPath }),
  readTextPreview: (path: string) => invoke<string>("library_read_text_preview", { path }),
  addFolder: (path: string) => invoke<PlaySpaceFolder>("library_add_folder", { path }),
  removeFolder: (folderId: number) => invoke<void>("library_remove_folder", { folderId }),
  listFolders: () => invoke<PlaySpaceFolder[]>("library_list_folders"),
  rescanFolder: (folderId: number) => invoke<void>("library_rescan_folder", { folderId }),
  rescanAll: () => invoke<void>("library_rescan_all"),
  queryMedia: (params: {
    folderId: number | null;
    mediaType: MediaType | null;
    search: string;
    sortBy: string;
    sortDesc: boolean;
  }) => invoke<MediaItem[]>("library_query_media", params),
  getFolderCounts: (folderId: number | null) =>
    invoke<FolderCounts>("library_get_folder_counts", { folderId }),
  savePosition: (path: string, position: number, duration: number | null) =>
    invoke<void>("library_save_position", { path, position, duration }),
  getPosition: (path: string) => invoke<number | null>("library_get_position", { path }),
  getRecentlyPlayed: (limit = 40) =>
    invoke<RecentlyPlayedItem[]>("library_get_recently_played", { limit }),
  getResumeItems: (limit = 15) => invoke<MediaItem[]>("library_get_resume_items", { limit }),
  clearCache: () => invoke<void>("library_clear_cache"),

  // Settings
  getSettings: () => invoke<AppSettings>("settings_get"),
  saveSettings: (settings: AppSettings) => invoke<void>("settings_save", { settings }),
};
