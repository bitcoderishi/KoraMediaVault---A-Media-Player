use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use souvlaki::{
    MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig,
};
use std::ffi::c_void;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Runtime};

pub struct OsMediaState {
    controls: Mutex<Option<MediaControls>>,
}

unsafe impl Send for OsMediaState {}
unsafe impl Sync for OsMediaState {}

impl OsMediaState {
    pub fn new() -> Self {
        Self {
            controls: Mutex::new(None),
        }
    }

    pub fn init<R: Runtime>(&self, app: &AppHandle<R>) {
        let mut guard = self.controls.lock().unwrap();
        if guard.is_some() {
            return;
        }

        #[cfg(target_os = "windows")]
        let hwnd: Option<*mut c_void> = app.get_webview_window("main").and_then(|win| {
            let h = win.window_handle().ok()?;
            match h.as_raw() {
                RawWindowHandle::Win32(w) => Some(w.hwnd.get() as *mut c_void),
                _ => None,
            }
        });
        #[cfg(not(target_os = "windows"))]
        let hwnd: Option<*mut c_void> = None;

        #[cfg(target_os = "windows")]
        if hwnd.is_none() {
            return;
        }

        let config = PlatformConfig {
            display_name: "Kora Media Vault",
            dbus_name: "com.kora.player",
            hwnd,
        };

        match MediaControls::new(config) {
            Ok(mut mc) => {
                let app_handle = app.clone();
                if let Err(e) = mc.attach(move |ev: MediaControlEvent| {
                    let cmd = match ev {
                        MediaControlEvent::Play => Some("play"),
                        MediaControlEvent::Pause => Some("pause"),
                        MediaControlEvent::Toggle => Some("toggle"),
                        MediaControlEvent::Next => Some("next"),
                        MediaControlEvent::Previous => Some("previous"),
                        MediaControlEvent::Stop => Some("stop"),
                        _ => None,
                    };
                    if let Some(c) = cmd {
                        let _ = app_handle.emit("os-media://command", c);
                    }
                }) {
                    log::warn!("Failed to attach OS media controls: {:?}", e);
                }
                *guard = Some(mc);
            }
            Err(e) => {
                log::warn!("OS media controls unavailable: {:?}", e);
            }
        }
    }

    pub fn set_metadata(
        &self,
        title: Option<&str>,
        artist: Option<&str>,
        album: Option<&str>,
        duration_secs: Option<f64>,
        cover_path: Option<&str>,
    ) {
        let mut guard = self.controls.lock().unwrap();
        let Some(mc) = guard.as_mut() else {
            return;
        };
        let cover_url = cover_path.map(|p| {
            let norm = p.replace('\\', "/");
            if norm.starts_with("file://") {
                norm
            } else if norm.starts_with('/') {
                format!("file://{}", norm)
            } else {
                format!("file:///{}", norm)
            }
        });
        let _ = mc.set_metadata(MediaMetadata {
            title,
            artist,
            album,
            duration: duration_secs
                .filter(|d| *d > 0.0 && d.is_finite())
                .map(Duration::from_secs_f64),
            cover_url: cover_url.as_deref(),
        });
    }

    pub fn set_playback(&self, playing: bool, position_secs: Option<f64>) {
        let mut guard = self.controls.lock().unwrap();
        let Some(mc) = guard.as_mut() else {
            return;
        };
        let progress = position_secs
            .filter(|p| *p >= 0.0 && p.is_finite())
            .map(|p| MediaPosition(Duration::from_secs_f64(p)));
        let status = if playing {
            MediaPlayback::Playing { progress }
        } else {
            MediaPlayback::Paused { progress }
        };
        let _ = mc.set_playback(status);
    }
}
