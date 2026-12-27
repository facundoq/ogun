//! Offline X.509 / TLS certificate inspection for PEM chains and DER binaries.
//!
//! Uses RustCrypto's `der` and `pem-rfc7468` crates (already compiled for OpenSSH keys)
//! so the WASM bundle avoids pulling in the full `const-oid` string database.

use der::asn1::{
    AnyRef, BitStringRef, GeneralizedTime, ObjectIdentifier, OctetStringRef, UintRef, UtcTime,
};
use der::{Decode, Reader, SliceReader, Tag, TagNumber, Tagged};
use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use sha1::{Digest as _, Sha1};
use sha2::Sha256;
use std::net::{Ipv4Addr, Ipv6Addr};

const OID_BASIC_CONSTRAINTS: &str = "2.5.29.19";
const OID_SUBJECT_ALT_NAME: &str = "2.5.29.17";

/// Parsed metadata and fingerprints for a single X.509 certificate.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CertInfo {
    /// Zero-based position in the inspected PEM chain.
    pub index: usize,
    /// X.509 version number (`1`, `2`, or `3`).
    pub version: u8,
    /// Uppercase colon-separated serial number hex string.
    pub serial_hex: String,
    /// RFC 4514 subject distinguished name.
    pub subject: String,
    /// RFC 4514 issuer distinguished name.
    pub issuer: String,
    /// Validity start timestamp (UTC ISO string).
    pub not_before: String,
    /// Validity end timestamp (UTC ISO string).
    pub not_after: String,
    /// Unix epoch seconds for validity start.
    pub not_before_unix: u64,
    /// Unix epoch seconds for validity end.
    pub not_after_unix: u64,
    /// Whether the certificate is expired relative to the reference time.
    pub is_expired: bool,
    /// Whether subject equals issuer (self-issued / self-signed indicator).
    pub is_self_signed: bool,
    /// Whether `BasicConstraints` marks this certificate as a CA.
    pub is_ca: bool,
    /// DNS entries from Subject Alternative Name extension.
    pub san_dns: Vec<String>,
    /// IP entries from Subject Alternative Name extension.
    pub san_ips: Vec<String>,
    /// Email entries from Subject Alternative Name extension.
    pub san_emails: Vec<String>,
    /// Friendly name or OID of the signature algorithm.
    pub signature_algorithm: String,
    /// Friendly name or OID of the subject public key algorithm.
    pub public_key_algorithm: String,
    /// Colon-separated SHA-256 certificate fingerprint (DER).
    pub sha256_fingerprint: String,
    /// Colon-separated SHA-1 certificate fingerprint (DER).
    pub sha1_fingerprint: String,
    /// Source encoding label (`"PEM"` or `"DER"`).
    pub encoding: String,
}

fn format_colon_hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(":")
}

fn friendly_oid_name(oid: &str) -> String {
    match oid {
        "1.2.840.113549.1.1.1" => "RSA".to_string(),
        "1.2.840.113549.1.1.5" => "SHA1withRSA".to_string(),
        "1.2.840.113549.1.1.10" => "RSASSA-PSS".to_string(),
        "1.2.840.113549.1.1.11" => "SHA256withRSA".to_string(),
        "1.2.840.113549.1.1.12" => "SHA384withRSA".to_string(),
        "1.2.840.113549.1.1.13" => "SHA512withRSA".to_string(),
        "1.2.840.10045.2.1" => "EC (Elliptic Curve)".to_string(),
        "1.2.840.10045.3.1.7" => "EC P-256".to_string(),
        "1.3.132.0.34" => "EC P-384".to_string(),
        "1.3.132.0.35" => "EC P-521".to_string(),
        "1.2.840.10045.4.3.2" => "ECDSA-SHA256".to_string(),
        "1.2.840.10045.4.3.3" => "ECDSA-SHA384".to_string(),
        "1.2.840.10045.4.3.4" => "ECDSA-SHA512".to_string(),
        "1.3.101.112" => "Ed25519".to_string(),
        "1.3.101.113" => "Ed448".to_string(),
        other => other.to_string(),
    }
}

fn rdn_attr_short_name(oid: &str) -> &str {
    match oid {
        "2.5.4.3" => "CN",
        "2.5.4.5" => "serialNumber",
        "2.5.4.6" => "C",
        "2.5.4.7" => "L",
        "2.5.4.8" => "ST",
        "2.5.4.10" => "O",
        "2.5.4.11" => "OU",
        "1.2.840.113549.1.9.1" => "emailAddress",
        "0.9.2342.19200300.100.1.25" => "DC",
        other => other,
    }
}

fn der_err(ctx: &str, err: der::Error) -> OgunError {
    OgunError::UnsupportedFormat(format!("Invalid X.509 {ctx}: {err}"))
}

fn parse_algorithm_oid<'a, R: Reader<'a>>(reader: &mut R) -> Result<String> {
    reader
        .sequence(|r| {
            let oid = ObjectIdentifier::decode(r)?;
            while !r.is_finished() {
                let _ = AnyRef::decode(r)?;
            }
            Ok(oid.to_string())
        })
        .map_err(|e| der_err("AlgorithmIdentifier", e))
}

fn parse_name_rdns<'a, R: Reader<'a>>(reader: &mut R) -> Result<String> {
    let mut parts = Vec::new();
    reader
        .sequence(|seq| {
            while !seq.is_finished() {
                let set_any = AnyRef::decode(seq)?;
                if set_any.tag() == Tag::Set {
                    let mut set_r = SliceReader::new(set_any.value())?;
                    while !set_r.is_finished() {
                        set_r.sequence(|atv| {
                            let oid = ObjectIdentifier::decode(atv)?;
                            let val_any = AnyRef::decode(atv)?;
                            let val_str = String::from_utf8_lossy(val_any.value()).into_owned();
                            parts.push(format!(
                                "{}={val_str}",
                                rdn_attr_short_name(&oid.to_string())
                            ));
                            Ok(())
                        })?;
                    }
                }
            }
            Ok(())
        })
        .map_err(|e| der_err("Name", e))?;
    Ok(parts.join(", "))
}

fn parse_time<'a, R: Reader<'a>>(reader: &mut R) -> Result<(String, u64)> {
    let tag = reader.peek_tag().map_err(|e| der_err("Validity time", e))?;
    match tag {
        Tag::UtcTime => {
            let t = UtcTime::decode(reader).map_err(|e| der_err("UTCTime", e))?;
            Ok((t.to_date_time().to_string(), t.to_unix_duration().as_secs()))
        }
        Tag::GeneralizedTime => {
            let t = GeneralizedTime::decode(reader).map_err(|e| der_err("GeneralizedTime", e))?;
            Ok((t.to_date_time().to_string(), t.to_unix_duration().as_secs()))
        }
        other => Err(OgunError::UnsupportedFormat(format!(
            "Unsupported X.509 time tag: {other:?}"
        ))),
    }
}

fn parse_basic_constraints(ext_val: &[u8]) -> bool {
    let Ok(mut r) = SliceReader::new(ext_val) else {
        return false;
    };
    r.sequence(|seq| {
        if seq.peek_tag().ok() == Some(Tag::Boolean) {
            let ca = bool::decode(seq)?;
            while !seq.is_finished() {
                let _ = AnyRef::decode(seq)?;
            }
            return Ok(ca);
        }
        while !seq.is_finished() {
            let _ = AnyRef::decode(seq)?;
        }
        Ok(false)
    })
    .unwrap_or(false)
}

fn parse_san(
    ext_val: &[u8],
    san_dns: &mut Vec<String>,
    san_ips: &mut Vec<String>,
    san_emails: &mut Vec<String>,
) {
    let Ok(mut r) = SliceReader::new(ext_val) else {
        return;
    };
    let _ = r.sequence(|seq| {
        while !seq.is_finished() {
            let any = AnyRef::decode(seq)?;
            match any.tag() {
                Tag::ContextSpecific {
                    constructed: false,
                    number,
                } if number == TagNumber::N1 => {
                    san_emails.push(String::from_utf8_lossy(any.value()).into_owned());
                }
                Tag::ContextSpecific {
                    constructed: false,
                    number,
                } if number == TagNumber::N2 => {
                    san_dns.push(String::from_utf8_lossy(any.value()).into_owned());
                }
                Tag::ContextSpecific {
                    constructed: false,
                    number,
                } if number == TagNumber::N7 => {
                    let bytes = any.value();
                    if let Ok(arr) = <[u8; 4]>::try_from(bytes) {
                        san_ips.push(Ipv4Addr::from(arr).to_string());
                    } else if let Ok(arr) = <[u8; 16]>::try_from(bytes) {
                        san_ips.push(Ipv6Addr::from(arr).to_string());
                    }
                }
                _ => {}
            }
        }
        Ok(())
    });
}

fn parse_extensions(
    wrapper_val: &[u8],
    is_ca: &mut bool,
    san_dns: &mut Vec<String>,
    san_ips: &mut Vec<String>,
    san_emails: &mut Vec<String>,
) {
    let Ok(mut wr) = SliceReader::new(wrapper_val) else {
        return;
    };
    let _ = wr.sequence(|ext_list| {
        while !ext_list.is_finished() {
            ext_list.sequence(|ext| {
                let oid = ObjectIdentifier::decode(ext)?.to_string();
                if ext.peek_tag().ok() == Some(Tag::Boolean) {
                    let _ = bool::decode(ext)?;
                }
                let oct = OctetStringRef::decode(ext)?;
                if oid == OID_BASIC_CONSTRAINTS {
                    *is_ca = parse_basic_constraints(oct.as_bytes());
                } else if oid == OID_SUBJECT_ALT_NAME {
                    parse_san(oct.as_bytes(), san_dns, san_ips, san_emails);
                }
                Ok(())
            })?;
        }
        Ok(())
    });
}

fn parse_cert_der(
    der_bytes: &[u8],
    index: usize,
    encoding: &str,
    now_unix: Option<u64>,
) -> Result<CertInfo> {
    let mut top = SliceReader::new(der_bytes).map_err(|e| der_err("certificate buffer", e))?;
    let mut version: u8 = 1;
    let mut serial_hex = String::new();
    let mut signature_oid = String::new();
    let mut issuer = String::new();
    let mut not_before = String::new();
    let mut not_after = String::new();
    let mut not_before_unix = 0u64;
    let mut not_after_unix = 0u64;
    let mut subject = String::new();
    let mut public_key_oid = String::new();
    let mut is_ca = false;
    let mut san_dns = Vec::new();
    let mut san_ips = Vec::new();
    let mut san_emails = Vec::new();

    top.sequence(|cert_seq| {
        cert_seq.sequence(|tbs| {
            // Optional explicit [0] Version
            if tbs.peek_tag()?
                == (Tag::ContextSpecific {
                    constructed: true,
                    number: TagNumber::N0,
                })
            {
                let ver_any = AnyRef::decode(tbs)?;
                if let Some(&b) = ver_any.value().last() {
                    version = b.saturating_add(1);
                }
            }
            let serial = UintRef::decode(tbs)?;
            serial_hex = format_colon_hex(serial.as_bytes());

            signature_oid = parse_algorithm_oid(tbs).unwrap_or_default();
            issuer = parse_name_rdns(tbs).unwrap_or_default();

            tbs.sequence(|val| {
                if let Ok((nb, nb_u)) = parse_time(val) {
                    not_before = nb;
                    not_before_unix = nb_u;
                }
                if let Ok((na, na_u)) = parse_time(val) {
                    not_after = na;
                    not_after_unix = na_u;
                }
                Ok(())
            })?;

            subject = parse_name_rdns(tbs).unwrap_or_default();

            // SubjectPublicKeyInfo
            tbs.sequence(|spki| {
                public_key_oid = parse_algorithm_oid(spki).unwrap_or_default();
                let _ = BitStringRef::decode(spki)?;
                Ok(())
            })?;

            // Optional issuerUniqueID [1], subjectUniqueID [2], extensions [3]
            while !tbs.is_finished() {
                let tag = tbs.peek_tag()?;
                let any = AnyRef::decode(tbs)?;
                if tag
                    == (Tag::ContextSpecific {
                        constructed: true,
                        number: TagNumber::N3,
                    })
                {
                    parse_extensions(
                        any.value(),
                        &mut is_ca,
                        &mut san_dns,
                        &mut san_ips,
                        &mut san_emails,
                    );
                    break;
                }
            }

            Ok(())
        })?;
        // Consume signatureAlgorithm and signatureValue
        while !cert_seq.is_finished() {
            let _ = AnyRef::decode(cert_seq)?;
        }
        Ok(())
    })
    .map_err(|e| der_err("certificate structure", e))?;

    let is_expired = now_unix.is_some_and(|now| now > not_after_unix);
    let is_self_signed = !subject.is_empty() && subject == issuer;
    let sha256_fingerprint = format_colon_hex(&Sha256::digest(der_bytes));
    let sha1_fingerprint = format_colon_hex(&Sha1::digest(der_bytes));

    Ok(CertInfo {
        index,
        version,
        serial_hex,
        subject,
        issuer,
        not_before,
        not_after,
        not_before_unix,
        not_after_unix,
        is_expired,
        is_self_signed,
        is_ca,
        san_dns,
        san_ips,
        san_emails,
        signature_algorithm: friendly_oid_name(&signature_oid),
        public_key_algorithm: friendly_oid_name(&public_key_oid),
        sha256_fingerprint,
        sha1_fingerprint,
        encoding: encoding.to_string(),
    })
}

fn split_pem_cert_blocks(input: &[u8]) -> Result<Vec<Vec<u8>>> {
    let text = std::str::from_utf8(input)
        .map_err(|_| OgunError::UnsupportedFormat("PEM input must be valid UTF-8".to_string()))?;
    let mut ders = Vec::new();
    let mut rest = text;
    let begin_marker = "-----BEGIN CERTIFICATE-----";
    let end_marker = "-----END CERTIFICATE-----";
    while let Some(start) = rest.find(begin_marker) {
        let after_start = &rest[start..];
        let Some(end_rel) = after_start.find(end_marker) else {
            return Err(OgunError::UnsupportedFormat(
                "Unterminated PEM CERTIFICATE block".to_string(),
            ));
        };
        let end = end_rel + end_marker.len();
        let block = &after_start[..end];
        let (label, der_bytes) = pem_rfc7468::decode_vec(block.as_bytes()).map_err(|e| {
            OgunError::UnsupportedFormat(format!("Failed to decode PEM certificate: {e}"))
        })?;
        if label == "CERTIFICATE" {
            ders.push(der_bytes);
        }
        rest = &after_start[end..];
    }
    Ok(ders)
}

/// Inspects a PEM certificate chain or a single DER-encoded X.509 certificate.
pub fn inspect_certificates(input: &[u8], now_unix: Option<u64>) -> Result<Vec<CertInfo>> {
    if input.is_empty() {
        return Err(OgunError::InvalidInput(
            "Certificate input must not be empty".to_string(),
        ));
    }

    if input.windows(11).any(|w| w == b"-----BEGIN ") {
        let blocks = split_pem_cert_blocks(input)?;
        if blocks.is_empty() {
            return Err(OgunError::InvalidInput(
                "No X.509 CERTIFICATE blocks found in PEM input".to_string(),
            ));
        }
        let mut results = Vec::with_capacity(blocks.len());
        for (i, der) in blocks.iter().enumerate() {
            results.push(parse_cert_der(der, i, "PEM", now_unix)?);
        }
        return Ok(results);
    }

    Ok(vec![parse_cert_der(input, 0, "DER", now_unix)?])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tlv(tag: u8, value: &[u8]) -> Vec<u8> {
        let mut out = vec![tag];
        let len = value.len();
        if len < 128 {
            out.push(len as u8);
        } else if len < 256 {
            out.push(0x81);
            out.push(len as u8);
        } else {
            out.push(0x82);
            out.push((len >> 8) as u8);
            out.push((len & 0xFF) as u8);
        }
        out.extend_from_slice(value);
        out
    }

    fn build_minimal_v3_der_cert() -> Vec<u8> {
        let version = tlv(0xA0, &tlv(0x02, &[2])); // v3
        let serial = tlv(0x02, &[0x01, 0x23]);
        let ed_alg = tlv(0x30, &tlv(0x06, &[0x2B, 0x65, 0x70]));
        let cn_oid = tlv(0x06, &[0x55, 0x04, 0x03]);
        let cn_val = tlv(0x0C, b"ogun.local");
        let name = tlv(0x30, &tlv(0x31, &tlv(0x30, &[cn_oid, cn_val].concat())));
        let validity = tlv(
            0x30,
            &[tlv(0x17, b"250101000000Z"), tlv(0x17, b"300101000000Z")].concat(),
        );
        let spki = tlv(
            0x30,
            &[
                ed_alg.clone(),
                tlv(0x03, &[&[0u8], &[7u8; 32][..]].concat()),
            ]
            .concat(),
        );
        let bc_ext = tlv(
            0x30,
            &[
                tlv(0x06, &[0x55, 0x1D, 0x13]),
                tlv(0x01, &[0xFF]),
                tlv(0x04, &tlv(0x30, &tlv(0x01, &[0xFF]))),
            ]
            .concat(),
        );
        let san_seq = tlv(
            0x30,
            &[tlv(0x82, b"ogun.local"), tlv(0x87, &[127, 0, 0, 1])].concat(),
        );
        let san_ext = tlv(
            0x30,
            &[tlv(0x06, &[0x55, 0x1D, 0x11]), tlv(0x04, &san_seq)].concat(),
        );
        let exts = tlv(0xA3, &tlv(0x30, &[bc_ext, san_ext].concat()));

        let tbs = tlv(
            0x30,
            &[
                version,
                serial,
                ed_alg.clone(),
                name.clone(),
                validity,
                name,
                spki,
                exts,
            ]
            .concat(),
        );
        let sig_val = tlv(0x03, &[&[0u8], &[9u8; 64][..]].concat());
        tlv(0x30, &[tbs, ed_alg, sig_val].concat())
    }

    #[test]
    fn rejects_empty_and_invalid_certificate_inputs() {
        assert!(inspect_certificates(b"", None).is_err());
        assert!(inspect_certificates(b"not a certificate", None).is_err());
        let bad_pem = b"-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n";
        assert!(inspect_certificates(bad_pem, Some(1_700_000_000)).is_err());
    }

    #[test]
    fn parses_real_v3_der_and_pem_certificate_with_extensions() {
        let der = build_minimal_v3_der_cert();
        let info = inspect_certificates(&der, Some(1_750_000_000)).unwrap();
        assert_eq!(info.len(), 1);
        let c = &info[0];
        assert_eq!(c.version, 3);
        assert_eq!(c.serial_hex, "01:23");
        assert_eq!(c.subject, "CN=ogun.local");
        assert_eq!(c.issuer, "CN=ogun.local");
        assert!(c.is_self_signed);
        assert!(c.is_ca);
        assert!(!c.is_expired);
        assert_eq!(c.san_dns, vec!["ogun.local"]);
        assert_eq!(c.san_ips, vec!["127.0.0.1"]);
        assert_eq!(c.signature_algorithm, "Ed25519");
        assert_eq!(c.public_key_algorithm, "Ed25519");
        assert_eq!(c.sha256_fingerprint.split(':').count(), 32);
        assert_eq!(c.sha1_fingerprint.split(':').count(), 20);

        let pem =
            pem_rfc7468::encode_string("CERTIFICATE", pem_rfc7468::LineEnding::LF, &der).unwrap();
        let pem_info = inspect_certificates(pem.as_bytes(), Some(2_000_000_000)).unwrap();
        assert_eq!(pem_info[0].encoding, "PEM");
        assert!(pem_info[0].is_expired);
    }
}
