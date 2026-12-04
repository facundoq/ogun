use ogun_common::{BinaryOutput, OgunError, Result};
use pulldown_cmark::{Options, Parser, html};
use quick_xml::{Reader as XmlReader, events::Event};
use serde::{Deserialize, Serialize};
use std::io::{Cursor, Read, Write};
use zip::{ZipArchive, ZipWriter, write::SimpleFileOptions};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DocumentFormat {
    Txt,
    Markdown,
    Html,
    Docx,
    Pdf,
}

impl std::str::FromStr for DocumentFormat {
    type Err = OgunError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "txt" | "text" => Ok(Self::Txt),
            "md" | "markdown" => Ok(Self::Markdown),
            "html" | "htm" => Ok(Self::Html),
            "docx" => Ok(Self::Docx),
            "pdf" => Ok(Self::Pdf),
            other => Err(OgunError::InvalidInput(format!(
                "Unsupported document format '{other}'. Supported: txt, markdown, html, docx, pdf"
            ))),
        }
    }
}

pub fn markdown_to_html(md: &str) -> String {
    let mut opts = Options::empty();
    opts.insert(Options::ENABLE_TABLES);
    opts.insert(Options::ENABLE_STRIKETHROUGH);
    opts.insert(Options::ENABLE_TASKLISTS);
    let parser = Parser::new_ext(md, opts);
    let mut out = String::new();
    html::push_html(&mut out, parser);
    out
}

pub fn html_to_markdown(html_str: &str) -> Result<String> {
    htmd::convert(html_str).map_err(|e| OgunError::Processing(format!("HTML->MD failed: {e}")))
}

/// Extract plain text paragraphs from a `.docx` archive in pure Rust.
pub fn docx_to_text(docx_bytes: &[u8]) -> Result<String> {
    let mut archive = ZipArchive::new(Cursor::new(docx_bytes))
        .map_err(|e| OgunError::UnsupportedFormat(format!("Not a valid DOCX archive: {e}")))?;
    let mut xml_str = String::new();
    {
        let mut doc = archive.by_name("word/document.xml").map_err(|_| {
            OgunError::UnsupportedFormat("DOCX missing word/document.xml".to_string())
        })?;
        doc.read_to_string(&mut xml_str)?;
    }

    let mut reader = XmlReader::from_str(&xml_str);
    let mut paragraphs = Vec::new();
    let mut current = String::new();

    loop {
        match reader.read_event() {
            Ok(Event::Text(t)) => {
                if let Ok(s) = t.unescape() {
                    current.push_str(&s);
                }
            }
            Ok(Event::End(e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                if name.ends_with(":p") || name == "p" {
                    if !current.trim().is_empty() {
                        paragraphs.push(current.trim().to_string());
                    }
                    current.clear();
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(OgunError::InvalidInput(format!("Corrupt DOCX XML: {e}"))),
            _ => {}
        }
    }
    if !current.trim().is_empty() {
        paragraphs.push(current.trim().to_string());
    }
    Ok(paragraphs.join("\n\n"))
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Generate a valid OOXML `.docx` file from plain text or Markdown paragraphs in pure Rust.
pub fn text_to_docx(text: &str) -> Result<Vec<u8>> {
    let mut buf = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut buf);
        let opts =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

        zip.start_file("[Content_Types].xml", opts)
            .map_err(|e| OgunError::Processing(e.to_string()))?;
        zip.write_all(
            br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"#,
        )?;

        zip.start_file("_rels/.rels", opts)
            .map_err(|e| OgunError::Processing(e.to_string()))?;
        zip.write_all(
            br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#,
        )?;

        let mut body = String::new();
        for line in text.lines() {
            let escaped = xml_escape(line);
            body.push_str(&format!(
                "<w:p><w:r><w:t xml:space=\"preserve\">{escaped}</w:t></w:r></w:p>"
            ));
        }

        let doc_xml = format!(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>{body}</w:body>
</w:document>"#
        );

        zip.start_file("word/document.xml", opts)
            .map_err(|e| OgunError::Processing(e.to_string()))?;
        zip.write_all(doc_xml.as_bytes())?;
        zip.finish()
            .map_err(|e| OgunError::Processing(e.to_string()))?;
    }
    Ok(buf.into_inner())
}

fn pdf_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '(' => out.push_str("\\("),
            ')' => out.push_str("\\)"),
            c if c.is_ascii() && !c.is_ascii_control() => out.push(c),
            _ => out.push('?'),
        }
    }
    out
}

/// Generate a clean multi-page PDF 1.4 document from Markdown / plain text using standard Helvetica.
pub fn markdown_to_pdf(text: &str) -> Vec<u8> {
    let max_chars = 84usize;
    let mut wrapped: Vec<(bool, String)> = Vec::new();
    for raw in text.lines() {
        let is_heading = raw.starts_with('#');
        let cleaned = raw.trim_start_matches('#').trim();
        if cleaned.is_empty() {
            wrapped.push((false, String::new()));
            continue;
        }
        let mut current = String::new();
        for word in cleaned.split_whitespace() {
            if !current.is_empty() && current.len() + 1 + word.len() > max_chars {
                wrapped.push((is_heading, current));
                current = word.to_string();
            } else {
                if !current.is_empty() {
                    current.push(' ');
                }
                current.push_str(word);
            }
        }
        if !current.is_empty() {
            wrapped.push((is_heading, current));
        }
    }
    if wrapped.is_empty() {
        wrapped.push((false, String::new()));
    }

    let lines_per_page = 46usize;
    let pages: Vec<&[(bool, String)]> = wrapped.chunks(lines_per_page).collect();
    let num_pages = pages.len();

    // Object numbering:
    // 1: Catalog, 2: Pages, 3: Font Helvetica, 4: Font Helvetica-Bold
    // For page i (0..num_pages): page obj = 5 + i*2, content obj = 6 + i*2
    let mut objects: Vec<Vec<u8>> = Vec::new();
    objects.push(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n".to_vec());

    let kids = (0..num_pages)
        .map(|i| format!("{} 0 R", 5 + i * 2))
        .collect::<Vec<_>>()
        .join(" ");
    objects.push(
        format!("2 0 obj\n<< /Type /Pages /Kids [ {kids} ] /Count {num_pages} >>\nendobj\n")
            .into_bytes(),
    );
    objects.push(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n".to_vec(),
    );
    objects.push(
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n".to_vec(),
    );

    for (i, page_lines) in pages.iter().enumerate() {
        let page_id = 5 + i * 2;
        let content_id = 6 + i * 2;
        let mut stream = String::from("BT\n");
        let mut y = 760i32;
        for (is_heading, line) in *page_lines {
            let font = if *is_heading {
                "/F2 14 Tf"
            } else {
                "/F1 11 Tf"
            };
            stream.push_str(&format!(
                "{font} 1 0 0 1 50 {y} Tm ({}) Tj\n",
                pdf_escape(line)
            ));
            y -= if *is_heading { 20 } else { 15 };
        }
        stream.push_str("ET\n");

        objects.push(
            format!(
                "{page_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {content_id} 0 R >>\nendobj\n"
            )
            .into_bytes(),
        );
        objects.push(
            format!(
                "{content_id} 0 obj\n<< /Length {} >>\nstream\n{stream}endstream\nendobj\n",
                stream.len()
            )
            .into_bytes(),
        );
    }

    let mut pdf = Vec::new();
    pdf.extend_from_slice(b"%PDF-1.4\n");
    let mut offsets = Vec::with_capacity(objects.len());
    for obj in &objects {
        offsets.push(pdf.len());
        pdf.extend_from_slice(obj);
    }
    let xref_offset = pdf.len();
    pdf.extend_from_slice(
        format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1).as_bytes(),
    );
    for off in offsets {
        pdf.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
    }
    pdf.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n",
            objects.len() + 1
        )
        .as_bytes(),
    );
    pdf
}

pub fn convert_document(
    input: &[u8],
    from: DocumentFormat,
    to: DocumentFormat,
) -> Result<BinaryOutput> {
    // Normalize to intermediate markdown/text
    let text = match from {
        DocumentFormat::Txt | DocumentFormat::Markdown => String::from_utf8(input.to_vec())
            .map_err(|e| OgunError::InvalidInput(format!("Input is not valid UTF-8: {e}")))?,
        DocumentFormat::Html => {
            let html_str = String::from_utf8(input.to_vec())
                .map_err(|e| OgunError::InvalidInput(format!("HTML is not valid UTF-8: {e}")))?;
            html_to_markdown(&html_str)?
        }
        DocumentFormat::Docx => docx_to_text(input)?,
        DocumentFormat::Pdf => {
            return Err(OgunError::UnsupportedFormat(
                "PDF text extraction is handled by the PDF tool suite".to_string(),
            ));
        }
    };

    let (bytes, mime, ext) = match to {
        DocumentFormat::Txt => {
            let plain = if matches!(from, DocumentFormat::Markdown) {
                text.replace(['#', '*', '`'], "")
            } else {
                text
            };
            (plain.into_bytes(), "text/plain;charset=utf-8", "txt")
        }
        DocumentFormat::Markdown => (text.into_bytes(), "text/markdown;charset=utf-8", "md"),
        DocumentFormat::Html => (
            markdown_to_html(&text).into_bytes(),
            "text/html;charset=utf-8",
            "html",
        ),
        DocumentFormat::Docx => (
            text_to_docx(&text)?,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "docx",
        ),
        DocumentFormat::Pdf => (markdown_to_pdf(&text), "application/pdf", "pdf"),
    };

    Ok(BinaryOutput::new(bytes, mime, ext).with_stat("inputBytes", input.len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_markdown_html_docx_and_pdf() {
        let md = b"# Hello Ogun\n\nThis is **local** conversion.";
        let html = convert_document(md, DocumentFormat::Markdown, DocumentFormat::Html).unwrap();
        assert!(
            String::from_utf8(html.bytes.clone())
                .unwrap()
                .contains("<h1>Hello Ogun</h1>")
        );

        let back_md =
            convert_document(&html.bytes, DocumentFormat::Html, DocumentFormat::Markdown).unwrap();
        assert!(
            String::from_utf8(back_md.bytes)
                .unwrap()
                .contains("Hello Ogun")
        );

        let docx = convert_document(md, DocumentFormat::Markdown, DocumentFormat::Docx).unwrap();
        let extracted = docx_to_text(&docx.bytes).unwrap();
        assert!(extracted.contains("Hello Ogun"));

        let pdf = convert_document(md, DocumentFormat::Markdown, DocumentFormat::Pdf).unwrap();
        assert!(pdf.bytes.starts_with(b"%PDF-1.4"));
    }
}
