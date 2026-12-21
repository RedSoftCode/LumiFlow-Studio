//! Color maths: tone adjustment and temporal smoothing.

pub type Rgbf = [f32; 3];

/// Apply perceptual luminance-preserving saturation, image gain, and master brightness (1-100)
/// to a 0-255 color without twisting hues (orange stays orange, purple stays purple).
pub fn adjust(rgb: Rgbf, saturation: f32, gain: f32, brightness: f32) -> Rgbf {
    let r0 = (rgb[0] / 255.0).clamp(0.0, 1.0);
    let g0 = (rgb[1] / 255.0).clamp(0.0, 1.0);
    let b0 = (rgb[2] / 255.0).clamp(0.0, 1.0);
    // Rec.709 luminance preserves perceived brightness and keeps pure hues faithful
    let luma = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
    let mut r = (luma + (r0 - luma) * saturation).max(0.0);
    let mut g = (luma + (g0 - luma) * saturation).max(0.0);
    let mut b = (luma + (b0 - luma) * saturation).max(0.0);
    // Preserve hue ratio if saturation boost pushes a channel above 1.0
    let peak = r.max(g).max(b);
    if peak > 1.0 {
        let s = 1.0 / peak;
        r *= s;
        g *= s;
        b *= s;
    }
    let scale = gain.max(0.0);
    let r = (r * scale).min(1.0);
    let g = (g * scale).min(1.0);
    let b = (b * scale).min(1.0);
    let k = 255.0 * brightness / 100.0;
    [r * k, g * k, b * k]
}

/// Final "look" of the light, applied to each zone color before saturation/brightness.
/// Defaults are neutral (the color is returned unchanged).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Look {
    /// 0-255 input level below which a zone is switched off (scaled uniformly across R/G/B so
    /// dark colors keep their true hue while black/letterbox bars stay off).
    pub black: f32,
    /// 1 = linear; ~2.1-2.2 matches linear WS2812B LEDs to an sRGB monitor.
    pub gamma: f32,
    /// -1 (cooler, less red) .. +1 (warmer, less blue)
    pub warmth: f32,
    /// Per-channel RGB white balance multipliers (0.2..=1.0), e.g. [1.0, 0.84, 0.74] for WS2812B.
    pub wb: [f32; 3],
    /// Compensate washed-out 8-bit DXGI capture when Windows HDR is enabled.
    pub hdr_boost: bool,
}

impl Default for Look {
    fn default() -> Self {
        Look {
            black: 0.0,
            gamma: 1.0,
            warmth: 0.0,
            wb: [1.0, 1.0, 1.0],
            hdr_boost: false,
        }
    }
}

impl Look {
    pub fn is_neutral(&self) -> bool {
        *self == Look::default()
    }

    pub fn apply(&self, c: Rgbf) -> Rgbf {
        if self.is_neutral() {
            return c;
        }
        let mut out = c;

        // 1. Hue-preserving black floor: scale all channels equally based on peak brightness
        if self.black > 0.0 {
            let maxc = out[0].max(out[1]).max(out[2]);
            if maxc <= self.black {
                return [0.0, 0.0, 0.0];
            }
            let target_peak = ((maxc - self.black) / (255.0 - self.black)) * 255.0;
            let ratio = target_peak / maxc;
            for v in &mut out {
                *v *= ratio;
            }
        }

        // 2. Windows HDR SDR-capture compensation (restores washed-out contrast & chroma)
        if self.hdr_boost {
            let mut lin = [0.0f32; 3];
            for i in 0..3 {
                let n = ((out[i] / 255.0) - 0.025).max(0.0) / 0.975;
                lin[i] = n.clamp(0.0, 1.0).powf(1.25);
            }
            let luma = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
            for i in 0..3 {
                lin[i] = (luma + (lin[i] - luma) * 1.28).clamp(0.0, 1.0);
                out[i] = lin[i] * 255.0;
            }
        }

        // 3. LED gamma + warmth + per-channel white balance calibration
        let gains = [
            (1.0 - 0.25 * (-self.warmth).max(0.0)) * self.wb[0],
            (1.0 - 0.10 * self.warmth.abs()) * self.wb[1],
            (1.0 - 0.35 * self.warmth.max(0.0)) * self.wb[2],
        ];
        for i in 0..3 {
            let mut v = out[i];
            if (self.gamma - 1.0).abs() > f32::EPSILON {
                v = 255.0 * (v / 255.0).clamp(0.0, 1.0).powf(self.gamma);
            }
            out[i] = v * gains[i];
        }
        out
    }
}

pub fn luminance(c: Rgbf) -> f32 {
    0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
}

/// Adaptive smoothing. Small changes are smoothed with `release`; big changes (scene cuts,
/// flashes) follow almost instantly. When a zone gets brighter the strip follows at least at
/// `attack` speed; when it gets darker it falls at the gentler `release` speed (no flicker).
/// Both are in 0.05..=1 (1 = no smoothing).
pub fn smooth_step(cur: &[Rgbf], targets: &[Rgbf], release: f32, attack: f32) -> Vec<Rgbf> {
    cur.iter()
        .zip(targets)
        .map(|(c, t)| {
            let diff = (0..3).map(|i| (t[i] - c[i]).abs()).fold(0.0, f32::max);
            let mut k = (release + (diff / 128.0) * (1.0 - release)).min(1.0);
            if luminance(*t) > luminance(*c) + 2.0 {
                k = k.max(attack);
            }
            [
                c[0] + k * (t[0] - c[0]),
                c[1] + k * (t[1] - c[1]),
                c[2] + k * (t[2] - c[2]),
            ]
        })
        .collect()
}

/// [`smooth_step`] in place and independent of the frame rate: `steps` is the time elapsed since
/// the previous step, in 1/30 s units (the rate the presets were tuned at). A strip fed at 60
/// frames/s therefore moves as fast as one fed at 30, only more fluidly. Returns true once every
/// LED has reached its target (then nothing needs to be computed until the screen changes).
pub fn smooth_toward(
    cur: &mut [Rgbf],
    targets: &[Rgbf],
    release: f32,
    attack: f32,
    steps: f32,
) -> bool {
    let mut settled = true;
    for (c, t) in cur.iter_mut().zip(targets) {
        let diff = (0..3).map(|i| (t[i] - c[i]).abs()).fold(0.0, f32::max);
        if diff < 0.5 {
            *c = *t;
            continue;
        }
        let mut k = (release + (diff / 128.0) * (1.0 - release)).min(1.0);
        if luminance(*t) > luminance(*c) + 2.0 {
            k = k.max(attack);
        }
        if k < 1.0 {
            k = 1.0 - (1.0 - k).powf(steps.max(0.0));
        }
        for i in 0..3 {
            c[i] += k * (t[i] - c[i]);
        }
        if (0..3).all(|i| (t[i] - c[i]).abs() < 0.5) {
            *c = *t;
        } else {
            settled = false;
        }
    }
    settled
}

pub fn to_u8(c: Rgbf) -> [u8; 3] {
    let f = |v: f32| v.clamp(0.0, 255.0).round() as u8;
    [f(c[0]), f(c[1]), f(c[2])]
}

pub fn to_hex(c: [u8; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attack_is_faster_than_release() {
        let up = smooth_step(&[[0.0; 3]], &[[60.0; 3]], 0.3, 0.9)[0][0];
        let down = 60.0 - smooth_step(&[[60.0; 3]], &[[0.0; 3]], 0.3, 0.9)[0][0];
        assert!(up > down, "rise {up} should beat fall {down}");
    }

    #[test]
    fn no_smoothing_reaches_target() {
        let out = smooth_step(&[[0.0; 3]], &[[100.0, 50.0, 0.0]], 1.0, 1.0);
        assert_eq!(out[0], [100.0, 50.0, 0.0]);
    }

    #[test]
    fn matches_the_python_reference_values() {
        // Same numbers as the Python tests: rise 0 -> 60 with (0.5, 0.85) gives 51, fall gives 15.9
        let up = smooth_step(&[[0.0; 3]], &[[60.0; 3]], 0.5, 0.85)[0][0];
        let down = smooth_step(&[[60.0; 3]], &[[0.0; 3]], 0.5, 0.85)[0][0];
        assert!((up - 51.0).abs() < 0.01, "{up}");
        assert!((down - 15.9375).abs() < 0.01, "{down}");
    }

    #[test]
    fn smoothing_does_not_depend_on_the_frame_rate() {
        // one step at 30 fps == two half steps at 60 fps (same release, no adaptive boost here)
        let (t, rel) = ([[64.0; 3]], 0.4);
        let mut a = [[60.0; 3]];
        smooth_toward(&mut a, &t, rel, rel, 1.0);
        let mut b = [[60.0; 3]];
        smooth_toward(&mut b, &t, rel, rel, 0.5);
        smooth_toward(&mut b, &t, rel, rel, 0.5);
        assert!(
            (a[0][0] - b[0][0]).abs() < 0.05,
            "{} vs {}",
            a[0][0],
            b[0][0]
        );
        // and one step at 30 fps matches the classic smooth_step
        assert!((a[0][0] - smooth_step(&[[60.0; 3]], &t, rel, rel)[0][0]).abs() < 1e-4);
    }

    #[test]
    fn smoothing_settles_exactly() {
        let mut c = [[0.0; 3]];
        let t = [[200.0, 10.0, 90.0]];
        let mut n = 0;
        while !smooth_toward(&mut c, &t, 0.3, 0.3, 1.0) {
            n += 1;
            assert!(n < 100);
        }
        assert_eq!(c, t);
    }

    #[test]
    fn brightness_halves_white() {
        let c = adjust([255.0; 3], 1.0, 1.0, 50.0);
        assert!((c[0] - 127.5).abs() < 0.01);
    }

    #[test]
    fn saturation_boosts_but_never_exceeds() {
        let c = adjust([200.0, 100.0, 100.0], 5.0, 1.0, 100.0);
        assert!(c[0] >= 199.0 && c[1] < 100.0 && c[1] == c[2]);
    }

    #[test]
    fn neutral_look_changes_nothing() {
        let c = [12.0, 130.0, 255.0];
        assert_eq!(Look::default().apply(c), c);
    }

    #[test]
    fn black_level_kills_dark_and_keeps_white() {
        let l = Look {
            black: 20.0,
            ..Look::default()
        };
        assert_eq!(l.apply([10.0, 20.0, 0.0]), [0.0, 0.0, 0.0]);
        assert!((l.apply([255.0; 3])[0] - 255.0).abs() < 0.01);
    }

    #[test]
    fn gamma_darkens_midtones() {
        let l = Look {
            gamma: 2.0,
            ..Look::default()
        };
        assert!((l.apply([127.5; 3])[0] - 63.75).abs() < 0.1);
    }

    #[test]
    fn warmth_moves_blue_and_red_in_opposite_directions() {
        let warm = Look {
            warmth: 1.0,
            ..Look::default()
        }
        .apply([200.0; 3]);
        let cool = Look {
            warmth: -1.0,
            ..Look::default()
        }
        .apply([200.0; 3]);
        assert!(warm[2] < warm[0] && cool[0] < cool[2]);
    }

    #[test]
    fn hex_and_clamp() {
        assert_eq!(to_hex(to_u8([300.0, -5.0, 127.6])), "#ff0080");
    }

    #[test]
    fn black_floor_preserves_hue_of_dark_colors() {
        let l = Look {
            black: 15.0,
            ..Look::default()
        };
        // Deep orange (180, 14, 0): old per-channel subtraction killed green to 0 (pure red)
        let out = l.apply([180.0, 14.0, 0.0]);
        assert!(out[1] > 10.0, "green channel should be preserved: {out:?}");
        assert!((out[1] / out[0] - 14.0 / 180.0).abs() < 1e-4);
    }

    #[test]
    fn white_balance_calibrates_channels() {
        let l = Look {
            wb: [1.0, 0.84, 0.74],
            ..Look::default()
        };
        let out = l.apply([255.0, 255.0, 255.0]);
        assert!((out[0] - 255.0).abs() < 0.1);
        assert!((out[1] - 255.0 * 0.84).abs() < 0.5);
        assert!((out[2] - 255.0 * 0.74).abs() < 0.5);
    }

    #[test]
    fn hdr_boost_restores_chroma_and_contrast() {
        let l = Look {
            hdr_boost: true,
            ..Look::default()
        };
        let out = l.apply([160.0, 110.0, 90.0]);
        assert!(out[0] - out[2] > 70.0, "chroma should be enhanced: {out:?}");
    }
}
