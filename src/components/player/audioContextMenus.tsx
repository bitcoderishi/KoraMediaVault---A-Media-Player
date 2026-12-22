import {
  Play,
  ListEnd,
  ListStart,
  RotateCcw,
  Trash2,
  Shuffle,
  Repeat,
  Settings,
  Copy,
  Disc,
  User,
  ListPlus,
  Info,
} from "lucide-react";
import { EQ_PRESETS, usePlayerStore } from "../../stores/playerStore";
import { useLibraryStore } from "../../stores/libraryStore";
import { useSettingsStore } from "../../stores/settingsStore";
import type { MediaItem } from "../../types/media";
import type { ContextMenuEntry } from "../common/ContextMenu";
import { displayTitle, formatBytes, formatDuration } from "../../utils/format";

export function buildAudioTrackMenuEntries(
  item: MediaItem,
  contextAudioList: MediaItem[]
): ContextMenuEntry[] {
  const player = usePlayerStore.getState();
  const queueIdx = player.queue.findIndex((q) => q.path === item.path);
  const hasResume =
    item.lastPosition !== null &&
    item.lastPosition > 5 &&
    (!item.duration || item.lastPosition < item.duration - 5);

  const artistTracks = item.artist
    ? contextAudioList.filter((i) => i.artist === item.artist)
    : [];
  const albumTracks = item.album
    ? contextAudioList.filter((i) => i.album === item.album)
    : [];
  const itemIdx = contextAudioList.findIndex((i) => i.path === item.path);
  const remainingTracks = itemIdx >= 0 ? contextAudioList.slice(itemIdx) : [item];

  const entries: ContextMenuEntry[] = [
    { type: "label", label: displayTitle(item) },
    {
      type: "item",
      label: hasResume ? `Resume from ${formatDuration(item.lastPosition)}` : "Play Now",
      icon: <Play className="h-3.5 w-3.5 fill-current" />,
      onClick: () => player.playMedia(item, contextAudioList, true),
    },
  ];

  if (hasResume) {
    entries.push({
      type: "item",
      label: "Play from Beginning",
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      onClick: () => player.playMedia(item, contextAudioList, false),
    });
  }

  entries.push(
    {
      type: "item",
      label: "Play Next",
      icon: <ListStart className="h-3.5 w-3.5" />,
      hint: "Up next",
      onClick: () => player.enqueue([item], true),
    },
    {
      type: "item",
      label: "Add to Queue",
      icon: <ListEnd className="h-3.5 w-3.5" />,
      onClick: () => player.enqueue([item], false),
    }
  );

  if (remainingTracks.length > 1) {
    entries.push({
      type: "item",
      label: `Queue Remaining (${remainingTracks.length})`,
      icon: <ListPlus className="h-3.5 w-3.5" />,
      onClick: () => player.enqueue(remainingTracks, false),
    });
  }

  if (artistTracks.length > 1 || albumTracks.length > 1) {
    entries.push({ type: "separator" });
    if (artistTracks.length > 1 && item.artist) {
      entries.push({
        type: "item",
        label: `Play All by ${item.artist}`,
        icon: <User className="h-3.5 w-3.5" />,
        hint: `${artistTracks.length}`,
        onClick: () => player.playMedia(item, artistTracks, false),
      });
    }
    if (albumTracks.length > 1 && item.album) {
      entries.push({
        type: "item",
        label: `Play Album: ${item.album}`,
        icon: <Disc className="h-3.5 w-3.5" />,
        hint: `${albumTracks.length}`,
        onClick: () => player.playMedia(albumTracks[0], albumTracks, false),
      });
    }
  }

  entries.push({ type: "separator" });

  if (queueIdx >= 0) {
    entries.push({
      type: "item",
      label: "Remove from Queue",
      icon: <Trash2 className="h-3.5 w-3.5" />,
      danger: true,
      onClick: () => player.removeFromQueue(queueIdx),
    });
  }

  entries.push({
    type: "item",
    label: "Remove from PlaySpace",
    icon: <Trash2 className="h-3.5 w-3.5" />,
    danger: true,
    onClick: () => useLibraryStore.getState().removeFile(item.path),
  });

  entries.push(
    {
      type: "item",
      label: "Track Details",
      icon: <Info className="h-3.5 w-3.5" />,
      hint: item.codec || item.extension.toUpperCase(),
      onClick: () =>
        player.showToast(
          `${displayTitle(item)} • ${item.codec || item.extension.toUpperCase()} • ${formatDuration(item.duration)} • ${formatBytes(item.sizeBytes)}`
        ),
    },
    {
      type: "item",
      label: "Copy File Path",
      icon: <Copy className="h-3.5 w-3.5" />,
      onClick: () => {
        navigator.clipboard?.writeText(item.path).catch(() => {});
        player.showToast("Copied file path to clipboard");
      },
    }
  );

  return entries;
}

export function buildAudioSettingsMenuEntries(
  folderAudioItems: MediaItem[] = []
): ContextMenuEntry[] {
  const player = usePlayerStore.getState();
  const library = useLibraryStore.getState();
  const settingsState = useSettingsStore.getState();
  const { eqPreset, speed, shuffle, repeat, sleepTimerEndsAt, queue } = player;

  const entries: ContextMenuEntry[] = [
    { type: "label", label: "Audio Player Settings" },
    {
      type: "pills",
      label: "Equalizer Preset",
      options: Object.keys(EQ_PRESETS).map((preset) => ({
        label: preset,
        active: eqPreset === preset,
        onClick: () => player.setEqPreset(preset),
      })),
    },
    {
      type: "pills",
      label: "Playback Speed",
      options: [0.75, 1, 1.25, 1.5, 2].map((s) => ({
        label: `${s}x`,
        active: Math.abs(speed - s) < 0.02,
        onClick: () => player.setSpeed(s),
      })),
    },
    {
      type: "pills",
      label: "Sleep Timer",
      options: [
        { label: "Off", active: sleepTimerEndsAt === null, onClick: () => player.setSleepTimer(null) },
        ...[15, 30, 45, 60].map((m) => ({
          label: `${m}m`,
          active: false,
          onClick: () => player.setSleepTimer(m),
        })),
      ],
    },
    { type: "separator" },
    {
      type: "item",
      label: "Shuffle Audio Queue",
      icon: <Shuffle className="h-3.5 w-3.5" />,
      checked: shuffle,
      onClick: () => player.toggleShuffle(),
    },
    {
      type: "item",
      label: `Repeat Mode: ${repeat.toUpperCase()}`,
      icon: <Repeat className="h-3.5 w-3.5" />,
      hint: "Cycle",
      onClick: () => player.cycleRepeat(),
    },
    {
      type: "item",
      label: "Resume Audio Position",
      icon: <RotateCcw className="h-3.5 w-3.5" />,
      checked: settingsState.settings.resumePlayback,
      onClick: () =>
        settingsState.updateSettings({
          resumePlayback: !settingsState.settings.resumePlayback,
        }),
    },
  ];

  if (folderAudioItems.length > 0 || queue.length > 0) {
    entries.push({ type: "separator" });
    if (folderAudioItems.length > 0) {
      entries.push(
        {
          type: "item",
          label: `Play All Audio (${folderAudioItems.length})`,
          icon: <Play className="h-3.5 w-3.5 fill-current" />,
          onClick: () => player.playMedia(folderAudioItems[0], folderAudioItems),
        },
        {
          type: "item",
          label: `Add All Audio to Queue`,
          icon: <ListPlus className="h-3.5 w-3.5" />,
          onClick: () => player.enqueue(folderAudioItems, false),
        }
      );
    }
    if (queue.length > 0) {
      entries.push({
        type: "item",
        label: `Clear Audio Queue (${queue.length})`,
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        onClick: () => player.clearQueue(),
      });
    }
  }

  entries.push(
    { type: "separator" },
    {
      type: "item",
      label: !library.rightPaneCollapsed ? "Hide Audio Queue Panel" : "Show Audio Queue Panel",
      icon: <ListPlus className="h-3.5 w-3.5" />,
      checked: !library.rightPaneCollapsed,
      onClick: () => {
        const nextCollapsed = !library.rightPaneCollapsed;
        library.setRightPaneCollapsed(nextCollapsed);
        player.setQueueOpen(!nextCollapsed);
      },
    },
    {
      type: "item",
      label: "Open Audio Settings Page",
      icon: <Settings className="h-3.5 w-3.5" />,
      onClick: () => library.setActiveView("settings"),
    }
  );

  return entries;
}
