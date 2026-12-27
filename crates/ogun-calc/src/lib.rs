//! Calculators for math, programmer bases, units, dates/times, design, Unix permissions, and IP subnets.
//!
//! # Examples
//!
//! ```
//! use ogun_calc::{check_wcag_contrast, eval_expression};
//!
//! let val = eval_expression("2 * (3 + 4)")?;
//! assert!((val - 14.0).abs() < 1e-9);
//! let contrast = check_wcag_contrast("#000000", "#FFFFFF")?;
//! assert!(contrast.ratio > 20.0);
//! # Ok::<(), ogun_common::OgunError>(())
//! ```

/// Binary file magic-byte, Shannon entropy, and printable string inspection.
pub mod binary;
/// Unix file permission (`chmod`) parser and formatter.
pub mod chmod;
/// Date difference, timestamp inspection, and world clock utilities.
pub mod datetime;
/// WCAG contrast, aspect ratio, percentage change, and bill-splitting helpers.
pub mod design;
/// Scientific expression evaluator and programmer base/bitwise utilities.
pub mod math;
/// IPv4/IPv6 CIDR subnet calculator and User-Agent parser.
pub mod network;
/// Physical and digital unit conversion utilities.
pub mod units;

pub use binary::{BinaryInspectReport, MagicSignature, inspect_binary};

pub use chmod::{ChmodResult, parse_chmod_octal, parse_chmod_symbolic};
pub use datetime::{
    DateDiffResult, TimestampInfo, WorldClockEntry, add_days_to_date, date_diff, inspect_timestamp,
    world_clock,
};
pub use design::{
    AspectRatioResult, ContrastResult, SplitBillInput, SplitBillResult, check_wcag_contrast,
    compute_aspect_ratio, compute_percentage_change, compute_split_bill,
};
pub use math::{ProgrammerBases, eval_expression, programmer_bitwise, programmer_convert};
pub use network::{SubnetInfo, UserAgentInfo, calculate_subnet, parse_user_agent};
pub use units::{UnitConversionResult, convert_unit, list_unit_categories};
