//! Integration tests for the `ogun` CLI binary.

#![expect(clippy::unwrap_used, reason = "CLI integration test assertions")]

use assert_cmd::Command;
use ogun_gif::{GifRepeat, analyze, build_test_gif};
use predicates::prelude::*;
use tempfile::tempdir;

fn ogun() -> Command {
    Command::cargo_bin("ogun").unwrap()
}

#[test]
fn cli_crypto_hash_stdin_and_json() {
    ogun()
        .args(["crypto", "hash", "-", "--algo", "sha256"])
        .write_stdin("abc")
        .assert()
        .success()
        .stdout("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad\n");

    let output = ogun()
        .args(["crypto", "hash", "-", "--algo", "blake3", "--json"])
        .write_stdin("")
        .assert()
        .success()
        .get_output()
        .stdout
        .clone();

    let v: serde_json::Value = serde_json::from_slice(&output).unwrap();
    assert_eq!(v["algorithm"], "blake3");
    assert_eq!(
        v["hex"],
        "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262"
    );
    assert_eq!(v["bytesProcessed"], 0);
}

#[test]
fn cli_crypto_uuid_ulid_password() {
    let uuid_out = ogun()
        .args(["crypto", "uuid", "--version", "7", "--count", "3", "--json"])
        .assert()
        .success()
        .get_output()
        .stdout
        .clone();
    let v: serde_json::Value = serde_json::from_slice(&uuid_out).unwrap();
    assert_eq!(v["count"], 3);
    assert_eq!(v["ids"].as_array().unwrap().len(), 3);

    ogun()
        .args(["crypto", "ulid", "--count", "2"])
        .assert()
        .success()
        .stdout(predicate::str::is_match(r"^[0-9A-Z]{26}\n[0-9A-Z]{26}\n$").unwrap());

    let pw_out = ogun()
        .args([
            "crypto", "password", "--length", "20", "--count", "2", "--json",
        ])
        .assert()
        .success()
        .get_output()
        .stdout
        .clone();
    let pw_v: serde_json::Value = serde_json::from_slice(&pw_out).unwrap();
    assert_eq!(pw_v["passwords"].as_array().unwrap().len(), 2);
    assert_eq!(pw_v["passwords"][0].as_str().unwrap().len(), 20);
}

#[test]
fn cli_gif_info_reverse_and_speed() {
    let dir = tempdir().unwrap();
    let input_path = dir.path().join("sample.gif");
    let reversed_path = dir.path().join("reversed.gif");
    let fast_path = dir.path().join("fast.gif");

    let gif_bytes = build_test_gif(
        6,
        6,
        &[
            ([255, 0, 0, 255], 10),
            ([0, 255, 0, 255], 20),
            ([0, 0, 255, 255], 30),
        ],
        GifRepeat::Infinite,
    )
    .unwrap();
    std::fs::write(&input_path, &gif_bytes).unwrap();

    // gif info --json
    let info_out = ogun()
        .args(["gif", "info", input_path.to_str().unwrap(), "--json"])
        .assert()
        .success()
        .get_output()
        .stdout
        .clone();
    let info_v: serde_json::Value = serde_json::from_slice(&info_out).unwrap();
    assert_eq!(info_v["width"], 6);
    assert_eq!(info_v["frameCount"], 3);
    assert_eq!(info_v["totalDurationMs"], 600);

    // gif reverse
    ogun()
        .args([
            "gif",
            "reverse",
            input_path.to_str().unwrap(),
            "-o",
            reversed_path.to_str().unwrap(),
            "--json",
        ])
        .assert()
        .success();
    let rev_meta = analyze(&std::fs::read(&reversed_path).unwrap()).unwrap();
    assert_eq!(rev_meta.frames[0].delay_cs, 30);
    assert_eq!(rev_meta.frames[2].delay_cs, 10);

    // gif speed --factor 2.0
    ogun()
        .args([
            "gif",
            "speed",
            input_path.to_str().unwrap(),
            "--factor",
            "2.0",
            "-o",
            fast_path.to_str().unwrap(),
        ])
        .assert()
        .success();
    let fast_meta = analyze(&std::fs::read(&fast_path).unwrap()).unwrap();
    assert_eq!(fast_meta.total_duration_ms, 300);

    // invalid input returns non-zero exit code
    ogun()
        .args(["gif", "info", "-"])
        .write_stdin("invalid")
        .assert()
        .failure()
        .stderr(predicate::str::contains("Unsupported format"));
}

#[test]
fn cli_phase1_text_calc_barcode_doc_and_crypto() {
    // Text fmt JSON
    ogun()
        .args(["text", "fmt", "-", "--lang", "json"])
        .write_stdin(r#"{"a":1,"b":2}"#)
        .assert()
        .success()
        .stdout(predicate::str::contains("\"a\": 1"));

    // Text case & slug
    ogun()
        .args(["text", "slug", "Café & Crème!"])
        .assert()
        .success()
        .stdout("cafe-creme\n");

    // Calc eval, chmod, subnet, wcag
    ogun()
        .args(["calc", "eval", "2 + 3 * 4"])
        .assert()
        .success()
        .stdout("14\n");

    ogun()
        .args(["calc", "chmod", "755"])
        .assert()
        .success()
        .stdout(predicate::str::contains("rwxr-xr-x"));

    ogun()
        .args(["calc", "subnet", "10.0.0.1/24", "--json"])
        .assert()
        .success()
        .stdout(predicate::str::contains("\"broadcast\": \"10.0.0.255\""));

    // Barcode generate PNG and decode roundtrip
    let dir = tempdir().unwrap();
    let qr_png = dir.path().join("qr.png");
    ogun()
        .args([
            "barcode",
            "generate",
            "https://ogun.local",
            "-o",
            qr_png.to_str().unwrap(),
        ])
        .assert()
        .success();

    ogun()
        .args(["barcode", "decode", qr_png.to_str().unwrap()])
        .assert()
        .success()
        .stdout(predicate::str::contains("https://ogun.local"));

    // Doc CSV -> JSON
    ogun()
        .args(["doc", "data", "-", "--from", "csv", "--to", "json"])
        .write_stdin("k,v\nalpha,1\n")
        .assert()
        .success()
        .stdout(predicate::str::contains("\"alpha\""));

    // Crypto Age encrypt + decrypt roundtrip
    let enc_file = dir.path().join("secret.age");
    ogun()
        .args([
            "crypto",
            "encrypt",
            "-",
            "--passphrase",
            "test-pass",
            "--algo",
            "age-armor",
            "-o",
            enc_file.to_str().unwrap(),
        ])
        .write_stdin("ogun secret payload")
        .assert()
        .success();

    ogun()
        .args([
            "crypto",
            "decrypt",
            enc_file.to_str().unwrap(),
            "--passphrase",
            "test-pass",
        ])
        .assert()
        .success()
        .stdout("ogun secret payload");
}

#[test]
fn cli_phase2_and_phase3_img_pdf_archive_gif_and_help() {
    let dir = tempdir().unwrap();

    // 1. GIF boomerang & spritesheet
    let gif_in = dir.path().join("in.gif");
    let boom_out = dir.path().join("boom.gif");
    let sheet_out = dir.path().join("sheet.png");
    let gif_bytes = build_test_gif(
        8,
        8,
        &[
            ([0, 255, 0, 255], 10),
            ([255, 0, 0, 255], 10),
            ([0, 0, 255, 255], 10),
        ],
        GifRepeat::Infinite,
    )
    .unwrap();
    std::fs::write(&gif_in, &gif_bytes).unwrap();

    ogun()
        .args([
            "gif",
            "boomerang",
            gif_in.to_str().unwrap(),
            "-o",
            boom_out.to_str().unwrap(),
        ])
        .assert()
        .success();
    let boom_meta = analyze(&std::fs::read(&boom_out).unwrap()).unwrap();
    assert_eq!(boom_meta.frame_count, 4);

    ogun()
        .args([
            "gif",
            "spritesheet",
            gif_in.to_str().unwrap(),
            "--columns",
            "3",
            "-o",
            sheet_out.to_str().unwrap(),
        ])
        .assert()
        .success();
    assert!(std::fs::read(&sheet_out).unwrap().starts_with(b"\x89PNG"));

    // 2. Image color converter & chroma-key cutout
    ogun()
        .args(["img", "color", "#EA580C", "--json"])
        .assert()
        .success()
        .stdout(predicate::str::contains("oklch("));

    let cutout_out = dir.path().join("cutout.png");
    ogun()
        .args([
            "img",
            "chroma-key",
            sheet_out.to_str().unwrap(),
            "--color",
            "#00FF00",
            "-o",
            cutout_out.to_str().unwrap(),
        ])
        .assert()
        .success();
    assert!(std::fs::read(&cutout_out).unwrap().starts_with(b"\x89PNG"));

    // 3. PDF from-images -> inspect -> stamp -> compress
    let pdf_path = dir.path().join("bundle.pdf");
    let stamped_path = dir.path().join("stamped.pdf");
    ogun()
        .args([
            "pdf",
            "from-images",
            sheet_out.to_str().unwrap(),
            "-o",
            pdf_path.to_str().unwrap(),
        ])
        .assert()
        .success();

    ogun()
        .args(["pdf", "info", pdf_path.to_str().unwrap(), "--json"])
        .assert()
        .success()
        .stdout(predicate::str::contains("\"pageCount\": 1"));

    ogun()
        .args([
            "pdf",
            "stamp",
            pdf_path.to_str().unwrap(),
            "--watermark",
            "OGUN",
            "--page-numbers",
            "-o",
            stamped_path.to_str().unwrap(),
        ])
        .assert()
        .success();
    assert!(std::fs::read(&stamped_path).unwrap().starts_with(b"%PDF"));

    // 4. Archive create -> inspect -> extract
    let note_path = dir.path().join("note.txt");
    let zip_path = dir.path().join("pack.zip");
    let extracted_path = dir.path().join("extracted.txt");
    std::fs::write(&note_path, b"ogun archive cli test").unwrap();

    ogun()
        .args([
            "archive",
            "create",
            note_path.to_str().unwrap(),
            "--format",
            "zip",
            "-o",
            zip_path.to_str().unwrap(),
        ])
        .assert()
        .success();

    ogun()
        .args(["archive", "inspect", zip_path.to_str().unwrap(), "--json"])
        .assert()
        .success()
        .stdout(predicate::str::contains("note.txt"));

    ogun()
        .args([
            "archive",
            "extract",
            zip_path.to_str().unwrap(),
            "--entry",
            "note.txt",
            "-o",
            extracted_path.to_str().unwrap(),
        ])
        .assert()
        .success();
    assert_eq!(
        std::fs::read(&extracted_path).unwrap(),
        b"ogun archive cli test"
    );

    // 5. Phase 3 CLI subcommands help smoke test
    ogun().args(["video", "--help"]).assert().success();
    ogun().args(["audio", "--help"]).assert().success();
    ogun().args(["ocr", "--help"]).assert().success();
}

#[test]
fn display_and_from_str_roundtrip_for_all_public_format_enums() {
    use std::fmt::Display;
    use std::str::FromStr;

    fn assert_roundtrip<T>(values: &[T])
    where
        T: Display + FromStr + PartialEq + std::fmt::Debug,
        T::Err: std::fmt::Debug,
    {
        for value in values {
            let s = value.to_string();
            let parsed = T::from_str(&s).unwrap();
            assert_eq!(&parsed, value, "round-trip failed for '{s}'");
        }
    }

    assert_roundtrip(&[
        ogun_archive::ArchiveFormat::Zip,
        ogun_archive::ArchiveFormat::Tar,
        ogun_archive::ArchiveFormat::TarGz,
        ogun_archive::ArchiveFormat::Gz,
        ogun_archive::ArchiveFormat::SevenZ,
    ]);
    assert_roundtrip(&[
        ogun_barcode::BarcodeKind::Qr,
        ogun_barcode::BarcodeKind::Code128,
        ogun_barcode::BarcodeKind::Ean13,
        ogun_barcode::BarcodeKind::UpcA,
        ogun_barcode::BarcodeKind::DataMatrix,
    ]);
    assert_roundtrip(&[
        ogun_doc::DocumentFormat::Txt,
        ogun_doc::DocumentFormat::Markdown,
        ogun_doc::DocumentFormat::Html,
        ogun_doc::DocumentFormat::Docx,
        ogun_doc::DocumentFormat::Pdf,
    ]);
    assert_roundtrip(&[
        ogun_doc::DataFormat::Csv,
        ogun_doc::DataFormat::Tsv,
        ogun_doc::DataFormat::Json,
        ogun_doc::DataFormat::Yaml,
        ogun_doc::DataFormat::Toml,
        ogun_doc::DataFormat::Xml,
        ogun_doc::DataFormat::Xlsx,
    ]);
    assert_roundtrip(&[
        ogun_doc::CitationFormat::Bibtex,
        ogun_doc::CitationFormat::Ris,
        ogun_doc::CitationFormat::CslJson,
    ]);
    assert_roundtrip(&[
        ogun_text::CaseStyle::Upper,
        ogun_text::CaseStyle::Lower,
        ogun_text::CaseStyle::Title,
        ogun_text::CaseStyle::Sentence,
        ogun_text::CaseStyle::Camel,
        ogun_text::CaseStyle::Pascal,
        ogun_text::CaseStyle::Snake,
        ogun_text::CaseStyle::Kebab,
        ogun_text::CaseStyle::Constant,
        ogun_text::CaseStyle::Dot,
    ]);
    assert_roundtrip(&[
        ogun_text::FormatLanguage::Json,
        ogun_text::FormatLanguage::Yaml,
        ogun_text::FormatLanguage::Xml,
        ogun_text::FormatLanguage::Sql,
        ogun_text::FormatLanguage::Csv,
    ]);
    assert_roundtrip(&[
        ogun_crypto::EncryptionAlgorithm::Age,
        ogun_crypto::EncryptionAlgorithm::AgeArmor,
        ogun_crypto::EncryptionAlgorithm::Aes256Gcm,
        ogun_crypto::EncryptionAlgorithm::Aes256GcmArmor,
        ogun_crypto::EncryptionAlgorithm::XChaCha20Poly1305,
        ogun_crypto::EncryptionAlgorithm::XChaCha20Poly1305Armor,
        ogun_crypto::EncryptionAlgorithm::ChaCha20Poly1305,
        ogun_crypto::EncryptionAlgorithm::ChaCha20Poly1305Armor,
        ogun_crypto::EncryptionAlgorithm::OpensslAes256Cbc,
        ogun_crypto::EncryptionAlgorithm::OpensslAes256CbcBase64,
    ]);
    assert_roundtrip(&[
        ogun_crypto::EncodingFormat::Base64,
        ogun_crypto::EncodingFormat::Base64Url,
        ogun_crypto::EncodingFormat::Base58,
        ogun_crypto::EncodingFormat::Hex,
        ogun_crypto::EncodingFormat::Url,
    ]);
    assert_roundtrip(ogun_crypto::HashAlgorithm::all());
    assert_roundtrip(&[
        ogun_crypto::TotpAlgorithm::Sha1,
        ogun_crypto::TotpAlgorithm::Sha256,
        ogun_crypto::TotpAlgorithm::Sha512,
    ]);
    assert_roundtrip(&[
        ogun_doc::CodegenTarget::TypeScript,
        ogun_doc::CodegenTarget::Zod,
        ogun_doc::CodegenTarget::Rust,
        ogun_doc::CodegenTarget::Go,
        ogun_doc::CodegenTarget::Python,
        ogun_doc::CodegenTarget::JsonSchema,
    ]);
    assert_roundtrip(&[
        ogun_img::OutputImageFormat::Png,
        ogun_img::OutputImageFormat::Jpeg,
        ogun_img::OutputImageFormat::Webp,
        ogun_img::OutputImageFormat::Gif,
        ogun_img::OutputImageFormat::Bmp,
        ogun_img::OutputImageFormat::Ico,
    ]);
}
