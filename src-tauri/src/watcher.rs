use crate::db::{normalize_path_str, Database};
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Runtime};

pub struct LibraryWatcher {
    watcher: Mutex<Option<RecommendedWatcher>>,
}

impl LibraryWatcher {
    pub fn new<R: Runtime>(app: AppHandle<R>, db: Arc<Database>) -> Result<Self, String> {
        let watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            let Ok(event) = res else {
                return;
            };
            if let EventKind::Remove(_) = event.kind {
                let mut changed = false;
                for path in &event.paths {
                    let norm = normalize_path_str(&path.to_string_lossy());
                    let _ = db.delete_media_by_path(&norm);
                    changed = true;
                }
                if changed {
                    let _ = app.emit("library://folder-updated", 0i64);
                }
            }
        })
        .map_err(|e| e.to_string())?;

        Ok(Self {
            watcher: Mutex::new(Some(watcher)),
        })
    }

    pub fn watch_folder(&self, _folder_id: i64, path: &str) {
        let pb = PathBuf::from(path);
        if !pb.exists() {
            return;
        }
        if let Ok(mut guard) = self.watcher.lock() {
            if let Some(w) = guard.as_mut() {
                let _ = w.watch(&pb, RecursiveMode::NonRecursive);
            }
        }
    }

    pub fn unwatch_folder(&self, path: &str) {
        let pb = PathBuf::from(path);
        if let Ok(mut guard) = self.watcher.lock() {
            if let Some(w) = guard.as_mut() {
                let _ = w.unwatch(&pb);
            }
        }
    }
}
