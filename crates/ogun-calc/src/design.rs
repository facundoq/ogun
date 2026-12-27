use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};

/// WCAG 2.1 luminance contrast ratio and AA/AAA pass flags.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContrastResult {
    /// Normalized foreground hex color.
    pub foreground: String,
    /// Normalized background hex color.
    pub background: String,
    /// Computed numeric ratio.
    pub ratio: f64,
    /// Passes WCAG AA for normal text (>= 4.5:1).
    pub aa_normal: bool,
    /// Passes WCAG AA for large text (>= 3.0:1).
    pub aa_large: bool,
    /// Passes WCAG AAA for normal text (>= 7.0:1).
    pub aaa_normal: bool,
    /// Passes WCAG AAA for large text (>= 4.5:1).
    pub aaa_large: bool,
}

fn parse_hex_rgb(hex: &str) -> Result<(u8, u8, u8)> {
    let cleaned = hex.trim().trim_start_matches('#');
    if !cleaned.is_ascii() {
        return Err(OgunError::InvalidInput(format!(
            "Invalid hex color '{hex}' (use #RGB or #RRGGBB)"
        )));
    }
    let expanded = if cleaned.len() == 3 {
        cleaned.chars().flat_map(|c| [c, c]).collect::<String>()
    } else if cleaned.len() == 6 {
        cleaned.to_string()
    } else {
        return Err(OgunError::InvalidInput(format!(
            "Invalid hex color '{hex}' (use #RGB or #RRGGBB)"
        )));
    };
    let r = u8::from_str_radix(&expanded[0..2], 16)
        .map_err(|_| OgunError::InvalidInput(format!("Invalid hex color '{hex}'")))?;
    let g = u8::from_str_radix(&expanded[2..4], 16)
        .map_err(|_| OgunError::InvalidInput(format!("Invalid hex color '{hex}'")))?;
    let b = u8::from_str_radix(&expanded[4..6], 16)
        .map_err(|_| OgunError::InvalidInput(format!("Invalid hex color '{hex}'")))?;
    Ok((r, g, b))
}

fn relative_luminance(r: u8, g: u8, b: u8) -> f64 {
    let lin = |c: u8| -> f64 {
        let s = f64::from(c) / 255.0;
        if s <= 0.03928 {
            s / 12.92
        } else {
            ((s + 0.055) / 1.055).powf(2.4)
        }
    };
    0.0722f64.mul_add(lin(b), 0.2126f64.mul_add(lin(r), 0.7152 * lin(g)))
}

/// Computes the WCAG contrast ratio between foreground and background hex colors.
pub fn check_wcag_contrast(fg: &str, bg: &str) -> Result<ContrastResult> {
    let (fr, fg_c, fb) = parse_hex_rgb(fg)?;
    let (br, bg_c, bb) = parse_hex_rgb(bg)?;
    let l1 = relative_luminance(fr, fg_c, fb);
    let l2 = relative_luminance(br, bg_c, bb);
    let (hi, lo) = if l1 > l2 { (l1, l2) } else { (l2, l1) };
    let ratio = ((hi + 0.05) / (lo + 0.05) * 100.0).round() / 100.0;

    Ok(ContrastResult {
        foreground: format!("#{fr:02X}{fg_c:02X}{fb:02X}"),
        background: format!("#{br:02X}{bg_c:02X}{bb:02X}"),
        ratio,
        aa_normal: ratio >= 4.5,
        aa_large: ratio >= 3.0,
        aaa_normal: ratio >= 7.0,
        aaa_large: ratio >= 4.5,
    })
}

/// Simplified aspect ratio, decimal ratio, and optional pixel density metrics.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AspectRatioResult {
    /// Width in pixels.
    pub width: u32,
    /// Height in pixels.
    pub height: u32,
    /// Simplified aspect-ratio width term.
    pub ratio_w: u32,
    /// Simplified aspect-ratio height term.
    pub ratio_h: u32,
    /// Width divided by height as a floating-point value.
    pub decimal: f64,
    /// Calculated pixels per inch when diagonal size is supplied.
    pub ppi: Option<f64>,
}

fn gcd(mut a: u32, mut b: u32) -> u32 {
    while b != 0 {
        let t = b;
        b = a % b;
        a = t;
    }
    a.max(1)
}

/// Simplifies pixel dimensions to an aspect ratio and optionally computes PPI from diagonal inches.
pub fn compute_aspect_ratio(
    width: u32,
    height: u32,
    diagonal_inches: Option<f64>,
) -> Result<AspectRatioResult> {
    if width == 0 || height == 0 {
        return Err(OgunError::InvalidInput(
            "Width and height must be greater than zero".to_string(),
        ));
    }
    let g = gcd(width, height);
    let ppi = diagonal_inches
        .filter(|d| *d > 0.0 && d.is_finite())
        .map(|diag| {
            let px_diag = f64::from(width).hypot(f64::from(height));
            ((px_diag / diag) * 100.0).round() / 100.0
        });
    Ok(AspectRatioResult {
        width,
        height,
        ratio_w: width / g,
        ratio_h: height / g,
        decimal: ((f64::from(width) / f64::from(height)) * 1000.0).round() / 1000.0,
        ppi,
    })
}

/// Input parameters for splitting a restaurant or group bill.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitBillInput {
    /// Pre-tax, pre-discount bill subtotal.
    pub subtotal: f64,
    /// Tax rate percentage applied after discount.
    pub tax_percent: f64,
    /// Tip percentage applied to discounted subtotal.
    pub tip_percent: f64,
    /// Discount percentage subtracted from subtotal.
    pub discount_percent: f64,
    /// Number of people splitting the bill.
    pub people: u32,
}

/// Calculated discount, tax, tip, grand total, and per-person share.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitBillResult {
    /// Subtotal after applying discount.
    pub discounted_subtotal: f64,
    /// Computed tax amount.
    pub tax_amount: f64,
    /// Computed tip amount.
    pub tip_amount: f64,
    /// Final total including discount, tax, and tip.
    pub grand_total: f64,
    /// Equal share per person.
    pub per_person: f64,
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// Calculates itemized totals and per-person cost for a shared bill.
pub fn compute_split_bill(input: &SplitBillInput) -> Result<SplitBillResult> {
    if input.people == 0 {
        return Err(OgunError::InvalidInput(
            "Number of people must be at least 1".to_string(),
        ));
    }
    let discounted = input.subtotal * (1.0 - input.discount_percent / 100.0);
    let tax = discounted * (input.tax_percent / 100.0);
    let tip = discounted * (input.tip_percent / 100.0);
    let total = discounted + tax + tip;
    Ok(SplitBillResult {
        discounted_subtotal: round2(discounted),
        tax_amount: round2(tax),
        tip_amount: round2(tip),
        grand_total: round2(total),
        per_person: round2(total / f64::from(input.people)),
    })
}

/// Computes relative percentage change from `from` to `to`.
pub fn compute_percentage_change(from: f64, to: f64) -> Result<f64> {
    if from == 0.0 {
        return Err(OgunError::InvalidInput(
            "Starting value cannot be zero for percentage change".to_string(),
        ));
    }
    Ok(round2(((to - from) / from) * 100.0))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_wcag_aspect_ratio_and_split_bill() {
        let c = check_wcag_contrast("#0F172A", "#FFFFFF").unwrap();
        assert!(c.ratio > 17.0 && c.aaa_normal);

        let ar = compute_aspect_ratio(1920, 1080, Some(24.0)).unwrap();
        assert_eq!((ar.ratio_w, ar.ratio_h), (16, 9));
        assert!(ar.ppi.unwrap() > 90.0);

        let bill = compute_split_bill(&SplitBillInput {
            subtotal: 100.0,
            tax_percent: 10.0,
            tip_percent: 15.0,
            discount_percent: 0.0,
            people: 4,
        })
        .unwrap();
        assert_eq!(bill.grand_total, 125.0);
        assert_eq!(bill.per_person, 31.25);
    }

    #[test]
    fn rejects_non_ascii_hex_color_without_panicking() {
        assert!(check_wcag_contrast("#€€", "#FFFFFF").is_err());
    }
}
