pub mod mpv_engine;
pub mod os_media;

use mpv_engine::{MediaTrack, MpvEngine, MpvStatusSnapshot};
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, Runtime};

pub struct PlaybackState {
    pub mpv: Mutex<Option<MpvEngine>>,
    pub init_error: Mutex<Option<String>>,
}

impl PlaybackState {
    pub fn new() -> Self {
        Self {
            mpv: Mutex::new(None),
            init_error: Mutex::new(None),
        }
    }

    pub fn ensure_initialized<R: Runtime>(&self, app: &AppHandle<R>) -> MpvStatusSnapshot {
        let mut guard = self.mpv.lock().unwrap();
        if guard.is_some() {
            return MpvStatusSnapshot {
                available: true,
                engine: "libmpv".into(),
                error: None,
            };
        }

        let parent_wid = app.get_webview_window("main").and_then(|win| {
            let handle = win.window_handle().ok()?;
            match handle.as_raw() {
                RawWindowHandle::Win32(h) => Some(h.hwnd.get() as i64),
                RawWindowHandle::AppKit(h) => Some(h.ns_view.as_ptr() as i64),
                RawWindowHandle::Xlib(h) => Some(h.window as i64),
                _ => None,
            }
        });

        match MpvEngine::try_new(app, parent_wid) {
            Ok(engine) => {
                *guard = Some(engine);
                *self.init_error.lock().unwrap() = None;
                MpvStatusSnapshot {
                    available: true,
                    engine: "libmpv".into(),
                    error: None,
                }
            }
            Err(err) => {
                log::warn!("libmpv unavailable, falling back to HTML5 engine: {}", err);
                *self.init_error.lock().unwrap() = Some(err.clone());
                MpvStatusSnapshot {
                    available: false,
                    engine: "html5-fallback".into(),
                    error: Some(err),
                }
            }
        }
    }
}

pub fn get_tracks_safe(state: &PlaybackState) -> Vec<MediaTrack> {
    let guard = state.mpv.lock().unwrap();
    if let Some(mpv) = guard.as_ref() {
        mpv.get_tracks()
    } else {
        Vec::new()
    }
}
