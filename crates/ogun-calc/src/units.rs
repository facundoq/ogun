use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};

/// Result of converting a scalar quantity between two units.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnitConversionResult {
    /// Unit measurement category.
    pub category: String,
    /// Start date or source unit.
    pub from: String,
    /// End date or target unit.
    pub to: String,
    /// Original numeric input value.
    pub input: f64,
    /// Converted numeric output value.
    pub output: f64,
}

/// Lists supported unit conversion categories and their unit abbreviations.
#[must_use]
pub fn list_unit_categories() -> Vec<(&'static str, &'static [&'static str])> {
    vec![
        (
            "length",
            &["m", "km", "cm", "mm", "mi", "yd", "ft", "in", "nmi"],
        ),
        ("weight", &["kg", "g", "mg", "lb", "oz", "t"]),
        ("temperature", &["c", "f", "k"]),
        (
            "volume",
            &["l", "ml", "gal", "qt", "pt", "cup", "floz", "m3"],
        ),
        ("speed", &["m/s", "km/h", "mph", "kn"]),
        ("area", &["m2", "km2", "cm2", "ft2", "yd2", "acre", "ha"]),
        (
            "data",
            &[
                "b", "kb", "mb", "gb", "tb", "kib", "mib", "gib", "tib", "bit",
            ],
        ),
        ("time", &["ms", "s", "min", "h", "d", "wk", "yr"]),
    ]
}

fn linear_factor(category: &str, unit: &str) -> Option<f64> {
    let u = unit.trim().to_ascii_lowercase();
    match category {
        "length" => match u.as_str() {
            "m" => Some(1.0),
            "km" => Some(1000.0),
            "cm" => Some(0.01),
            "mm" => Some(0.001),
            "mi" => Some(1609.344),
            "yd" => Some(0.9144),
            "ft" => Some(0.3048),
            "in" => Some(0.0254),
            "nmi" => Some(1852.0),
            _ => None,
        },
        "weight" => match u.as_str() {
            "kg" => Some(1.0),
            "g" => Some(0.001),
            "mg" => Some(1e-6),
            "t" => Some(1000.0),
            "lb" => Some(0.45359237),
            "oz" => Some(0.028349523125),
            _ => None,
        },
        "volume" => match u.as_str() {
            "l" => Some(1.0),
            "ml" => Some(0.001),
            "m3" => Some(1000.0),
            "gal" => Some(3.785411784),
            "qt" => Some(0.946352946),
            "pt" => Some(0.473176473),
            "cup" => Some(0.2365882365),
            "floz" => Some(0.0295735295625),
            _ => None,
        },
        "speed" => match u.as_str() {
            "m/s" => Some(1.0),
            "km/h" => Some(1.0 / 3.6),
            "mph" => Some(0.44704),
            "kn" => Some(0.514444),
            _ => None,
        },
        "area" => match u.as_str() {
            "m2" => Some(1.0),
            "km2" => Some(1_000_000.0),
            "cm2" => Some(0.0001),
            "ft2" => Some(0.09290304),
            "yd2" => Some(0.83612736),
            "acre" => Some(4046.8564224),
            "ha" => Some(10_000.0),
            _ => None,
        },
        "data" => match u.as_str() {
            "bit" => Some(0.125),
            "b" => Some(1.0),
            "kb" => Some(1_000.0),
            "mb" => Some(1_000_000.0),
            "gb" => Some(1_000_000_000.0),
            "tb" => Some(1_000_000_000_000.0),
            "kib" => Some(1024.0),
            "mib" => Some(1_048_576.0),
            "gib" => Some(1_073_741_824.0),
            "tib" => Some(1_099_511_627_776.0),
            _ => None,
        },
        "time" => match u.as_str() {
            "ms" => Some(0.001),
            "s" => Some(1.0),
            "min" => Some(60.0),
            "h" => Some(3600.0),
            "d" => Some(86_400.0),
            "wk" => Some(604_800.0),
            "yr" => Some(31_557_600.0),
            _ => None,
        },
        _ => None,
    }
}

/// Converts `value` from unit `from` to unit `to` within `category`.
pub fn convert_unit(
    category: &str,
    value: f64,
    from: &str,
    to: &str,
) -> Result<UnitConversionResult> {
    let cat = category.trim().to_ascii_lowercase();
    let f = from.trim().to_ascii_lowercase();
    let t = to.trim().to_ascii_lowercase();

    let output = if cat == "temperature" {
        let celsius = match f.as_str() {
            "c" => value,
            "f" => (value - 32.0) * 5.0 / 9.0,
            "k" => value - 273.15,
            _ => {
                return Err(OgunError::InvalidInput(format!(
                    "Unknown temperature unit '{from}'"
                )));
            }
        };
        match t.as_str() {
            "c" => celsius,
            "f" => celsius.mul_add(9.0 / 5.0, 32.0),
            "k" => celsius + 273.15,
            _ => {
                return Err(OgunError::InvalidInput(format!(
                    "Unknown temperature unit '{to}'"
                )));
            }
        }
    } else {
        let from_factor = linear_factor(&cat, &f).ok_or_else(|| {
            OgunError::InvalidInput(format!("Unknown unit '{from}' in category '{cat}'"))
        })?;
        let to_factor = linear_factor(&cat, &t).ok_or_else(|| {
            OgunError::InvalidInput(format!("Unknown unit '{to}' in category '{cat}'"))
        })?;
        value * from_factor / to_factor
    };

    Ok(UnitConversionResult {
        category: cat,
        from: f,
        to: t,
        input: value,
        output,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_length_temperature_and_data_units() {
        assert!((convert_unit("length", 1.0, "km", "m").unwrap().output - 1000.0).abs() < 1e-9);
        assert!(
            (convert_unit("temperature", 100.0, "c", "f").unwrap().output - 212.0).abs() < 1e-9
        );
        assert!((convert_unit("data", 1.0, "gib", "mib").unwrap().output - 1024.0).abs() < 1e-9);
    }
}
