use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Utc};
use chrono_tz::Tz;
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

/// Calendar difference breakdown between two ISO dates.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DateDiffResult {
    /// Start date or source unit.
    pub from: String,
    /// End date or target unit.
    pub to: String,
    /// Signed total difference in days.
    pub total_days: i64,
    /// Whole weeks component of the difference.
    pub weeks: i64,
    /// Remainder days after subtracting whole weeks.
    pub remaining_days: i64,
    /// Total difference expressed in hours.
    pub hours: i64,
    /// ISO week number of the start date.
    pub from_iso_week: u32,
    /// ISO week number of the end date.
    pub to_iso_week: u32,
}

/// Expanded UTC/RFC2822/ISO-week view of a parsed timestamp.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimestampInfo {
    /// Unix epoch time in whole seconds.
    pub unix_seconds: i64,
    /// Unix epoch time in milliseconds.
    pub unix_millis: i64,
    /// ISO-8601 UTC timestamp string.
    pub iso_utc: String,
    /// RFC 2822 formatted UTC timestamp.
    pub rfc2822: String,
    /// ISO-8601 week number.
    pub iso_week: u32,
    /// Full English weekday name in UTC.
    pub weekday: String,
}

/// Formatted local time and UTC offset for a single IANA timezone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldClockEntry {
    /// IANA timezone identifier.
    pub timezone: String,
    /// Human-readable formatted output.
    pub formatted: String,
    /// ISO-8601 local timestamp with offset.
    pub iso: String,
    /// UTC offset string (e.g. `-03:00`).
    pub offset: String,
}

/// Computes elapsed days, weeks, hours, and ISO week numbers between two `YYYY-MM-DD` dates.
pub fn date_diff(from_ymd: &str, to_ymd: &str) -> Result<DateDiffResult> {
    let a = NaiveDate::parse_from_str(from_ymd.trim(), "%Y-%m-%d").map_err(|e| {
        OgunError::InvalidInput(format!("Invalid start date (use YYYY-MM-DD): {e}"))
    })?;
    let b = NaiveDate::parse_from_str(to_ymd.trim(), "%Y-%m-%d")
        .map_err(|e| OgunError::InvalidInput(format!("Invalid end date (use YYYY-MM-DD): {e}")))?;

    let diff = b.signed_duration_since(a);
    let total_days = diff.num_days();
    Ok(DateDiffResult {
        from: a.to_string(),
        to: b.to_string(),
        total_days,
        weeks: total_days / 7,
        remaining_days: total_days % 7,
        hours: total_days * 24,
        from_iso_week: a.iso_week().week(),
        to_iso_week: b.iso_week().week(),
    })
}

/// Shifts a `YYYY-MM-DD` date forward or backward by `days`.
pub fn add_days_to_date(from_ymd: &str, days: i64) -> Result<String> {
    let d = NaiveDate::parse_from_str(from_ymd.trim(), "%Y-%m-%d")
        .map_err(|e| OgunError::InvalidInput(format!("Invalid date (use YYYY-MM-DD): {e}")))?;
    let delta = Duration::try_days(days)
        .ok_or_else(|| OgunError::InvalidInput("Day offset is out of range".to_string()))?;
    let next = d
        .checked_add_signed(delta)
        .ok_or_else(|| OgunError::InvalidInput("Resulting date is out of range".to_string()))?;
    Ok(next.format("%Y-%m-%d").to_string())
}

/// Parses a Unix timestamp (seconds/millis) or ISO-8601 string into structured time formats.
pub fn inspect_timestamp(input: &str) -> Result<TimestampInfo> {
    let s = input.trim();
    let dt: DateTime<Utc> = if s.is_empty() || s.eq_ignore_ascii_case("now") {
        Utc::now()
    } else if let Ok(num) = s.parse::<i64>() {
        // Heuristic: >= 1e11 treated as milliseconds
        if num.abs() >= 100_000_000_000 {
            Utc.timestamp_millis_opt(num)
                .single()
                .ok_or_else(|| OgunError::InvalidInput("Timestamp out of range".to_string()))?
        } else {
            Utc.timestamp_opt(num, 0)
                .single()
                .ok_or_else(|| OgunError::InvalidInput("Timestamp out of range".to_string()))?
        }
    } else if let Ok(parsed) = DateTime::parse_from_rfc3339(s) {
        parsed.with_timezone(&Utc)
    } else {
        return Err(OgunError::InvalidInput(format!(
            "Could not parse '{s}' as Unix timestamp or RFC3339 date"
        )));
    };

    Ok(TimestampInfo {
        unix_seconds: dt.timestamp(),
        unix_millis: dt.timestamp_millis(),
        iso_utc: dt.to_rfc3339(),
        rfc2822: dt.to_rfc2822(),
        iso_week: dt.iso_week().week(),
        weekday: dt.weekday().to_string(),
    })
}

/// Formats an optional Unix timestamp (or current UTC time) across the given IANA timezones.
pub fn world_clock(
    unix_seconds: Option<i64>,
    timezones: &[String],
) -> Result<Vec<WorldClockEntry>> {
    if timezones.len() > 200 {
        return Err(OgunError::InvalidInput(
            "Too many timezones requested (max 200)".to_string(),
        ));
    }
    let dt = match unix_seconds {
        Some(ts) => Utc
            .timestamp_opt(ts, 0)
            .single()
            .ok_or_else(|| OgunError::InvalidInput("Invalid unix timestamp".to_string()))?,
        None => Utc::now(),
    };

    let mut out = Vec::with_capacity(timezones.len());
    for tz_name in timezones {
        let tz = Tz::from_str(tz_name.trim())
            .map_err(|_| OgunError::InvalidInput(format!("Unknown IANA timezone '{tz_name}'")))?;
        let local = dt.with_timezone(&tz);
        out.push(WorldClockEntry {
            timezone: tz.name().to_string(),
            formatted: local.format("%Y-%m-%d %H:%M:%S %Z").to_string(),
            iso: local.to_rfc3339(),
            offset: local.format("%:z").to_string(),
        });
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_date_diff_and_world_clock() {
        let diff = date_diff("2026-01-01", "2026-01-15").unwrap();
        assert_eq!(diff.total_days, 14);
        assert_eq!(diff.weeks, 2);

        assert_eq!(add_days_to_date("2026-01-01", 31).unwrap(), "2026-02-01");

        let zones = world_clock(
            Some(1_700_000_000),
            &[
                "UTC".to_string(),
                "America/New_York".to_string(),
                "Asia/Tokyo".to_string(),
            ],
        )
        .unwrap();
        assert_eq!(zones.len(), 3);
        assert_eq!(zones[2].offset, "+09:00");
    }

    #[test]
    fn add_days_rejects_overflow_without_panicking() {
        assert!(add_days_to_date("2026-01-01", i64::MAX).is_err());
        assert!(add_days_to_date("2026-01-01", i64::MIN).is_err());
    }
}
