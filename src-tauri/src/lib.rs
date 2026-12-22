mod db;
mod playback;
mod scanner;
mod watcher;
#[cfg(test)]
mod tests;

use db::{
    AppSettings, Database, FolderCounts, MediaItem, MediaType, PlaySpaceFolder, RecentlyPlayedItem,
};
use playback::mpv_engine::{
    generate_video_thumbnail, probe_video_metadata, MediaTrack, MpvStatusSnapshot,
};
use playback::os_media::OsMediaState;
use playback::{get_tracks_safe, PlaybackState};
use scanner::{
    classify_media_file, extract_media_item, hash_path, scan_folder_async, scan_pc_async,
    PcScanControl,
};
use serde::Serialize;
use std::io::Read;
use std::path::Path;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};
use watcher::LibraryWatcher;

pub struct AppState {
    pub db: Arc<Database>,
    pub watcher: Arc<LibraryWatcher>,
}

#[tauri::command]
fn player_init(
    app: AppHandle,
    state: State<'_, PlaybackState>,
    os_media: State<'_, OsMediaState>,
) -> MpvStatusSnapshot {
    os_media.init(&app);
    let snap = state.ensure_initialized(&app);
    log::info!(
        "player_init -> available={}, engine={}, error={:?}",
        snap.available,
        snap.engine,
        snap.error
    );
    snap
}

#[tauri::command]
fn player_load(
    path: String,
    start_seconds: Option<f64>,
    is_audio: bool,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    duration: Option<f64>,
    cover_path: Option<String>,
    app_state: State<'_, AppState>,
    state: State<'_, PlaybackState>,
    os_media: State<'_, OsMediaState>,
) -> Result<(), String> {
    if !Path::new(&path).exists() {
        return Err(format!("Media file not found or moved: {}", path));
    }
    let _ = app_state.db.record_play_history(&path);

    let fallback_title = Path::new(&path)
        .file_name()
        .and_then(|n| n.to_str())
        .map(String::from);
    os_media.set_metadata(
        title.as_deref().or(fallback_title.as_deref()),
        artist.as_deref(),
        album.as_deref(),
        duration,
        cover_path.as_deref(),
    );
    os_media.set_playback(true, start_seconds);

    let guard = state.mpv.lock().unwrap();
    let mpv = guard
        .as_ref()
        .ok_or_else(|| "libmpv is not initialized".to_string())?;

    let _ = mpv.set_property("vid", if is_audio { "no" } else { "auto" });
    if let Some(pos) = start_seconds {
        if pos > 1.0 {
            let _ = mpv.set_property("start", &format!("{:.2}", pos));
        } else {
            let _ = mpv.set_property("start", "none");
        }
    } else {
        let _ = mpv.set_property("start", "none");
    }

    mpv.command(&["loadfile", &path, "replace"])?;
    let _ = mpv.set_property("pause", "no");

    // Auto-detect sidecar subtitles matching filename stem
    if let Some(sub_auto) = app_state
        .db
        .get_settings()
        .ok()
        .map(|s| s.subtitle_auto_load)
    {
        let _ = mpv.set_property("sub-auto", if sub_auto { "fuzzy" } else { "no" });
    }

    Ok(())
}

#[tauri::command]
fn player_set_paused(
    paused: bool,
    state: State<'_, PlaybackState>,
    os_media: State<'_, OsMediaState>,
) -> Result<(), String> {
    os_media.set_playback(!paused, None);
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("pause", if paused { "yes" } else { "no" })
}

#[tauri::command]
fn player_update_os_playback(
    playing: bool,
    position: Option<f64>,
    os_media: State<'_, OsMediaState>,
) {
    os_media.set_playback(playing, position);
}

#[tauri::command]
fn player_seek(seconds: f64, relative: bool, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    let mode = if relative { "relative" } else { "absolute" };
    mpv.command(&["seek", &format!("{:.3}", seconds), mode])
}

#[tauri::command]
fn player_set_volume(volume: f64, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("volume", &format!("{:.1}", volume.clamp(0.0, 150.0)))
}

#[tauri::command]
fn player_set_mute(mute: bool, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("mute", if mute { "yes" } else { "no" })
}

#[tauri::command]
fn player_set_speed(speed: f64, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("speed", &format!("{:.2}", speed.clamp(0.25, 3.0)))
}

#[tauri::command]
fn player_set_viewport(
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    visible: bool,
    state: State<'_, PlaybackState>,
) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    if let Some(mpv) = guard.as_ref() {
        mpv.set_viewport(x, y, width, height, visible);
    }
    Ok(())
}

#[tauri::command]
fn player_get_tracks(state: State<'_, PlaybackState>) -> Vec<MediaTrack> {
    get_tracks_safe(&state)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioTrackDetails {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub genre: Option<String>,
    pub year: Option<u32>,
    pub duration: Option<f64>,
    pub bitrate_kbps: Option<u32>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u8>,
    pub codec: Option<String>,
    pub cover_path: Option<String>,
}

#[tauri::command]
fn player_get_audio_details(
    path: String,
    app_state: State<'_, AppState>,
    state: State<'_, PlaybackState>,
) -> AudioTrackDetails {
    use lofty::prelude::{Accessor, AudioFile, TaggedFileExt};
    use lofty::probe::Probe;

    let p = Path::new(&path);
    let mut title = None;
    let mut artist = None;
    let mut album = None;
    let mut genre = None;
    let mut year = None;
    let mut duration = None;
    let mut bitrate_kbps = None;
    let mut sample_rate = None;
    let mut channels = None;
    let mut codec = None;
    let mut cover_path = None;

    if let Ok(probe) = Probe::open(p) {
        if let Ok(tagged) = probe.read() {
            let props = tagged.properties();
            let dur = props.duration().as_secs_f64();
            if dur > 0.0 {
                duration = Some(dur);
            }
            bitrate_kbps = props.audio_bitrate();
            sample_rate = props.sample_rate();
            channels = props.channels();
            codec = Some(format!("{:?}", tagged.file_type()));

            for tag in tagged.tags() {
                if title.is_none() {
                    title = tag.title().map(|s| s.to_string()).filter(|s| !s.trim().is_empty());
                }
                if artist.is_none() {
                    artist = tag.artist().map(|s| s.to_string()).filter(|s| !s.trim().is_empty());
                }
                if album.is_none() {
                    album = tag.album().map(|s| s.to_string()).filter(|s| !s.trim().is_empty());
                }
                if genre.is_none() {
                    genre = tag.genre().map(|s| s.to_string()).filter(|s| !s.trim().is_empty());
                }
                if year.is_none() {
                    year = tag.year();
                }
                if cover_path.is_none() {
                    if let Some(pic) = tag.pictures().first() {
                        let norm_path = db::normalize_path_str(&path);
                        let hash = hash_path(&format!("{}:{:?}", norm_path, album));
                        let ext = match pic.mime_type() {
                            Some(lofty::picture::MimeType::Png) => "png",
                            _ => "jpg",
                        };
                        let out = app_state
                            .db
                            .cache_dir
                            .join("covers")
                            .join(format!("{}.{}", hash, ext));
                        if !out.exists() {
                            let _ = std::fs::write(&out, pic.data());
                        }
                        if out.exists() {
                            cover_path = Some(db::normalize_path_str(&out.to_string_lossy()));
                        }
                    }
                }
            }
        }
    }

    if cover_path.is_none() {
        cover_path = scanner::find_folder_cover(p);
    }

    // Merge live libmpv metadata/audio stream params when available
    if let Ok(guard) = state.mpv.lock() {
        if let Some(mpv) = guard.as_ref() {
            if let Some(meta_raw) = mpv.get_property_string("metadata") {
                if let Ok(meta) = serde_json::from_str::<serde_json::Value>(&meta_raw) {
                    let pick = |keys: &[&str]| -> Option<String> {
                        for k in keys {
                            if let Some(val) = meta.get(*k).and_then(|v| v.as_str()) {
                                let t = val.trim();
                                if !t.is_empty() {
                                    return Some(t.to_string());
                                }
                            }
                        }
                        None
                    };
                    if title.is_none() {
                        title = pick(&["title", "TITLE", "Title"]);
                    }
                    if artist.is_none() {
                        artist = pick(&["artist", "ARTIST", "Artist", "album_artist", "ALBUMARTIST"]);
                    }
                    if album.is_none() {
                        album = pick(&["album", "ALBUM", "Album"]);
                    }
                    if genre.is_none() {
                        genre = pick(&["genre", "GENRE", "Genre"]);
                    }
                }
            }
            if bitrate_kbps.is_none() {
                if let Some(br) = mpv
                    .get_property_string("audio-bitrate")
                    .and_then(|s| s.parse::<f64>().ok())
                {
                    if br > 0.0 {
                        bitrate_kbps = Some((br / 1000.0).round() as u32);
                    }
                }
            }
            if sample_rate.is_none() {
                sample_rate = mpv
                    .get_property_string("audio-params/samplerate")
                    .and_then(|s| s.parse::<u32>().ok());
            }
            if channels.is_none() {
                channels = mpv
                    .get_property_string("audio-params/channel-count")
                    .and_then(|s| s.parse::<u8>().ok());
            }
            if let Some(c) = mpv.get_property_string("audio-codec-name") {
                if !c.is_empty() {
                    codec = Some(c.to_uppercase());
                }
            }
        }
    }

    let filename = p
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown");
    let (parsed_artist, parsed_title) = scanner::parse_artist_title_from_filename(filename);
    if artist.is_none() {
        artist = parsed_artist;
    }
    if title.is_none() {
        title = parsed_title;
    }

    AudioTrackDetails {
        title,
        artist,
        album,
        genre,
        year,
        duration,
        bitrate_kbps,
        sample_rate,
        channels,
        codec,
        cover_path,
    }
}

#[tauri::command]
fn player_set_audio_track(track_id: i64, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("aid", &track_id.to_string())
}

#[tauri::command]
fn player_set_subtitle_track(track_id: Option<i64>, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    match track_id {
        Some(id) => mpv.set_property("sid", &id.to_string()),
        None => mpv.set_property("sid", "no"),
    }
}

#[tauri::command]
fn player_add_subtitle(
    path: String,
    select: Option<bool>,
    state: State<'_, PlaybackState>,
) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    let mode = if select.unwrap_or(true) { "select" } else { "auto" };
    mpv.command(&["sub-add", &path, mode])
}

#[tauri::command]
fn player_set_subtitle_delay(seconds: f64, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("sub-delay", &format!("{:.2}", seconds))
}

#[tauri::command]
fn player_set_subtitle_style(
    font_size: i64,
    color: String,
    state: State<'_, PlaybackState>,
) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("sub-font-size", &font_size.to_string())?;
    mpv.set_property("sub-color", &color)
}

#[tauri::command]
fn player_set_aspect_ratio(ratio: String, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("video-aspect-override", &ratio)
}

#[tauri::command]
fn player_screenshot(
    app: AppHandle,
    state: State<'_, PlaybackState>,
) -> Result<String, String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    let pic_dir = app
        .path()
        .picture_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| e.to_string())?
        .join("KoraPlayer-Screenshots");
    std::fs::create_dir_all(&pic_dir).map_err(|e| e.to_string())?;
    let filename = format!(
        "kora_shot_{}.png",
        chrono::Local::now().format("%Y%m%d_%H%M%S")
    );
    let out = pic_dir.join(filename);
    let out_str = out.to_string_lossy().into_owned();
    mpv.command(&["screenshot-to-file", &out_str, "subtitles"])?;
    Ok(out_str)
}

#[tauri::command]
fn player_set_ab_loop(
    a: Option<f64>,
    b: Option<f64>,
    state: State<'_, PlaybackState>,
) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    match a {
        Some(val) => mpv.set_property("ab-loop-a", &format!("{:.3}", val))?,
        None => mpv.set_property("ab-loop-a", "no")?,
    }
    match b {
        Some(val) => mpv.set_property("ab-loop-b", &format!("{:.3}", val))?,
        None => mpv.set_property("ab-loop-b", "no")?,
    }
    Ok(())
}

#[tauri::command]
fn player_set_eq_filter(af_value: String, state: State<'_, PlaybackState>) -> Result<(), String> {
    let guard = state.mpv.lock().unwrap();
    let mpv = guard.as_ref().ok_or_else(|| "libmpv not initialized".to_string())?;
    mpv.set_property("af", &af_value)
}

// --- PlaySpace Library Commands ---

#[tauri::command]
fn library_add_files(
    paths: Vec<String>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<MediaItem>, String> {
    let mut new_items = Vec::new();
    let mut added_paths = Vec::new();

    for raw_path in paths {
        let p = Path::new(&raw_path);
        if !p.is_file() {
            continue;
        }
        let parent_str = p
            .parent()
            .map(|d| d.to_string_lossy().into_owned())
            .unwrap_or_else(|| ".".to_string());
        let folder = state.db.add_folder(&parent_str)?;
        if let Some(item) = extract_media_item(folder.id, p, &state.db.cache_dir, false) {
            added_paths.push(item.path.clone());
            new_items.push(item);
        }
    }

    if !new_items.is_empty() {
        state.db.upsert_media_batch(&new_items)?;
    }

    let mut result = Vec::new();
    for p in &added_paths {
        if let Ok(Some(item)) = state.db.get_media_by_path(p) {
            result.push(item);
        }
    }

    // Enrich newly added videos (duration, resolution, thumbnail) in background
    let video_paths: Vec<(String, i64)> = result
        .iter()
        .filter(|m| m.media_type == MediaType::Video && (m.duration.is_none() || m.cover_path.is_none()))
        .map(|m| (m.path.clone(), m.folder_id))
        .collect();

    if !video_paths.is_empty() {
        let db_clone = Arc::clone(&state.db);
        let app_clone = app.clone();
        std::thread::spawn(move || {
            for (vpath_str, fid) in video_paths {
                let vpath = Path::new(&vpath_str);
                if !vpath.exists() {
                    continue;
                }
                let probed = probe_video_metadata(vpath);
                let (dur, w, h, vcodec) = probed.unwrap_or((None, None, None, None));
                let thumb_out = db_clone
                    .cache_dir
                    .join("thumbs")
                    .join(format!("{}.jpg", hash_path(&vpath_str)));
                let thumb_path = if generate_video_thumbnail(vpath, &thumb_out, dur) {
                    Some(db::normalize_path_str(&thumb_out.to_string_lossy()))
                } else {
                    None
                };
                if dur.is_some() || w.is_some() || thumb_path.is_some() {
                    let _ = db_clone.update_video_probe(&vpath_str, dur, w, h, vcodec, thumb_path);
                    let _ = app_clone.emit("library://folder-updated", fid);
                }
            }
        });
    }

    Ok(result)
}

#[tauri::command]
fn library_remove_file(path: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_media_by_path(&path)
}

#[tauri::command]
fn library_clear_all(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_library()
}

#[tauri::command]
fn library_scan_pc(
    app: AppHandle,
    state: State<'_, AppState>,
    scan_control: State<'_, PcScanControl>,
) -> Result<(), String> {
    scan_pc_async(app, Arc::clone(&state.db), &scan_control)
}

#[tauri::command]
fn library_cancel_pc_scan(scan_control: State<'_, PcScanControl>) {
    scan_control.cancel.store(true, std::sync::atomic::Ordering::SeqCst);
}

#[tauri::command]
fn library_add_folder(
    path: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<PlaySpaceFolder, String> {
    if !Path::new(&path).is_dir() {
        return Err(format!("Selected path is not an accessible directory: {}", path));
    }
    let folder = state.db.add_folder(&path)?;
    state.watcher.watch_folder(folder.id, &folder.path);
    scan_folder_async(app, Arc::clone(&state.db), folder.id, folder.path.clone());
    Ok(folder)
}

#[tauri::command]
fn library_remove_folder(folder_id: i64, state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(folders) = state.db.list_folders() {
        if let Some(f) = folders.into_iter().find(|f| f.id == folder_id) {
            state.watcher.unwatch_folder(&f.path);
        }
    }
    state.db.remove_folder(folder_id)
}

#[tauri::command]
fn library_list_folders(state: State<'_, AppState>) -> Result<Vec<PlaySpaceFolder>, String> {
    state.db.list_folders()
}

#[tauri::command]
fn library_rescan_folder(
    folder_id: i64,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let folders = state.db.list_folders()?;
    let folder = folders
        .into_iter()
        .find(|f| f.id == folder_id)
        .ok_or_else(|| "Folder not found".to_string())?;
    scan_folder_async(app, Arc::clone(&state.db), folder.id, folder.path);
    Ok(())
}

#[tauri::command]
fn library_rescan_all(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let folders = state.db.list_folders()?;
    for f in folders {
        scan_folder_async(app.clone(), Arc::clone(&state.db), f.id, f.path);
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderExtraFile {
    pub name: String,
    pub path: String,
    pub extension: String,
    pub size_bytes: i64,
    pub kind: String,
    pub relative_dir: Option<String>,
}

#[tauri::command]
fn library_list_folder_other_files(folder_path: String) -> Result<Vec<FolderExtraFile>, String> {
    let root = Path::new(&folder_path);
    if !root.is_dir() {
        return Ok(Vec::new());
    }

    let sub_exts = ["srt", "ass", "ssa", "vtt", "sub", "idx", "smi"];
    let img_exts = ["jpg", "jpeg", "png", "webp", "gif", "bmp", "tiff", "tif"];
    let txt_exts = ["nfo", "txt", "md", "xml", "json", "url", "sfv", "log"];
    let aud_exts = ["mp3", "flac", "wav", "aac", "m4a", "ogg", "opus", "ac3", "dts", "mka"];

    let mut dirs_to_check: Vec<(std::path::PathBuf, Option<String>)> =
        vec![(root.to_path_buf(), None)];
    if let Ok(entries) = std::fs::read_dir(root) {
        for entry in entries.flatten() {
            let ep = entry.path();
            if ep.is_dir() {
                let dname = entry.file_name().to_string_lossy().into_owned();
                dirs_to_check.push((ep, Some(dname)));
            }
        }
    }

    let mut seen = std::collections::HashSet::new();
    let mut extras = Vec::new();

    for (dir, rel_dir) in dirs_to_check {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let ep = entry.path();
            if !ep.is_file() {
                continue;
            }
            // Exclude video files (already shown in the primary Videos grid)
            if matches!(classify_media_file(&ep), Some((MediaType::Video, _))) {
                continue;
            }
            let path_str = db::normalize_path_str(&ep.to_string_lossy());
            if !seen.insert(path_str.to_ascii_lowercase()) {
                continue;
            }
            let name = ep
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("file")
                .to_string();
            let extension = ep
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            let size_bytes = entry.metadata().map(|m| m.len() as i64).unwrap_or(0);
            let kind = if sub_exts.contains(&extension.as_str()) {
                "subtitle"
            } else if img_exts.contains(&extension.as_str()) {
                "image"
            } else if txt_exts.contains(&extension.as_str()) {
                "text"
            } else if aud_exts.contains(&extension.as_str()) {
                "audio"
            } else {
                "other"
            }
            .to_string();

            extras.push(FolderExtraFile {
                name,
                path: path_str,
                extension,
                size_bytes,
                kind,
                relative_dir: rel_dir.clone(),
            });
        }
    }

    let rank = |k: &str| match k {
        "subtitle" => 0,
        "image" => 1,
        "text" => 2,
        "audio" => 3,
        _ => 4,
    };
    extras.sort_by(|a, b| {
        rank(&a.kind)
            .cmp(&rank(&b.kind))
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });

    Ok(extras)
}

#[tauri::command]
fn library_read_text_preview(path: String) -> Result<String, String> {
    let f = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    f.take(262_144)
        .read_to_end(&mut buf)
        .map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&buf).into_owned())
}

#[tauri::command]
fn library_query_media(
    folder_id: Option<i64>,
    media_type: Option<MediaType>,
    search: Option<String>,
    sort_by: Option<String>,
    sort_desc: Option<bool>,
    state: State<'_, AppState>,
) -> Result<Vec<MediaItem>, String> {
    state.db.query_media(
        folder_id,
        media_type,
        search.as_deref(),
        sort_by.as_deref().unwrap_or("name"),
        sort_desc.unwrap_or(false),
    )
}

#[tauri::command]
fn library_get_folder_counts(
    folder_id: Option<i64>,
    state: State<'_, AppState>,
) -> Result<FolderCounts, String> {
    state.db.get_folder_counts(folder_id)
}

#[tauri::command]
fn library_save_position(
    path: String,
    position: f64,
    duration: Option<f64>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.db.save_playback_position(&path, position, duration)
}

#[tauri::command]
fn library_get_position(path: String, state: State<'_, AppState>) -> Result<Option<f64>, String> {
    state.db.get_playback_position(&path)
}

#[tauri::command]
fn library_get_recently_played(
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<RecentlyPlayedItem>, String> {
    state.db.get_recently_played(limit.unwrap_or(40))
}

#[tauri::command]
fn library_get_resume_items(
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<MediaItem>, String> {
    state.db.get_resume_items(limit.unwrap_or(15))
}

#[tauri::command]
fn settings_get(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.db.get_settings()
}

#[tauri::command]
fn settings_save(settings: AppSettings, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_settings(&settings)
}

#[tauri::command]
fn library_clear_cache(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_cache()
}

#[tauri::command]
fn detect_sidecar_subtitles(media_path: String) -> Vec<String> {
    let p = Path::new(&media_path);
    let Some(parent) = p.parent() else {
        return Vec::new();
    };
    let Some(stem) = p.file_stem().and_then(|s| s.to_str()) else {
        return Vec::new();
    };
    let stem_lower = stem.to_ascii_lowercase();
    let exts = ["srt", "ass", "ssa", "vtt", "sub", "idx", "smi"];

    let mut search_dirs = vec![parent.to_path_buf()];
    for sub_dir_name in ["Subs", "Subtitles"] {
        let sub_dir = parent.join(sub_dir_name);
        if sub_dir.is_dir() {
            search_dirs.push(sub_dir);
        }
    }

    let mut seen = std::collections::HashSet::new();
    let mut candidates: Vec<(u8, String)> = Vec::new();
    for dir in search_dirs {
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let ep = entry.path();
                if ep.is_file() {
                    let ext_ok = ep
                        .extension()
                        .and_then(|e| e.to_str())
                        .map(|e| exts.contains(&e.to_ascii_lowercase().as_str()))
                        .unwrap_or(false);
                    if ext_ok {
                        let path_str = ep.to_string_lossy().into_owned();
                        if !seen.insert(path_str.to_ascii_lowercase()) {
                            continue;
                        }
                        let sub_stem_lower = ep
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .map(|s| s.to_ascii_lowercase())
                            .unwrap_or_default();
                        // Priority: 0 = exact/prefix filename match, 1 = English/lang tag, 2 = any subtitle in folder
                        let priority = if sub_stem_lower.starts_with(&stem_lower) {
                            0
                        } else if sub_stem_lower.contains("eng") || sub_stem_lower == "en" {
                            1
                        } else {
                            2
                        };
                        candidates.push((priority, path_str));
                    }
                }
            }
        }
    }

    candidates.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    candidates.into_iter().map(|(_, p)| p).collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PlaybackState::new())
        .manage(OsMediaState::new())
        .manage(PcScanControl::new())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            let cache_dir = app
                .path()
                .app_cache_dir()
                .expect("failed to resolve app cache dir");
            let db_path = data_dir.join("kora_player.db");

            let db = Arc::new(
                Database::open(&db_path, cache_dir).expect("failed to initialize SQLite database"),
            );
            let watcher = Arc::new(
                LibraryWatcher::new(app.handle().clone(), Arc::clone(&db))
                    .expect("failed to initialize library watcher"),
            );

            // Re-watch existing folders on startup
            if let Ok(folders) = db.list_folders() {
                for f in folders {
                    watcher.watch_folder(f.id, &f.path);
                }
            }

            app.manage(AppState { db, watcher });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            player_init,
            player_load,
            player_set_paused,
            player_update_os_playback,
            player_seek,
            player_set_volume,
            player_set_mute,
            player_set_speed,
            player_set_viewport,
            player_get_tracks,
            player_get_audio_details,
            player_set_audio_track,
            player_set_subtitle_track,
            player_add_subtitle,
            player_set_subtitle_delay,
            player_set_subtitle_style,
            player_set_aspect_ratio,
            player_screenshot,
            player_set_ab_loop,
            player_set_eq_filter,
            library_add_files,
            library_remove_file,
            library_clear_all,
            library_scan_pc,
            library_cancel_pc_scan,
            library_list_folder_other_files,
            library_read_text_preview,
            library_add_folder,
            library_remove_folder,
            library_list_folders,
            library_rescan_folder,
            library_rescan_all,
            library_query_media,
            library_get_folder_counts,
            library_save_position,
            library_get_position,
            library_get_recently_played,
            library_get_resume_items,
            settings_get,
            settings_save,
            library_clear_cache,
            detect_sidecar_subtitles,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kora Media Vault");
}
