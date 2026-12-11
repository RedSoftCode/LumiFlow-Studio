//! Screen capture.
//!
//! Linux: direct PipeWire capture (`capture_pw.rs`, feature `pw-direct`, on by default), with
//! the `scap` crate as a fallback (Wayland: xdg-desktop-portal ScreenCast + PipeWire).
//! Windows: hardware-accelerated DXGI Desktop Duplication via `dxgi-capture-rs`.
//!
//! This is the only file that depends on `scap`'s exact API.

#[cfg(all(target_os = "linux", feature = "pw-direct"))]
use std::time::Duration;

#[cfg(all(target_os = "linux", feature = "pw-direct"))]
use lumiflow_core::{colors::Rgbf, Sampler};
use lumiflow_core::{FakeSource, FrameSource};

pub fn make_source() -> Box<dyn FrameSource> {
    if std::env::var_os("LUMIFLOW_FAKE_CAPTURE").is_some() {
        return Box::new(FakeSource::new());
    }
    #[cfg(all(target_os = "linux", feature = "pw-direct"))]
    {
        return Box::new(AutoSource::new());
    }
    #[allow(unreachable_code)]
    Box::new(imp::ScapSource::new())
}

/// Direct PipeWire capture first; if it cannot start, fall back to `scap`.
#[cfg(all(target_os = "linux", feature = "pw-direct"))]
struct AutoSource {
    fps: f32,
    sampler: Option<Sampler>,
    active: Box<dyn FrameSource>,
}

#[cfg(all(target_os = "linux", feature = "pw-direct"))]
impl AutoSource {
    fn new() -> Self {
        AutoSource {
            fps: 30.0,
            sampler: None,
            active: Box::new(crate::capture_pw::PwSource::new()),
        }
    }
}

#[cfg(all(target_os = "linux", feature = "pw-direct"))]
impl FrameSource for AutoSource {
    fn configure(&mut self, fps: f32, sampler: Sampler) {
        self.fps = fps;
        self.sampler = Some(sampler.clone());
        self.active.configure(fps, sampler);
    }
    fn start(&mut self) -> Result<(), String> {
        let first = match self.active.start() {
            Ok(()) => return Ok(()),
            // the user closed the screen choice: do not open a second dialog
            Err(e) if e == crate::capture_pw::CANCELLED => return Err(e),
            Err(e) => e,
        };
        crate::debug_log::push(
            "WARN",
            "CAP",
            format!("direct PipeWire capture failed ({first}), trying scap"),
        );
        let sampler = self.sampler.clone().ok_or("capture not configured")?;
        self.active = Box::new(imp::ScapSource::new());
        self.active.configure(self.fps, sampler);
        self.active.start()
    }
    fn frame(&mut self, out: &mut Vec<Rgbf>, timeout: Duration) -> Result<bool, String> {
        self.active.frame(out, timeout)
    }
    fn stop(&mut self) {
        self.active.stop()
    }
    fn backend(&self) -> &'static str {
        self.active.backend()
    }
}

#[cfg(target_os = "windows")]
static MONITOR_INDEX: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

#[cfg(target_os = "windows")]
pub fn next_screen() {
    MONITOR_INDEX.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
}

#[cfg(target_os = "windows")]
mod imp {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{mpsc, Arc};
    use std::thread::{self, JoinHandle};
    use std::time::{Duration, Instant};

    use dxgi_capture_rs::{CaptureError, DXGIManager};
    use lumiflow_core::colors::Rgbf;
    use lumiflow_core::{FrameSource, FrameView, Mailbox, Pacer, Sampler};

    pub struct ScapSource {
        fps: f32,
        sampler: Option<Sampler>,
        mailbox: Mailbox,
        quit: Arc<AtomicBool>,
        thread: Option<JoinHandle<()>>,
    }

    impl ScapSource {
        pub fn new() -> Self {
            ScapSource {
                fps: 30.0,
                sampler: None,
                mailbox: Mailbox::new(),
                quit: Arc::new(AtomicBool::new(false)),
                thread: None,
            }
        }
    }

    fn run(
        fps: f32,
        mut sampler: Sampler,
        mailbox: Mailbox,
        quit: Arc<AtomicBool>,
        ready: mpsc::Sender<Result<(), String>>,
    ) {
        let timeout_ms = ((1000.0 / fps.clamp(1.0, 60.0)).round() as u32).clamp(16, 250);
        crate::debug_log::push(
            "INFO",
            "CAP",
            format!("DXGIManager::new(timeout_ms={timeout_ms}, fps={fps:.1})"),
        );
        let mut manager = match DXGIManager::new(timeout_ms) {
            Ok(m) => m,
            Err(e) => {
                let msg = format!("Windows DXGI capture failed to start: {e:?}");
                crate::debug_log::push("ERROR", "CAP", msg.as_str());
                let _ = ready.send(Err(msg));
                return;
            }
        };

        let idx = super::MONITOR_INDEX.load(Ordering::Relaxed);
        if idx > 0 {
            crate::debug_log::push("INFO", "CAP", format!("DXGI selecting monitor index {idx}"));
            manager.set_capture_source_index(idx);
            if let Err(e) = manager.acquire_output_duplication() {
                crate::debug_log::push(
                    "WARN",
                    "CAP",
                    format!("DXGI monitor {idx} unavailable ({e:?}), wrapping to monitor 0"),
                );
                super::MONITOR_INDEX.store(0, Ordering::Relaxed);
                manager.set_capture_source_index(0);
            }
        }

        crate::debug_log::push("INFO", "CAP", "DXGI capture started successfully");
        let _ = ready.send(Ok(()));

        let mut pacer = Pacer::new(fps);
        let mut colors = Vec::new();
        let mut consecutive_errors = 0u32;
        let mut first_frame_logged = false;
        let mut skipped_pointer_frames = 0u64;
        let mut last_warn = Instant::now() - Duration::from_secs(10);

        while !quit.load(Ordering::SeqCst) {
            match manager.capture_frame_components_with_metadata() {
                Ok((bytes, (w, h), meta)) => {
                    consecutive_errors = 0;
                    if w == 0 || h == 0 || bytes.len() < w * h * 4 {
                        continue;
                    }
                    // DXGI Desktop Duplication sets last_present_time == 0 when only the
                    // hardware mouse cursor changed (no desktop surface update). Reading the
                    // staging buffer on pointer-only wakeups — especially on Windows 11 with
                    // HDR/MPO — can return stale or corrupted (purple/magenta) frames.
                    if meta.last_present_time == 0
                        && (first_frame_logged
                            || (meta.dirty_rects.is_empty() && meta.move_rects.is_empty()))
                    {
                        skipped_pointer_frames += 1;
                        if skipped_pointer_frames == 1 {
                            crate::debug_log::push(
                                "INFO",
                                "CAP",
                                "DXGI skipping pointer-only update (last_present_time=0)",
                            );
                        }
                        continue;
                    }
                    let stride = if bytes.len() % h == 0 && bytes.len() / h >= w * 4 {
                        bytes.len() / h
                    } else {
                        w * 4
                    };
                    if !first_frame_logged {
                        first_frame_logged = true;
                        crate::debug_log::push(
                            "INFO",
                            "CAP",
                            format!(
                                "DXGI first frame captured: {w}x{h} ({} bytes, stride={stride}, present={})",
                                bytes.len(),
                                meta.last_present_time
                            ),
                        );
                    }
                    if pacer.due(Instant::now()) {
                        let v = FrameView {
                            data: &bytes,
                            width: w,
                            height: h,
                            stride,
                            bpp: 4,
                            rgb: [2, 1, 0],
                        };
                        if sampler.sample(&v, &mut colors) {
                            mailbox.post(&mut colors);
                        }
                    }
                }
                Err(CaptureError::Timeout) => {
                    consecutive_errors = 0;
                }
                Err(CaptureError::AccessLost | CaptureError::RefreshFailure) => {
                    if last_warn.elapsed() >= Duration::from_secs(3) {
                        last_warn = Instant::now();
                        crate::debug_log::push(
                            "WARN",
                            "CAP",
                            "DXGI AccessLost/RefreshFailure — reacquiring output duplication",
                        );
                    }
                    thread::sleep(Duration::from_millis(100));
                    let _ = manager.acquire_output_duplication();
                }
                Err(CaptureError::AccessDenied) => {
                    if last_warn.elapsed() >= Duration::from_secs(3) {
                        last_warn = Instant::now();
                        crate::debug_log::push(
                            "WARN",
                            "CAP",
                            "DXGI AccessDenied (UAC/lock screen/protected desktop)",
                        );
                    }
                    thread::sleep(Duration::from_millis(100));
                }
                Err(CaptureError::Fail(e)) => {
                    consecutive_errors += 1;
                    if last_warn.elapsed() >= Duration::from_secs(2) || consecutive_errors == 1 {
                        last_warn = Instant::now();
                        crate::debug_log::push(
                            "ERROR",
                            "CAP",
                            format!("DXGI Fail (#{consecutive_errors}): {e}"),
                        );
                    }
                    if consecutive_errors >= 15 {
                        mailbox.fail(format!("Windows screen capture failed: {e}"));
                        break;
                    }
                    thread::sleep(Duration::from_millis(60));
                }
            }
        }
        crate::debug_log::push("INFO", "CAP", "DXGI capture thread stopped");
    }

    impl FrameSource for ScapSource {
        fn configure(&mut self, fps: f32, sampler: Sampler) {
            self.fps = fps.clamp(1.0, 60.0);
            self.sampler = Some(sampler);
        }

        fn start(&mut self) -> Result<(), String> {
            let sampler = self.sampler.clone().ok_or("capture not configured")?;
            let (ready_tx, ready_rx) = mpsc::channel();
            let (fps, mailbox, quit) = (self.fps, self.mailbox.clone(), self.quit.clone());
            self.thread = Some(thread::spawn(move || {
                run(fps, sampler, mailbox, quit, ready_tx)
            }));
            match ready_rx.recv() {
                Ok(r) => r,
                Err(_) => Err("the capture thread stopped unexpectedly".into()),
            }
        }

        fn frame(&mut self, out: &mut Vec<Rgbf>, timeout: Duration) -> Result<bool, String> {
            self.mailbox.take(out, timeout)
        }

        fn backend(&self) -> &'static str {
            "dxgi-win"
        }

        fn stop(&mut self) {
            self.quit.store(true, Ordering::SeqCst);
            if let Some(t) = self.thread.take() {
                let t0 = Instant::now();
                while !t.is_finished() && t0.elapsed() < Duration::from_millis(500) {
                    thread::sleep(Duration::from_millis(10));
                }
                if t.is_finished() {
                    let _ = t.join();
                }
            }
        }
    }
}

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
mod imp {
    use std::time::Duration;

    use lumiflow_core::colors::Rgbf;
    use lumiflow_core::{FrameSource, Sampler};

    pub struct ScapSource;

    impl ScapSource {
        pub fn new() -> Self {
            ScapSource
        }
    }

    impl FrameSource for ScapSource {
        fn configure(&mut self, _fps: f32, _sampler: Sampler) {}
        fn start(&mut self) -> Result<(), String> {
            Err("screen capture is not available on this system yet".into())
        }
        fn frame(&mut self, _out: &mut Vec<Rgbf>, _timeout: Duration) -> Result<bool, String> {
            Err("screen capture is not available on this system yet".into())
        }
    }
}

/// Fallback capture through `scap`. It is heavier than the direct path (scap copies every full
/// frame before we see it), so frames are thinned out before anything else is done with them.
#[cfg(target_os = "linux")]
mod imp {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{mpsc, Arc};
    use std::thread::{self, JoinHandle};
    use std::time::{Duration, Instant};

    use lumiflow_core::colors::Rgbf;
    use lumiflow_core::{FrameSource, FrameView, Mailbox, Pacer, Sampler};
    use scap::capturer::{Capturer, Options};
    use scap::frame::{Frame, FrameType};

    pub struct ScapSource {
        fps: f32,
        sampler: Option<Sampler>,
        mailbox: Mailbox,
        quit: Arc<AtomicBool>,
        thread: Option<JoinHandle<()>>,
    }

    impl ScapSource {
        pub fn new() -> Self {
            ScapSource {
                fps: 30.0,
                sampler: None,
                mailbox: Mailbox::new(),
                quit: Arc::new(AtomicBool::new(false)),
                thread: None,
            }
        }
    }

    /// A scap frame read in place: byte layout and R/G/B positions of each pixel format.
    fn view(frame: &Frame) -> Option<FrameView<'_>> {
        Some(match frame {
            Frame::BGRA(f) => {
                FrameView::packed(&f.data, f.width as usize, f.height as usize, 4, [2, 1, 0])
            }
            Frame::BGR0(f) => {
                FrameView::packed(&f.data, f.width as usize, f.height as usize, 4, [2, 1, 0])
            }
            Frame::BGRx(f) => {
                FrameView::packed(&f.data, f.width as usize, f.height as usize, 4, [2, 1, 0])
            }
            Frame::RGBx(f) => {
                FrameView::packed(&f.data, f.width as usize, f.height as usize, 4, [0, 1, 2])
            }
            Frame::XBGR(f) => {
                FrameView::packed(&f.data, f.width as usize, f.height as usize, 4, [3, 2, 1])
            }
            Frame::RGB(f) => {
                FrameView::packed(&f.data, f.width as usize, f.height as usize, 3, [0, 1, 2])
            }
            _ => return None,
        })
    }

    /// The capture thread: owns the capturer (never shared), reads due frames, posts colors.
    fn run(
        fps: f32,
        mut sampler: Sampler,
        mailbox: Mailbox,
        quit: Arc<AtomicBool>,
        ready: mpsc::Sender<Result<(), String>>,
    ) {
        if !scap::is_supported() {
            let _ = ready.send(Err("screen capture is not supported on this system".into()));
            return;
        }
        // On Wayland the desktop asks which screen to share
        if !scap::has_permission() && !scap::request_permission() {
            let _ = ready.send(Err("screen capture permission was refused".into()));
            return;
        }
        let options = Options {
            fps: fps.round() as u32,
            show_cursor: false,
            show_highlight: false,
            output_type: FrameType::BGRAFrame,
            ..Default::default()
        };
        let mut capturer = match Capturer::build(options) {
            Ok(c) => c,
            Err(e) => {
                let _ = ready.send(Err(format!("{e:?}")));
                return;
            }
        };
        capturer.start_capture();
        let _ = ready.send(Ok(()));

        let mut pacer = Pacer::new(fps);
        let mut colors = Vec::new();
        while !quit.load(Ordering::SeqCst) {
            // blocks until the compositor sends a frame (it sends none while the screen is still)
            let frame = match capturer.get_next_frame() {
                Ok(f) => f,
                Err(e) => {
                    mailbox.fail(format!("{e:?}"));
                    break;
                }
            };
            if quit.load(Ordering::SeqCst) || !pacer.due(Instant::now()) {
                continue;
            }
            let Some(v) = view(&frame) else {
                mailbox.fail("unsupported frame format");
                break;
            };
            if sampler.sample(&v, &mut colors) {
                mailbox.post(&mut colors);
            }
        }
        capturer.stop_capture();
    }

    impl FrameSource for ScapSource {
        fn configure(&mut self, fps: f32, sampler: Sampler) {
            // ask the portal for no more than we use (and never above 60)
            self.fps = fps.clamp(1.0, 60.0);
            self.sampler = Some(sampler);
        }

        fn start(&mut self) -> Result<(), String> {
            let sampler = self.sampler.clone().ok_or("capture not configured")?;
            let (ready_tx, ready_rx) = mpsc::channel();
            let (fps, mailbox, quit) = (self.fps, self.mailbox.clone(), self.quit.clone());
            self.thread = Some(thread::spawn(move || {
                run(fps, sampler, mailbox, quit, ready_tx)
            }));
            // waits for the screen choice in the portal dialog, however long it takes
            match ready_rx.recv() {
                Ok(r) => r,
                Err(_) => Err("the capture thread stopped unexpectedly".into()),
            }
        }

        fn frame(&mut self, out: &mut Vec<Rgbf>, timeout: Duration) -> Result<bool, String> {
            self.mailbox.take(out, timeout)
        }

        fn backend(&self) -> &'static str {
            "scap"
        }

        fn stop(&mut self) {
            self.quit.store(true, Ordering::SeqCst);
            if let Some(t) = self.thread.take() {
                // The thread may be blocked waiting for a frame that a still screen never sends.
                // Give it a moment; otherwise let it go: it ends the capture at the next frame.
                let t0 = Instant::now();
                while !t.is_finished() && t0.elapsed() < Duration::from_millis(300) {
                    thread::sleep(Duration::from_millis(10));
                }
                if t.is_finished() {
                    let _ = t.join();
                }
            }
        }
    }
}
