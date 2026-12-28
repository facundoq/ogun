use crate::RgbaFrame;
use serde::{Deserialize, Serialize};

/// Built-in retro and web-safe palette presets.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PalettePreset {
    /// 4-color classic Game Boy palette.
    Gameboy,
    /// 16-color PICO-8 fantasy console palette.
    Pico8,
    /// 16-color classic CGA palette.
    Cga,
    /// 216-color web-safe palette.
    Websafe,
}

const GAMEBOY: &[[u8; 3]] = &[[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]];

const PICO8: &[[u8; 3]] = &[
    [0, 0, 0],
    [29, 43, 83],
    [126, 37, 83],
    [0, 135, 81],
    [171, 82, 54],
    [95, 87, 79],
    [194, 195, 199],
    [255, 241, 232],
    [255, 0, 77],
    [255, 163, 0],
    [255, 236, 39],
    [0, 228, 54],
    [41, 173, 255],
    [131, 118, 156],
    [255, 119, 168],
    [255, 204, 170],
];

const CGA: &[[u8; 3]] = &[[0, 0, 0], [85, 255, 255], [255, 85, 255], [255, 255, 255]];

/// Returns RGB palette entries for the given preset.
#[must_use]
pub fn preset_palette(preset: PalettePreset) -> Vec<[u8; 3]> {
    match preset {
        PalettePreset::Gameboy => GAMEBOY.to_vec(),
        PalettePreset::Pico8 => PICO8.to_vec(),
        PalettePreset::Cga => CGA.to_vec(),
        PalettePreset::Websafe => {
            let steps = [0u8, 51, 102, 153, 204, 255];
            let mut pal = Vec::with_capacity(216);
            for &r in &steps {
                for &g in &steps {
                    for &b in &steps {
                        pal.push([r, g, b]);
                    }
                }
            }
            pal
        }
    }
}

fn nearest_color(rgb: [u8; 3], palette: &[[u8; 3]]) -> [u8; 3] {
    let mut best = palette[0];
    let mut best_dist = i32::MAX;
    for &c in palette {
        let dr = i32::from(rgb[0]) - i32::from(c[0]);
        let dg = i32::from(rgb[1]) - i32::from(c[1]);
        let db = i32::from(rgb[2]) - i32::from(c[2]);
        let d = dr * dr + dg * dg + db * db;
        if d < best_dist {
            best_dist = d;
            best = c;
        }
    }
    best
}

/// Extract K dominant colors via deterministic k-means clustering over sampled opaque pixels.
#[must_use]
pub fn extract_dominant_palette(frame: &RgbaFrame, k: usize) -> Vec<[u8; 3]> {
    let k = k.clamp(2, 64);
    let mut samples: Vec<[u8; 3]> = Vec::new();
    let step = ((u64::from(frame.width) * u64::from(frame.height)) / 4096).max(1) as usize;
    for (idx, px) in frame.rgba.as_chunks::<4>().0.iter().enumerate() {
        if idx % step == 0 && px[3] > 32 {
            samples.push([px[0], px[1], px[2]]);
        }
    }
    if samples.is_empty() {
        return vec![[0, 0, 0]];
    }

    let mut centroids: Vec<[f32; 3]> = (0..k)
        .map(|i| {
            let s = samples[(i * samples.len()) / k];
            [f32::from(s[0]), f32::from(s[1]), f32::from(s[2])]
        })
        .collect();

    for _ in 0..8 {
        let mut sums = vec![[0.0f32; 3]; k];
        let mut counts = vec![0u32; k];
        for s in &samples {
            let mut best_i = 0;
            let mut best_d = f32::MAX;
            for (i, c) in centroids.iter().enumerate() {
                let dr = f32::from(s[0]) - c[0];
                let dg = f32::from(s[1]) - c[1];
                let db = f32::from(s[2]) - c[2];
                let d = db.mul_add(db, dr.mul_add(dr, dg * dg));
                if d < best_d {
                    best_d = d;
                    best_i = i;
                }
            }
            sums[best_i][0] += f32::from(s[0]);
            sums[best_i][1] += f32::from(s[1]);
            sums[best_i][2] += f32::from(s[2]);
            counts[best_i] += 1;
        }
        for i in 0..k {
            if counts[i] > 0 {
                centroids[i] = [
                    sums[i][0] / counts[i] as f32,
                    sums[i][1] / counts[i] as f32,
                    sums[i][2] / counts[i] as f32,
                ];
            }
        }
    }

    let mut out: Vec<[u8; 3]> = centroids
        .into_iter()
        .map(|c| [c[0].round() as u8, c[1].round() as u8, c[2].round() as u8])
        .collect();
    out.dedup();
    out
}

/// Quantize frame colors to `palette` with optional Floyd-Steinberg error diffusion dithering.
#[must_use]
pub fn quantize_to_palette(frame: &RgbaFrame, palette: &[[u8; 3]], dither: bool) -> RgbaFrame {
    if palette.is_empty() {
        return frame.clone();
    }
    let w = frame.width as usize;
    let h = frame.height as usize;
    let mut buf: Vec<[f32; 3]> = frame
        .rgba
        .as_chunks::<4>()
        .0
        .iter()
        .map(|p| [f32::from(p[0]), f32::from(p[1]), f32::from(p[2])])
        .collect();
    let mut out = frame.clone();

    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            let alpha = frame.rgba[i * 4 + 3];
            if alpha < 128 {
                continue;
            }
            let old = [
                buf[i][0].round().clamp(0.0, 255.0) as u8,
                buf[i][1].round().clamp(0.0, 255.0) as u8,
                buf[i][2].round().clamp(0.0, 255.0) as u8,
            ];
            let new = nearest_color(old, palette);
            out.set_pixel(x as u32, y as u32, [new[0], new[1], new[2], alpha]);

            if dither {
                let err = [
                    buf[i][0] - f32::from(new[0]),
                    buf[i][1] - f32::from(new[1]),
                    buf[i][2] - f32::from(new[2]),
                ];
                let distribute = |buf: &mut [[f32; 3]], nx: isize, ny: isize, factor: f32| {
                    if nx >= 0 && (nx as usize) < w && ny >= 0 && (ny as usize) < h {
                        let ni = (ny as usize) * w + (nx as usize);
                        for c in 0..3 {
                            buf[ni][c] = err[c].mul_add(factor, buf[ni][c]);
                        }
                    }
                };
                distribute(&mut buf, x as isize + 1, y as isize, 7.0 / 16.0);
                distribute(&mut buf, x as isize - 1, y as isize + 1, 3.0 / 16.0);
                distribute(&mut buf, x as isize, y as isize + 1, 5.0 / 16.0);
                distribute(&mut buf, x as isize + 1, y as isize + 1, 1.0 / 16.0);
            }
        }
    }
    out
}

/// Replace pixels within Euclidean `tolerance` of `from_rgb` with `to_rgb`.
pub fn replace_color(
    frame: &RgbaFrame,
    from_rgb: [u8; 3],
    to_rgb: [u8; 3],
    tolerance: u8,
) -> RgbaFrame {
    let mut out = frame.clone();
    let tol_sq = i32::from(tolerance) * i32::from(tolerance);
    for px in out.rgba.as_chunks_mut::<4>().0 {
        if px[3] < 16 {
            continue;
        }
        let dr = i32::from(px[0]) - i32::from(from_rgb[0]);
        let dg = i32::from(px[1]) - i32::from(from_rgb[1]);
        let db = i32::from(px[2]) - i32::from(from_rgb[2]);
        if dr * dr + dg * dg + db * db <= tol_sq {
            px[0] = to_rgb[0];
            px[1] = to_rgb[1];
            px[2] = to_rgb[2];
        }
    }
    out
}
