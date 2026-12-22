use crate::db::{normalize_path_str, Database, MediaType, NewMediaItem};
use crate::playback::mpv_engine::{generate_video_thumbnail, probe_video_metadata};
use lofty::prelude::{Accessor, AudioFile, TaggedFileExt};
use lofty::probe::Probe;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Runtime};
use walkdir::{DirEntry, WalkDir};

pub const AUDIO_EXTENSIONS: &[&str] = &[
    "mp3", "flac", "wav", "aac", "m4a", "ogg", "opus", "wma", "alac", "aiff",
];

pub const VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "mkv", "avi", "mov", "webm", "wmv", "flv", "m4v", "ts", "mpg",
];

pub const PHOTO_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "webp", "gif", "bmp", "tiff", "tif", "avif", "heic", "heif", "ico",
    "svg",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgressEvent {
    pub folder_id: i64,
    pub scanned: usize,
    pub total: usize,
    pub done: bool,
    pub current_file: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcScanProgressEvent {
    pub scanning: bool,
    pub checked: usize,
    pub audio_found: usize,
    pub video_found: usize,
    pub photo_found: usize,
    pub new_added: usize,
    pub current_path: Option<String>,
    pub done: bool,
}

pub struct PcScanControl {
    pub running: Arc<AtomicBool>,
    pub cancel: Arc<AtomicBool>,
}

impl PcScanControl {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            cancel: Arc::new(AtomicBool::new(false)),
        }
    }
}

/// Classify a media file by extension first, then magic-byte probing when needed.
pub fn classify_media_file(path: &Path) -> Option<(MediaType, String)> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    if AUDIO_EXTENSIONS.contains(&ext.as_str()) {
        // Disambiguate files with generic/misnamed container headers when possible
        if let Some(probed) = probe_magic_bytes(path) {
            return Some((probed, ext));
        }
        return Some((MediaType::Audio, ext));
    }

    if VIDEO_EXTENSIONS.contains(&ext.as_str()) {
        if let Some(probed) = probe_magic_bytes(path) {
            return Some((probed, ext));
        }
        return Some((MediaType::Video, ext));
    }

    if PHOTO_EXTENSIONS.contains(&ext.as_str()) {
        if let Some(probed) = probe_magic_bytes(path) {
            return Some((probed, ext));
        }
        return Some((MediaType::Photo, ext));
    }

    None
}

/// Probe file header magic bytes to confirm container type (handles misnamed files).
pub fn probe_magic_bytes(path: &Path) -> Option<MediaType> {
    let mut file = File::open(path).ok()?;
    let mut buf = [0u8; 16];
    let n = file.read(&mut buf).ok()?;
    if n < 4 {
        return None;
    }

    // ID3 tag or MP3 frame sync
    if buf.starts_with(b"ID3") || (buf[0] == 0xFF && (buf[1] & 0xE0) == 0xE0) {
        return Some(MediaType::Audio);
    }
    // FLAC
    if buf.starts_with(b"fLaC") {
        return Some(MediaType::Audio);
    }
    // OGG / OPUS
    if buf.starts_with(b"OggS") {
        return Some(MediaType::Audio);
    }
    // PNG
    if n >= 8 && buf.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some(MediaType::Photo);
    }
    // JPEG
    if buf.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some(MediaType::Photo);
    }
    // GIF
    if n >= 6 && (buf.starts_with(b"GIF87a") || buf.starts_with(b"GIF89a")) {
        return Some(MediaType::Photo);
    }
    // BMP
    if buf.starts_with(b"BM") {
        return Some(MediaType::Photo);
    }
    // RIFF WAVE vs AVI vs WEBP
    if n >= 12 && buf.starts_with(b"RIFF") {
        if &buf[8..12] == b"WAVE" {
            return Some(MediaType::Audio);
        }
        if &buf[8..12] == b"AVI " {
            return Some(MediaType::Video);
        }
        if &buf[8..12] == b"WEBP" {
            return Some(MediaType::Photo);
        }
    }
    // AIFF
    if n >= 12 && buf.starts_with(b"FORM") && &buf[8..12] == b"AIFF" {
        return Some(MediaType::Audio);
    }
    // EBML (MKV / WebM)
    if buf.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        return Some(MediaType::Video);
    }
    // FLV
    if buf.starts_with(b"FLV\x01") {
        return Some(MediaType::Video);
    }
    // ISO BMFF ftyp (mp4/m4v/mov vs m4a/alac)
    if n >= 12 && &buf[4..8] == b"ftyp" {
        let brand = &buf[8..12];
        if brand == b"M4A " || brand == b"M4B " {
            return Some(MediaType::Audio);
        }
    }

    None
}

pub fn probe_image_dimensions(path: &Path) -> Option<(i64, i64)> {
    let mut f = File::open(path).ok()?;
    let mut header = [0u8; 32];
    let n = f.read(&mut header).ok()?;

    // PNG: width @ 16..20, height @ 20..24 (big endian)
    if n >= 24 && header.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        let w = u32::from_be_bytes([header[16], header[17], header[18], header[19]]) as i64;
        let h = u32::from_be_bytes([header[20], header[21], header[22], header[23]]) as i64;
        return Some((w, h));
    }

    // GIF: width @ 6..8, height @ 8..10 (little endian)
    if n >= 10 && (header.starts_with(b"GIF87a") || header.starts_with(b"GIF89a")) {
        let w = u16::from_le_bytes([header[6], header[7]]) as i64;
        let h = u16::from_le_bytes([header[8], header[9]]) as i64;
        return Some((w, h));
    }

    // BMP: width @ 18..22, height @ 22..26 (little endian)
    if n >= 26 && header.starts_with(b"BM") {
        let w = i32::from_le_bytes([header[18], header[19], header[20], header[21]]).abs() as i64;
        let h = i32::from_le_bytes([header[22], header[23], header[24], header[25]]).abs() as i64;
        return Some((w, h));
    }

    // WebP VP8X
    if n >= 30 && header.starts_with(b"RIFF") && &header[8..12] == b"WEBP" {
        if &header[12..16] == b"VP8X" {
            let w = (1 + (u32::from_le_bytes([header[24], header[25], header[26], 0]))) as i64;
            let h = (1 + (u32::from_le_bytes([header[27], header[28], header[29], 0]))) as i64;
            return Some((w, h));
        }
        if &header[12..16] == b"VP8 " {
            let w = (u16::from_le_bytes([header[26], header[27]]) & 0x3FFF) as i64;
            let h = (u16::from_le_bytes([header[28], header[29]]) & 0x3FFF) as i64;
            return Some((w, h));
        }
    }

    // JPEG: scan SOF markers
    if n >= 4 && header.starts_with(&[0xFF, 0xD8]) {
        use std::io::Seek;
        f.seek(std::io::SeekFrom::Start(2)).ok()?;
        let mut buf = Vec::with_capacity(65536);
        f.take(262144).read_to_end(&mut buf).ok()?;
        let mut i = 0;
        while i + 9 < buf.len() {
            if buf[i] != 0xFF {
                i += 1;
                continue;
            }
            while i < buf.len() && buf[i] == 0xFF {
                i += 1;
            }
            if i >= buf.len() {
                break;
            }
            let marker = buf[i];
            i += 1;
            if matches!(marker, 0xC0..=0xC3 | 0xC5..=0xC7 | 0xC9..=0xCB | 0xCD..=0xCF) {
                if i + 7 <= buf.len() {
                    let h = u16::from_be_bytes([buf[i + 3], buf[i + 4]]) as i64;
                    let w = u16::from_be_bytes([buf[i + 5], buf[i + 6]]) as i64;
                    return Some((w, h));
                }
                break;
            }
            if marker == 0xD9 || marker == 0xDA {
                break;
            }
            if i + 2 > buf.len() {
                break;
            }
            let seg_len = u16::from_be_bytes([buf[i], buf[i + 1]]) as usize;
            if seg_len < 2 {
                break;
            }
            i += seg_len;
        }
    }

    None
}

pub fn parse_artist_title_from_filename(filename: &str) -> (Option<String>, Option<String>) {
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(filename);

    // Strip common trailing brackets/domains like (mp3.pm), [320kbps], (Official Video)
    let mut cleaned = stem.replace('_', " ");
    for marker in ["(mp3.pm)", "(mp3pm)", "[mp3.pm]", "(www.", "[www."] {
        if let Some(idx) = cleaned.to_ascii_lowercase().find(marker) {
            cleaned = cleaned[..idx].to_string();
        }
    }
    let cleaned = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if cleaned.is_empty() {
        return (None, None);
    }

    if let Some((left, right)) = cleaned.split_once(" - ") {
        let a = left.trim();
        let t = right.trim();
        return (
            if a.is_empty() { None } else { Some(a.to_string()) },
            if t.is_empty() { None } else { Some(t.to_string()) },
        );
    }

    (None, Some(cleaned))
}

pub fn find_folder_cover(audio_path: &Path) -> Option<String> {
    let parent = audio_path.parent()?;
    let stem = audio_path
        .file_stem()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let img_exts = ["jpg", "jpeg", "png", "webp"];
    let preferred_names = ["cover", "folder", "album", "front", "artwork", "thumb"];

    let entries = std::fs::read_dir(parent).ok()?;
    let mut fallback: Option<String> = None;
    for entry in entries.flatten() {
        let ep = entry.path();
        if !ep.is_file() {
            continue;
        }
        let ext = ep
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        if !img_exts.contains(&ext.as_str()) {
            continue;
        }
        let fname = ep
            .file_stem()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        let norm = normalize_path_str(&ep.to_string_lossy());
        if fname == stem || preferred_names.contains(&fname.as_str()) {
            return Some(norm);
        }
        if fallback.is_none() {
            fallback = Some(norm);
        }
    }
    fallback
}

pub fn hash_path(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    format!("{:x}", hasher.finalize())
}

pub fn extract_media_item(
    folder_id: i64,
    path: &Path,
    cache_dir: &Path,
    probe_video_sync: bool,
) -> Option<NewMediaItem> {
    let (media_type, extension) = classify_media_file(path)?;
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() {
        return None;
    }

    let norm_path = normalize_path_str(&path.to_string_lossy());
    let filename = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();
    let size_bytes = meta.len() as i64;
    let modified_at = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let added_at = chrono::Utc::now().timestamp();

    let mut title = None;
    let mut artist = None;
    let mut album = None;
    let mut duration = None;
    let mut width = None;
    let mut height = None;
    let mut codec = Some(extension.to_uppercase());
    let mut cover_path = None;

    match media_type {
        MediaType::Audio => {
            if let Ok(probe) = Probe::open(path) {
                if let Ok(tagged) = probe.read() {
                    let dur = tagged.properties().duration().as_secs_f64();
                    if dur > 0.0 {
                        duration = Some(dur);
                    }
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
                        if cover_path.is_none() {
                            if let Some(pic) = tag.pictures().first() {
                                let hash = hash_path(&format!("{}:{:?}", norm_path, album));
                                let ext = match pic.mime_type() {
                                    Some(lofty::picture::MimeType::Png) => "png",
                                    _ => "jpg",
                                };
                                let out = cache_dir.join("covers").join(format!("{}.{}", hash, ext));
                                if !out.exists() {
                                    let _ = std::fs::write(&out, pic.data());
                                }
                                if out.exists() {
                                    cover_path = Some(normalize_path_str(&out.to_string_lossy()));
                                }
                            }
                        }
                    }
                }
            }

            if cover_path.is_none() {
                cover_path = find_folder_cover(path);
            }

            let (parsed_artist, parsed_title) = parse_artist_title_from_filename(&filename);
            if artist.is_none() {
                artist = parsed_artist;
            }
            if title.is_none() {
                title = parsed_title;
            }
        }
        MediaType::Video => {
            let thumb_out = cache_dir
                .join("thumbs")
                .join(format!("{}.jpg", hash_path(&norm_path)));
            if thumb_out.exists() {
                cover_path = Some(normalize_path_str(&thumb_out.to_string_lossy()));
            }
            if probe_video_sync {
                if let Some((dur, w, h, vcodec)) = probe_video_metadata(path) {
                    duration = dur;
                    width = w;
                    height = h;
                    if vcodec.is_some() {
                        codec = vcodec;
                    }
                }
                if generate_video_thumbnail(path, &thumb_out, duration) {
                    cover_path = Some(normalize_path_str(&thumb_out.to_string_lossy()));
                }
            }
        }
        MediaType::Photo => {
            cover_path = Some(norm_path.clone());
            if let Some((w, h)) = probe_image_dimensions(path) {
                width = Some(w);
                height = Some(h);
            }
        }
    }

    Some(NewMediaItem {
        folder_id,
        path: norm_path,
        filename,
        media_type,
        extension,
        title,
        artist,
        album,
        duration,
        width,
        height,
        codec,
        cover_path,
        size_bytes,
        added_at,
        modified_at,
    })
}

pub fn scan_folder_async<R: Runtime>(
    app: AppHandle<R>,
    db: Arc<Database>,
    folder_id: i64,
    folder_path: String,
) {
    std::thread::spawn(move || {
        let root = Path::new(&folder_path);
        if !root.exists() {
            let _ = app.emit(
                "library://scan-progress",
                ScanProgressEvent {
                    folder_id,
                    scanned: 0,
                    total: 0,
                    done: true,
                    current_file: None,
                },
            );
            let _ = app.emit("library://folder-updated", folder_id);
            return;
        }

        // Fast file discovery first so we can show accurate total progress
        let files: Vec<std::path::PathBuf> = WalkDir::new(root)
            .follow_links(false)
            .into_iter()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_type().is_file())
            .map(|e| e.into_path())
            .filter(|p| classify_media_file(p).is_some())
            .collect();

        let total = files.len();
        let mut seen_paths = HashSet::with_capacity(total);
        let mut batch = Vec::with_capacity(200);

        for (idx, path) in files.iter().enumerate() {
            if let Some(item) = extract_media_item(folder_id, path, &db.cache_dir, false) {
                seen_paths.insert(item.path.clone());
                batch.push(item);
            }

            if batch.len() >= 200 {
                let _ = db.upsert_media_batch(&batch);
                batch.clear();
            }

            if idx % 25 == 0 || idx + 1 == total {
                let _ = app.emit(
                    "library://scan-progress",
                    ScanProgressEvent {
                        folder_id,
                        scanned: idx + 1,
                        total,
                        done: false,
                        current_file: path
                            .file_name()
                            .and_then(|n| n.to_str())
                            .map(String::from),
                    },
                );
            }
        }

        if !batch.is_empty() {
            let _ = db.upsert_media_batch(&batch);
        }

        let _ = db.delete_missing_in_folder(folder_id, &seen_paths);
        let _ = db.mark_folder_scanned(folder_id);

        let _ = app.emit(
            "library://scan-progress",
            ScanProgressEvent {
                folder_id,
                scanned: total,
                total,
                done: true,
                current_file: None,
            },
        );
        let _ = app.emit("library://folder-updated", folder_id);

        // Phase 2: Background video probing & thumbnail caching (non-blocking)
        if let Ok(unprobed) = db.list_unprobed_videos(250) {
            for video in unprobed {
                let vpath = Path::new(&video.path);
                if !vpath.exists() {
                    continue;
                }
                let probed = probe_video_metadata(vpath);
                let (dur, w, h, vcodec) = probed.unwrap_or((None, None, None, None));
                let thumb_out = db
                    .cache_dir
                    .join("thumbs")
                    .join(format!("{}.jpg", hash_path(&video.path)));
                let thumb_path = if generate_video_thumbnail(vpath, &thumb_out, dur) {
                    Some(normalize_path_str(&thumb_out.to_string_lossy()))
                } else {
                    None
                };
                if dur.is_some() || w.is_some() || thumb_path.is_some() {
                    let _ = db.update_video_probe(&video.path, dur, w, h, vcodec, thumb_path);
                    let _ = app.emit("library://folder-updated", video.folder_id);
                }
            }
        }
    });
}

pub fn is_ignored_dir(entry: &DirEntry) -> bool {
    if !entry.file_type().is_dir() {
        return false;
    }
    let name = entry.file_name().to_string_lossy();
    let lower = name.to_ascii_lowercase();
    if lower.starts_with('.') || lower.starts_with('$') {
        // Skip hidden/system folders like .git, .cargo, .venv, $Recycle.Bin
        return entry.depth() > 0;
    }
    matches!(
        lower.as_str(),
        "windows"
            | "program files"
            | "program files (x86)"
            | "programdata"
            | "appdata"
            | "system volume information"
            | "perflogs"
            | "recovery"
            | "msocache"
            | "node_modules"
            | "target"
            | "venv"
            | "__pycache__"
            | "onedrivetemp"
            | "amd"
            | "intel"
            | "nvidia"
            | "windowsapps"
            | "winsxs"
    )
}

pub fn collect_pc_scan_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        let sys_drive = std::env::var("SystemDrive")
            .unwrap_or_else(|_| "C:".to_string())
            .to_ascii_uppercase();

        if let Ok(user_profile) = std::env::var("USERPROFILE") {
            let up = PathBuf::from(&user_profile);
            if up.is_dir() {
                roots.push(up);
            }
        }

        for letter in b'A'..=b'Z' {
            let drive_str = format!("{}:\\", letter as char);
            let drive_path = PathBuf::from(&drive_str);
            if !drive_path.exists() {
                continue;
            }
            if format!("{}:", letter as char) == sys_drive {
                // On system drive, scan non-system top-level directories (skipping Users/Windows/Program Files)
                if let Ok(entries) = std::fs::read_dir(&drive_path) {
                    for entry in entries.flatten() {
                        let ep = entry.path();
                        if !ep.is_dir() {
                            continue;
                        }
                        let lower = entry.file_name().to_string_lossy().to_ascii_lowercase();
                        if matches!(
                            lower.as_str(),
                            "users"
                                | "windows"
                                | "program files"
                                | "program files (x86)"
                                | "programdata"
                                | "perflogs"
                                | "recovery"
                                | "system volume information"
                        ) || lower.starts_with('$')
                            || lower.starts_with('.')
                        {
                            continue;
                        }
                        roots.push(ep);
                    }
                }
            } else if std::fs::read_dir(&drive_path).is_ok() {
                roots.push(drive_path);
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(home) = std::env::var("HOME") {
            let hp = PathBuf::from(home);
            if hp.is_dir() {
                roots.push(hp);
            }
        }
        for mount in ["/Volumes", "/mnt", "/media"] {
            let mp = PathBuf::from(mount);
            if mp.is_dir() {
                roots.push(mp);
            }
        }
    }

    roots
}

pub fn scan_pc_async<R: Runtime>(
    app: AppHandle<R>,
    db: Arc<Database>,
    control: &PcScanControl,
) -> Result<(), String> {
    if control
        .running
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("PC scan is already running".to_string());
    }
    control.cancel.store(false, Ordering::SeqCst);

    let running = Arc::clone(&control.running);
    let cancel = Arc::clone(&control.cancel);

    std::thread::spawn(move || {
        let roots = collect_pc_scan_roots();
        let existing_paths = db.list_all_media_paths().unwrap_or_default();
        let mut seen_paths: HashSet<String> = HashSet::with_capacity(existing_paths.len());

        let mut checked: usize = 0;
        let mut audio_found: usize = 0;
        let mut video_found: usize = 0;
        let mut photo_found: usize = 0;
        let mut new_added: usize = 0;
        let mut batch: Vec<NewMediaItem> = Vec::with_capacity(120);
        let mut folder_cache: std::collections::HashMap<String, i64> =
            std::collections::HashMap::new();
        let mut last_emit = std::time::Instant::now();

        let _ = app.emit(
            "library://pc-scan-progress",
            PcScanProgressEvent {
                scanning: true,
                checked: 0,
                audio_found: 0,
                video_found: 0,
                photo_found: 0,
                new_added: 0,
                current_path: Some("Scanning PC for media & photos...".to_string()),
                done: false,
            },
        );

        'outer: for root in roots {
            let walker = WalkDir::new(&root)
                .follow_links(false)
                .into_iter()
                .filter_entry(|e| !is_ignored_dir(e));

            for entry in walker.flatten() {
                if cancel.load(Ordering::Relaxed) {
                    break 'outer;
                }
                if !entry.file_type().is_file() {
                    continue;
                }
                checked += 1;
                let path = entry.path();

                if let Some((mt, _)) = classify_media_file(path) {
                    // Skip tiny <3KB icon/thumbnail artifacts when scanning the whole PC
                    let size_ok = entry
                        .metadata()
                        .map(|m| mt != MediaType::Photo || m.len() >= 3072)
                        .unwrap_or(true);
                    if !size_ok {
                        continue;
                    }

                    let norm_path = normalize_path_str(&path.to_string_lossy());
                    seen_paths.insert(norm_path.clone());

                    match mt {
                        MediaType::Audio => audio_found += 1,
                        MediaType::Video => video_found += 1,
                        MediaType::Photo => photo_found += 1,
                    }

                    // Incremental sync: skip already indexed files
                    if existing_paths.contains(&norm_path) {
                        if last_emit.elapsed().as_millis() >= 120 {
                            last_emit = std::time::Instant::now();
                            let _ = app.emit(
                                "library://pc-scan-progress",
                                PcScanProgressEvent {
                                    scanning: true,
                                    checked,
                                    audio_found,
                                    video_found,
                                    photo_found,
                                    new_added,
                                    current_path: Some(norm_path),
                                    done: false,
                                },
                            );
                        }
                        continue;
                    }

                    let parent_str = path
                        .parent()
                        .map(|p| p.to_string_lossy().into_owned())
                        .unwrap_or_else(|| ".".to_string());

                    let folder_id = if let Some(&fid) = folder_cache.get(&parent_str) {
                        fid
                    } else if let Ok(folder) = db.add_folder(&parent_str) {
                        folder_cache.insert(parent_str, folder.id);
                        folder.id
                    } else {
                        continue;
                    };

                    if let Some(item) = extract_media_item(folder_id, path, &db.cache_dir, false) {
                        new_added += 1;
                        batch.push(item);
                    }

                    if batch.len() >= 100 {
                        let _ = db.upsert_media_batch(&batch);
                        batch.clear();
                        let _ = app.emit("library://folder-updated", 0i64);
                    }
                }

                if last_emit.elapsed().as_millis() >= 120 {
                    last_emit = std::time::Instant::now();
                    let _ = app.emit(
                        "library://pc-scan-progress",
                        PcScanProgressEvent {
                            scanning: true,
                            checked,
                            audio_found,
                            video_found,
                            photo_found,
                            new_added,
                            current_path: Some(path.to_string_lossy().into_owned()),
                            done: false,
                        },
                    );
                }
            }
        }

        if !batch.is_empty() {
            let _ = db.upsert_media_batch(&batch);
            batch.clear();
        }

        // Remove deleted/missing files only when scan finished without user cancellation
        if !cancel.load(Ordering::Relaxed) {
            let stale: Vec<String> = existing_paths
                .difference(&seen_paths)
                .cloned()
                .collect();
            if !stale.is_empty() {
                let _ = db.delete_media_paths_batch(&stale);
            }
            if let Ok(mut s) = db.get_settings() {
                if !s.has_scanned_pc {
                    s.has_scanned_pc = true;
                    let _ = db.save_settings(&s);
                }
            }
        }

        let _ = app.emit("library://folder-updated", 0i64);
        let _ = app.emit(
            "library://pc-scan-progress",
            PcScanProgressEvent {
                scanning: false,
                checked,
                audio_found,
                video_found,
                photo_found,
                new_added,
                current_path: None,
                done: true,
            },
        );

        running.store(false, Ordering::SeqCst);

        // Phase 2: Enrich discovered videos in background
        if !cancel.load(Ordering::Relaxed) {
            if let Ok(unprobed) = db.list_unprobed_videos(250) {
                for video in unprobed {
                    if cancel.load(Ordering::Relaxed) {
                        break;
                    }
                    let vpath = Path::new(&video.path);
                    if !vpath.exists() {
                        continue;
                    }
                    let probed = probe_video_metadata(vpath);
                    let (dur, w, h, vcodec) = probed.unwrap_or((None, None, None, None));
                    let thumb_out = db
                        .cache_dir
                        .join("thumbs")
                        .join(format!("{}.jpg", hash_path(&video.path)));
                    let thumb_path = if generate_video_thumbnail(vpath, &thumb_out, dur) {
                        Some(normalize_path_str(&thumb_out.to_string_lossy()))
                    } else {
                        None
                    };
                    if dur.is_some() || w.is_some() || thumb_path.is_some() {
                        let _ = db.update_video_probe(&video.path, dur, w, h, vcodec, thumb_path);
                        let _ = app.emit("library://folder-updated", video.folder_id);
                    }
                }
            }
        }
    });

    Ok(())
}
