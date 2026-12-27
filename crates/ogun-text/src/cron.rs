use chrono::{DateTime, Utc};
use croner::Cron;
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};

/// Human-readable description and upcoming execution timestamps for a cron expression.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CronResult {
    /// Normalized cron expression string.
    pub expression: String,
    /// Human-readable schedule summary.
    pub description: String,
    /// Upcoming ISO-8601 execution timestamps.
    pub next_runs: Vec<String>,
}

fn describe_field(val: &str, unit: &str) -> String {
    if val == "*" {
        format!("every {unit}")
    } else if let Some(step) = val.strip_prefix("*/") {
        format!("every {step} {unit}s")
    } else {
        format!("at {unit} {val}")
    }
}

fn describe_cron(expr: &str) -> String {
    let parts: Vec<&str> = expr.split_whitespace().collect();
    if parts.len() == 5 {
        let (min, hour, dom, mon, dow) = (parts[0], parts[1], parts[2], parts[3], parts[4]);
        if expr == "* * * * *" {
            return "Every minute".to_string();
        }
        if min == "0" && hour == "*" && dom == "*" && mon == "*" && dow == "*" {
            return "Every hour on the hour".to_string();
        }
        if min == "0" && hour == "0" && dom == "*" && mon == "*" && dow == "*" {
            return "Every day at midnight (00:00 UTC)".to_string();
        }
        let mut pieces = vec![describe_field(min, "minute"), describe_field(hour, "hour")];
        if dom != "*" {
            pieces.push(format!("on day-of-month {dom}"));
        }
        if mon != "*" {
            pieces.push(format!("in month {mon}"));
        }
        if dow != "*" {
            pieces.push(format!("on weekday {dow}"));
        }
        pieces.join(", ")
    } else {
        format!("Cron schedule ({expr})")
    }
}

/// Parses a 5-field cron expression and computes the next `count` run timestamps.
pub fn inspect_cron(expr: &str, count: usize, from_iso: Option<&str>) -> Result<CronResult> {
    let trimmed = expr.trim();
    if trimmed.is_empty() {
        return Err(OgunError::InvalidInput(
            "Cron expression cannot be empty".to_string(),
        ));
    }
    let count = count.clamp(1, 50);

    let cron = Cron::new(trimmed).parse().map_err(|e| {
        OgunError::InvalidInput(format!("Invalid cron expression '{trimmed}': {e}"))
    })?;

    let start = match from_iso {
        Some(iso) if !iso.trim().is_empty() => DateTime::parse_from_rfc3339(iso.trim())
            .map(|dt| dt.with_timezone(&Utc))
            .map_err(|e| {
                OgunError::InvalidInput(format!("Invalid RFC3339 start timestamp: {e}"))
            })?,
        _ => Utc::now(),
    };

    let next_runs: Vec<String> = cron
        .iter_after(start)
        .take(count)
        .map(|dt| dt.to_rfc3339())
        .collect();

    Ok(CronResult {
        expression: trimmed.to_string(),
        description: describe_cron(trimmed),
        next_runs,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_cron_and_computes_next_runs() {
        let res = inspect_cron("*/15 * * * *", 4, Some("2026-01-01T00:00:00Z")).unwrap();
        assert_eq!(res.next_runs.len(), 4);
        assert_eq!(res.next_runs[0], "2026-01-01T00:15:00+00:00");
        assert!(res.description.contains("15"));
    }
}
