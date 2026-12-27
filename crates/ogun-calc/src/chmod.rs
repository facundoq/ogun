use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};

/// Read, write, and execute permission bits for a Unix principal class.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionTriad {
    /// Read permission (`r`).
    pub read: bool,
    /// Write permission (`w`).
    pub write: bool,
    /// Execute/search permission (`x`).
    pub execute: bool,
}

/// Parsed Unix file mode in octal, symbolic, command, and structured bit forms.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChmodResult {
    /// Octal string representation.
    pub octal: String,
    /// Symbolic representation (e.g. `rwxr-xr-x`).
    pub symbolic: String,
    /// Equivalent `chmod` command string.
    pub command: String,
    /// Set-user-ID bit (`4000`).
    pub setuid: bool,
    /// Set-group-ID bit (`2000`).
    pub setgid: bool,
    /// Sticky bit (`1000`).
    pub sticky: bool,
    /// Owner (user) permission bits.
    pub owner: PermissionTriad,
    /// Group permission bits.
    pub group: PermissionTriad,
    /// Other (world) permission bits.
    pub other: PermissionTriad,
}

fn build_from_bits(mode: u16) -> ChmodResult {
    let special = (mode >> 9) & 0o7;
    let owner_b = (mode >> 6) & 0o7;
    let group_b = (mode >> 3) & 0o7;
    let other_b = mode & 0o7;

    let setuid = (special & 4) != 0;
    let setgid = (special & 2) != 0;
    let sticky = (special & 1) != 0;

    let triad = |b: u16| PermissionTriad {
        read: (b & 4) != 0,
        write: (b & 2) != 0,
        execute: (b & 1) != 0,
    };

    let fmt_triad = |b: u16, special_bit: bool, s_char: char| -> String {
        let r = if (b & 4) != 0 { 'r' } else { '-' };
        let w = if (b & 2) != 0 { 'w' } else { '-' };
        let x = match ((b & 1) != 0, special_bit) {
            (true, true) => s_char,
            (false, true) => s_char.to_ascii_uppercase(),
            (true, false) => 'x',
            (false, false) => '-',
        };
        format!("{r}{w}{x}")
    };

    let symbolic = format!(
        "{}{}{}",
        fmt_triad(owner_b, setuid, 's'),
        fmt_triad(group_b, setgid, 's'),
        fmt_triad(other_b, sticky, 't')
    );

    let octal = if special > 0 {
        format!("{special}{owner_b}{group_b}{other_b}")
    } else {
        format!("{owner_b}{group_b}{other_b}")
    };

    ChmodResult {
        command: format!("chmod {octal} <file>"),
        octal,
        symbolic,
        setuid,
        setgid,
        sticky,
        owner: triad(owner_b),
        group: triad(group_b),
        other: triad(other_b),
    }
}

/// Parses a 3- or 4-digit octal Unix permission mode (e.g. `0755`).
pub fn parse_chmod_octal(input: &str) -> Result<ChmodResult> {
    let trimmed = input.trim();
    if trimmed.is_empty() || trimmed.len() > 4 || !trimmed.chars().all(|c| ('0'..='7').contains(&c))
    {
        return Err(OgunError::InvalidInput(format!(
            "Invalid octal permission '{input}' (expected 3–4 octal digits like 755 or 0644)"
        )));
    }
    let mode = u16::from_str_radix(trimmed, 8)
        .map_err(|e| OgunError::InvalidInput(format!("Invalid octal '{input}': {e}")))?;
    Ok(build_from_bits(mode))
}

/// Parses a 9-character symbolic Unix permission string (e.g. `rwxr-xr-x`).
pub fn parse_chmod_symbolic(input: &str) -> Result<ChmodResult> {
    let s = input.trim();
    let mut chars: Vec<char> = s.chars().collect();
    if chars.len() == 10 {
        chars.remove(0);
    }
    if chars.len() != 9 {
        return Err(OgunError::InvalidInput(format!(
            "Symbolic mode must be 9 characters (e.g. rwxr-xr-x), got '{input}'"
        )));
    }

    let mut mode: u16 = 0;
    let offsets = [6u16, 3, 0];
    for (i, shift) in offsets.iter().enumerate() {
        let base = i * 3;
        if chars[base] == 'r' {
            mode |= 4 << shift;
        }
        if chars[base + 1] == 'w' {
            mode |= 2 << shift;
        }
        match chars[base + 2] {
            'x' => mode |= 1 << shift,
            's' if i == 0 => mode |= (1 << shift) | (4 << 9),
            'S' if i == 0 => mode |= 4 << 9,
            's' if i == 1 => mode |= (1 << shift) | (2 << 9),
            'S' if i == 1 => mode |= 2 << 9,
            't' if i == 2 => mode |= (1 << shift) | (1 << 9),
            'T' if i == 2 => mode |= 1 << 9,
            '-' => {}
            other => {
                return Err(OgunError::InvalidInput(format!(
                    "Unexpected symbolic char '{other}' at position {}",
                    base + 2
                )));
            }
        }
    }

    Ok(build_from_bits(mode))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_octal_and_symbolic_chmod() {
        let r = parse_chmod_octal("755").unwrap();
        assert_eq!(r.symbolic, "rwxr-xr-x");
        assert!(r.owner.execute && !r.group.write);

        let r2 = parse_chmod_symbolic("rw-r--r--").unwrap();
        assert_eq!(r2.octal, "644");

        let r3 = parse_chmod_octal("4755").unwrap();
        assert_eq!(r3.symbolic, "rwsr-xr-x");
        assert!(r3.setuid);
    }

    #[test]
    fn rejects_multibyte_symbolic_mode_without_panicking() {
        assert!(parse_chmod_symbolic("é12345678").is_err());
    }
}
