use crate::db::{Database, MediaType};
use crate::scanner::{classify_media_file, probe_magic_bytes};
use std::fs;
use std::path::PathBuf;

fn temp_test_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "kora_test_{}_{}",
        name,
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn test_classify_audio_and_video_extensions() {
    let audio_exts = ["mp3", "flac", "wav", "aac", "m4a", "ogg", "opus", "wma", "alac", "aiff"];
    for ext in audio_exts {
        let p = PathBuf::from(format!("sample.{}", ext));
        let res = classify_media_file(&p);
        assert_eq!(res.map(|(t, _)| t), Some(MediaType::Audio), "ext={}", ext);
    }

    let video_exts = ["mp4", "mkv", "avi", "mov", "webm", "wmv", "flv", "m4v", "ts", "mpg"];
    for ext in video_exts {
        let p = PathBuf::from(format!("clip.{}", ext));
        let res = classify_media_file(&p);
        assert_eq!(res.map(|(t, _)| t), Some(MediaType::Video), "ext={}", ext);
    }

    let photo_exts = ["jpg", "jpeg", "png", "webp", "gif", "bmp"];
    for ext in photo_exts {
        let p = PathBuf::from(format!("img.{}", ext));
        let res = classify_media_file(&p);
        assert_eq!(res.map(|(t, _)| t), Some(MediaType::Photo), "ext={}", ext);
    }

    assert_eq!(classify_media_file(&PathBuf::from("notes.txt")), None);
    assert_eq!(classify_media_file(&PathBuf::from("movie.srt")), None);
}

#[test]
fn test_magic_byte_probing() {
    let dir = temp_test_dir("magic");

    // RIFF WAVE disguised as .mp4 should probe as Audio
    let fake_mp4 = dir.join("disguised.mp4");
    fs::write(&fake_mp4, b"RIFF\x24\x00\x00\x00WAVEfmt ").unwrap();
    assert_eq!(probe_magic_bytes(&fake_mp4), Some(MediaType::Audio));
    assert_eq!(
        classify_media_file(&fake_mp4).map(|(t, _)| t),
        Some(MediaType::Audio)
    );

    // EBML header (MKV/WebM)
    let mkv = dir.join("video.mkv");
    fs::write(&mkv, &[0x1A, 0x45, 0xDF, 0xA3, 0x93, 0x42, 0x82, 0x88]).unwrap();
    assert_eq!(probe_magic_bytes(&mkv), Some(MediaType::Video));

    // FLAC header
    let flac = dir.join("track.flac");
    fs::write(&flac, b"fLaC\x00\x00\x00\x22").unwrap();
    assert_eq!(probe_magic_bytes(&flac), Some(MediaType::Audio));

    // PNG header + IHDR dimensions (320x240)
    let png = dir.join("photo.png");
    let mut png_bytes = vec![
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
        0x00, 0x00, 0x00, 0x0D, b'I', b'H', b'D', b'R',
    ];
    png_bytes.extend_from_slice(&320u32.to_be_bytes());
    png_bytes.extend_from_slice(&240u32.to_be_bytes());
    fs::write(&png, &png_bytes).unwrap();
    assert_eq!(probe_magic_bytes(&png), Some(MediaType::Photo));
    assert_eq!(crate::scanner::probe_image_dimensions(&png), Some((320, 240)));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_sqlite_playspace_crud_and_counts() {
    let dir = temp_test_dir("db");
    let db_path = dir.join("test.db");
    let cache_dir = dir.join("cache");
    let media_dir = dir.join("media");
    fs::create_dir_all(&media_dir).unwrap();

    let db = Database::open(&db_path, cache_dir).unwrap();
    let folder = db.add_folder(&media_dir.to_string_lossy()).unwrap();
    assert!(folder.exists);

    let items = vec![
        crate::db::NewMediaItem {
            folder_id: folder.id,
            path: media_dir.join("song.mp3").to_string_lossy().into_owned(),
            filename: "song.mp3".into(),
            media_type: MediaType::Audio,
            extension: "mp3".into(),
            title: Some("Midnight Echo".into()),
            artist: Some("Kora".into()),
            album: Some("Studio".into()),
            duration: Some(210.0),
            width: None,
            height: None,
            codec: Some("Mpeg".into()),
            cover_path: None,
            size_bytes: 1024,
            added_at: 100,
            modified_at: 100,
        },
        crate::db::NewMediaItem {
            folder_id: folder.id,
            path: media_dir.join("trailer.mkv").to_string_lossy().into_owned(),
            filename: "trailer.mkv".into(),
            media_type: MediaType::Video,
            extension: "mkv".into(),
            title: None,
            artist: None,
            album: None,
            duration: Some(95.0),
            width: Some(1920),
            height: Some(1080),
            codec: Some("h264".into()),
            cover_path: None,
            size_bytes: 4096,
            added_at: 101,
            modified_at: 101,
        },
        crate::db::NewMediaItem {
            folder_id: folder.id,
            path: media_dir.join("cover.png").to_string_lossy().into_owned(),
            filename: "cover.png".into(),
            media_type: MediaType::Photo,
            extension: "png".into(),
            title: None,
            artist: None,
            album: None,
            duration: None,
            width: Some(1280),
            height: Some(720),
            codec: Some("PNG".into()),
            cover_path: Some(media_dir.join("cover.png").to_string_lossy().into_owned()),
            size_bytes: 2048,
            added_at: 102,
            modified_at: 102,
        },
    ];
    db.upsert_media_batch(&items).unwrap();

    let counts = db.get_folder_counts(Some(folder.id)).unwrap();
    assert_eq!(counts.audio_count, 1);
    assert_eq!(counts.video_count, 1);
    assert_eq!(counts.photo_count, 1);

    let audio_only = db
        .query_media(Some(folder.id), Some(MediaType::Audio), None, "name", false)
        .unwrap();
    assert_eq!(audio_only.len(), 1);
    assert_eq!(audio_only[0].filename, "song.mp3");

    let search_hits = db
        .query_media(None, None, Some("midnight"), "name", false)
        .unwrap();
    assert_eq!(search_hits.len(), 1);

    db.save_playback_position(&items[1].path, 42.5, Some(95.0)).unwrap();
    assert_eq!(db.get_playback_position(&items[1].path).unwrap(), Some(42.5));
    assert_eq!(db.get_resume_items(10).unwrap().len(), 1);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_detect_all_folder_subtitles() {
    let dir = temp_test_dir("subs");
    let video = dir.join("Movie.2025.mp4");
    let exact_sub = dir.join("Movie.2025.srt");
    let other_sub = dir.join("English.ass");
    let subs_folder = dir.join("Subs");
    fs::create_dir_all(&subs_folder).unwrap();
    let nested_sub = subs_folder.join("track1.vtt");

    fs::write(&video, b"").unwrap();
    fs::write(&exact_sub, b"1\n00:00:00,000 --> 00:00:01,000\nHi\n").unwrap();
    fs::write(&other_sub, b"[Script Info]\n").unwrap();
    fs::write(&nested_sub, b"WEBVTT\n").unwrap();

    let found = crate::detect_sidecar_subtitles(video.to_string_lossy().into_owned());
    assert_eq!(found.len(), 3);
    assert!(found[0].ends_with("Movie.2025.srt"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_pc_scan_roots_non_empty() {
    let roots = crate::scanner::collect_pc_scan_roots();
    assert!(!roots.is_empty(), "PC scan should discover at least one user/drive root");
}

#[test]
fn test_list_folder_other_files_excludes_videos() {
    let dir = temp_test_dir("extras");
    let subs = dir.join("Subs");
    fs::create_dir_all(&subs).unwrap();
    fs::write(dir.join("Movie.mp4"), b"").unwrap();
    fs::write(dir.join("Movie.nfo"), b"<movie><title>Test</title></movie>").unwrap();
    fs::write(dir.join("poster.jpg"), b"").unwrap();
    fs::write(subs.join("English.srt"), b"1\n00:00:00,000 --> 00:00:01,000\nHello\n").unwrap();

    let extras = crate::library_list_folder_other_files(dir.to_string_lossy().into_owned()).unwrap();
    assert_eq!(extras.len(), 3);
    assert!(extras.iter().all(|e| e.name != "Movie.mp4"));
    assert_eq!(extras[0].kind, "subtitle");
    assert_eq!(extras[0].relative_dir.as_deref(), Some("Subs"));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_parse_artist_title_from_filename() {
    let (artist, title) =
        crate::scanner::parse_artist_title_from_filename("Sonu_Nigam_-_Jaane_Kyun_Mein_Tujhko_Jaan_2000_(mp3.pm).mp3");
    assert_eq!(artist.as_deref(), Some("Sonu Nigam"));
    assert_eq!(title.as_deref(), Some("Jaane Kyun Mein Tujhko Jaan 2000"));
}
