use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MediaType {
    Audio,
    Video,
    Photo,
}

impl MediaType {
    pub fn as_str(&self) -> &'static str {
        match self {
            MediaType::Audio => "audio",
            MediaType::Video => "video",
            MediaType::Photo => "photo",
        }
    }

    pub fn from_str(s: &str) -> Self {
        if s.eq_ignore_ascii_case("video") {
            MediaType::Video
        } else if s.eq_ignore_ascii_case("photo") {
            MediaType::Photo
        } else {
            MediaType::Audio
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaySpaceFolder {
    pub id: i64,
    pub path: String,
    pub name: String,
    pub added_at: i64,
    pub last_scanned_at: Option<i64>,
    pub exists: bool,
    pub audio_count: i64,
    pub video_count: i64,
    pub photo_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaItem {
    pub id: i64,
    pub folder_id: i64,
    pub path: String,
    pub filename: String,
    pub media_type: MediaType,
    pub extension: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub duration: Option<f64>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub codec: Option<String>,
    pub cover_path: Option<String>,
    pub size_bytes: i64,
    pub added_at: i64,
    pub modified_at: i64,
    pub last_position: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMediaItem {
    pub folder_id: i64,
    pub path: String,
    pub filename: String,
    pub media_type: MediaType,
    pub extension: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub duration: Option<f64>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub codec: Option<String>,
    pub cover_path: Option<String>,
    pub size_bytes: i64,
    pub added_at: i64,
    pub modified_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderCounts {
    pub audio_count: i64,
    pub video_count: i64,
    pub photo_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentlyPlayedItem {
    pub media: MediaItem,
    pub played_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub default_speed: f64,
    pub subtitle_font_size: i64,
    pub subtitle_color: String,
    pub subtitle_auto_load: bool,
    pub preferred_audio_lang: String,
    pub resume_playback: bool,
    pub eq_preset: String,
    #[serde(default)]
    pub has_scanned_pc: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "light".to_string(),
            default_speed: 1.0,
            subtitle_font_size: 42,
            subtitle_color: "#FFFFFF".to_string(),
            subtitle_auto_load: true,
            preferred_audio_lang: "eng".to_string(),
            resume_playback: true,
            eq_preset: "Flat".to_string(),
            has_scanned_pc: false,
        }
    }
}

pub struct Database {
    conn: Mutex<Connection>,
    pub cache_dir: PathBuf,
}

impl Database {
    pub fn open(db_path: &Path, cache_dir: PathBuf) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::create_dir_all(cache_dir.join("covers")).map_err(|e| e.to_string())?;
        std::fs::create_dir_all(cache_dir.join("thumbs")).map_err(|e| e.to_string())?;

        let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA synchronous = NORMAL;",
        )
        .map_err(|e| e.to_string())?;

        let db = Self {
            conn: Mutex::new(conn),
            cache_dir,
        };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS folders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                path TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                added_at INTEGER NOT NULL,
                last_scanned_at INTEGER
            );

            CREATE TABLE IF NOT EXISTS media_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
                path TEXT NOT NULL UNIQUE,
                filename TEXT NOT NULL,
                media_type TEXT NOT NULL CHECK(media_type IN ('audio', 'video', 'photo')),
                extension TEXT NOT NULL,
                title TEXT,
                artist TEXT,
                album TEXT,
                duration REAL,
                width INTEGER,
                height INTEGER,
                codec TEXT,
                cover_path TEXT,
                size_bytes INTEGER NOT NULL DEFAULT 0,
                added_at INTEGER NOT NULL,
                modified_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_media_folder_type ON media_items(folder_id, media_type);
            CREATE INDEX IF NOT EXISTS idx_media_filename ON media_items(filename);
            CREATE INDEX IF NOT EXISTS idx_media_title ON media_items(title);
            CREATE INDEX IF NOT EXISTS idx_media_artist ON media_items(artist);

            CREATE TABLE IF NOT EXISTS playback_positions (
                path TEXT PRIMARY KEY,
                position REAL NOT NULL,
                duration REAL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS playback_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                path TEXT NOT NULL,
                played_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_history_played_at ON playback_history(played_at DESC);

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );",
        )
        .map_err(|e| e.to_string())?;

        // Migrate legacy media_items CHECK constraint to allow 'photo'
        let table_sql: Option<String> = conn
            .query_row(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'media_items'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(sql) = table_sql {
            if !sql.contains("'photo'") {
                conn.execute_batch(
                    "PRAGMA foreign_keys = OFF;
                     BEGIN;
                     CREATE TABLE media_items_new (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
                        path TEXT NOT NULL UNIQUE,
                        filename TEXT NOT NULL,
                        media_type TEXT NOT NULL CHECK(media_type IN ('audio', 'video', 'photo')),
                        extension TEXT NOT NULL,
                        title TEXT,
                        artist TEXT,
                        album TEXT,
                        duration REAL,
                        width INTEGER,
                        height INTEGER,
                        codec TEXT,
                        cover_path TEXT,
                        size_bytes INTEGER NOT NULL DEFAULT 0,
                        added_at INTEGER NOT NULL,
                        modified_at INTEGER NOT NULL
                     );
                     INSERT INTO media_items_new SELECT * FROM media_items;
                     DROP TABLE media_items;
                     ALTER TABLE media_items_new RENAME TO media_items;
                     CREATE INDEX IF NOT EXISTS idx_media_folder_type ON media_items(folder_id, media_type);
                     CREATE INDEX IF NOT EXISTS idx_media_filename ON media_items(filename);
                     CREATE INDEX IF NOT EXISTS idx_media_title ON media_items(title);
                     CREATE INDEX IF NOT EXISTS idx_media_artist ON media_items(artist);
                     COMMIT;
                     PRAGMA foreign_keys = ON;",
                )
                .map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    pub fn add_folder(&self, path: &str) -> Result<PlaySpaceFolder, String> {
        let norm = normalize_path_str(path);
        let name = Path::new(&norm)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&norm)
            .to_string();
        let now = chrono::Utc::now().timestamp();

        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT OR IGNORE INTO folders (path, name, added_at) VALUES (?1, ?2, ?3)",
            params![norm, name, now],
        )
        .map_err(|e| e.to_string())?;

        let folder = conn
            .query_row(
                "SELECT id, path, name, added_at, last_scanned_at FROM folders WHERE path = ?1",
                params![norm],
                |row| {
                    let fpath: String = row.get(1)?;
                    Ok(PlaySpaceFolder {
                        id: row.get(0)?,
                        exists: Path::new(&fpath).exists(),
                        path: fpath,
                        name: row.get(2)?,
                        added_at: row.get(3)?,
                        last_scanned_at: row.get(4)?,
                        audio_count: 0,
                        video_count: 0,
                        photo_count: 0,
                    })
                },
            )
            .map_err(|e| e.to_string())?;
        Ok(folder)
    }

    pub fn remove_folder(&self, folder_id: i64) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM folders WHERE id = ?1", params![folder_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_folders(&self) -> Result<Vec<PlaySpaceFolder>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT f.id, f.path, f.name, f.added_at, f.last_scanned_at,
                    COALESCE(SUM(CASE WHEN m.media_type = 'audio' THEN 1 ELSE 0 END), 0) AS audio_cnt,
                    COALESCE(SUM(CASE WHEN m.media_type = 'video' THEN 1 ELSE 0 END), 0) AS video_cnt,
                    COALESCE(SUM(CASE WHEN m.media_type = 'photo' THEN 1 ELSE 0 END), 0) AS photo_cnt
                 FROM folders f
                 LEFT JOIN media_items m ON m.folder_id = f.id
                 GROUP BY f.id
                 ORDER BY f.added_at ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                let fpath: String = row.get(1)?;
                Ok(PlaySpaceFolder {
                    id: row.get(0)?,
                    exists: Path::new(&fpath).exists(),
                    path: fpath,
                    name: row.get(2)?,
                    added_at: row.get(3)?,
                    last_scanned_at: row.get(4)?,
                    audio_count: row.get(5)?,
                    video_count: row.get(6)?,
                    photo_count: row.get(7)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for r in rows {
            list.push(r.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn mark_folder_scanned(&self, folder_id: i64) -> Result<(), String> {
        let now = chrono::Utc::now().timestamp();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE folders SET last_scanned_at = ?1 WHERE id = ?2",
            params![now, folder_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn upsert_media_batch(&self, items: &[NewMediaItem]) -> Result<(), String> {
        if items.is_empty() {
            return Ok(());
        }
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO media_items (
                        folder_id, path, filename, media_type, extension,
                        title, artist, album, duration, width, height, codec,
                        cover_path, size_bytes, added_at, modified_at
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
                    ON CONFLICT(path) DO UPDATE SET
                        folder_id = excluded.folder_id,
                        filename = excluded.filename,
                        media_type = excluded.media_type,
                        extension = excluded.extension,
                        title = COALESCE(excluded.title, media_items.title),
                        artist = COALESCE(excluded.artist, media_items.artist),
                        album = COALESCE(excluded.album, media_items.album),
                        duration = COALESCE(excluded.duration, media_items.duration),
                        width = COALESCE(excluded.width, media_items.width),
                        height = COALESCE(excluded.height, media_items.height),
                        codec = COALESCE(excluded.codec, media_items.codec),
                        cover_path = COALESCE(excluded.cover_path, media_items.cover_path),
                        size_bytes = excluded.size_bytes,
                        modified_at = excluded.modified_at",
                )
                .map_err(|e| e.to_string())?;

            for item in items {
                stmt.execute(params![
                    item.folder_id,
                    item.path,
                    item.filename,
                    item.media_type.as_str(),
                    item.extension,
                    item.title,
                    item.artist,
                    item.album,
                    item.duration,
                    item.width,
                    item.height,
                    item.codec,
                    item.cover_path,
                    item.size_bytes,
                    item.added_at,
                    item.modified_at,
                ])
                .map_err(|e| e.to_string())?;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_video_probe(
        &self,
        path: &str,
        duration: Option<f64>,
        width: Option<i64>,
        height: Option<i64>,
        codec: Option<String>,
        cover_path: Option<String>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE media_items SET
                duration = COALESCE(?1, duration),
                width = COALESCE(?2, width),
                height = COALESCE(?3, height),
                codec = COALESCE(?4, codec),
                cover_path = COALESCE(?5, cover_path)
             WHERE path = ?6",
            params![duration, width, height, codec, cover_path, path],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_missing_in_folder(
        &self,
        folder_id: i64,
        existing_paths: &std::collections::HashSet<String>,
    ) -> Result<usize, String> {
        let mut conn = self.conn.lock().unwrap();
        let db_paths: Vec<String> = {
            let mut stmt = conn
                .prepare("SELECT path FROM media_items WHERE folder_id = ?1")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![folder_id], |row| row.get(0))
                .map_err(|e| e.to_string())?;
            rows.filter_map(|r| r.ok()).collect()
        };

        let missing: Vec<String> = db_paths
            .into_iter()
            .filter(|p| !existing_paths.contains(p))
            .collect();
        let count = missing.len();
        if count > 0 {
            let tx = conn.transaction().map_err(|e| e.to_string())?;
            {
                let mut del = tx
                    .prepare("DELETE FROM media_items WHERE path = ?1")
                    .map_err(|e| e.to_string())?;
                for p in &missing {
                    del.execute(params![p]).map_err(|e| e.to_string())?;
                }
            }
            tx.commit().map_err(|e| e.to_string())?;
        }
        Ok(count)
    }

    pub fn delete_media_by_path(&self, path: &str) -> Result<(), String> {
        let norm = normalize_path_str(path);
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM media_items WHERE path = ?1", params![norm])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_unprobed_videos(&self, limit: usize) -> Result<Vec<MediaItem>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT m.id, m.folder_id, m.path, m.filename, m.media_type, m.extension,
                        m.title, m.artist, m.album, m.duration, m.width, m.height, m.codec,
                        m.cover_path, m.size_bytes, m.added_at, m.modified_at, p.position
                 FROM media_items m
                 LEFT JOIN playback_positions p ON p.path = m.path
                 WHERE m.media_type = 'video' AND (m.duration IS NULL OR m.cover_path IS NULL)
                 ORDER BY m.added_at DESC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit as i64], row_to_media_item)
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn query_media(
        &self,
        folder_id: Option<i64>,
        media_type: Option<MediaType>,
        search: Option<&str>,
        sort_by: &str,
        sort_desc: bool,
    ) -> Result<Vec<MediaItem>, String> {
        let conn = self.conn.lock().unwrap();
        let mut sql = String::from(
            "SELECT m.id, m.folder_id, m.path, m.filename, m.media_type, m.extension,
                    m.title, m.artist, m.album, m.duration, m.width, m.height, m.codec,
                    m.cover_path, m.size_bytes, m.added_at, m.modified_at, p.position
             FROM media_items m
             LEFT JOIN playback_positions p ON p.path = m.path
             WHERE 1=1",
        );

        let mut bind_vals: Vec<rusqlite::types::Value> = Vec::new();

        if let Some(fid) = folder_id {
            sql.push_str(" AND m.folder_id = ?");
            bind_vals.push(rusqlite::types::Value::Integer(fid));
        }

        if let Some(mt) = media_type {
            sql.push_str(" AND m.media_type = ?");
            bind_vals.push(rusqlite::types::Value::Text(mt.as_str().to_string()));
        }

        if let Some(q) = search {
            let trimmed = q.trim();
            if !trimmed.is_empty() {
                let pattern = format!("%{}%", trimmed.to_lowercase());
                sql.push_str(
                    " AND (LOWER(m.filename) LIKE ? OR LOWER(COALESCE(m.title,'')) LIKE ? OR LOWER(COALESCE(m.artist,'')) LIKE ? OR LOWER(COALESCE(m.album,'')) LIKE ?)",
                );
                for _ in 0..4 {
                    bind_vals.push(rusqlite::types::Value::Text(pattern.clone()));
                }
            }
        }

        let order_col = match sort_by {
            "date" | "added_at" => "m.added_at",
            "duration" => "COALESCE(m.duration, 0)",
            _ => "LOWER(COALESCE(m.title, m.filename))",
        };
        let dir = if sort_desc { "DESC" } else { "ASC" };
        sql.push_str(&format!(" ORDER BY {} {}, LOWER(m.filename) ASC", order_col, dir));

        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let params_refs: Vec<&dyn rusqlite::ToSql> =
            bind_vals.iter().map(|v| v as &dyn rusqlite::ToSql).collect();

        let rows = stmt
            .query_map(params_refs.as_slice(), row_to_media_item)
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn get_folder_counts(&self, folder_id: Option<i64>) -> Result<FolderCounts, String> {
        let conn = self.conn.lock().unwrap();
        let (sql, param): (&str, Option<i64>) = match folder_id {
            Some(fid) => (
                "SELECT
                    COALESCE(SUM(CASE WHEN media_type = 'audio' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN media_type = 'video' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN media_type = 'photo' THEN 1 ELSE 0 END), 0)
                 FROM media_items WHERE folder_id = ?1",
                Some(fid),
            ),
            None => (
                "SELECT
                    COALESCE(SUM(CASE WHEN media_type = 'audio' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN media_type = 'video' THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN media_type = 'photo' THEN 1 ELSE 0 END), 0)
                 FROM media_items",
                None,
            ),
        };

        let counts = if let Some(fid) = param {
            conn.query_row(sql, params![fid], |r| {
                Ok(FolderCounts {
                    audio_count: r.get(0)?,
                    video_count: r.get(1)?,
                    photo_count: r.get(2)?,
                })
            })
        } else {
            conn.query_row(sql, [], |r| {
                Ok(FolderCounts {
                    audio_count: r.get(0)?,
                    video_count: r.get(1)?,
                    photo_count: r.get(2)?,
                })
            })
        }
        .map_err(|e| e.to_string())?;

        Ok(counts)
    }

    pub fn save_playback_position(
        &self,
        path: &str,
        position: f64,
        duration: Option<f64>,
    ) -> Result<(), String> {
        let norm = normalize_path_str(path);
        let now = chrono::Utc::now().timestamp();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO playback_positions (path, position, duration, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(path) DO UPDATE SET
                position = excluded.position,
                duration = COALESCE(excluded.duration, playback_positions.duration),
                updated_at = excluded.updated_at",
            params![norm, position, duration, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_playback_position(&self, path: &str) -> Result<Option<f64>, String> {
        let norm = normalize_path_str(path);
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT position FROM playback_positions WHERE path = ?1",
            params![norm],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn record_play_history(&self, path: &str) -> Result<(), String> {
        let norm = normalize_path_str(path);
        let now = chrono::Utc::now().timestamp();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO playback_history (path, played_at) VALUES (?1, ?2)",
            params![norm, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_recently_played(&self, limit: usize) -> Result<Vec<RecentlyPlayedItem>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT m.id, m.folder_id, m.path, m.filename, m.media_type, m.extension,
                        m.title, m.artist, m.album, m.duration, m.width, m.height, m.codec,
                        m.cover_path, m.size_bytes, m.added_at, m.modified_at, p.position,
                        MAX(h.played_at) AS last_played
                 FROM playback_history h
                 INNER JOIN media_items m ON m.path = h.path
                 LEFT JOIN playback_positions p ON p.path = m.path
                 GROUP BY m.path
                 ORDER BY last_played DESC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![limit as i64], |row| {
                let media = row_to_media_item(row)?;
                let played_at: i64 = row.get(18)?;
                Ok(RecentlyPlayedItem { media, played_at })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for r in rows {
            list.push(r.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn get_resume_items(&self, limit: usize) -> Result<Vec<MediaItem>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT m.id, m.folder_id, m.path, m.filename, m.media_type, m.extension,
                        m.title, m.artist, m.album, m.duration, m.width, m.height, m.codec,
                        m.cover_path, m.size_bytes, m.added_at, m.modified_at, p.position
                 FROM playback_positions p
                 INNER JOIN media_items m ON m.path = p.path
                 WHERE p.position > 5.0
                   AND (p.duration IS NULL OR p.duration <= 0 OR p.position < p.duration - 5.0)
                 ORDER BY p.updated_at DESC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![limit as i64], row_to_media_item)
            .map_err(|e| e.to_string())?;
        let mut list = Vec::new();
        for r in rows {
            list.push(r.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn get_settings(&self) -> Result<AppSettings, String> {
        let conn = self.conn.lock().unwrap();
        let val: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        match val {
            Some(json) => {
                let mut s: AppSettings = serde_json::from_str(&json).unwrap_or_default();
                s.theme = "light".to_string();
                Ok(s)
            }
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_cache(&self) -> Result<(), String> {
        for sub in ["covers", "thumbs"] {
            let dir = self.cache_dir.join(sub);
            if dir.exists() {
                let _ = std::fs::remove_dir_all(&dir);
                std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            }
        }
        let conn = self.conn.lock().unwrap();
        conn.execute("UPDATE media_items SET cover_path = NULL WHERE media_type != 'photo'", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_library(&self) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch("DELETE FROM media_items; DELETE FROM folders;")
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_all_media_paths(&self) -> Result<std::collections::HashSet<String>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT path FROM media_items")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        let mut set = std::collections::HashSet::new();
        for r in rows {
            if let Ok(p) = r {
                set.insert(p);
            }
        }
        Ok(set)
    }

    pub fn delete_media_paths_batch(&self, paths: &[String]) -> Result<usize, String> {
        if paths.is_empty() {
            return Ok(0);
        }
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        {
            let mut del = tx
                .prepare("DELETE FROM media_items WHERE path = ?1")
                .map_err(|e| e.to_string())?;
            for p in paths {
                del.execute(params![p]).map_err(|e| e.to_string())?;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(paths.len())
    }

    pub fn get_media_by_path(&self, path: &str) -> Result<Option<MediaItem>, String> {
        let norm = normalize_path_str(path);
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT m.id, m.folder_id, m.path, m.filename, m.media_type, m.extension,
                    m.title, m.artist, m.album, m.duration, m.width, m.height, m.codec,
                    m.cover_path, m.size_bytes, m.added_at, m.modified_at, p.position
             FROM media_items m
             LEFT JOIN playback_positions p ON p.path = m.path
             WHERE m.path = ?1",
            params![norm],
            row_to_media_item,
        )
        .optional()
        .map_err(|e| e.to_string())
    }
}

fn row_to_media_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<MediaItem> {
    let mt_str: String = row.get(4)?;
    Ok(MediaItem {
        id: row.get(0)?,
        folder_id: row.get(1)?,
        path: row.get(2)?,
        filename: row.get(3)?,
        media_type: MediaType::from_str(&mt_str),
        extension: row.get(5)?,
        title: row.get(6)?,
        artist: row.get(7)?,
        album: row.get(8)?,
        duration: row.get(9)?,
        width: row.get(10)?,
        height: row.get(11)?,
        codec: row.get(12)?,
        cover_path: row.get(13)?,
        size_bytes: row.get(14)?,
        added_at: row.get(15)?,
        modified_at: row.get(16)?,
        last_position: row.get(17)?,
    })
}

pub fn normalize_path_str(p: &str) -> String {
    let pb = PathBuf::from(p);
    let s = pb.to_string_lossy().into_owned();
    #[cfg(target_os = "windows")]
    {
        s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
    }
    #[cfg(not(target_os = "windows"))]
    {
        s
    }
}
