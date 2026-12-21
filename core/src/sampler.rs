//! Zone colors read straight from a captured frame.
//!
//! The old pipeline shrank every frame to a 128x72 picture, then averaged zones of that picture.
//! Here each zone reads a fixed lattice of pixels in the full-size frame, in place:
//! * only the screen edges are read (the middle of the picture never lights an LED);
//! * about 32 000 pixels per frame in total, whatever the resolution (4K has 8.3 million);
//! * pixel positions are computed once per frame size, then reused: the per-frame work is a
//!   table walk with no allocation, so it can run inside the capture callback;
//! * colors are averaged in linear light, as light really mixes: a red and green zone gives
//!   yellow, not a muddy olive, and small bright details keep their weight.

use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use crate::colors::Rgbf;
use crate::zones::Rect;

/// Pixels read per frame, all zones together.
const BUDGET: usize = 32_768;

/// A captured image, borrowed as it is (no copy, no format conversion).
#[derive(Debug, Clone, Copy)]
pub struct FrameView<'a> {
    pub data: &'a [u8],
    pub width: usize,
    pub height: usize,
    /// Bytes from one row to the next (at least `width * bpp`; compositors often pad rows).
    pub stride: usize,
    /// Bytes per pixel: 3 or 4.
    pub bpp: usize,
    /// Byte offsets of red, green and blue inside a pixel (BGRx = `[2, 1, 0]`).
    pub rgb: [usize; 3],
}

impl<'a> FrameView<'a> {
    /// An image whose rows are not padded.
    pub fn packed(
        data: &'a [u8],
        width: usize,
        height: usize,
        bpp: usize,
        rgb: [usize; 3],
    ) -> Self {
        FrameView {
            data,
            width,
            height,
            stride: width * bpp,
            bpp,
            rgb,
        }
    }

    fn is_valid(&self) -> bool {
        self.width > 0
            && self.height > 0
            && (3..=4).contains(&self.bpp)
            && self.rgb.iter().all(|&o| o < self.bpp)
            && self.stride >= self.width * self.bpp
    }
}

/// Pixel positions for one frame size (and active letterbox/pillarbox crop).
#[derive(Debug, Clone)]
struct Geometry {
    key: (usize, usize, usize, usize, u8, u8),
    /// Per zone: range in `cols` then range in `rows`.
    spans: Vec<[usize; 4]>,
    /// Byte offset of a sampled pixel inside its row.
    cols: Vec<usize>,
    /// Byte offset of a sampled row.
    rows: Vec<usize>,
    /// Smallest buffer length that keeps every read in bounds.
    needed: usize,
}

impl Geometry {
    fn new(
        rects: &[Rect],
        width: usize,
        height: usize,
        stride: usize,
        bpp: usize,
        crop_x_pct: u8,
        crop_y_pct: u8,
    ) -> Geometry {
        let cx = f32::from(crop_x_pct.min(22)) / 100.0;
        let cy = f32::from(crop_y_pct.min(22)) / 100.0;
        let sx = (1.0 - 2.0 * cx).max(0.5);
        let sy = (1.0 - 2.0 * cy).max(0.5);
        let per_zone = (BUDGET / rects.len().max(1)).clamp(64, 4096);
        let mut g = Geometry {
            key: (width, height, stride, bpp, crop_x_pct, crop_y_pct),
            spans: Vec::with_capacity(rects.len()),
            cols: Vec::new(),
            rows: Vec::new(),
            needed: 0,
        };
        let px =
            |v: f32, size: usize| ((v.clamp(0.0, 1.0) * size as f32).round() as usize).min(size);
        for r in rects {
            let rx0 = cx + r[0] * sx;
            let ry0 = cy + r[1] * sy;
            let rx1 = cx + r[2] * sx;
            let ry1 = cy + r[3] * sy;
            let x0 = px(rx0, width).min(width - 1);
            let y0 = px(ry0, height).min(height - 1);
            let x1 = px(rx1, width).max(x0 + 1);
            let y1 = px(ry1, height).max(y0 + 1);
            let (zw, zh) = (x1 - x0, y1 - y0);
            // a lattice shaped like the zone: tall zones get more rows than columns
            let nx =
                ((per_zone as f32 * zw as f32 / zh as f32).sqrt().round() as usize).clamp(1, zw);
            let ny = (per_zone / nx).clamp(1, zh);
            let c0 = g.cols.len();
            g.cols
                .extend((0..nx).map(|i| (x0 + (2 * i + 1) * zw / (2 * nx)) * bpp));
            let r0 = g.rows.len();
            g.rows
                .extend((0..ny).map(|j| (y0 + (2 * j + 1) * zh / (2 * ny)) * stride));
            g.spans.push([c0, g.cols.len(), r0, g.rows.len()]);
        }
        let last_row = g.rows.iter().copied().max().unwrap_or(0);
        let last_col = g.cols.iter().copied().max().unwrap_or(0);
        g.needed = last_row + last_col + bpp;
        g
    }
}

/// Turns frames into one color per zone. Cheap to clone; give one to each capture thread.
#[derive(Debug, Clone)]
pub struct Sampler {
    rects: Vec<Rect>,
    geometry: Option<Geometry>,
    vivid: bool,
    auto_crop: bool,
    crop_x_pct: u8,
    crop_y_pct: u8,
    cand_crop: (u8, u8),
    cand_hits: u8,
    frame_idx: u32,
}

impl Sampler {
    pub fn new(rects: Vec<Rect>) -> Sampler {
        Self::with_options(rects, false, false)
    }

    pub fn with_options(rects: Vec<Rect>, vivid: bool, auto_crop: bool) -> Sampler {
        Sampler {
            rects,
            geometry: None,
            vivid,
            auto_crop,
            crop_x_pct: 0,
            crop_y_pct: 0,
            cand_crop: (0, 0),
            cand_hits: 0,
            frame_idx: 0,
        }
    }

    /// Number of colors each frame gives.
    pub fn zones(&self) -> usize {
        self.rects.len()
    }

    /// Detect solid cinema black bars (letterbox / pillarbox) using 5 interior probe lines.
    /// Returns `None` when the whole screen is dark (scene fade) so the active crop stays stable.
    fn detect_black_bars(f: &FrameView) -> Option<(u8, u8)> {
        if f.width < 64 || f.height < 64 {
            return Some((0, 0));
        }
        let needed = (f.height - 1) * f.stride + f.width * f.bpp;
        if f.data.len() < needed {
            return None;
        }
        let [ri, gi, bi] = f.rgb;
        let peak_at = |x: usize, y: usize| -> u8 {
            let o = y * f.stride + x * f.bpp;
            f.data[o + ri].max(f.data[o + gi]).max(f.data[o + bi])
        };

        // Ignore completely dark frames (fades between scenes)
        let mut center_lit = false;
        for &fy in &[35usize, 50, 65] {
            for &fx in &[25usize, 50, 75] {
                if peak_at(f.width * fx / 100, f.height * fy / 100) > 20 {
                    center_lit = true;
                    break;
                }
            }
            if center_lit {
                break;
            }
        }
        if !center_lit {
            return None;
        }

        const BAR_MAX: u8 = 14;
        let xs = [20usize, 35, 50, 65, 80].map(|p| f.width * p / 100);
        let ys = [20usize, 35, 50, 65, 80].map(|p| f.height * p / 100);

        let mut top_pct = 0u8;
        let mut bot_pct = 0u8;
        for pct in 1..=22u8 {
            let y = (f.height * usize::from(pct) / 100).min(f.height - 1);
            if xs.iter().all(|&x| peak_at(x, y) <= BAR_MAX) {
                top_pct = pct;
            } else {
                break;
            }
        }
        for pct in 1..=22u8 {
            let y = f.height.saturating_sub(1 + f.height * usize::from(pct) / 100);
            if xs.iter().all(|&x| peak_at(x, y) <= BAR_MAX) {
                bot_pct = pct;
            } else {
                break;
            }
        }
        let crop_y = top_pct.min(bot_pct);
        let crop_y = if crop_y >= 3 { crop_y } else { 0 };

        let mut left_pct = 0u8;
        let mut right_pct = 0u8;
        for pct in 1..=22u8 {
            let x = (f.width * usize::from(pct) / 100).min(f.width - 1);
            if ys.iter().all(|&y| peak_at(x, y) <= BAR_MAX) {
                left_pct = pct;
            } else {
                break;
            }
        }
        for pct in 1..=22u8 {
            let x = f.width.saturating_sub(1 + f.width * usize::from(pct) / 100);
            if ys.iter().all(|&y| peak_at(x, y) <= BAR_MAX) {
                right_pct = pct;
            } else {
                break;
            }
        }
        let crop_x = left_pct.min(right_pct);
        let crop_x = if crop_x >= 3 { crop_x } else { 0 };

        Some((crop_x, crop_y))
    }

    /// Writes one 0-255 color per zone into `out` (its memory is reused). Returns false, leaving
    /// `out` untouched, when the frame is unusable (bad size, buffer too short).
    pub fn sample(&mut self, f: &FrameView, out: &mut Vec<Rgbf>) -> bool {
        if !f.is_valid() || self.rects.is_empty() {
            return false;
        }
        if self.auto_crop && self.frame_idx % 10 == 0 {
            if let Some(det) = Self::detect_black_bars(f) {
                if det == (self.crop_x_pct, self.crop_y_pct) {
                    self.cand_hits = 0;
                } else if det == self.cand_crop {
                    self.cand_hits = self.cand_hits.saturating_add(1);
                    if self.cand_hits >= 3 {
                        self.crop_x_pct = det.0;
                        self.crop_y_pct = det.1;
                        self.cand_hits = 0;
                    }
                } else {
                    self.cand_crop = det;
                    self.cand_hits = 1;
                }
            }
        }
        self.frame_idx = self.frame_idx.wrapping_add(1);

        let key = (
            f.width,
            f.height,
            f.stride,
            f.bpp,
            self.crop_x_pct,
            self.crop_y_pct,
        );
        if self.geometry.as_ref().is_none_or(|g| g.key != key) {
            self.geometry = Some(Geometry::new(
                &self.rects,
                f.width,
                f.height,
                f.stride,
                f.bpp,
                self.crop_x_pct,
                self.crop_y_pct,
            ));
        }
        let g = self.geometry.as_ref().unwrap();
        if f.data.len() < g.needed {
            return false;
        }
        let lut = to_linear_lut();
        let [ri, gi, bi] = f.rgb;
        out.clear();
        if self.vivid {
            for s in &g.spans {
                let (cols, rows) = (&g.cols[s[0]..s[1]], &g.rows[s[2]..s[3]]);
                let (mut r, mut gr, mut b, mut w_sum) = (0u64, 0u64, 0u64, 0u64);
                for &row in rows {
                    let line = &f.data[row..];
                    for &col in cols {
                        let p = &line[col..col + f.bpp];
                        let (pr, pg, pb) = (p[ri], p[gi], p[bi]);
                        let maxc = pr.max(pg).max(pb);
                        let minc = pr.min(pg).min(pb);
                        let chroma = u64::from(maxc - minc);
                        let w = if maxc < 10 {
                            2u64
                        } else {
                            8u64 + (chroma * chroma) / 1024
                        };
                        r += w * u64::from(lut[usize::from(pr)]);
                        gr += w * u64::from(lut[usize::from(pg)]);
                        b += w * u64::from(lut[usize::from(pb)]);
                        w_sum += w;
                    }
                }
                let denom = w_sum.max(1) as f32 * 65535.0;
                out.push([
                    to_srgb(r as f32 / denom),
                    to_srgb(gr as f32 / denom),
                    to_srgb(b as f32 / denom),
                ]);
            }
        } else {
            for s in &g.spans {
                let (cols, rows) = (&g.cols[s[0]..s[1]], &g.rows[s[2]..s[3]]);
                let (mut r, mut gr, mut b) = (0u32, 0u32, 0u32);
                for &row in rows {
                    let line = &f.data[row..];
                    for &col in cols {
                        let p = &line[col..col + f.bpp];
                        r += u32::from(lut[usize::from(p[ri])]);
                        gr += u32::from(lut[usize::from(p[gi])]);
                        b += u32::from(lut[usize::from(p[bi])]);
                    }
                }
                let n = (cols.len() * rows.len()) as f32 * 65535.0;
                out.push([
                    to_srgb(r as f32 / n),
                    to_srgb(gr as f32 / n),
                    to_srgb(b as f32 / n),
                ]);
            }
        }
        true
    }
}

/// sRGB byte -> linear light, 0..=65535 (sums of 4096 samples fit in a u32).
fn to_linear_lut() -> &'static [u16; 256] {
    static LUT: OnceLock<[u16; 256]> = OnceLock::new();
    LUT.get_or_init(|| {
        let mut t = [0u16; 256];
        for (i, v) in t.iter_mut().enumerate() {
            let c = i as f32 / 255.0;
            let l = if c <= 0.040_45 {
                c / 12.92
            } else {
                ((c + 0.055) / 1.055).powf(2.4)
            };
            *v = (l * 65535.0).round() as u16;
        }
        t
    })
}

/// Linear light 0..=1 -> sRGB 0..=255.
fn to_srgb(l: f32) -> f32 {
    let v = if l <= 0.003_130_8 {
        12.92 * l
    } else {
        1.055 * l.powf(1.0 / 2.4) - 0.055
    };
    (v * 255.0).clamp(0.0, 255.0)
}

/// Decides which incoming frames to read, to keep at most `fps` per second. Frames follow a
/// schedule rather than a minimum gap: with a plain "at least 1/60 s apart" rule, a frame that
/// arrives a hair early (compositor jitter) is dropped and 60 fps silently turns into 30.
#[derive(Debug, Clone, Copy)]
pub struct Pacer {
    gap: Duration,
    next: Option<Instant>,
}

impl Pacer {
    pub fn new(fps: f32) -> Pacer {
        Pacer {
            gap: Duration::from_secs_f32(1.0 / fps.clamp(1.0, 240.0)),
            next: None,
        }
    }

    /// Should the frame arriving at `now` be read? (If so, it is counted.)
    pub fn due(&mut self, now: Instant) -> bool {
        match self.next {
            Some(next) if now + self.gap / 4 < next => false,
            // on schedule (or slightly early): the next slot follows this one
            Some(next) if now < next + self.gap => {
                self.next = Some(next + self.gap);
                true
            }
            // first frame, or after a pause: start a new schedule
            _ => {
                self.next = Some(now + self.gap);
                true
            }
        }
    }
}

#[derive(Debug, Default)]
struct Inbox {
    colors: Vec<Rgbf>,
    fresh: bool,
    error: Option<String>,
}

/// Hands zone colors from a capture thread to the engine. Buffers are swapped, never copied or
/// reallocated, and only the latest colors are kept: the engine never works on a stale frame.
#[derive(Debug, Clone, Default)]
pub struct Mailbox(Arc<(Mutex<Inbox>, Condvar)>);

impl Mailbox {
    pub fn new() -> Mailbox {
        Mailbox::default()
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inbox> {
        self.0 .0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Publish new colors. `colors` gets an older buffer back, to be refilled next time.
    pub fn post(&self, colors: &mut Vec<Rgbf>) {
        let mut g = self.lock();
        std::mem::swap(&mut g.colors, colors);
        g.fresh = true;
        drop(g);
        self.0 .1.notify_one();
    }

    /// Report a capture failure (the first one is kept).
    pub fn fail(&self, msg: impl Into<String>) {
        let mut g = self.lock();
        if g.error.is_none() {
            g.error = Some(msg.into());
        }
        drop(g);
        self.0 .1.notify_one();
    }

    /// Wait up to `timeout` for new colors and swap them into `out`. `Ok(false)`: nothing new.
    pub fn take(&self, out: &mut Vec<Rgbf>, timeout: Duration) -> Result<bool, String> {
        let g = self.lock();
        let (mut g, _) = self
            .0
             .1
            .wait_timeout_while(g, timeout, |s| !s.fresh && s.error.is_none())
            .unwrap_or_else(|e| e.into_inner());
        if let Some(e) = g.error.take() {
            return Err(e);
        }
        if !g.fresh {
            return Ok(false);
        }
        g.fresh = false;
        std::mem::swap(&mut g.colors, out);
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::zones::zone_rects;

    /// `w`x`h` BGRx image whose pixel color is `f(x, y)` (as RGB), with `pad` junk bytes per row.
    fn image(w: usize, h: usize, pad: usize, f: impl Fn(usize, usize) -> [u8; 3]) -> Vec<u8> {
        let stride = w * 4 + pad;
        let mut v = vec![0xEE; stride * h];
        for y in 0..h {
            for x in 0..w {
                let [r, g, b] = f(x, y);
                v[y * stride + x * 4..y * stride + x * 4 + 4].copy_from_slice(&[b, g, r, 0]);
            }
        }
        v
    }

    fn close(a: Rgbf, b: [f32; 3], tol: f32) -> bool {
        (0..3).all(|i| (a[i] - b[i]).abs() <= tol)
    }

    #[test]
    fn flat_colors_come_back_unchanged() {
        for c in [
            [0u8, 0, 0],
            [1, 2, 3],
            [10, 128, 200],
            [255, 255, 255],
            [255, 0, 80],
        ] {
            let img = image(320, 180, 0, |_, _| c);
            let mut s = Sampler::new(zone_rects([3, 5, 3, 4], 0.15));
            let mut out = Vec::new();
            assert!(s.sample(&FrameView::packed(&img, 320, 180, 4, [2, 1, 0]), &mut out));
            assert_eq!(out.len(), 15);
            let want = c.map(f32::from);
            assert!(
                out.iter().all(|o| close(*o, want, 0.5)),
                "{c:?} -> {:?}",
                out[0]
            );
        }
    }

    #[test]
    fn each_zone_sees_its_own_edge() {
        // left third red, right third blue, middle green: the side zones must not mix
        let (w, h) = (3840, 2160);
        let img = image(w, h, 0, |x, _| match x * 3 / w {
            0 => [255, 0, 0],
            1 => [0, 255, 0],
            _ => [0, 0, 255],
        });
        let mut s = Sampler::new(zone_rects([2, 3, 2, 3], 0.15));
        let mut out = Vec::new();
        assert!(s.sample(&FrameView::packed(&img, w, h, 4, [2, 1, 0]), &mut out));
        assert!(close(out[0], [255.0, 0.0, 0.0], 0.5)); // left
        assert!(close(out[3], [0.0, 255.0, 0.0], 0.5)); // top middle
        assert!(close(out[5], [0.0, 0.0, 255.0], 0.5)); // right
    }

    #[test]
    fn mixing_happens_in_linear_light() {
        // fine red / green stripes: the eye (and a diffuser) sees yellow, not dark olive
        let img = image(400, 200, 0, |x, _| {
            if x % 2 == 0 {
                [255, 0, 0]
            } else {
                [0, 255, 0]
            }
        });
        let mut s = Sampler::new(vec![[0.0, 0.0, 1.0, 1.0]]);
        let mut out = Vec::new();
        assert!(s.sample(&FrameView::packed(&img, 400, 200, 4, [2, 1, 0]), &mut out));
        let [r, g, b] = out[0];
        assert!(r > 170.0 && g > 170.0 && b < 1.0, "{:?}", out[0]); // sRGB average would be 128
    }

    #[test]
    fn padded_rows_and_other_layouts_read_the_same() {
        let f = |x: usize, y: usize| {
            [
                (x * 7 % 256) as u8,
                (y * 3 % 256) as u8,
                ((x + y) % 256) as u8,
            ]
        };
        let (w, h) = (300, 170);
        let plain = image(w, h, 0, f);
        let padded = image(w, h, 64, f);
        let rects = zone_rects([4, 6, 4, 6], 0.2);
        let (mut a, mut b, mut c) = (Vec::new(), Vec::new(), Vec::new());
        assert!(Sampler::new(rects.clone())
            .sample(&FrameView::packed(&plain, w, h, 4, [2, 1, 0]), &mut a));
        let view = FrameView {
            data: &padded,
            width: w,
            height: h,
            stride: w * 4 + 64,
            bpp: 4,
            rgb: [2, 1, 0],
        };
        assert!(Sampler::new(rects.clone()).sample(&view, &mut b));
        // the same picture as packed RGB, 3 bytes per pixel
        let rgb: Vec<u8> = plain
            .chunks_exact(4)
            .flat_map(|p| [p[2], p[1], p[0]])
            .collect();
        assert!(Sampler::new(rects).sample(&FrameView::packed(&rgb, w, h, 3, [0, 1, 2]), &mut c));
        assert_eq!(a, b);
        assert_eq!(a, c);
    }

    #[test]
    fn bad_frames_are_refused_without_panicking() {
        let img = image(64, 36, 0, |_, _| [9, 9, 9]);
        let mut s = Sampler::new(zone_rects([1, 1, 1, 1], 0.1));
        let mut out = vec![[1.0; 3]];
        for v in [
            FrameView::packed(&img[..100], 64, 36, 4, [2, 1, 0]),
            FrameView::packed(&img, 0, 36, 4, [2, 1, 0]),
            FrameView::packed(&img, 64, 36, 4, [2, 1, 4]),
            FrameView {
                stride: 10,
                ..FrameView::packed(&img, 64, 36, 4, [2, 1, 0])
            },
        ] {
            assert!(!s.sample(&v, &mut out));
        }
        assert_eq!(out, vec![[1.0; 3]]);
        // a size change after a good frame recomputes the positions
        assert!(s.sample(&FrameView::packed(&img, 64, 36, 4, [2, 1, 0]), &mut out));
        assert!(s.sample(
            &FrameView::packed(&img[..32 * 18 * 4], 32, 18, 4, [2, 1, 0]),
            &mut out
        ));
        assert_eq!(out.len(), 4);
    }

    #[test]
    fn reads_a_small_part_of_a_4k_frame() {
        let mut s = Sampler::new(zone_rects([35, 64, 35, 64], 0.15));
        let img = vec![0u8; 3840 * 2160 * 4];
        let mut out = Vec::new();
        assert!(s.sample(&FrameView::packed(&img, 3840, 2160, 4, [2, 1, 0]), &mut out));
        let g = s.geometry.as_ref().unwrap();
        let reads: usize = g.spans.iter().map(|z| (z[1] - z[0]) * (z[3] - z[2])).sum();
        assert!(reads <= BUDGET && reads > BUDGET / 2, "{reads} pixels read");
    }

    /// How many frames a pacer keeps from `n` frames arriving every `period_us` (with jitter).
    fn kept(fps: f32, period_us: u64, jitter_us: u64, n: u64) -> usize {
        let t0 = Instant::now();
        let mut p = Pacer::new(fps);
        (0..n)
            .filter(|i| {
                // deterministic jitter: early, late, on time...
                let j = [0i64, -(jitter_us as i64), jitter_us as i64][(*i % 3) as usize];
                let t = (*i * period_us) as i64 + j;
                p.due(t0 + Duration::from_micros(t.max(0) as u64))
            })
            .count()
    }

    #[test]
    fn pacer_keeps_jittery_frames_and_thins_fast_screens() {
        // 60 Hz with +-2 ms jitter, wanted 60: nothing is lost (a min-gap rule loses ~half)
        assert_eq!(kept(60.0, 16_667, 2_000, 600), 600);
        // 240 Hz screen, wanted 60: about a quarter is kept
        let k = kept(60.0, 4_167, 300, 2400);
        assert!((590..=610).contains(&k), "{k}");
        // 144 Hz screen, wanted 60
        let k = kept(60.0, 6_944, 500, 1440);
        assert!((590..=610).contains(&k), "{k}");
        // 60 Hz, wanted 30 (network lights)
        let k = kept(30.0, 16_667, 1_500, 600);
        assert!((295..=305).contains(&k), "{k}");
    }

    #[test]
    fn mailbox_keeps_the_latest_colors_and_reports_errors() {
        let m = Mailbox::new();
        let mut out = Vec::new();
        assert_eq!(m.take(&mut out, Duration::from_millis(1)), Ok(false));
        let (mut a, mut b) = (vec![[1.0; 3]], vec![[2.0; 3]]);
        m.post(&mut a);
        m.post(&mut b);
        assert_eq!(m.take(&mut out, Duration::from_millis(1)), Ok(true));
        assert_eq!(out, vec![[2.0; 3]]);
        let m2 = m.clone();
        let t = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(20));
            m2.fail("gone");
        });
        assert_eq!(m.take(&mut out, Duration::from_secs(2)), Err("gone".into()));
        t.join().unwrap();
    }

    #[test]
    fn vivid_sampling_preserves_border_accent_over_grey() {
        // 25% vivid blue, 75% dark grey: vivid sampling keeps strong blue vs flat average
        let img = image(200, 100, 0, |x, _| {
            if x < 50 {
                [0, 120, 255]
            } else {
                [35, 35, 35]
            }
        });
        let view = FrameView::packed(&img, 200, 100, 4, [2, 1, 0]);
        let mut flat = Sampler::with_options(vec![[0.0, 0.0, 1.0, 1.0]], false, false);
        let mut vivid = Sampler::with_options(vec![[0.0, 0.0, 1.0, 1.0]], true, false);
        let (mut a, mut b) = (Vec::new(), Vec::new());
        assert!(flat.sample(&view, &mut a));
        assert!(vivid.sample(&view, &mut b));
        assert!(b[0][2] > a[0][2] + 35.0, "vivid={:?} flat={:?}", b[0], a[0]);
    }

    #[test]
    fn auto_crop_skips_letterbox_bars() {
        // 15% black bars top and bottom, bright red movie content inside
        let (w, h) = (320, 200);
        let img = image(w, h, 0, |_, y| {
            if y < 30 || y >= 170 {
                [0, 0, 0]
            } else {
                [240, 40, 20]
            }
        });
        let view = FrameView::packed(&img, w, h, 4, [2, 1, 0]);
        let mut s = Sampler::with_options(zone_rects([2, 3, 2, 3], 0.10), true, true);
        let mut out = Vec::new();
        // Run 35 frames so 3 hysteresis checks confirm the letterbox crop
        for _ in 0..35 {
            assert!(s.sample(&view, &mut out));
        }
        // Top zone (index 2) must now see red movie content instead of black bar
        assert!(out[2][0] > 180.0, "top zone should read red past black bar: {:?}", out[2]);
    }
}
