use ipnet::IpNet;
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

/// Computed network, broadcast, mask, and host range details for a CIDR prefix.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubnetInfo {
    /// Canonical CIDR notation.
    pub cidr: String,
    /// Format or protocol version string.
    pub version: String,
    /// Parsed IP address.
    pub address: String,
    /// Network base address.
    pub network: String,
    /// Broadcast address (or end address for IPv6).
    pub broadcast: String,
    /// Subnet mask.
    pub netmask: String,
    /// Inverse wildcard host mask.
    pub hostmask: String,
    /// Network prefix length in bits.
    pub prefix_len: u8,
    /// First usable host address.
    pub first_host: String,
    /// Last usable host address.
    pub last_host: String,
    /// Total addresses in the subnet (formatted for arbitrary width).
    pub total_addresses: String,
}

/// Heuristic browser, operating system, and device-type summary for a User-Agent header.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserAgentInfo {
    /// Original input string.
    pub raw: String,
    /// Detected browser name.
    pub browser: String,
    /// Detected operating system.
    pub os: String,
    /// Detected device category (desktop, mobile, tablet, or bot).
    pub device_type: String,
}

/// Calculates subnet details for an IPv4 or IPv6 CIDR string.
pub fn calculate_subnet(cidr_input: &str) -> Result<SubnetInfo> {
    let net = IpNet::from_str(cidr_input.trim()).map_err(|e| {
        OgunError::InvalidInput(format!("Invalid CIDR notation '{cidr_input}': {e}"))
    })?;

    match net {
        IpNet::V4(v4) => {
            let prefix = v4.prefix_len();
            let host_bits = 32 - u32::from(prefix);
            let total: u128 = 1u128 << host_bits;
            let network_u32 = u32::from(v4.network());
            let broadcast_u32 = u32::from(v4.broadcast());
            let (first, last) = if prefix >= 31 {
                (v4.network(), v4.broadcast())
            } else {
                (
                    std::net::Ipv4Addr::from(network_u32 + 1),
                    std::net::Ipv4Addr::from(broadcast_u32 - 1),
                )
            };

            Ok(SubnetInfo {
                cidr: v4.to_string(),
                version: "IPv4".to_string(),
                address: v4.addr().to_string(),
                network: v4.network().to_string(),
                broadcast: v4.broadcast().to_string(),
                netmask: v4.netmask().to_string(),
                hostmask: v4.hostmask().to_string(),
                prefix_len: prefix,
                first_host: first.to_string(),
                last_host: last.to_string(),
                total_addresses: total.to_string(),
            })
        }
        IpNet::V6(v6) => {
            let prefix = v6.prefix_len();
            let host_bits = 128 - u32::from(prefix);
            let total = if host_bits == 128 {
                "340282366920938463463374607431768211456".to_string()
            } else {
                (1u128 << host_bits).to_string()
            };
            Ok(SubnetInfo {
                cidr: v6.to_string(),
                version: "IPv6".to_string(),
                address: v6.addr().to_string(),
                network: v6.network().to_string(),
                broadcast: v6.broadcast().to_string(),
                netmask: v6.netmask().to_string(),
                hostmask: v6.hostmask().to_string(),
                prefix_len: prefix,
                first_host: v6.network().to_string(),
                last_host: v6.broadcast().to_string(),
                total_addresses: total,
            })
        }
    }
}

/// Extracts browser, OS, and device-type labels from a User-Agent string.
#[must_use]
pub fn parse_user_agent(ua: &str) -> UserAgentInfo {
    let lower = ua.to_ascii_lowercase();
    let browser = if lower.contains("edg/") {
        "Microsoft Edge"
    } else if lower.contains("opr/") || lower.contains("opera") {
        "Opera"
    } else if lower.contains("firefox/") {
        "Mozilla Firefox"
    } else if lower.contains("chrome/") || lower.contains("crios/") {
        "Google Chrome / Chromium"
    } else if lower.contains("safari/") {
        "Apple Safari"
    } else if lower.contains("curl/") {
        "cURL"
    } else {
        "Unknown"
    };

    let os = if lower.contains("iphone") || lower.contains("ipad") || lower.contains("ios") {
        "iOS"
    } else if lower.contains("android") {
        "Android"
    } else if lower.contains("mac os x") || lower.contains("macintosh") {
        "macOS"
    } else if lower.contains("windows") {
        "Windows"
    } else if lower.contains("linux") {
        "Linux"
    } else {
        "Unknown"
    };

    let device_type = if lower.contains("ipad") || lower.contains("tablet") {
        "Tablet"
    } else if lower.contains("mobile") || lower.contains("iphone") || lower.contains("android") {
        "Mobile"
    } else if lower.contains("bot") || lower.contains("crawler") || lower.contains("curl") {
        "CLI / Bot"
    } else {
        "Desktop"
    };

    UserAgentInfo {
        raw: ua.to_string(),
        browser: browser.to_string(),
        os: os.to_string(),
        device_type: device_type.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calculates_ipv4_subnet_and_parses_ua() {
        let info = calculate_subnet("192.168.1.42/24").unwrap();
        assert_eq!(info.network, "192.168.1.0");
        assert_eq!(info.broadcast, "192.168.1.255");
        assert_eq!(info.netmask, "255.255.255.0");
        assert_eq!(info.first_host, "192.168.1.1");
        assert_eq!(info.last_host, "192.168.1.254");
        assert_eq!(info.total_addresses, "256");

        let ua = parse_user_agent(
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/134.0 Safari/537.36",
        );
        assert_eq!(ua.os, "Linux");
        assert_eq!(ua.browser, "Google Chrome / Chromium");
    }
}
