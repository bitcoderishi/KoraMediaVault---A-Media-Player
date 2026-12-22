import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Search,
  LayoutGrid,
  List,
  ArrowUpDown,
  Music,
  Video,
  Image as ImageIcon,
  Play,
  ListPlus,
  RotateCcw,
  Copy,
  Eye,
  Trash2,
  HardDrive,
  Square,
  Folder,
  ArrowLeft,
  Captions,
  FileText,
  File as FileIcon,
  X,
} from "lucide-react";
import { useLibraryStore } from "../../stores/libraryStore";
import { usePlayerStore } from "../../stores/playerStore";
import { tauriApi, toAssetUrl } from "../../services/tauriApi";
import type { FolderExtraFile, MediaItem, SortField } from "../../types/media";
import { MediaCard } from "./MediaCard";
import { ContextMenu, type ContextMenuEntry } from "../common/ContextMenu";
import {
  buildAudioSettingsMenuEntries,
  buildAudioTrackMenuEntries,
} from "../player/audioContextMenus";
import { displayTitle, formatBytes, formatDuration } from "../../utils/format";

interface VideoFolderGroup {
  folderId: number;
  folderName: string;
  folderPath: string;
  videos: MediaItem[];
  coverPath: string | null;
  totalDuration: number;
}

type VirtualRow =
  | { kind: "header"; label: string; count: number; type: "audio" | "video" | "photo" | "other" }
  | { kind: "items"; items: MediaItem[] }
  | { kind: "videoFolders"; groups: VideoFolderGroup[] }
  | { kind: "extraFile"; file: FolderExtraFile };

export function MediaBrowser() {
  const {
    folders,
    folderCounts,
    selectedVideoFolderId,
    typeFilter,
    items,
    currentPhoto,
    folderSearch,
    globalSearch,
    sortBy,
    sortDesc,
    viewMode,
    pcScanProgress,
    setFolderSearch,
    setSort,
    setViewMode,
    setTypeFilter,
    setSelectedVideoFolderId,
    scanPc,
    cancelPcScan,
    removeFile,
    openPhoto,
  } = useLibraryStore();

  const { currentMedia, playMedia, enqueue, addSubtitleFile, showToast } = usePlayerStore();
  const scrollParentRef = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(4);
  const [folderExtras, setFolderExtras] = useState<FolderExtraFile[]>([]);
  const [textPreview, setTextPreview] = useState<{ title: string; content: string } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entries: ContextMenuEntry[];
  } | null>(null);

  useEffect(() => {
    const el = scrollParentRef.current;
    if (!el) return;
    const updateCols = () => {
      const w = el.clientWidth;
      if (w >= 1150) setCols(5);
      else if (w >= 860) setCols(4);
      else if (w >= 620) setCols(3);
      else setCols(2);
    };
    updateCols();
    const ro = new ResizeObserver(updateCols);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const folderMap = useMemo(() => {
    const map = new Map<number, { name: string; path: string }>();
    for (const f of folders) {
      map.set(f.id, { name: f.name, path: f.path });
    }
    return map;
  }, [folders]);

  const audioItems = useMemo(() => items.filter((i) => i.mediaType === "audio"), [items]);
  const videoItems = useMemo(() => items.filter((i) => i.mediaType === "video"), [items]);
  const photoItems = useMemo(() => items.filter((i) => i.mediaType === "photo"), [items]);

  // Group all videos by their folder (not single flat videos)
  const videoFolderGroups = useMemo<VideoFolderGroup[]>(() => {
    const grouped = new Map<number, MediaItem[]>();
    for (const v of videoItems) {
      const list = grouped.get(v.folderId);
      if (list) list.push(v);
      else grouped.set(v.folderId, [v]);
    }

    const groups: VideoFolderGroup[] = [];
    for (const [folderId, vids] of grouped.entries()) {
      const info = folderMap.get(folderId);
      const firstPath = vids[0]?.path ?? "";
      const fallbackParent = firstPath.replace(/[/\\][^/\\]+$/, "");
      const fallbackName = fallbackParent.split(/[/\\]/).pop() || "Videos";
      const folderName = info?.name || fallbackName;
      const folderPath = info?.path || fallbackParent;
      const coverPath = vids.find((v) => v.coverPath)?.coverPath ?? null;
      const totalDuration = vids.reduce((acc, v) => acc + (v.duration ?? 0), 0);
      groups.push({
        folderId,
        folderName,
        folderPath,
        videos: vids,
        coverPath,
        totalDuration,
      });
    }

    groups.sort((a, b) => {
      if (sortBy === "duration") {
        return sortDesc ? b.totalDuration - a.totalDuration : a.totalDuration - b.totalDuration;
      }
      const cmp = a.folderName.localeCompare(b.folderName);
      return sortDesc ? -cmp : cmp;
    });
    return groups;
  }, [videoItems, folderMap, sortBy, sortDesc]);

  const activeVideoGroup = useMemo(
    () =>
      selectedVideoFolderId !== null
        ? videoFolderGroups.find((g) => g.folderId === selectedVideoFolderId) ?? null
        : null,
    [selectedVideoFolderId, videoFolderGroups]
  );

  const isSearching = folderSearch.trim().length > 0 || globalSearch.trim().length > 0;

  useEffect(() => {
    if (typeFilter === "video" && activeVideoGroup && !isSearching) {
      let active = true;
      tauriApi
        .listFolderOtherFiles(activeVideoGroup.folderPath)
        .then((files) => {
          if (active) setFolderExtras(files);
        })
        .catch(() => {
          if (active) setFolderExtras([]);
        });
      return () => {
        active = false;
      };
    } else {
      setFolderExtras([]);
    }
  }, [typeFilter, activeVideoGroup?.folderPath, isSearching]);

  const rows: VirtualRow[] = useMemo(() => {
    const buildItemRows = (list: MediaItem[]): VirtualRow[] => {
      if (viewMode === "list") {
        return list.map((it) => ({ kind: "items", items: [it] }));
      }
      const chunks: VirtualRow[] = [];
      for (let i = 0; i < list.length; i += cols) {
        chunks.push({ kind: "items", items: list.slice(i, i + cols) });
      }
      return chunks;
    };

    const buildVideoFolderRows = (groups: VideoFolderGroup[]): VirtualRow[] => {
      if (viewMode === "list") {
        return groups.map((g) => ({ kind: "videoFolders", groups: [g] }));
      }
      const chunks: VirtualRow[] = [];
      for (let i = 0; i < groups.length; i += cols) {
        chunks.push({ kind: "videoFolders", groups: groups.slice(i, i + cols) });
      }
      return chunks;
    };

    // Inside a specific Video Folder: show videos + all other files present in that folder
    if (typeFilter === "video" && activeVideoGroup && !isSearching) {
      const result: VirtualRow[] = [];
      result.push(...buildItemRows(activeVideoGroup.videos));
      if (folderExtras.length > 0) {
        result.push({
          kind: "header",
          label: "Other Files in Folder",
          count: folderExtras.length,
          type: "other",
        });
        for (const f of folderExtras) {
          result.push({ kind: "extraFile", file: f });
        }
      }
      return result;
    }

    // Videos category top-level -> always show folders containing videos
    if (typeFilter === "video" && !isSearching) {
      return buildVideoFolderRows(videoFolderGroups);
    }

    const presentGroups =
      (audioItems.length > 0 ? 1 : 0) +
      (videoItems.length > 0 ? 1 : 0) +
      (photoItems.length > 0 ? 1 : 0);

    // All PlaySpace view with multiple categories -> segregate Audio, Video Folders, Photos
    if (typeFilter === null && presentGroups > 1 && !isSearching) {
      const result: VirtualRow[] = [];
      if (audioItems.length > 0) {
        result.push({ kind: "header", label: "Audio", count: audioItems.length, type: "audio" });
        result.push(...buildItemRows(audioItems));
      }
      if (videoFolderGroups.length > 0) {
        result.push({
          kind: "header",
          label: "Videos (Folders)",
          count: videoFolderGroups.length,
          type: "video",
        });
        result.push(...buildVideoFolderRows(videoFolderGroups));
      }
      if (photoItems.length > 0) {
        result.push({ kind: "header", label: "Photos", count: photoItems.length, type: "photo" });
        result.push(...buildItemRows(photoItems));
      }
      return result;
    }

    if (typeFilter === null && presentGroups === 1 && videoFolderGroups.length > 0 && !isSearching) {
      return buildVideoFolderRows(videoFolderGroups);
    }

    return buildItemRows(items);
  }, [
    items,
    audioItems,
    videoItems,
    photoItems,
    videoFolderGroups,
    activeVideoGroup,
    folderExtras,
    typeFilter,
    isSearching,
    viewMode,
    cols,
  ]);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: (index) => {
      const row = rows[index];
      if (row.kind === "header") return 42;
      if (row.kind === "extraFile") return 52;
      return viewMode === "list" ? 64 : 228;
    },
    overscan: 6,
  });

  const handleOpenExtraFile = async (file: FolderExtraFile) => {
    if (file.kind === "image") {
      openPhoto(
        {
          id: -1,
          folderId: activeVideoGroup?.folderId ?? 0,
          path: file.path,
          filename: file.name,
          mediaType: "photo",
          extension: file.extension,
          title: null,
          artist: null,
          album: null,
          duration: null,
          width: null,
          height: null,
          codec: null,
          coverPath: file.path,
          sizeBytes: file.sizeBytes,
          addedAt: 0,
          modifiedAt: 0,
          lastPosition: null,
        },
        folderExtras
          .filter((f) => f.kind === "image")
          .map((f, idx) => ({
            id: -(idx + 1),
            folderId: activeVideoGroup?.folderId ?? 0,
            path: f.path,
            filename: f.name,
            mediaType: "photo" as const,
            extension: f.extension,
            title: null,
            artist: null,
            album: null,
            duration: null,
            width: null,
            height: null,
            codec: null,
            coverPath: f.path,
            sizeBytes: f.sizeBytes,
            addedAt: 0,
            modifiedAt: 0,
            lastPosition: null,
          }))
      );
      return;
    }

    if (file.kind === "subtitle" && currentMedia?.mediaType === "video") {
      try {
        await addSubtitleFile(file.path);
        return;
      } catch {
        // fall through to text preview
      }
    }

    if (file.kind === "text" || file.kind === "subtitle") {
      try {
        const content = await tauriApi.readTextPreview(file.path);
        setTextPreview({ title: file.name, content });
        return;
      } catch {
        // fall through
      }
    }

    navigator.clipboard?.writeText(file.path).catch(() => {});
    showToast(`Copied path: ${file.name}`);
  };

  const handleOpenItem = (item: MediaItem) => {
    if (item.mediaType === "photo") {
      openPhoto(item, items);
    } else if (item.mediaType === "video") {
      const siblingVideos = activeVideoGroup ? activeVideoGroup.videos : videoItems;
      playMedia(item, siblingVideos);
    } else {
      playMedia(item, audioItems);
    }
  };

  const handleOpenVideoFolder = async (group: VideoFolderGroup) => {
    if (typeFilter !== "video") {
      await setTypeFilter("video", true);
    }
    setSelectedVideoFolderId(group.folderId);
  };

  const handleCardContextMenu = (e: React.MouseEvent, item: MediaItem) => {
    e.preventDefault();
    e.stopPropagation();

    if (item.mediaType === "audio") {
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        entries: buildAudioTrackMenuEntries(item, audioItems),
      });
      return;
    }

    if (item.mediaType === "video") {
      const siblingVideos = activeVideoGroup ? activeVideoGroup.videos : videoItems;
      const hasResume =
        item.lastPosition !== null &&
        item.lastPosition > 5 &&
        (!item.duration || item.lastPosition < item.duration - 5);
      const entries: ContextMenuEntry[] = [
        { type: "label", label: displayTitle(item) },
        {
          type: "item",
          label: hasResume ? `Resume from ${formatDuration(item.lastPosition)}` : "Play Video",
          icon: <Play className="h-3.5 w-3.5 fill-current" />,
          onClick: () => playMedia(item, siblingVideos, true),
        },
      ];
      if (hasResume) {
        entries.push({
          type: "item",
          label: "Play from Beginning",
          icon: <RotateCcw className="h-3.5 w-3.5" />,
          onClick: () => playMedia(item, siblingVideos, false),
        });
      }
      entries.push(
        { type: "separator" },
        {
          type: "item",
          label: "Copy File Path",
          icon: <Copy className="h-3.5 w-3.5" />,
          onClick: () => {
            navigator.clipboard?.writeText(item.path).catch(() => {});
            showToast("Copied file path to clipboard");
          },
        },
        {
          type: "item",
          label: "Remove from PlaySpace",
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          onClick: () => removeFile(item.path),
        }
      );
      setContextMenu({ x: e.clientX, y: e.clientY, entries });
      return;
    }

    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      entries: [
        { type: "label", label: displayTitle(item) },
        {
          type: "item",
          label: "Open in Photo Viewer",
          icon: <Eye className="h-3.5 w-3.5" />,
          onClick: () => openPhoto(item, items),
        },
        { type: "separator" },
        {
          type: "item",
          label: "Copy File Path",
          icon: <Copy className="h-3.5 w-3.5" />,
          onClick: () => {
            navigator.clipboard?.writeText(item.path).catch(() => {});
            showToast("Copied file path to clipboard");
          },
        },
        {
          type: "item",
          label: "Remove from PlaySpace",
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          onClick: () => removeFile(item.path),
        },
      ],
    });
  };

  const handleBlankSpaceContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (audioItems.length > 0 || typeFilter === "audio") {
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        entries: buildAudioSettingsMenuEntries(audioItems),
      });
    }
  };

  const totalLibraryCount =
    folderCounts.audioCount + folderCounts.videoCount + folderCounts.photoCount;

  if (totalLibraryCount === 0) {
    return (
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="flex flex-1 flex-col items-center justify-center bg-[var(--bg-app)] p-8 text-center"
      >
        <div className="max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-card)]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <HardDrive className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            {pcScanProgress?.scanning
              ? "Scanning Your PC for Media & Photos…"
              : "Scan Your PC for Audio, Videos & Photos?"}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {pcScanProgress?.scanning
              ? `Checked ${pcScanProgress.checked.toLocaleString()} files so far — found ${pcScanProgress.audioFound} audio, ${pcScanProgress.videoFound} videos, and ${pcScanProgress.photoFound} photos.`
              : "Kora Media Vault will scan your PC and automatically organize your Audio, Photos, and Videos (grouped by folder) into PlaySpace."}
          </p>

          {pcScanProgress?.scanning ? (
            <div className="mt-5 space-y-3">
              {pcScanProgress.currentPath && (
                <div className="truncate rounded-lg bg-[var(--bg-input)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
                  {pcScanProgress.currentPath}
                </div>
              )}
              <button
                onClick={cancelPcScan}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-2 text-xs font-semibold text-[var(--danger)] hover:opacity-85"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop Scan</span>
              </button>
            </div>
          ) : (
            <div className="mt-6 flex items-center justify-center">
              <button
                onClick={scanPc}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-text)] shadow-sm transition hover:bg-[var(--accent-hover)]"
              >
                <HardDrive className="h-4 w-4" />
                <span>Scan Entire PC</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const categoryTitle = globalSearch.trim()
    ? `Global Search: "${globalSearch.trim()}"`
    : typeFilter === "video" && activeVideoGroup
      ? activeVideoGroup.folderName
      : typeFilter === "audio"
        ? "Audio"
        : typeFilter === "video"
          ? "Videos"
          : typeFilter === "photo"
            ? "Photos"
            : "All PlaySpace Files";

  const subtitleCount =
    typeFilter === "video" && !activeVideoGroup && !isSearching
      ? `${videoFolderGroups.length} folder(s) • ${videoItems.length} videos`
      : typeFilter === "video" && activeVideoGroup && !isSearching
        ? `${activeVideoGroup.videos.length} video(s) in folder`
        : `${items.length} ${typeFilter ? `${typeFilter} ` : ""}items`;

  return (
    <div
      onContextMenu={handleBlankSpaceContextMenu}
      className="flex flex-1 flex-col overflow-hidden bg-[var(--bg-app)]"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          {typeFilter === "video" && activeVideoGroup && !isSearching && (
            <button
              onClick={() => setSelectedVideoFolderId(null)}
              className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
              title="Back to Video Folders"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Folders</span>
            </button>
          )}
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">{categoryTitle}</h2>
            <p className="text-[11px] text-[var(--text-muted)]">{subtitleCount}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!globalSearch.trim() && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                placeholder="Filter this view..."
                className="w-40 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}

          {/* Sort */}
          <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5 text-xs">
            {(["name", "date", "duration"] as SortField[]).map((field) => (
              <button
                key={field}
                onClick={() => setSort(field)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize transition ${
                  sortBy === field
                    ? "bg-[var(--accent)] text-[var(--accent-text)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {field}
              </button>
            ))}
            <button
              onClick={() => setSort(sortBy, !sortDesc)}
              title="Toggle sort direction"
              className="ml-0.5 rounded-md p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Grid / List Toggle */}
          <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5">
            <button
              onClick={() => setViewMode("grid")}
              title="Grid view"
              className={`rounded-md p-1.5 transition ${
                viewMode === "grid"
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              title="List view"
              className={`rounded-md p-1.5 transition ${
                viewMode === "list"
                  ? "bg-[var(--accent)] text-[var(--accent-text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>

          {audioItems.length > 0 && (
            <>
              <button
                onClick={() => playMedia(audioItems[0], audioItems)}
                title="Play all audio in current view"
                className="flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-hover)]"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Play Audio</span>
              </button>
              <button
                onClick={() => enqueue(audioItems)}
                title="Add all audio tracks to queue"
                className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
              >
                <ListPlus className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Virtualized Grid / List */}
      <div ref={scrollParentRef} className="flex-1 overflow-y-auto px-4 py-3">
        {rows.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
            No matching media or photo files found.
          </div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const row = rows[vRow.index];
              return (
                <div
                  key={vRow.key}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: `${vRow.size}px`,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                >
                  {row.kind === "header" ? (
                    <div className="flex items-center justify-between pt-2 pb-1">
                      <button
                        onClick={() => {
                          if (row.type !== "other") setTypeFilter(row.type);
                        }}
                        className="flex items-center gap-2 text-xs font-bold tracking-wide text-[var(--text-secondary)] uppercase hover:text-[var(--accent)]"
                      >
                        {row.type === "audio" ? (
                          <Music className="h-3.5 w-3.5 text-[var(--accent)]" />
                        ) : row.type === "video" ? (
                          <Video className="h-3.5 w-3.5 text-[var(--accent)]" />
                        ) : row.type === "photo" ? (
                          <ImageIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-[var(--accent)]" />
                        )}
                        <span>
                          {row.label} ({row.count})
                        </span>
                      </button>
                    </div>
                  ) : row.kind === "extraFile" ? (
                    <div className="py-0.5">
                      <div
                        onClick={() => handleOpenExtraFile(row.file)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            entries: [
                              { type: "label", label: row.file.name },
                              {
                                type: "item",
                                label:
                                  row.file.kind === "image"
                                    ? "View Image"
                                    : row.file.kind === "subtitle" &&
                                        currentMedia?.mediaType === "video"
                                      ? "Load Subtitle in Player"
                                      : row.file.kind === "text" || row.file.kind === "subtitle"
                                        ? "Preview File Contents"
                                        : "Copy File Path",
                                icon: <Eye className="h-3.5 w-3.5" />,
                                onClick: () => handleOpenExtraFile(row.file),
                              },
                              {
                                type: "item",
                                label: "Copy File Path",
                                icon: <Copy className="h-3.5 w-3.5" />,
                                onClick: () => {
                                  navigator.clipboard?.writeText(row.file.path).catch(() => {});
                                  showToast("Copied file path to clipboard");
                                },
                              },
                            ],
                          });
                        }}
                        className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs transition hover:border-[var(--accent)] hover:bg-[var(--bg-surface-hover)]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--bg-input)] text-[var(--accent)]">
                            {row.file.kind === "subtitle" ? (
                              <Captions className="h-4 w-4" />
                            ) : row.file.kind === "image" ? (
                              <ImageIcon className="h-4 w-4" />
                            ) : row.file.kind === "text" ? (
                              <FileText className="h-4 w-4" />
                            ) : row.file.kind === "audio" ? (
                              <Music className="h-4 w-4" />
                            ) : (
                              <FileIcon className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[var(--text-primary)]">
                              {row.file.name}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                              {row.file.relativeDir && (
                                <span className="rounded bg-[var(--bg-input)] px-1.5 py-0.5 font-medium">
                                  {row.file.relativeDir}/
                                </span>
                              )}
                              <span className="uppercase">{row.file.extension || "file"}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--accent)]">
                            {row.file.kind}
                          </span>
                          <span className="w-16 text-right text-[11px] tabular-nums text-[var(--text-muted)]">
                            {formatBytes(row.file.sizeBytes)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : row.kind === "videoFolders" ? (
                    viewMode === "list" ? (
                      <div className="py-0.5">
                        <VideoFolderRow
                          group={row.groups[0]}
                          onOpen={() => handleOpenVideoFolder(row.groups[0])}
                        />
                      </div>
                    ) : (
                      <div
                        className="grid gap-3 py-1"
                        style={{
                          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                        }}
                      >
                        {row.groups.map((group) => (
                          <VideoFolderCard
                            key={group.folderId}
                            group={group}
                            onOpen={() => handleOpenVideoFolder(group)}
                          />
                        ))}
                      </div>
                    )
                  ) : viewMode === "list" ? (
                    <div className="py-0.5">
                      <MediaCard
                        item={row.items[0]}
                        isActive={
                          currentMedia?.path === row.items[0].path ||
                          currentPhoto?.path === row.items[0].path
                        }
                        mode="list"
                        onOpen={handleOpenItem}
                        onEnqueue={(it) => enqueue([it])}
                        onContextMenu={handleCardContextMenu}
                      />
                    </div>
                  ) : (
                    <div
                      className="grid gap-3 py-1"
                      style={{
                        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                      }}
                    >
                      {row.items.map((it) => (
                        <MediaCard
                          key={it.id}
                          item={it}
                          isActive={
                            currentMedia?.path === it.path || currentPhoto?.path === it.path
                          }
                          mode="grid"
                          onOpen={handleOpenItem}
                          onEnqueue={(media) => enqueue([media])}
                          onContextMenu={handleCardContextMenu}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entries={contextMenu.entries}
          onClose={() => setContextMenu(null)}
        />
      )}

      {textPreview && (
        <div
          onClick={() => setTextPreview(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-3">
              <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {textPreview.title}
              </span>
              <button
                onClick={() => setTextPreview(null)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto bg-[var(--bg-input)] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[var(--text-primary)] select-text">
              {textPreview.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

function VideoFolderCard({
  group,
  onOpen,
}: {
  group: VideoFolderGroup;
  onOpen: () => void;
}) {
  const thumb = toAssetUrl(group.coverPath);
  return (
    <div
      onClick={onOpen}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition hover:border-[var(--accent)] hover:shadow-[var(--shadow-card)]"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-[var(--bg-reader)]">
        {thumb ? (
          <img
            src={thumb}
            alt={group.folderName}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[var(--bg-reader)]">
            <Folder className="h-11 w-11 text-[var(--accent)] opacity-80" />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />

        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
          <Folder className="h-3 w-3 text-amber-300" />
          <span>{group.videos.length} {group.videos.length === 1 ? "video" : "videos"}</span>
        </span>

        {group.totalDuration > 0 && (
          <span className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
            {formatDuration(group.totalDuration)}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-2.5">
        <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
          {group.folderName}
        </div>
        <div className="mt-1 truncate text-[11px] text-[var(--text-muted)]" title={group.folderPath}>
          {group.folderPath}
        </div>
      </div>
    </div>
  );
}

function VideoFolderRow({
  group,
  onOpen,
}: {
  group: VideoFolderGroup;
  onOpen: () => void;
}) {
  const thumb = toAssetUrl(group.coverPath);
  return (
    <div
      onClick={onOpen}
      className="group flex cursor-pointer items-center justify-between rounded-lg border border-transparent px-3 py-2 text-xs transition hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[var(--bg-reader)]">
          {thumb ? (
            <img
              src={thumb}
              alt={group.folderName}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <Folder className="h-5 w-5 text-[var(--accent)]" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-[var(--text-primary)]">
            {group.folderName}
          </div>
          <div className="truncate text-[11px] text-[var(--text-muted)]">{group.folderPath}</div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
          {group.videos.length} {group.videos.length === 1 ? "video" : "videos"}
        </span>
        {group.totalDuration > 0 && (
          <span className="w-14 text-right tabular-nums text-[var(--text-muted)]">
            {formatDuration(group.totalDuration)}
          </span>
        )}
      </div>
    </div>
  );
}
