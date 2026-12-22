use libloading::Library;
use serde::{Deserialize, Serialize};
use std::ffi::{c_char, c_double, c_int, c_void, CStr, CString};
use std::path::{Path, PathBuf};
use std::ptr::null;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use tauri::{AppHandle, Emitter, Manager, Runtime};

#[repr(C)]
pub struct MpvHandle {
    _private: [u8; 0],
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct MpvEvent {
    pub event_id: c_int,
    pub error: c_int,
    pub reply_userdata: u64,
    pub data: *mut c_void,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct MpvEventProperty {
    pub name: *const c_char,
    pub format: c_int,
    pub data: *mut c_void,
}

#[repr(C)]
#[derive(Debug, Copy, Clone)]
pub struct MpvEventEndFile {
    pub reason: c_int,
    pub error: c_int,
    pub playlist_entry_id: i64,
    pub playlist_insert_id: i64,
    pub playlist_insert_num_entries: c_int,
}

const MPV_EVENT_NONE: c_int = 0;
const MPV_EVENT_SHUTDOWN: c_int = 1;
const MPV_EVENT_START_FILE: c_int = 6;
const MPV_EVENT_END_FILE: c_int = 7;
const MPV_EVENT_FILE_LOADED: c_int = 8;
const MPV_EVENT_PROPERTY_CHANGE: c_int = 22;

const MPV_FORMAT_STRING: c_int = 1;
const MPV_FORMAT_FLAG: c_int = 3;
const MPV_FORMAT_INT64: c_int = 4;
const MPV_FORMAT_DOUBLE: c_int = 5;

const MPV_END_FILE_REASON_EOF: c_int = 0;
const MPV_END_FILE_REASON_ERROR: c_int = 4;

type FnMpvCreate = unsafe extern "C" fn() -> *mut MpvHandle;
type FnMpvInitialize = unsafe extern "C" fn(*mut MpvHandle) -> c_int;
type FnMpvTerminateDestroy = unsafe extern "C" fn(*mut MpvHandle);
type FnMpvSetOptionString = unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int;
type FnMpvSetPropertyString =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int;
type FnMpvGetPropertyString = unsafe extern "C" fn(*mut MpvHandle, *const c_char) -> *mut c_char;
type FnMpvFree = unsafe extern "C" fn(*mut c_void);
type FnMpvCommand = unsafe extern "C" fn(*mut MpvHandle, *const *const c_char) -> c_int;
type FnMpvObserveProperty =
    unsafe extern "C" fn(*mut MpvHandle, u64, *const c_char, c_int) -> c_int;
type FnMpvWaitEvent = unsafe extern "C" fn(*mut MpvHandle, c_double) -> *mut MpvEvent;
type FnMpvErrorString = unsafe extern "C" fn(c_int) -> *const c_char;
type FnMpvWakeup = unsafe extern "C" fn(*mut MpvHandle);

struct MpvApi {
    _lib: Library,
    mpv_create: FnMpvCreate,
    mpv_initialize: FnMpvInitialize,
    mpv_terminate_destroy: FnMpvTerminateDestroy,
    mpv_set_option_string: FnMpvSetOptionString,
    mpv_set_property_string: FnMpvSetPropertyString,
    mpv_get_property_string: FnMpvGetPropertyString,
    mpv_free: FnMpvFree,
    mpv_command: FnMpvCommand,
    mpv_observe_property: FnMpvObserveProperty,
    mpv_wait_event: FnMpvWaitEvent,
    mpv_error_string: FnMpvErrorString,
    mpv_wakeup: FnMpvWakeup,
}

unsafe impl Send for MpvApi {}
unsafe impl Sync for MpvApi {}

impl MpvApi {
    fn load(app: Option<&AppHandle<impl Runtime>>) -> Result<Self, String> {
        let candidates = candidate_library_paths(app);
        let mut last_err = String::from("No libmpv library candidates found");

        for path in candidates {
            let load_result = unsafe { Library::new(&path) };
            match load_result {
                Ok(lib) => {
                    unsafe {
                        let mpv_create = *lib
                            .get::<FnMpvCreate>(b"mpv_create\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_initialize = *lib
                            .get::<FnMpvInitialize>(b"mpv_initialize\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_terminate_destroy = *lib
                            .get::<FnMpvTerminateDestroy>(b"mpv_terminate_destroy\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_set_option_string = *lib
                            .get::<FnMpvSetOptionString>(b"mpv_set_option_string\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_set_property_string = *lib
                            .get::<FnMpvSetPropertyString>(b"mpv_set_property_string\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_get_property_string = *lib
                            .get::<FnMpvGetPropertyString>(b"mpv_get_property_string\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_free = *lib
                            .get::<FnMpvFree>(b"mpv_free\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_command = *lib
                            .get::<FnMpvCommand>(b"mpv_command\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_observe_property = *lib
                            .get::<FnMpvObserveProperty>(b"mpv_observe_property\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_wait_event = *lib
                            .get::<FnMpvWaitEvent>(b"mpv_wait_event\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_error_string = *lib
                            .get::<FnMpvErrorString>(b"mpv_error_string\0")
                            .map_err(|e| e.to_string())?;
                        let mpv_wakeup = *lib
                            .get::<FnMpvWakeup>(b"mpv_wakeup\0")
                            .map_err(|e| e.to_string())?;

                        log::info!("Loaded libmpv from {:?}", path);
                        return Ok(Self {
                            _lib: lib,
                            mpv_create,
                            mpv_initialize,
                            mpv_terminate_destroy,
                            mpv_set_option_string,
                            mpv_set_property_string,
                            mpv_get_property_string,
                            mpv_free,
                            mpv_command,
                            mpv_observe_property,
                            mpv_wait_event,
                            mpv_error_string,
                            mpv_wakeup,
                        });
                    }
                }
                Err(e) => {
                    last_err = format!("{:?}: {}", path, e);
                }
            }
        }
        Err(format!("Failed to load libmpv: {}", last_err))
    }

    fn err_str(&self, code: c_int) -> String {
        unsafe {
            let ptr = (self.mpv_error_string)(code);
            if ptr.is_null() {
                format!("mpv error {}", code)
            } else {
                CStr::from_ptr(ptr).to_string_lossy().into_owned()
            }
        }
    }
}

fn candidate_library_paths<R: Runtime>(app: Option<&AppHandle<R>>) -> Vec<PathBuf> {
    let mut paths = Vec::new();

    #[cfg(target_os = "windows")]
    let names = ["libmpv-2.dll", "mpv-2.dll", "libmpv.dll"];
    #[cfg(target_os = "macos")]
    let names = ["libmpv.2.dylib", "libmpv.dylib"];
    #[cfg(all(unix, not(target_os = "macos")))]
    let names = ["libmpv.so.2", "libmpv.so"];

    if let Some(app_handle) = app {
        if let Ok(res_dir) = app_handle.path().resource_dir() {
            for name in &names {
                paths.push(res_dir.join("lib").join(name));
                paths.push(res_dir.join(name));
            }
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            for name in &names {
                paths.push(exe_dir.join(name));
                paths.push(exe_dir.join("lib").join(name));
            }
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        for name in &names {
            paths.push(cwd.join("src-tauri").join("lib").join(name));
            paths.push(cwd.join("lib").join(name));
        }
    }

    #[cfg(target_os = "macos")]
    {
        paths.push(PathBuf::from("/opt/homebrew/lib/libmpv.2.dylib"));
        paths.push(PathBuf::from("/opt/homebrew/lib/libmpv.dylib"));
        paths.push(PathBuf::from("/usr/local/lib/libmpv.2.dylib"));
        paths.push(PathBuf::from("/usr/local/lib/libmpv.dylib"));
    }

    for name in &names {
        paths.push(PathBuf::from(name));
    }

    paths
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaTrack {
    pub id: i64,
    pub track_type: String,
    pub title: Option<String>,
    pub lang: Option<String>,
    pub codec: Option<String>,
    pub selected: bool,
    pub external: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MpvPropertyEvent {
    pub name: String,
    pub value: serde_json::Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MpvStatusSnapshot {
    pub available: bool,
    pub engine: String,
    pub error: Option<String>,
}

struct SendHandle(*mut MpvHandle);
unsafe impl Send for SendHandle {}
unsafe impl Sync for SendHandle {}

#[cfg(target_os = "windows")]
mod win_surface {
    use std::ffi::c_void;
    use std::ptr::null_mut;
    use std::sync::atomic::{AtomicI32, AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};
    use tauri::{AppHandle, Emitter, Runtime};
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
    use windows_sys::Win32::Graphics::Gdi::CreateSolidBrush;
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, GetCursorPos, GetWindowLongPtrW,
        RegisterClassW, SetWindowLongPtrW, SetWindowPos, CS_DBLCLKS, CS_OWNDC, GWLP_USERDATA,
        HWND_TOP, SWP_HIDEWINDOW, SWP_NOACTIVATE, SWP_SHOWWINDOW, WM_LBUTTONDBLCLK, WM_LBUTTONUP,
        WM_MOUSEMOVE, WM_NCDESTROY, WNDCLASSW, WS_CHILD, WS_CLIPSIBLINGS,
    };

    struct SurfaceCallbacks {
        emit_click: Box<dyn Fn() + Send + Sync>,
        emit_dblclick: Box<dyn Fn() + Send + Sync>,
        emit_mousemove: Box<dyn Fn() + Send + Sync>,
        last_cursor_x: AtomicI32,
        last_cursor_y: AtomicI32,
        last_move_ms: AtomicU64,
    }

    pub struct VideoSurface {
        pub hwnd: HWND,
    }

    unsafe impl Send for VideoSurface {}
    unsafe impl Sync for VideoSurface {}

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut SurfaceCallbacks;
        if !ptr.is_null() {
            match msg {
                WM_LBUTTONUP => {
                    ((*ptr).emit_click)();
                    return 0;
                }
                WM_LBUTTONDBLCLK => {
                    ((*ptr).emit_dblclick)();
                    return 0;
                }
                WM_MOUSEMOVE => {
                    let mut pt = POINT { x: 0, y: 0 };
                    if GetCursorPos(&mut pt) != 0 {
                        let prev_x = (*ptr).last_cursor_x.swap(pt.x, Ordering::Relaxed);
                        let prev_y = (*ptr).last_cursor_y.swap(pt.y, Ordering::Relaxed);
                        let moved = prev_x == i32::MIN
                            || (pt.x as i64 - prev_x as i64).abs() > 1
                            || (pt.y as i64 - prev_y as i64).abs() > 1;
                        if moved {
                            let now_ms = SystemTime::now()
                                .duration_since(UNIX_EPOCH)
                                .map(|d| d.as_millis() as u64)
                                .unwrap_or(0);
                            let last_ms = (*ptr).last_move_ms.load(Ordering::Relaxed);
                            if now_ms.saturating_sub(last_ms) >= 120 {
                                (*ptr).last_move_ms.store(now_ms, Ordering::Relaxed);
                                ((*ptr).emit_mousemove)();
                            }
                        }
                    }
                    return 0;
                }
                WM_NCDESTROY => {
                    SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
                    drop(Box::from_raw(ptr));
                }
                _ => {}
            }
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }

    impl VideoSurface {
        pub fn create<R: Runtime>(parent_hwnd: isize, app: AppHandle<R>) -> Result<Self, String> {
            unsafe {
                let hinstance = GetModuleHandleW(null_mut());
                let class_name: Vec<u16> = "KoraMpvSurface\0".encode_utf16().collect();
                let wc = WNDCLASSW {
                    style: CS_OWNDC | CS_DBLCLKS,
                    lpfnWndProc: Some(wnd_proc),
                    cbClsExtra: 0,
                    cbWndExtra: 0,
                    hInstance: hinstance,
                    hIcon: null_mut(),
                    hCursor: null_mut(),
                    hbrBackground: CreateSolidBrush(0x00000000),
                    lpszMenuName: null_mut(),
                    lpszClassName: class_name.as_ptr(),
                };
                RegisterClassW(&wc);

                let title: Vec<u16> = "KoraVideo\0".encode_utf16().collect();
                let hwnd = CreateWindowExW(
                    0,
                    class_name.as_ptr(),
                    title.as_ptr(),
                    WS_CHILD | WS_CLIPSIBLINGS,
                    0,
                    0,
                    1,
                    1,
                    parent_hwnd as HWND,
                    null_mut(),
                    hinstance,
                    null_mut(),
                );

                if hwnd.is_null() {
                    return Err("Failed to create child HWND for libmpv".into());
                }

                let app_click = app.clone();
                let app_dbl = app.clone();
                let app_move = app;
                let cb = Box::new(SurfaceCallbacks {
                    emit_click: Box::new(move || {
                        let _ = app_click.emit("mpv://surface-click", ());
                    }),
                    emit_dblclick: Box::new(move || {
                        let _ = app_dbl.emit("mpv://surface-dblclick", ());
                    }),
                    emit_mousemove: Box::new(move || {
                        let _ = app_move.emit("mpv://surface-mousemove", ());
                    }),
                    last_cursor_x: AtomicI32::new(i32::MIN),
                    last_cursor_y: AtomicI32::new(i32::MIN),
                    last_move_ms: AtomicU64::new(0),
                });
                SetWindowLongPtrW(hwnd, GWLP_USERDATA, Box::into_raw(cb) as isize);

                SetWindowPos(
                    hwnd,
                    HWND_TOP,
                    0,
                    0,
                    1,
                    1,
                    SWP_NOACTIVATE | SWP_HIDEWINDOW,
                );

                Ok(Self { hwnd })
            }
        }

        pub fn set_bounds(&self, x: i32, y: i32, width: i32, height: i32, visible: bool) {
            unsafe {
                let flags = SWP_NOACTIVATE
                    | if visible && width > 0 && height > 0 {
                        SWP_SHOWWINDOW
                    } else {
                        SWP_HIDEWINDOW
                    };
                SetWindowPos(
                    self.hwnd,
                    HWND_TOP,
                    x,
                    y,
                    width.max(1),
                    height.max(1),
                    flags,
                );
            }
        }

        pub fn wid(&self) -> i64 {
            self.hwnd as isize as i64
        }
    }

    impl Drop for VideoSurface {
        fn drop(&mut self) {
            unsafe {
                if !self.hwnd.is_null() {
                    DestroyWindow(self.hwnd);
                    self.hwnd = null_mut() as *mut c_void;
                }
            }
        }
    }
}

pub struct MpvEngine {
    api: Arc<MpvApi>,
    handle: Arc<SendHandle>,
    running: Arc<AtomicBool>,
    event_thread: Mutex<Option<JoinHandle<()>>>,
    #[cfg(target_os = "windows")]
    surface: Mutex<Option<win_surface::VideoSurface>>,
}

impl MpvEngine {
    pub fn try_new<R: Runtime>(
        app: &AppHandle<R>,
        parent_wid: Option<i64>,
    ) -> Result<Self, String> {
        let api = Arc::new(MpvApi::load(Some(app))?);

        let handle_ptr = unsafe { (api.mpv_create)() };
        if handle_ptr.is_null() {
            return Err("mpv_create returned null".into());
        }

        #[cfg(target_os = "windows")]
        let surface = if let Some(hwnd) = parent_wid {
            match win_surface::VideoSurface::create(hwnd as isize, app.clone()) {
                Ok(s) => Some(s),
                Err(e) => {
                    log::warn!("Could not create child HWND surface: {}", e);
                    None
                }
            }
        } else {
            None
        };

        #[cfg(target_os = "windows")]
        let wid_to_use = surface.as_ref().map(|s| s.wid()).or(parent_wid);
        #[cfg(not(target_os = "windows"))]
        let wid_to_use = parent_wid;

        unsafe {
            let set_opt = |k: &str, v: &str| {
                if let (Ok(ck), Ok(cv)) = (CString::new(k), CString::new(v)) {
                    let rc = (api.mpv_set_option_string)(handle_ptr, ck.as_ptr(), cv.as_ptr());
                    if rc < 0 {
                        log::warn!("mpv option {}={} failed: {}", k, v, api.err_str(rc));
                    }
                }
            };

            set_opt("idle", "yes");
            set_opt("keep-open", "yes");
            set_opt("osc", "no");
            set_opt("osd-level", "0");
            set_opt("input-default-bindings", "no");
            set_opt("input-vo-keyboard", "no");
            set_opt("hwdec", "auto-safe");
            set_opt("vo", "gpu,direct3d");
            set_opt("gapless-audio", "weak");
            set_opt("audio-display", "no");
            set_opt("sub-auto", "fuzzy");

            if let Some(wid) = wid_to_use {
                set_opt("wid", &wid.to_string());
                set_opt("force-window", "no");
            } else {
                set_opt("vid", "no");
            }

            let init_rc = (api.mpv_initialize)(handle_ptr);
            if init_rc < 0 {
                (api.mpv_terminate_destroy)(handle_ptr);
                return Err(format!("mpv_initialize failed: {}", api.err_str(init_rc)));
            }

            let observe = |name: &str, fmt: c_int| {
                if let Ok(cname) = CString::new(name) {
                    (api.mpv_observe_property)(handle_ptr, 0, cname.as_ptr(), fmt);
                }
            };

            observe("pause", MPV_FORMAT_FLAG);
            observe("time-pos", MPV_FORMAT_DOUBLE);
            observe("duration", MPV_FORMAT_DOUBLE);
            observe("volume", MPV_FORMAT_DOUBLE);
            observe("mute", MPV_FORMAT_FLAG);
            observe("speed", MPV_FORMAT_DOUBLE);
            observe("track-list", MPV_FORMAT_STRING);
            observe("aid", MPV_FORMAT_INT64);
            observe("sid", MPV_FORMAT_INT64);
            observe("eof-reached", MPV_FORMAT_FLAG);
            observe("path", MPV_FORMAT_STRING);
        }

        let handle = Arc::new(SendHandle(handle_ptr));
        let running = Arc::new(AtomicBool::new(true));

        let api_clone = Arc::clone(&api);
        let handle_clone = Arc::clone(&handle);
        let running_clone = Arc::clone(&running);
        let app_clone = app.clone();

        let join = thread::spawn(move || {
            let mut last_time_emit = std::time::Instant::now();
            while running_clone.load(Ordering::Relaxed) {
                let ev_ptr = unsafe { (api_clone.mpv_wait_event)(handle_clone.0, 0.25) };
                if ev_ptr.is_null() {
                    continue;
                }
                let ev = unsafe { *ev_ptr };
                match ev.event_id {
                    MPV_EVENT_NONE => {}
                    MPV_EVENT_SHUTDOWN => break,
                    MPV_EVENT_START_FILE => {
                        let _ = app_clone.emit("mpv://start-file", ());
                    }
                    MPV_EVENT_FILE_LOADED => {
                        let _ = app_clone.emit("mpv://file-loaded", ());
                    }
                    MPV_EVENT_END_FILE => {
                        if !ev.data.is_null() {
                            let end = unsafe { *(ev.data as *const MpvEventEndFile) };
                            let _ = app_clone.emit(
                                "mpv://end-file",
                                serde_json::json!({
                                    "eof": end.reason == MPV_END_FILE_REASON_EOF,
                                    "error": if end.reason == MPV_END_FILE_REASON_ERROR {
                                        Some(api_clone.err_str(end.error))
                                    } else {
                                        None
                                    }
                                }),
                            );
                        }
                    }
                    MPV_EVENT_PROPERTY_CHANGE => {
                        if ev.data.is_null() {
                            continue;
                        }
                        let prop = unsafe { *(ev.data as *const MpvEventProperty) };
                        if prop.name.is_null() {
                            continue;
                        }
                        let name = unsafe { CStr::from_ptr(prop.name).to_string_lossy().into_owned() };

                        if name == "time-pos" {
                            if last_time_emit.elapsed().as_millis() < 120 {
                                continue;
                            }
                            last_time_emit = std::time::Instant::now();
                        }

                        let value = match prop.format {
                            MPV_FORMAT_FLAG if !prop.data.is_null() => {
                                let v = unsafe { *(prop.data as *const c_int) };
                                serde_json::Value::Bool(v != 0)
                            }
                            MPV_FORMAT_INT64 if !prop.data.is_null() => {
                                let v = unsafe { *(prop.data as *const i64) };
                                serde_json::json!(v)
                            }
                            MPV_FORMAT_DOUBLE if !prop.data.is_null() => {
                                let v = unsafe { *(prop.data as *const c_double) };
                                if v.is_finite() {
                                    serde_json::json!(v)
                                } else {
                                    serde_json::Value::Null
                                }
                            }
                            MPV_FORMAT_STRING if !prop.data.is_null() => {
                                let s_ptr = unsafe { *(prop.data as *const *const c_char) };
                                if s_ptr.is_null() {
                                    serde_json::Value::Null
                                } else {
                                    let s = unsafe { CStr::from_ptr(s_ptr).to_string_lossy().into_owned() };
                                    if name == "track-list" {
                                        serde_json::from_str(&s).unwrap_or(serde_json::Value::String(s))
                                    } else {
                                        serde_json::Value::String(s)
                                    }
                                }
                            }
                            _ => serde_json::Value::Null,
                        };

                        let _ = app_clone.emit("mpv://property", MpvPropertyEvent { name, value });
                    }
                    _ => {}
                }
            }
        });

        Ok(Self {
            api,
            handle,
            running,
            event_thread: Mutex::new(Some(join)),
            #[cfg(target_os = "windows")]
            surface: Mutex::new(surface),
        })
    }

    pub fn set_viewport(&self, x: i32, y: i32, width: i32, height: i32, visible: bool) {
        #[cfg(target_os = "windows")]
        if let Ok(guard) = self.surface.lock() {
            if let Some(surface) = guard.as_ref() {
                surface.set_bounds(x, y, width, height, visible);
            }
        }
        let _ = (x, y, width, height, visible);
    }

    pub fn command(&self, args: &[&str]) -> Result<(), String> {
        let c_args: Vec<CString> = args
            .iter()
            .map(|s| CString::new(*s).map_err(|e| e.to_string()))
            .collect::<Result<_, _>>()?;
        let mut ptrs: Vec<*const c_char> = c_args.iter().map(|s| s.as_ptr()).collect();
        ptrs.push(null());

        let rc = unsafe { (self.api.mpv_command)(self.handle.0, ptrs.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv command {:?} failed: {}", args, self.api.err_str(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_property(&self, name: &str, value: &str) -> Result<(), String> {
        let cname = CString::new(name).map_err(|e| e.to_string())?;
        let cval = CString::new(value).map_err(|e| e.to_string())?;
        let rc = unsafe {
            (self.api.mpv_set_property_string)(self.handle.0, cname.as_ptr(), cval.as_ptr())
        };
        if rc < 0 {
            Err(format!(
                "mpv set_property {}={} failed: {}",
                name,
                value,
                self.api.err_str(rc)
            ))
        } else {
            Ok(())
        }
    }

    pub fn get_property_string(&self, name: &str) -> Option<String> {
        let cname = CString::new(name).ok()?;
        unsafe {
            let ptr = (self.api.mpv_get_property_string)(self.handle.0, cname.as_ptr());
            if ptr.is_null() {
                None
            } else {
                let s = CStr::from_ptr(ptr).to_string_lossy().into_owned();
                (self.api.mpv_free)(ptr as *mut c_void);
                Some(s)
            }
        }
    }

    pub fn get_tracks(&self) -> Vec<MediaTrack> {
        let Some(raw) = self.get_property_string("track-list") else {
            return Vec::new();
        };
        let Ok(list) = serde_json::from_str::<Vec<serde_json::Value>>(&raw) else {
            return Vec::new();
        };
        list.into_iter()
            .filter_map(|item| {
                Some(MediaTrack {
                    id: item.get("id")?.as_i64()?,
                    track_type: item.get("type")?.as_str()?.to_string(),
                    title: item.get("title").and_then(|v| v.as_str()).map(String::from),
                    lang: item.get("lang").and_then(|v| v.as_str()).map(String::from),
                    codec: item.get("codec").and_then(|v| v.as_str()).map(String::from),
                    selected: item.get("selected").and_then(|v| v.as_bool()).unwrap_or(false),
                    external: item.get("external").and_then(|v| v.as_bool()).unwrap_or(false),
                })
            })
            .collect()
    }
}

impl Drop for MpvEngine {
    fn drop(&mut self) {
        self.running.store(false, Ordering::Relaxed);
        unsafe {
            (self.api.mpv_wakeup)(self.handle.0);
        }
        if let Ok(mut guard) = self.event_thread.lock() {
            if let Some(join) = guard.take() {
                let _ = join.join();
            }
        }
        unsafe {
            (self.api.mpv_terminate_destroy)(self.handle.0);
        }
    }
}

/// Probe a media file's metadata/properties quickly using a headless libmpv instance or ffprobe if available.
/// Probe video metadata (duration, width, height, codec) using ffprobe if installed,
/// falling back to headless libmpv.
pub fn probe_video_metadata(
    path: &Path,
) -> Option<(Option<f64>, Option<i64>, Option<i64>, Option<String>)> {
    if let Some(res) = probe_video_with_ffprobe(path) {
        return Some(res);
    }
    probe_video_with_libmpv(path)
}

pub fn probe_video_with_ffprobe(
    path: &Path,
) -> Option<(Option<f64>, Option<i64>, Option<i64>, Option<String>)> {
    let out = std::process::Command::new("ffprobe")
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
        ])
        .arg(path)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let val: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    let duration = val
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok());
    let mut width = None;
    let mut height = None;
    let mut codec = None;
    if let Some(streams) = val.get("streams").and_then(|s| s.as_array()) {
        for s in streams {
            if s.get("codec_type").and_then(|t| t.as_str()) == Some("video") {
                width = s.get("width").and_then(|w| w.as_i64());
                height = s.get("height").and_then(|h| h.as_i64());
                codec = s.get("codec_name").and_then(|c| c.as_str()).map(String::from);
                break;
            }
        }
    }
    Some((duration, width, height, codec))
}

pub fn probe_video_with_libmpv(
    path: &Path,
) -> Option<(Option<f64>, Option<i64>, Option<i64>, Option<String>)> {
    let api = MpvApi::load(None::<&AppHandle<tauri::Wry>>).ok()?;
    let handle = unsafe { (api.mpv_create)() };
    if handle.is_null() {
        return None;
    }
    unsafe {
        let set_opt = |k: &str, v: &str| {
            if let (Ok(ck), Ok(cv)) = (CString::new(k), CString::new(v)) {
                (api.mpv_set_option_string)(handle, ck.as_ptr(), cv.as_ptr());
            }
        };
        set_opt("vo", "null");
        set_opt("ao", "null");
        set_opt("aid", "no");
        set_opt("sid", "no");
        set_opt("pause", "yes");
        if (api.mpv_initialize)(handle) < 0 {
            (api.mpv_terminate_destroy)(handle);
            return None;
        }

        let cmd = CString::new("loadfile").ok()?;
        let path_c = CString::new(path.to_string_lossy().as_ref()).ok()?;
        let args = [cmd.as_ptr(), path_c.as_ptr(), null()];
        if (api.mpv_command)(handle, args.as_ptr()) < 0 {
            (api.mpv_terminate_destroy)(handle);
            return None;
        }

        let mut loaded = false;
        for _ in 0..40 {
            let ev = (api.mpv_wait_event)(handle, 0.05);
            if !ev.is_null() {
                if (*ev).event_id == MPV_EVENT_FILE_LOADED {
                    loaded = true;
                    break;
                }
                if (*ev).event_id == MPV_EVENT_END_FILE {
                    break;
                }
            }
        }

        let get_str = |prop: &str| -> Option<String> {
            let cp = CString::new(prop).ok()?;
            let ptr = (api.mpv_get_property_string)(handle, cp.as_ptr());
            if ptr.is_null() {
                None
            } else {
                let s = CStr::from_ptr(ptr).to_string_lossy().into_owned();
                (api.mpv_free)(ptr as *mut c_void);
                Some(s)
            }
        };

        let result = if loaded {
            let duration = get_str("duration").and_then(|s| s.parse::<f64>().ok());
            let width = get_str("width").and_then(|s| s.parse::<i64>().ok());
            let height = get_str("height").and_then(|s| s.parse::<i64>().ok());
            let codec = get_str("video-codec");
            Some((duration, width, height, codec))
        } else {
            None
        };

        (api.mpv_terminate_destroy)(handle);
        result
    }
}

pub fn generate_video_thumbnail(path: &Path, output_jpg: &Path, duration_secs: Option<f64>) -> bool {
    if output_jpg.exists() {
        return true;
    }
    if let Some(parent) = output_jpg.parent() {
        let _ = std::fs::create_dir_all(parent);
    }

    // Try ffmpeg first if installed on PATH
    let seek_sec = duration_secs
        .map(|d| (d * 0.12).clamp(0.5, 30.0))
        .unwrap_or(1.5);
    if let Ok(out) = std::process::Command::new("ffmpeg")
        .args(["-y", "-ss", &format!("{:.1}", seek_sec), "-i"])
        .arg(path)
        .args(["-vframes", "1", "-vf", "scale=480:-2", "-q:v", "4"])
        .arg(output_jpg)
        .output()
    {
        if out.status.success() && output_jpg.exists() {
            return true;
        }
    }

    // Fallback to headless libmpv image output
    let Ok(api) = MpvApi::load(None::<&AppHandle<tauri::Wry>>) else {
        return false;
    };
    let tmp_dir = std::env::temp_dir().join(format!(
        "kora_thumb_{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    if std::fs::create_dir_all(&tmp_dir).is_err() {
        return false;
    }

    let handle = unsafe { (api.mpv_create)() };
    if handle.is_null() {
        let _ = std::fs::remove_dir_all(&tmp_dir);
        return false;
    }

    let mut ok = false;
    unsafe {
        let set_opt = |k: &str, v: &str| {
            if let (Ok(ck), Ok(cv)) = (CString::new(k), CString::new(v)) {
                (api.mpv_set_option_string)(handle, ck.as_ptr(), cv.as_ptr());
            }
        };
        set_opt("ao", "null");
        set_opt("aid", "no");
        set_opt("sid", "no");
        set_opt("vo", "image");
        set_opt("vo-image-format", "jpg");
        set_opt("vo-image-jpeg-quality", "85");
        set_opt("vo-image-outdir", &tmp_dir.to_string_lossy());
        set_opt("frames", "1");
        set_opt("start", &format!("{:.1}", seek_sec));
        set_opt("vf", "scale=480:-2");

        if (api.mpv_initialize)(handle) >= 0 {
            if let (Ok(cmd), Ok(path_c)) = (
                CString::new("loadfile"),
                CString::new(path.to_string_lossy().as_ref()),
            ) {
                let args = [cmd.as_ptr(), path_c.as_ptr(), null()];
                if (api.mpv_command)(handle, args.as_ptr()) >= 0 {
                    for _ in 0..60 {
                        let ev = (api.mpv_wait_event)(handle, 0.05);
                        if !ev.is_null() && (*ev).event_id == MPV_EVENT_END_FILE {
                            break;
                        }
                    }
                }
            }
        }
        (api.mpv_terminate_destroy)(handle);
    }

    if let Ok(entries) = std::fs::read_dir(&tmp_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("jpg") {
                if std::fs::copy(&p, output_jpg).is_ok() {
                    ok = true;
                }
                break;
            }
        }
    }
    let _ = std::fs::remove_dir_all(&tmp_dir);
    ok
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spike_libmpv_load_and_playback() {
        let api = MpvApi::load(None::<&AppHandle<tauri::Wry>>)
            .expect("libmpv-2.dll should load in spike");
        let handle = unsafe { (api.mpv_create)() };
        assert!(!handle.is_null());
        unsafe {
            let k1 = CString::new("vid").unwrap();
            let v1 = CString::new("no").unwrap();
            (api.mpv_set_option_string)(handle, k1.as_ptr(), v1.as_ptr());
            let k2 = CString::new("ao").unwrap();
            let v2 = CString::new("null").unwrap();
            (api.mpv_set_option_string)(handle, k2.as_ptr(), v2.as_ptr());
            let rc = (api.mpv_initialize)(handle);
            assert!(rc >= 0, "mpv_initialize failed: {}", api.err_str(rc));

            // Write a valid 0.2s PCM WAV file
            let tmp = std::env::temp_dir().join("kora_spike_test.wav");
            let sample_rate: u32 = 44100;
            let num_samples: u32 = 8820;
            let data_bytes: u32 = num_samples * 2;
            let mut wav = Vec::with_capacity(44 + data_bytes as usize);
            wav.extend_from_slice(b"RIFF");
            wav.extend_from_slice(&(36 + data_bytes).to_le_bytes());
            wav.extend_from_slice(b"WAVEfmt ");
            wav.extend_from_slice(&16u32.to_le_bytes());
            wav.extend_from_slice(&1u16.to_le_bytes());
            wav.extend_from_slice(&1u16.to_le_bytes());
            wav.extend_from_slice(&sample_rate.to_le_bytes());
            wav.extend_from_slice(&(sample_rate * 2).to_le_bytes());
            wav.extend_from_slice(&2u16.to_le_bytes());
            wav.extend_from_slice(&16u16.to_le_bytes());
            wav.extend_from_slice(b"data");
            wav.extend_from_slice(&data_bytes.to_le_bytes());
            wav.resize(44 + data_bytes as usize, 0);
            std::fs::write(&tmp, &wav).unwrap();

            let cmd = CString::new("loadfile").unwrap();
            let path_c = CString::new(tmp.to_string_lossy().as_ref()).unwrap();
            let args = [cmd.as_ptr(), path_c.as_ptr(), null()];
            let load_rc = (api.mpv_command)(handle, args.as_ptr());
            assert!(load_rc >= 0, "loadfile failed: {}", api.err_str(load_rc));

            // Wait briefly for file loaded
            for _ in 0..20 {
                let ev = (api.mpv_wait_event)(handle, 0.05);
                if !ev.is_null() && (*ev).event_id == MPV_EVENT_FILE_LOADED {
                    break;
                }
            }
            let dur_name = CString::new("duration").unwrap();
            let dur_ptr = (api.mpv_get_property_string)(handle, dur_name.as_ptr());
            assert!(!dur_ptr.is_null(), "duration should be readable from libmpv");
            let dur_str = CStr::from_ptr(dur_ptr).to_string_lossy().into_owned();
            (api.mpv_free)(dur_ptr as *mut c_void);
            let dur: f64 = dur_str.parse().unwrap_or(0.0);
            assert!(dur > 0.15 && dur < 0.30, "unexpected wav duration: {}", dur);

            (api.mpv_terminate_destroy)(handle);
            let _ = std::fs::remove_file(&tmp);
        }
    }
}
