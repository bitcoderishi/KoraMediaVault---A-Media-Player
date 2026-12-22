export type MediaType = "audio" | "video" | "photo";

export interface PlaySpaceFolder {
  id: number;
  path: string;
  name: string;
  addedAt: number;
  lastScannedAt: number | null;
  exists: boolean;
  audioCount: number;
  videoCount: number;
  photoCount: number;
}

export interface MediaItem {
  id: number;
  folderId: number;
  path: string;
  filename: string;
  mediaType: MediaType;
  extension: string;
  title: string | null;
  artist: string | null;
  album: string | null;
  duration: number | null;
  width: number | null;
  height: number | null;
  codec: string | null;
  coverPath: string | null;
  sizeBytes: number;
  addedAt: number;
  modifiedAt: number;
  lastPosition: number | null;
}

export interface FolderCounts {
  audioCount: number;
  videoCount: number;
  photoCount: number;
}

export interface RecentlyPlayedItem {
  media: MediaItem;
  playedAt: number;
}

export interface ScanProgressEvent {
  folderId: number;
  scanned: number;
  total: number;
  done: boolean;
  currentFile: string | null;
}

export interface PcScanProgressEvent {
  scanning: boolean;
  checked: number;
  audioFound: number;
  videoFound: number;
  photoFound: number;
  newAdded: number;
  currentPath: string | null;
  done: boolean;
}

export interface FolderExtraFile {
  name: string;
  path: string;
  extension: string;
  sizeBytes: number;
  kind: "subtitle" | "image" | "text" | "audio" | "other" | string;
  relativeDir: string | null;
}

export interface MediaTrack {
  id: number;
  trackType: "video" | "audio" | "sub" | string;
  title: string | null;
  lang: string | null;
  codec: string | null;
  selected: boolean;
  external: boolean;
}

export interface MpvStatusSnapshot {
  available: boolean;
  engine: string;
  error: string | null;
}

export interface AudioTrackDetails {
  title: string | null;
  artist: string | null;
  album: string | null;
  genre: string | null;
  year: number | null;
  duration: number | null;
  bitrateKbps: number | null;
  sampleRate: number | null;
  channels: number | null;
  codec: string | null;
  coverPath: string | null;
}

export interface AppSettings {
  theme: "light";
  defaultSpeed: number;
  subtitleFontSize: number;
  subtitleColor: string;
  subtitleAutoLoad: boolean;
  preferredAudioLang: string;
  resumePlayback: boolean;
  eqPreset: string;
  hasScannedPc: boolean;
}

export type SortField = "name" | "date" | "duration";
export type ViewMode = "grid" | "list";
export type RepeatMode = "off" | "all" | "one";
export type ActiveView = "library" | "recent" | "player" | "photo" | "settings";
