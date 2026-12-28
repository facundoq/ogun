use ogun_common::{BinaryOutput, OgunError, Result};
use pulldown_cmark::{Event as MdEvent, HeadingLevel, Options, Parser, Tag, TagEnd, html};
use quick_xml::{Reader as XmlReader, events::Event};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Cursor, Read, Write};
use unicode_normalization::UnicodeNormalization;
use zip::{ZipArchive, ZipWriter, write::SimpleFileOptions};

/// Supported document conversion formats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DocumentFormat {
    /// Plain UTF-8 text.
    Txt,
    /// Markdown markup.
    Markdown,
    /// HTML markup.
    Html,
    /// Word OOXML document (`.docx`).
    Docx,
    /// Portable Document Format (`.pdf`).
    Pdf,
}

impl std::fmt::Display for DocumentFormat {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let label = match self {
            Self::Txt => "txt",
            Self::Markdown => "markdown",
            Self::Html => "html",
            Self::Docx => "docx",
            Self::Pdf => "pdf",
        };
        f.write_str(label)
    }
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
enum TextAlign {
    #[default]
    Left,
    Center,
    Right,
    Justify,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
struct RunStyle {
    bold: bool,
    italic: bool,
    underline: bool,
    code: bool,
    font_size_pt: Option<u16>,
    color_rgb: Option<(u8, u8, u8)>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct TextRun {
    text: String,
    style: RunStyle,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum ListKind {
    Bullet,
    Numbered(usize),
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum DocBlock {
    Paragraph {
        runs: Vec<TextRun>,
        heading: Option<u8>,
        align: TextAlign,
        list: Option<(ListKind, u8)>,
        quote: bool,
        space_before_pt: Option<u16>,
        space_after_pt: Option<u16>,
    },
    Table {
        rows: Vec<Vec<Vec<TextRun>>>,
    },
    HorizontalRule,
    PageBreak,
}

/// Renders Markdown text to HTML using CommonMark extensions.
#[must_use]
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

/// Converts HTML markup into normalized Markdown.
pub fn html_to_markdown(html_str: &str) -> Result<String> {
    htmd::convert(html_str).map_err(|e| OgunError::Processing(format!("HTML->MD failed: {e}")))
}

// ── DOCX Parser (preserving headings, inline styles, lists, alignment, tables, accents) ──

#[derive(Debug, Clone, Default)]
struct DocxStyleDef {
    name: Option<String>,
    based_on: Option<String>,
    heading: Option<u8>,
    align: Option<TextAlign>,
    bold: Option<bool>,
    italic: Option<bool>,
    underline: Option<bool>,
    font_size_pt: Option<u16>,
    color_rgb: Option<(u8, u8, u8)>,
    monospace: Option<bool>,
    space_before_pt: Option<u16>,
    space_after_pt: Option<u16>,
}

fn local_xml_name(raw: &[u8]) -> &[u8] {
    match raw.iter().rposition(|&b| b == b':') {
        Some(idx) => &raw[idx + 1..],
        None => raw,
    }
}

fn xml_attr_val(e: &quick_xml::events::BytesStart<'_>, target: &[u8]) -> Option<String> {
    for attr in e.attributes().flatten() {
        if local_xml_name(attr.key.as_ref()) == target {
            if let Ok(val) = attr.unescape_value() {
                return Some(val.into_owned());
            }
            return Some(String::from_utf8_lossy(&attr.value).into_owned());
        }
    }
    None
}

fn parse_bool_toggle(val: Option<&str>) -> bool {
    !matches!(
        val.map(|s| s.trim().to_ascii_lowercase()).as_deref(),
        Some("0") | Some("false") | Some("off") | Some("none")
    )
}

fn parse_hex_rgb(val: &str) -> Option<(u8, u8, u8)> {
    let trimmed = val.trim().trim_start_matches('#');
    if trimmed.len() != 6 || trimmed.eq_ignore_ascii_case("auto") {
        return None;
    }
    let r = u8::from_str_radix(&trimmed[0..2], 16).ok()?;
    let g = u8::from_str_radix(&trimmed[2..4], 16).ok()?;
    let b = u8::from_str_radix(&trimmed[4..6], 16).ok()?;
    Some((r, g, b))
}

fn parse_align_str(val: &str) -> Option<TextAlign> {
    match val.trim().to_ascii_lowercase().as_str() {
        "center" => Some(TextAlign::Center),
        "right" | "end" => Some(TextAlign::Right),
        "both" | "distribute" => Some(TextAlign::Justify),
        "left" | "start" => Some(TextAlign::Left),
        _ => None,
    }
}

fn detect_heading_from_style_label(label: &str) -> Option<u8> {
    let norm: String = label
        .nfc()
        .collect::<String>()
        .to_lowercase()
        .replace(['í', 'ì', 'î', 'ï'], "i")
        .replace(['á', 'à', 'â', 'ä'], "a")
        .replace(['é', 'è', 'ê', 'ë'], "e")
        .replace(['ó', 'ò', 'ô', 'ö'], "o")
        .replace(['ú', 'ù', 'û', 'ü'], "u");
    let compact: String = norm.chars().filter(char::is_ascii_alphanumeric).collect();
    if compact == "title" || compact == "titulo" || compact == "ttulo" {
        return Some(1);
    }
    if compact == "subtitle" || compact == "subtitulo" || compact == "subttulo" {
        return Some(2);
    }
    for prefix in [
        "heading",
        "titulo",
        "ttulo",
        "encabezado",
        "titre",
        "uberschrift",
    ] {
        if let Some(rest) = compact.strip_prefix(prefix)
            && let Ok(n) = rest.parse::<u8>()
            && (1..=6).contains(&n)
        {
            return Some(n);
        }
    }
    None
}

fn is_monospace_font(name: &str) -> bool {
    let low = name.to_ascii_lowercase();
    low.contains("courier")
        || low.contains("consolas")
        || low.contains("menlo")
        || low.contains("monaco")
        || low.contains("mono")
        || low.contains("fira code")
}

fn parse_docx_styles(xml_str: &str) -> HashMap<String, DocxStyleDef> {
    let mut styles = HashMap::new();
    let mut reader = XmlReader::from_str(xml_str);
    let mut current_id: Option<String> = None;
    let mut current = DocxStyleDef::default();

    loop {
        match reader.read_event() {
            Ok(Event::Start(ref e)) | Ok(Event::Empty(ref e)) => {
                let qname = e.name();
                let tag = local_xml_name(qname.as_ref());
                match tag {
                    b"style" => {
                        current_id = xml_attr_val(e, b"styleId");
                        current = DocxStyleDef::default();
                        if let Some(ref sid) = current_id {
                            current.heading = detect_heading_from_style_label(sid);
                        }
                    }
                    b"name" if current_id.is_some() => {
                        if let Some(v) = xml_attr_val(e, b"val") {
                            if current.heading.is_none() {
                                current.heading = detect_heading_from_style_label(&v);
                            }
                            current.name = Some(v);
                        }
                    }
                    b"basedOn" if current_id.is_some() => {
                        current.based_on = xml_attr_val(e, b"val");
                    }
                    b"outlineLvl" if current_id.is_some() => {
                        if let Some(v) = xml_attr_val(e, b"val")
                            && let Ok(lvl) = v.parse::<u8>()
                            && lvl < 6
                        {
                            current.heading = Some(lvl + 1);
                        }
                    }
                    b"jc" if current_id.is_some() => {
                        if let Some(v) = xml_attr_val(e, b"val") {
                            current.align = parse_align_str(&v);
                        }
                    }
                    b"spacing" if current_id.is_some() => {
                        if let Some(v) = xml_attr_val(e, b"before")
                            && let Ok(twips) = v.parse::<u32>()
                        {
                            current.space_before_pt = Some((twips / 20).min(72) as u16);
                        }
                        if let Some(v) = xml_attr_val(e, b"after")
                            && let Ok(twips) = v.parse::<u32>()
                        {
                            current.space_after_pt = Some((twips / 20).min(72) as u16);
                        }
                    }
                    b"b" if current_id.is_some() => {
                        let val = xml_attr_val(e, b"val");
                        current.bold = Some(parse_bool_toggle(val.as_deref()));
                    }
                    b"i" if current_id.is_some() => {
                        let val = xml_attr_val(e, b"val");
                        current.italic = Some(parse_bool_toggle(val.as_deref()));
                    }
                    b"u" if current_id.is_some() => {
                        let val = xml_attr_val(e, b"val");
                        current.underline = Some(parse_bool_toggle(val.as_deref()));
                    }
                    b"sz" if current_id.is_some() => {
                        if let Some(v) = xml_attr_val(e, b"val")
                            && let Ok(hp) = v.parse::<u16>()
                            && hp >= 8
                        {
                            current.font_size_pt = Some((hp / 2).clamp(7, 48));
                        }
                    }
                    b"color" if current_id.is_some() => {
                        if let Some(v) = xml_attr_val(e, b"val") {
                            current.color_rgb = parse_hex_rgb(&v);
                        }
                    }
                    b"rFonts" if current_id.is_some() => {
                        if let Some(v) =
                            xml_attr_val(e, b"ascii").or_else(|| xml_attr_val(e, b"hAnsi"))
                        {
                            current.monospace = Some(is_monospace_font(&v));
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::End(ref e)) => {
                if local_xml_name(e.name().as_ref()) == b"style"
                    && let Some(id) = current_id.take()
                {
                    styles.insert(id, std::mem::take(&mut current));
                }
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    styles
}

fn resolve_style(styles: &HashMap<String, DocxStyleDef>, style_id: &str) -> DocxStyleDef {
    let mut chain = Vec::new();
    let mut cur_id = Some(style_id.to_string());
    let mut depth = 0;
    while let Some(id) = cur_id {
        if depth > 8 {
            break;
        }
        depth += 1;
        if let Some(def) = styles.get(&id) {
            chain.push(def);
            cur_id = def.based_on.clone();
        } else {
            break;
        }
    }
    let mut merged = DocxStyleDef::default();
    if let Some(h) = detect_heading_from_style_label(style_id) {
        merged.heading = Some(h);
    }
    for def in chain.into_iter().rev() {
        if def.name.is_some() {
            merged.name = def.name.clone();
        }
        if def.heading.is_some() {
            merged.heading = def.heading;
        }
        if def.align.is_some() {
            merged.align = def.align;
        }
        if def.bold.is_some() {
            merged.bold = def.bold;
        }
        if def.italic.is_some() {
            merged.italic = def.italic;
        }
        if def.underline.is_some() {
            merged.underline = def.underline;
        }
        if def.font_size_pt.is_some() {
            merged.font_size_pt = def.font_size_pt;
        }
        if def.color_rgb.is_some() {
            merged.color_rgb = def.color_rgb;
        }
        if def.monospace.is_some() {
            merged.monospace = def.monospace;
        }
        if def.space_before_pt.is_some() {
            merged.space_before_pt = def.space_before_pt;
        }
        if def.space_after_pt.is_some() {
            merged.space_after_pt = def.space_after_pt;
        }
    }
    merged
}

/// Maps (numId, ilvl) -> true if ordered (numbered), false if bullet.
fn parse_docx_numbering(xml_str: &str) -> HashMap<(String, u8), bool> {
    let mut abstract_fmts: HashMap<(String, u8), bool> = HashMap::new();
    let mut num_to_abstract: HashMap<String, String> = HashMap::new();

    let mut reader = XmlReader::from_str(xml_str);
    let mut cur_abstract: Option<String> = None;
    let mut cur_ilvl: Option<u8> = None;
    let mut cur_num_id: Option<String> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(ref e)) | Ok(Event::Empty(ref e)) => {
                let qname = e.name();
                let tag = local_xml_name(qname.as_ref());
                match tag {
                    b"abstractNum" => {
                        cur_abstract = xml_attr_val(e, b"abstractNumId");
                    }
                    b"lvl" if cur_abstract.is_some() => {
                        cur_ilvl = xml_attr_val(e, b"ilvl").and_then(|v| v.parse::<u8>().ok());
                    }
                    b"numFmt" if cur_abstract.is_some() && cur_ilvl.is_some() => {
                        if let (Some(abs_id), Some(ilvl), Some(fmt)) =
                            (&cur_abstract, cur_ilvl, xml_attr_val(e, b"val"))
                        {
                            let is_ordered = !fmt.eq_ignore_ascii_case("bullet")
                                && !fmt.eq_ignore_ascii_case("none");
                            abstract_fmts.insert((abs_id.clone(), ilvl), is_ordered);
                        }
                    }
                    b"num" => {
                        cur_num_id = xml_attr_val(e, b"numId");
                    }
                    b"abstractNumId" if cur_num_id.is_some() => {
                        if let (Some(nid), Some(abs_id)) = (&cur_num_id, xml_attr_val(e, b"val")) {
                            num_to_abstract.insert(nid.clone(), abs_id);
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::End(ref e)) => match local_xml_name(e.name().as_ref()) {
                b"abstractNum" => {
                    cur_abstract = None;
                    cur_ilvl = None;
                }
                b"lvl" => cur_ilvl = None,
                b"num" => cur_num_id = None,
                _ => {}
            },
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }

    let mut result = HashMap::new();
    for (num_id, abs_id) in num_to_abstract {
        for ((a, lvl), ordered) in &abstract_fmts {
            if *a == abs_id {
                result.insert((num_id.clone(), *lvl), *ordered);
            }
        }
    }
    result
}

fn push_run(runs: &mut Vec<TextRun>, text: &str, style: &RunStyle) {
    if text.is_empty() {
        return;
    }
    let normalized: String = text.nfc().collect();
    if let Some(last) = runs.last_mut()
        && last.style == *style
    {
        last.text.push_str(&normalized);
        return;
    }
    runs.push(TextRun {
        text: normalized,
        style: style.clone(),
    });
}

const MAX_DOCX_XML_BYTES: u64 = 64 * 1024 * 1024; // 64 MiB

fn read_zip_string_bounded<R: Read>(reader: R, max_bytes: u64) -> Result<String> {
    let mut buf = Vec::new();
    reader
        .take(max_bytes.saturating_add(1))
        .read_to_end(&mut buf)?;
    if (buf.len() as u64) > max_bytes {
        return Err(OgunError::InvalidInput(format!(
            "DOCX XML entry exceeds maximum allowed size of {max_bytes} bytes"
        )));
    }
    String::from_utf8(buf)
        .map_err(|e| OgunError::InvalidInput(format!("DOCX XML is not valid UTF-8: {e}")))
}

fn parse_docx_blocks(docx_bytes: &[u8]) -> Result<Vec<DocBlock>> {
    let mut archive = ZipArchive::new(Cursor::new(docx_bytes))
        .map_err(|e| OgunError::UnsupportedFormat(format!("Not a valid DOCX archive: {e}")))?;

    let styles_map = archive
        .by_name("word/styles.xml")
        .ok()
        .and_then(|f| {
            read_zip_string_bounded(f, MAX_DOCX_XML_BYTES)
                .ok()
                .map(|s| parse_docx_styles(&s))
        })
        .unwrap_or_default();

    let numbering_map = archive
        .by_name("word/numbering.xml")
        .ok()
        .and_then(|f| {
            read_zip_string_bounded(f, MAX_DOCX_XML_BYTES)
                .ok()
                .map(|s| parse_docx_numbering(&s))
        })
        .unwrap_or_default();

    let xml_str = {
        let doc = archive.by_name("word/document.xml").map_err(|_| {
            OgunError::UnsupportedFormat("DOCX missing word/document.xml".to_string())
        })?;
        read_zip_string_bounded(doc, MAX_DOCX_XML_BYTES)?
    };

    let mut reader = XmlReader::from_str(&xml_str);
    let mut blocks: Vec<DocBlock> = Vec::new();
    let mut list_counters: HashMap<(String, u8), usize> = HashMap::new();

    // Table state
    let mut in_table = false;
    let mut table_rows: Vec<Vec<Vec<TextRun>>> = Vec::new();
    let mut cur_row: Vec<Vec<TextRun>> = Vec::new();
    let mut cur_cell_runs: Vec<TextRun> = Vec::new();
    let mut in_cell = false;

    // Paragraph state
    let mut in_p = false;
    let mut in_ppr = false;
    let mut p_runs: Vec<TextRun> = Vec::new();
    let mut p_style_id: Option<String> = None;
    let mut p_align: Option<TextAlign> = None;
    let mut p_outline_lvl: Option<u8> = None;
    let mut p_num_id: Option<String> = None;
    let mut p_ilvl: u8 = 0;
    let mut p_space_before: Option<u16> = None;
    let mut p_space_after: Option<u16> = None;
    let mut p_page_break_before = false;
    let mut p_has_bottom_border = false;

    // Run state
    let mut in_r = false;
    let mut in_rpr = false;
    let mut in_t = false;
    let mut skip_depth: usize = 0;
    let mut r_style = RunStyle::default();
    let mut r_explicit_bold: Option<bool> = None;
    let mut r_explicit_italic: Option<bool> = None;
    let mut r_explicit_underline: Option<bool> = None;
    let mut r_explicit_code: Option<bool> = None;
    let mut r_explicit_size: Option<u16> = None;
    let mut r_explicit_color: Option<(u8, u8, u8)> = None;
    let mut r_char_style_id: Option<String> = None;

    let build_effective_run_style = |p_style: &DocxStyleDef,
                                     char_style_id: &Option<String>,
                                     eb: Option<bool>,
                                     ei: Option<bool>,
                                     eu: Option<bool>,
                                     ec: Option<bool>,
                                     es: Option<u16>,
                                     ecol: Option<(u8, u8, u8)>|
     -> RunStyle {
        let cs = char_style_id
            .as_deref()
            .map(|id| resolve_style(&styles_map, id))
            .unwrap_or_default();
        RunStyle {
            bold: eb.or(cs.bold).or(p_style.bold).unwrap_or(false),
            italic: ei.or(cs.italic).or(p_style.italic).unwrap_or(false),
            underline: eu.or(cs.underline).or(p_style.underline).unwrap_or(false),
            code: ec.or(cs.monospace).or(p_style.monospace).unwrap_or(false),
            font_size_pt: es.or(cs.font_size_pt).or(p_style.font_size_pt),
            color_rgb: ecol.or(cs.color_rgb).or(p_style.color_rgb),
        }
    };

    loop {
        match reader.read_event() {
            Ok(Event::Start(ref e)) => {
                let qname = e.name();
                let tag = local_xml_name(qname.as_ref());
                if skip_depth > 0 {
                    skip_depth += 1;
                    continue;
                }
                if matches!(tag, b"instrText" | b"delText" | b"fldData" | b"Fallback") {
                    skip_depth = 1;
                    continue;
                }
                match tag {
                    b"tbl" if !in_table => {
                        in_table = true;
                        table_rows.clear();
                    }
                    b"tr" if in_table => {
                        cur_row.clear();
                    }
                    b"tc" if in_table => {
                        in_cell = true;
                        cur_cell_runs.clear();
                    }
                    b"p" => {
                        in_p = true;
                        in_ppr = false;
                        p_runs.clear();
                        p_style_id = None;
                        p_align = None;
                        p_outline_lvl = None;
                        p_num_id = None;
                        p_ilvl = 0;
                        p_space_before = None;
                        p_space_after = None;
                        p_page_break_before = false;
                        p_has_bottom_border = false;
                    }
                    b"pPr" if in_p => in_ppr = true,
                    b"r" if in_p => {
                        in_r = true;
                        in_rpr = false;
                        r_explicit_bold = None;
                        r_explicit_italic = None;
                        r_explicit_underline = None;
                        r_explicit_code = None;
                        r_explicit_size = None;
                        r_explicit_color = None;
                        r_char_style_id = None;
                        let ps = p_style_id
                            .as_deref()
                            .map(|id| resolve_style(&styles_map, id))
                            .unwrap_or_default();
                        r_style = build_effective_run_style(
                            &ps, &None, None, None, None, None, None, None,
                        );
                    }
                    b"rPr" if in_r => in_rpr = true,
                    b"t" if in_r => {
                        let ps = p_style_id
                            .as_deref()
                            .map(|id| resolve_style(&styles_map, id))
                            .unwrap_or_default();
                        r_style = build_effective_run_style(
                            &ps,
                            &r_char_style_id,
                            r_explicit_bold,
                            r_explicit_italic,
                            r_explicit_underline,
                            r_explicit_code,
                            r_explicit_size,
                            r_explicit_color,
                        );
                        in_t = true;
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(ref e)) => {
                if skip_depth > 0 {
                    continue;
                }
                let qname = e.name();
                let tag = local_xml_name(qname.as_ref());
                if in_ppr && !in_r {
                    match tag {
                        b"pStyle" => p_style_id = xml_attr_val(e, b"val"),
                        b"jc" => {
                            if let Some(v) = xml_attr_val(e, b"val") {
                                p_align = parse_align_str(&v);
                            }
                        }
                        b"outlineLvl" => {
                            if let Some(v) = xml_attr_val(e, b"val")
                                && let Ok(lvl) = v.parse::<u8>()
                                && lvl < 6
                            {
                                p_outline_lvl = Some(lvl + 1);
                            }
                        }
                        b"numId" => {
                            if let Some(v) = xml_attr_val(e, b"val")
                                && v != "0"
                            {
                                p_num_id = Some(v);
                            }
                        }
                        b"ilvl" => {
                            if let Some(v) = xml_attr_val(e, b"val")
                                && let Ok(lvl) = v.parse::<u8>()
                            {
                                p_ilvl = lvl.min(4);
                            }
                        }
                        b"spacing" => {
                            if let Some(v) = xml_attr_val(e, b"before")
                                && let Ok(twips) = v.parse::<u32>()
                            {
                                p_space_before = Some((twips / 20).min(72) as u16);
                            }
                            if let Some(v) = xml_attr_val(e, b"after")
                                && let Ok(twips) = v.parse::<u32>()
                            {
                                p_space_after = Some((twips / 20).min(72) as u16);
                            }
                        }
                        b"pageBreakBefore" => {
                            let v = xml_attr_val(e, b"val");
                            p_page_break_before = parse_bool_toggle(v.as_deref());
                        }
                        b"bottom" => {
                            let v = xml_attr_val(e, b"val");
                            if parse_bool_toggle(v.as_deref()) {
                                p_has_bottom_border = true;
                            }
                        }
                        _ => {}
                    }
                } else if in_rpr {
                    match tag {
                        b"rStyle" => r_char_style_id = xml_attr_val(e, b"val"),
                        b"b" => {
                            let v = xml_attr_val(e, b"val");
                            r_explicit_bold = Some(parse_bool_toggle(v.as_deref()));
                        }
                        b"i" => {
                            let v = xml_attr_val(e, b"val");
                            r_explicit_italic = Some(parse_bool_toggle(v.as_deref()));
                        }
                        b"u" => {
                            let v = xml_attr_val(e, b"val");
                            r_explicit_underline = Some(parse_bool_toggle(v.as_deref()));
                        }
                        b"sz" => {
                            if let Some(v) = xml_attr_val(e, b"val")
                                && let Ok(hp) = v.parse::<u16>()
                                && hp >= 8
                            {
                                r_explicit_size = Some((hp / 2).clamp(7, 48));
                            }
                        }
                        b"color" => {
                            if let Some(v) = xml_attr_val(e, b"val") {
                                r_explicit_color = parse_hex_rgb(&v);
                            }
                        }
                        b"rFonts" => {
                            if let Some(v) =
                                xml_attr_val(e, b"ascii").or_else(|| xml_attr_val(e, b"hAnsi"))
                            {
                                r_explicit_code = Some(is_monospace_font(&v));
                            }
                        }
                        _ => {}
                    }
                } else if in_r {
                    match tag {
                        b"br" => {
                            if xml_attr_val(e, b"type").as_deref() == Some("page") {
                                if !in_cell {
                                    blocks.push(DocBlock::PageBreak);
                                }
                            } else {
                                push_run(&mut p_runs, "\n", &r_style);
                            }
                        }
                        b"cr" => push_run(&mut p_runs, "\n", &r_style),
                        b"tab" => push_run(&mut p_runs, "    ", &r_style),
                        _ => {}
                    }
                }
            }
            Ok(Event::Text(ref t)) => {
                if skip_depth == 0
                    && in_t
                    && let Ok(s) = t.unescape()
                {
                    push_run(&mut p_runs, &s, &r_style);
                }
            }
            Ok(Event::End(ref e)) => {
                if skip_depth > 0 {
                    skip_depth -= 1;
                    continue;
                }
                let qname = e.name();
                let tag = local_xml_name(qname.as_ref());
                match tag {
                    b"t" => in_t = false,
                    b"rPr" => in_rpr = false,
                    b"r" => {
                        in_r = false;
                        in_rpr = false;
                        in_t = false;
                    }
                    b"pPr" => in_ppr = false,
                    b"p" if in_p => {
                        in_p = false;
                        in_ppr = false;
                        let ps = p_style_id
                            .as_deref()
                            .map(|id| resolve_style(&styles_map, id))
                            .unwrap_or_default();
                        let has_text = p_runs.iter().any(|r| !r.text.trim().is_empty());

                        if in_cell {
                            if has_text {
                                if !cur_cell_runs.is_empty() {
                                    push_run(&mut cur_cell_runs, "\n", &RunStyle::default());
                                }
                                cur_cell_runs.append(&mut p_runs);
                            }
                        } else {
                            if p_page_break_before {
                                blocks.push(DocBlock::PageBreak);
                            }
                            if !has_text {
                                if p_has_bottom_border {
                                    blocks.push(DocBlock::HorizontalRule);
                                }
                            } else {
                                let heading = p_outline_lvl.or(ps.heading);
                                let align = p_align.or(ps.align).unwrap_or(TextAlign::Left);
                                let list = p_num_id.as_ref().map(|nid| {
                                    let ordered = numbering_map
                                        .get(&(nid.clone(), p_ilvl))
                                        .copied()
                                        .unwrap_or(false);
                                    if ordered {
                                        let entry =
                                            list_counters.entry((nid.clone(), p_ilvl)).or_insert(0);
                                        *entry += 1;
                                        (ListKind::Numbered(*entry), p_ilvl)
                                    } else {
                                        (ListKind::Bullet, p_ilvl)
                                    }
                                });
                                let is_quote = p_style_id.as_deref().is_some_and(|s| {
                                    let l = s.to_ascii_lowercase();
                                    l.contains("quote") || l.contains("cita")
                                });
                                blocks.push(DocBlock::Paragraph {
                                    runs: std::mem::take(&mut p_runs),
                                    heading,
                                    align,
                                    list,
                                    quote: is_quote,
                                    space_before_pt: p_space_before.or(ps.space_before_pt),
                                    space_after_pt: p_space_after.or(ps.space_after_pt),
                                });
                            }
                        }
                    }
                    b"tc" if in_cell => {
                        in_cell = false;
                        cur_row.push(std::mem::take(&mut cur_cell_runs));
                    }
                    b"tr" if in_table && !cur_row.is_empty() => {
                        table_rows.push(std::mem::take(&mut cur_row));
                    }
                    b"tbl" if in_table => {
                        in_table = false;
                        if !table_rows.is_empty() {
                            blocks.push(DocBlock::Table {
                                rows: std::mem::take(&mut table_rows),
                            });
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(OgunError::InvalidInput(format!("Corrupt DOCX XML: {e}"))),
            _ => {}
        }
    }

    Ok(blocks)
}

fn runs_to_plain(runs: &[TextRun]) -> String {
    let mut out = String::new();
    for r in runs {
        out.push_str(&r.text);
    }
    out
}

fn runs_to_markdown(runs: &[TextRun]) -> String {
    let mut out = String::new();
    for r in runs {
        if r.text.is_empty() {
            continue;
        }
        let trimmed = r.text.trim();
        if trimmed.is_empty() {
            out.push_str(&r.text);
            continue;
        }
        let lead_len = r.text.len() - r.text.trim_start().len();
        let trail_len = r.text.len() - r.text.trim_end().len();
        let lead = &r.text[..lead_len];
        let trail = &r.text[r.text.len() - trail_len..];

        out.push_str(lead);
        if r.style.code {
            out.push('`');
            out.push_str(trimmed);
            out.push('`');
        } else if r.style.bold && r.style.italic {
            out.push_str("***");
            out.push_str(trimmed);
            out.push_str("***");
        } else if r.style.bold {
            out.push_str("**");
            out.push_str(trimmed);
            out.push_str("**");
        } else if r.style.italic {
            out.push('*');
            out.push_str(trimmed);
            out.push('*');
        } else {
            out.push_str(trimmed);
        }
        out.push_str(trail);
    }
    out
}

fn blocks_to_markdown(blocks: &[DocBlock]) -> String {
    let mut out_parts = Vec::new();
    for block in blocks {
        match block {
            DocBlock::Paragraph {
                runs,
                heading,
                list,
                quote,
                ..
            } => {
                let text = if heading.is_some() {
                    runs_to_plain(runs).trim().to_string()
                } else {
                    runs_to_markdown(runs).trim().to_string()
                };
                if text.is_empty() {
                    continue;
                }
                if let Some(h) = heading {
                    let hashes = "#".repeat((*h as usize).clamp(1, 6));
                    out_parts.push(format!("{hashes} {text}"));
                } else if let Some((kind, lvl)) = list {
                    let indent = "  ".repeat(*lvl as usize);
                    let marker = match kind {
                        ListKind::Bullet => "-".to_string(),
                        ListKind::Numbered(n) => format!("{n}."),
                    };
                    out_parts.push(format!("{indent}{marker} {text}"));
                } else if *quote {
                    out_parts.push(format!("> {text}"));
                } else {
                    out_parts.push(text);
                }
            }
            DocBlock::Table { rows } => {
                if rows.is_empty() {
                    continue;
                }
                let cols = rows.iter().map(Vec::len).max().unwrap_or(0);
                if cols == 0 {
                    continue;
                }
                let mut lines = Vec::new();
                for (r_idx, row) in rows.iter().enumerate() {
                    let cells: Vec<String> = (0..cols)
                        .map(|c| {
                            row.get(c)
                                .map(|runs| {
                                    runs_to_plain(runs)
                                        .replace('\n', " ")
                                        .replace('|', "\\|")
                                        .trim()
                                        .to_string()
                                })
                                .unwrap_or_default()
                        })
                        .collect();
                    lines.push(format!("| {} |", cells.join(" | ")));
                    if r_idx == 0 {
                        let sep = vec!["---"; cols].join(" | ");
                        lines.push(format!("| {sep} |"));
                    }
                }
                out_parts.push(lines.join("\n"));
            }
            DocBlock::HorizontalRule => out_parts.push("---".to_string()),
            DocBlock::PageBreak => {}
        }
    }
    out_parts.join("\n\n")
}

/// Extract plain text paragraphs from a `.docx` archive in pure Rust.
pub fn docx_to_text(docx_bytes: &[u8]) -> Result<String> {
    let blocks = parse_docx_blocks(docx_bytes)?;
    let mut parts = Vec::new();
    for block in blocks {
        match block {
            DocBlock::Paragraph { runs, list, .. } => {
                let text = runs_to_plain(&runs).trim().to_string();
                if text.is_empty() {
                    continue;
                }
                if let Some((kind, _)) = list {
                    let prefix = match kind {
                        ListKind::Bullet => "• ".to_string(),
                        ListKind::Numbered(n) => format!("{n}. "),
                    };
                    parts.push(format!("{prefix}{text}"));
                } else {
                    parts.push(text);
                }
            }
            DocBlock::Table { rows } => {
                for row in rows {
                    let line = row
                        .iter()
                        .map(|c| runs_to_plain(c).replace('\n', " ").trim().to_string())
                        .collect::<Vec<_>>()
                        .join("\t");
                    if !line.trim().is_empty() {
                        parts.push(line);
                    }
                }
            }
            DocBlock::HorizontalRule | DocBlock::PageBreak => {}
        }
    }
    Ok(parts.join("\n\n"))
}

// ── Markdown Parser -> DocBlock AST ──

fn parse_markdown_blocks(md: &str) -> Vec<DocBlock> {
    let mut opts = Options::empty();
    opts.insert(Options::ENABLE_TABLES);
    opts.insert(Options::ENABLE_STRIKETHROUGH);
    opts.insert(Options::ENABLE_TASKLISTS);

    let parser = Parser::new_ext(md, opts);
    let mut blocks: Vec<DocBlock> = Vec::new();

    let mut cur_runs: Vec<TextRun> = Vec::new();
    let mut cur_heading: Option<u8> = None;
    let mut in_paragraph = false;
    let mut quote_depth = 0usize;
    let mut bold_depth = 0usize;
    let mut italic_depth = 0usize;
    let mut in_code_block = false;
    let mut list_stack: Vec<Option<usize>> = Vec::new(); // None = bullet, Some(next_num) = ordered
    let mut pending_list: Option<(ListKind, u8)> = None;

    // Table state
    let mut in_table = false;
    let mut in_table_head = false;
    let mut table_rows: Vec<Vec<Vec<TextRun>>> = Vec::new();
    let mut cur_row: Vec<Vec<TextRun>> = Vec::new();
    let mut cur_cell: Vec<TextRun> = Vec::new();
    let mut in_cell = false;

    let current_style = |b: usize, i: usize, code: bool, head_cell: bool| RunStyle {
        bold: b > 0 || head_cell,
        italic: i > 0,
        underline: false,
        code,
        font_size_pt: None,
        color_rgb: None,
    };

    let flush_para = |blocks: &mut Vec<DocBlock>,
                      runs: &mut Vec<TextRun>,
                      heading: &mut Option<u8>,
                      list: &mut Option<(ListKind, u8)>,
                      quote_depth: usize| {
        if runs.iter().any(|r| !r.text.trim().is_empty()) {
            blocks.push(DocBlock::Paragraph {
                runs: std::mem::take(runs),
                heading: heading.take(),
                align: TextAlign::Left,
                list: list.take(),
                quote: quote_depth > 0,
                space_before_pt: None,
                space_after_pt: None,
            });
        } else {
            runs.clear();
            *heading = None;
            *list = None;
        }
    };

    for ev in parser {
        match ev {
            MdEvent::Start(tag) => match tag {
                Tag::Heading { level, .. } => {
                    flush_para(
                        &mut blocks,
                        &mut cur_runs,
                        &mut cur_heading,
                        &mut pending_list,
                        quote_depth,
                    );
                    cur_heading = Some(match level {
                        HeadingLevel::H1 => 1,
                        HeadingLevel::H2 => 2,
                        HeadingLevel::H3 => 3,
                        HeadingLevel::H4 => 4,
                        HeadingLevel::H5 => 5,
                        HeadingLevel::H6 => 6,
                    });
                    in_paragraph = true;
                }
                Tag::Paragraph => {
                    in_paragraph = true;
                }
                Tag::BlockQuote(_) => quote_depth += 1,
                Tag::Strong => bold_depth += 1,
                Tag::Emphasis => italic_depth += 1,
                Tag::CodeBlock(_) => {
                    flush_para(
                        &mut blocks,
                        &mut cur_runs,
                        &mut cur_heading,
                        &mut pending_list,
                        quote_depth,
                    );
                    in_code_block = true;
                }
                Tag::List(start) => {
                    flush_para(
                        &mut blocks,
                        &mut cur_runs,
                        &mut cur_heading,
                        &mut pending_list,
                        quote_depth,
                    );
                    list_stack.push(start.map(|s| s as usize));
                }
                Tag::Item => {
                    flush_para(
                        &mut blocks,
                        &mut cur_runs,
                        &mut cur_heading,
                        &mut pending_list,
                        quote_depth,
                    );
                    let lvl = list_stack.len().saturating_sub(1).min(4) as u8;
                    let kind = match list_stack.last_mut() {
                        Some(Some(num)) => {
                            let n = *num;
                            *num += 1;
                            ListKind::Numbered(n)
                        }
                        _ => ListKind::Bullet,
                    };
                    pending_list = Some((kind, lvl));
                    in_paragraph = true;
                }
                Tag::Table(_) => {
                    flush_para(
                        &mut blocks,
                        &mut cur_runs,
                        &mut cur_heading,
                        &mut pending_list,
                        quote_depth,
                    );
                    in_table = true;
                    table_rows.clear();
                }
                Tag::TableHead => {
                    in_table_head = true;
                    cur_row.clear();
                }
                Tag::TableRow => cur_row.clear(),
                Tag::TableCell => {
                    in_cell = true;
                    cur_cell.clear();
                }
                _ => {}
            },
            MdEvent::End(end) => match end {
                TagEnd::Heading(_) | TagEnd::Paragraph | TagEnd::Item => {
                    flush_para(
                        &mut blocks,
                        &mut cur_runs,
                        &mut cur_heading,
                        &mut pending_list,
                        quote_depth,
                    );
                    in_paragraph = false;
                }
                TagEnd::BlockQuote(_) => quote_depth = quote_depth.saturating_sub(1),
                TagEnd::Strong => bold_depth = bold_depth.saturating_sub(1),
                TagEnd::Emphasis => italic_depth = italic_depth.saturating_sub(1),
                TagEnd::CodeBlock => {
                    flush_para(
                        &mut blocks,
                        &mut cur_runs,
                        &mut cur_heading,
                        &mut pending_list,
                        quote_depth,
                    );
                    in_code_block = false;
                }
                TagEnd::List(_) => {
                    list_stack.pop();
                }
                TagEnd::TableCell => {
                    in_cell = false;
                    cur_row.push(std::mem::take(&mut cur_cell));
                }
                TagEnd::TableHead => {
                    in_table_head = false;
                    if !cur_row.is_empty() {
                        table_rows.push(std::mem::take(&mut cur_row));
                    }
                }
                TagEnd::TableRow if !cur_row.is_empty() => {
                    table_rows.push(std::mem::take(&mut cur_row));
                }
                TagEnd::Table => {
                    in_table = false;
                    if !table_rows.is_empty() {
                        blocks.push(DocBlock::Table {
                            rows: std::mem::take(&mut table_rows),
                        });
                    }
                }
                _ => {}
            },
            MdEvent::Text(text) => {
                let st = current_style(bold_depth, italic_depth, in_code_block, in_table_head);
                if in_cell {
                    push_run(&mut cur_cell, &text, &st);
                } else if in_paragraph || in_code_block || !in_table {
                    push_run(&mut cur_runs, &text, &st);
                }
            }
            MdEvent::Code(code) => {
                let st = current_style(bold_depth, italic_depth, true, in_table_head);
                if in_cell {
                    push_run(&mut cur_cell, &code, &st);
                } else {
                    push_run(&mut cur_runs, &code, &st);
                }
            }
            MdEvent::SoftBreak => {
                let st = current_style(bold_depth, italic_depth, in_code_block, in_table_head);
                if in_cell {
                    push_run(&mut cur_cell, " ", &st);
                } else {
                    push_run(&mut cur_runs, " ", &st);
                }
            }
            MdEvent::HardBreak => {
                let st = current_style(bold_depth, italic_depth, in_code_block, in_table_head);
                if in_cell {
                    push_run(&mut cur_cell, "\n", &st);
                } else {
                    push_run(&mut cur_runs, "\n", &st);
                }
            }
            MdEvent::Rule => {
                flush_para(
                    &mut blocks,
                    &mut cur_runs,
                    &mut cur_heading,
                    &mut pending_list,
                    quote_depth,
                );
                blocks.push(DocBlock::HorizontalRule);
            }
            _ => {}
        }
    }

    flush_para(
        &mut blocks,
        &mut cur_runs,
        &mut cur_heading,
        &mut pending_list,
        quote_depth,
    );
    blocks
}

// ── DOCX Generator ──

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

// ── WinAnsiEncoding + Rich Multi-Page PDF Renderer ──

fn char_to_winansi(ch: char) -> Option<u8> {
    let cp = ch as u32;
    if (0x20..=0x7E).contains(&cp) {
        return Some(cp as u8);
    }
    if (0xA0..=0xFF).contains(&cp) {
        return Some(cp as u8);
    }
    match ch {
        '\u{20AC}' => Some(0x80),                                        // €
        '\u{201A}' => Some(0x82),                                        // ‚
        '\u{0192}' => Some(0x83),                                        // ƒ
        '\u{201E}' => Some(0x84),                                        // „
        '\u{2026}' => Some(0x85),                                        // …
        '\u{2020}' => Some(0x86),                                        // †
        '\u{2021}' => Some(0x87),                                        // ‡
        '\u{02C6}' => Some(0x88),                                        // ˆ
        '\u{2030}' => Some(0x89),                                        // ‰
        '\u{0160}' => Some(0x8A),                                        // Š
        '\u{2039}' => Some(0x8B),                                        // ‹
        '\u{0152}' => Some(0x8C),                                        // Œ
        '\u{017D}' => Some(0x8E),                                        // Ž
        '\u{2018}' => Some(0x91),                                        // ‘
        '\u{2019}' => Some(0x92),                                        // ’
        '\u{201C}' => Some(0x93),                                        // “
        '\u{201D}' => Some(0x94),                                        // ”
        '\u{2022}' | '\u{25CF}' | '\u{25AA}' | '\u{25E6}' => Some(0x95), // •
        '\u{2013}' => Some(0x96),                                        // –
        '\u{2014}' => Some(0x97),                                        // —
        '\u{02DC}' => Some(0x98),                                        // ˜
        '\u{2122}' => Some(0x99),                                        // ™
        '\u{0161}' => Some(0x9A),                                        // š
        '\u{203A}' => Some(0x9B),                                        // ›
        '\u{0153}' => Some(0x9C),                                        // œ
        '\u{017E}' => Some(0x9E),                                        // ž
        '\u{0178}' => Some(0x9F),                                        // Ÿ
        '\u{2010}' | '\u{2011}' | '\u{2212}' => Some(b'-'),
        '\u{0009}' => Some(b' '),
        _ => None,
    }
}

fn pdf_escape_winansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.nfc() {
        if matches!(ch, '\u{200B}' | '\u{FEFF}' | '\r') {
            continue;
        }
        match char_to_winansi(ch) {
            Some(b'\\') => out.push_str("\\\\"),
            Some(b'(') => out.push_str("\\("),
            Some(b')') => out.push_str("\\)"),
            Some(b) if (0x20..=0x7E).contains(&b) => out.push(b as char),
            Some(b) => out.push_str(&format!("\\{b:03o}")),
            None => out.push(' '),
        }
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PdfFont {
    Regular,
    Bold,
    Italic,
    BoldItalic,
    Mono,
}

impl PdfFont {
    fn resource_name(self) -> &'static str {
        match self {
            Self::Regular => "/F1",
            Self::Bold => "/F2",
            Self::Italic => "/F3",
            Self::BoldItalic => "/F4",
            Self::Mono => "/F5",
        }
    }

    fn from_style(style: &RunStyle, force_bold: bool) -> Self {
        if style.code {
            return Self::Mono;
        }
        let b = style.bold || force_bold;
        match (b, style.italic) {
            (true, true) => Self::BoldItalic,
            (true, false) => Self::Bold,
            (false, true) => Self::Italic,
            (false, false) => Self::Regular,
        }
    }
}

/// Approximate glyph width in ems for Helvetica / Courier so multi-run wrapping and alignment stay clean.
fn char_width_em(ch: char, font: PdfFont) -> f64 {
    if font == PdfFont::Mono {
        return 0.60;
    }
    let base = match ch {
        ' ' | '\u{00A0}' | 'i' | 'l' | 'j' | '!' | '|' | '\'' | '.' | ',' | ':' | ';' | 'í'
        | 'ì' | 'î' | 'ï' | '¡' => 0.28,
        't' | 'f' | 'r' | '(' | ')' | '[' | ']' | '/' | '\\' | '-' => 0.34,
        'I' | 'Í' | 'Ì' | 'Î' | 'Ï' | '1' => 0.36,
        'm' | 'w' | 'M' | 'W' | 'Œ' | 'œ' | '—' | '…' | '%' | '@' => 0.84,
        'A'..='Z' | 'Á' | 'É' | 'Ó' | 'Ú' | 'Ñ' | 'Ü' | 'À' | 'È' | 'Ò' | 'Ù' | 'Ä' | 'Ö' | 'Ç' => {
            0.68
        }
        '0'..='9' | '€' | '$' | '¿' => 0.56,
        _ => 0.52,
    };
    match font {
        PdfFont::Bold | PdfFont::BoldItalic => base * 1.05,
        _ => base,
    }
}

fn measure_text_pt(text: &str, font: PdfFont, size_pt: f64) -> f64 {
    text.nfc().map(|ch| char_width_em(ch, font) * size_pt).sum()
}

#[derive(Debug, Clone)]
struct StyledSeg {
    text: String,
    font: PdfFont,
    size_pt: f64,
    underline: bool,
    color_rgb: Option<(u8, u8, u8)>,
    width_pt: f64,
}

#[derive(Debug, Clone)]
struct LayoutLine {
    segs: Vec<StyledSeg>,
    width_pt: f64,
    max_size_pt: f64,
}

fn wrap_runs_into_lines(
    runs: &[TextRun],
    default_size_pt: f64,
    force_bold: bool,
    max_width_pt: f64,
) -> Vec<LayoutLine> {
    // Split runs into newline-delimited logical lines, then word-wrap each logical line.
    let mut lines: Vec<LayoutLine> = Vec::new();
    let mut cur_segs: Vec<StyledSeg> = Vec::new();
    let mut cur_width = 0.0f64;
    let mut cur_max_size = default_size_pt;

    let flush_line = |lines: &mut Vec<LayoutLine>,
                      segs: &mut Vec<StyledSeg>,
                      width: &mut f64,
                      max_size: &mut f64| {
        // Trim trailing whitespace on last segment
        if let Some(last) = segs.last_mut() {
            let trimmed = last.text.trim_end().to_string();
            if trimmed.len() != last.text.len() {
                last.text = trimmed;
                last.width_pt = measure_text_pt(&last.text, last.font, last.size_pt);
            }
            if last.text.is_empty() {
                segs.pop();
            }
        }
        let total_w: f64 = segs.iter().map(|s| s.width_pt).sum();
        lines.push(LayoutLine {
            segs: std::mem::take(segs),
            width_pt: total_w,
            max_size_pt: *max_size,
        });
        *width = 0.0;
        *max_size = default_size_pt;
    };

    for run in runs {
        let font = PdfFont::from_style(&run.style, force_bold);
        let size_pt = run.style.font_size_pt.map_or(default_size_pt, f64::from);

        for (line_idx, raw_line) in run.text.split('\n').enumerate() {
            if line_idx > 0 {
                flush_line(&mut lines, &mut cur_segs, &mut cur_width, &mut cur_max_size);
            }
            // Tokenize keeping whitespace chunks attached so spaces between styled runs survive
            let mut token = String::new();
            let mut token_is_space = false;
            let mut tokens: Vec<(String, bool)> = Vec::new();
            for ch in raw_line.chars() {
                let is_sp = ch == ' ';
                if !token.is_empty() && is_sp != token_is_space {
                    tokens.push((std::mem::take(&mut token), token_is_space));
                }
                token_is_space = is_sp;
                token.push(ch);
            }
            if !token.is_empty() {
                tokens.push((token, token_is_space));
            }

            for (tok, is_sp) in tokens {
                if is_sp && cur_segs.is_empty() {
                    continue;
                }
                let tok_w = measure_text_pt(&tok, font, size_pt);
                if !is_sp && !cur_segs.is_empty() && cur_width + tok_w > max_width_pt {
                    flush_line(&mut lines, &mut cur_segs, &mut cur_width, &mut cur_max_size);
                }

                // If a single long word still exceeds max_width_pt, split by chars safely
                if !is_sp && tok_w > max_width_pt && cur_segs.is_empty() {
                    let mut chunk = String::new();
                    let mut chunk_w = 0.0;
                    for ch in tok.chars() {
                        let cw = char_width_em(ch, font) * size_pt;
                        if !chunk.is_empty() && chunk_w + cw > max_width_pt {
                            cur_segs.push(StyledSeg {
                                text: std::mem::take(&mut chunk),
                                font,
                                size_pt,
                                underline: run.style.underline,
                                color_rgb: run.style.color_rgb,
                                width_pt: chunk_w,
                            });
                            cur_width = chunk_w;
                            cur_max_size = cur_max_size.max(size_pt);
                            flush_line(
                                &mut lines,
                                &mut cur_segs,
                                &mut cur_width,
                                &mut cur_max_size,
                            );
                            chunk_w = 0.0;
                        }
                        chunk.push(ch);
                        chunk_w += cw;
                    }
                    if !chunk.is_empty() {
                        cur_segs.push(StyledSeg {
                            text: chunk,
                            font,
                            size_pt,
                            underline: run.style.underline,
                            color_rgb: run.style.color_rgb,
                            width_pt: chunk_w,
                        });
                        cur_width += chunk_w;
                        cur_max_size = cur_max_size.max(size_pt);
                    }
                    continue;
                }

                if let Some(last) = cur_segs.last_mut()
                    && last.font == font
                    && (last.size_pt - size_pt).abs() < 0.05
                    && last.underline == run.style.underline
                    && last.color_rgb == run.style.color_rgb
                {
                    last.text.push_str(&tok);
                    last.width_pt += tok_w;
                } else {
                    cur_segs.push(StyledSeg {
                        text: tok,
                        font,
                        size_pt,
                        underline: run.style.underline,
                        color_rgb: run.style.color_rgb,
                        width_pt: tok_w,
                    });
                }
                cur_width += tok_w;
                cur_max_size = cur_max_size.max(size_pt);
            }
        }
    }

    if !cur_segs.is_empty() || lines.is_empty() {
        flush_line(&mut lines, &mut cur_segs, &mut cur_width, &mut cur_max_size);
    }
    lines
}

fn render_layout_line(stream: &mut String, line: &LayoutLine, start_x: f64, y: f64) {
    let mut x = start_x;
    for seg in &line.segs {
        if seg.text.is_empty() {
            continue;
        }
        if let Some((r, g, b)) = seg.color_rgb {
            stream.push_str(&format!(
                "{:.3} {:.3} {:.3} rg\n",
                f64::from(r) / 255.0,
                f64::from(g) / 255.0,
                f64::from(b) / 255.0
            ));
        } else {
            stream.push_str("0 0 0 rg\n");
        }
        let escaped = pdf_escape_winansi(&seg.text);
        stream.push_str(&format!(
            "BT {} {:.1} Tf 1 0 0 1 {:.2} {:.2} Tm ({}) Tj ET\n",
            seg.font.resource_name(),
            seg.size_pt,
            x,
            y,
            escaped
        ));
        if seg.underline {
            if let Some((r, g, b)) = seg.color_rgb {
                stream.push_str(&format!(
                    "{:.3} {:.3} {:.3} RG\n",
                    f64::from(r) / 255.0,
                    f64::from(g) / 255.0,
                    f64::from(b) / 255.0
                ));
            } else {
                stream.push_str("0 0 0 RG\n");
            }
            let uy = y - 1.8;
            stream.push_str(&format!(
                "0.6 w {:.2} {:.2} m {:.2} {:.2} l S\n",
                x,
                uy,
                x + seg.width_pt,
                uy
            ));
        }
        x += seg.width_pt;
    }
}

fn blocks_to_pdf(blocks: &[DocBlock]) -> Vec<u8> {
    const PAGE_W: f64 = 612.0;
    const PAGE_H: f64 = 792.0;
    const MARGIN_X: f64 = 54.0;
    const MARGIN_TOP: f64 = 54.0;
    const MARGIN_BOTTOM: f64 = 54.0;
    const CONTENT_W: f64 = PAGE_W - MARGIN_X * 2.0;

    let mut page_streams: Vec<String> = Vec::new();
    let mut cur_stream = String::new();
    let mut y = PAGE_H - MARGIN_TOP;

    let start_new_page = |pages: &mut Vec<String>, stream: &mut String, cur_y: &mut f64| {
        if !stream.is_empty() {
            pages.push(std::mem::take(stream));
        }
        *cur_y = PAGE_H - MARGIN_TOP;
    };

    for block in blocks {
        match block {
            DocBlock::PageBreak => {
                start_new_page(&mut page_streams, &mut cur_stream, &mut y);
            }
            DocBlock::HorizontalRule => {
                if y - 16.0 < MARGIN_BOTTOM {
                    start_new_page(&mut page_streams, &mut cur_stream, &mut y);
                }
                y -= 8.0;
                cur_stream.push_str(&format!(
                    "0.75 0.75 0.78 RG 0.7 w {:.2} {:.2} m {:.2} {:.2} l S\n",
                    MARGIN_X,
                    y,
                    PAGE_W - MARGIN_X,
                    y
                ));
                y -= 10.0;
            }
            DocBlock::Paragraph {
                runs,
                heading,
                align,
                list,
                quote,
                space_before_pt,
                space_after_pt,
            } => {
                let (default_size, force_bold, default_before, default_after) = match heading {
                    Some(1) => (20.0, true, 12.0, 8.0),
                    Some(2) => (16.0, true, 10.0, 6.0),
                    Some(3) => (13.5, true, 8.0, 5.0),
                    Some(_) => (12.0, true, 6.0, 4.0),
                    None => (11.0, false, 0.0, 6.0),
                };

                let before = space_before_pt.map_or(default_before, f64::from);
                let after = space_after_pt.map_or(default_after, f64::from);

                let list_indent = list
                    .as_ref()
                    .map_or(0.0, |(_, lvl)| f64::from(*lvl).mul_add(14.0, 18.0));
                let quote_indent = if *quote { 14.0 } else { 0.0 };
                let left_x = MARGIN_X + list_indent + quote_indent;
                let avail_w = (CONTENT_W - list_indent - quote_indent).max(120.0);

                let lines = wrap_runs_into_lines(runs, default_size, force_bold, avail_w);
                if lines.is_empty() {
                    continue;
                }

                // Apply space before (unless at very top of page)
                if y < PAGE_H - MARGIN_TOP - 1.0 {
                    y -= before;
                }

                // Avoid orphan headings at bottom of page
                let first_line_h = lines[0].max_size_pt * 1.38;
                let needed_start = if heading.is_some() {
                    first_line_h + 24.0
                } else {
                    first_line_h
                };
                if y - needed_start < MARGIN_BOTTOM {
                    start_new_page(&mut page_streams, &mut cur_stream, &mut y);
                }

                let quote_start_y = y;
                for (line_idx, line) in lines.iter().enumerate() {
                    let line_h = (line.max_size_pt * 1.38).max(14.0);
                    if y - line_h < MARGIN_BOTTOM {
                        if *quote && quote_start_y > y {
                            cur_stream.push_str(&format!(
                                "0.75 0.75 0.80 RG 2.0 w {:.2} {:.2} m {:.2} {:.2} l S\n",
                                MARGIN_X + 4.0,
                                quote_start_y,
                                MARGIN_X + 4.0,
                                y
                            ));
                        }
                        start_new_page(&mut page_streams, &mut cur_stream, &mut y);
                    }

                    let baseline_y = y - line.max_size_pt;

                    // Draw list marker on the first wrapped line
                    if line_idx == 0
                        && let Some((kind, _)) = list
                    {
                        let marker = match kind {
                            ListKind::Bullet => "•".to_string(),
                            ListKind::Numbered(n) => format!("{n}."),
                        };
                        let mx = (left_x - 14.0).max(MARGIN_X);
                        cur_stream.push_str(&format!(
                            "0 0 0 rg BT /F1 {:.1} Tf 1 0 0 1 {:.2} {:.2} Tm ({}) Tj ET\n",
                            default_size,
                            mx,
                            baseline_y,
                            pdf_escape_winansi(&marker)
                        ));
                    }

                    let draw_x = match align {
                        TextAlign::Center => {
                            (avail_w - line.width_pt).max(0.0).mul_add(0.5, left_x)
                        }
                        TextAlign::Right => left_x + (avail_w - line.width_pt).max(0.0),
                        TextAlign::Left | TextAlign::Justify => left_x,
                    };

                    render_layout_line(&mut cur_stream, line, draw_x, baseline_y);
                    y -= line_h;
                }

                if *quote && quote_start_y > y {
                    cur_stream.push_str(&format!(
                        "0.75 0.75 0.80 RG 2.0 w {:.2} {:.2} m {:.2} {:.2} l S\n",
                        MARGIN_X + 4.0,
                        quote_start_y,
                        MARGIN_X + 4.0,
                        y + 2.0
                    ));
                }

                y -= after;
            }
            DocBlock::Table { rows } => {
                let cols = rows.iter().map(Vec::len).max().unwrap_or(0);
                if cols == 0 {
                    continue;
                }
                let col_w = CONTENT_W / (cols as f64);
                let cell_pad_x = 5.0f64;
                let cell_pad_y = 4.0f64;
                let cell_text_w = cell_pad_x.mul_add(-2.0, col_w).max(24.0);

                if y < PAGE_H - MARGIN_TOP - 1.0 {
                    y -= 4.0;
                }

                for (r_idx, row) in rows.iter().enumerate() {
                    let is_header = r_idx == 0;
                    let mut wrapped_cells: Vec<Vec<LayoutLine>> = Vec::with_capacity(cols);
                    let mut row_h = 18.0f64;

                    for c in 0..cols {
                        let cell_runs = row.get(c).map_or(&[][..], Vec::as_slice);
                        let lines = wrap_runs_into_lines(cell_runs, 9.5, is_header, cell_text_w);
                        let cell_h = cell_pad_y.mul_add(
                            2.0,
                            lines
                                .iter()
                                .map(|l| (l.max_size_pt * 1.32).max(12.5))
                                .sum::<f64>(),
                        );
                        row_h = row_h.max(cell_h);
                        wrapped_cells.push(lines);
                    }

                    if y - row_h < MARGIN_BOTTOM {
                        start_new_page(&mut page_streams, &mut cur_stream, &mut y);
                    }

                    let row_bottom = y - row_h;

                    // Header row background shading
                    if is_header {
                        cur_stream.push_str(&format!(
                            "0.93 0.94 0.96 rg {MARGIN_X:.2} {row_bottom:.2} {CONTENT_W:.2} {row_h:.2} re f\n"
                        ));
                    }

                    // Draw cells and borders
                    for (c, cell_lines) in wrapped_cells.iter().enumerate() {
                        let cell_x = (c as f64).mul_add(col_w, MARGIN_X);
                        cur_stream.push_str(&format!(
                            "0.75 0.77 0.80 RG 0.5 w {cell_x:.2} {row_bottom:.2} {col_w:.2} {row_h:.2} re S\n"
                        ));

                        let mut cy = y - cell_pad_y;
                        for line in cell_lines {
                            let lh = (line.max_size_pt * 1.32).max(12.5);
                            render_layout_line(
                                &mut cur_stream,
                                line,
                                cell_x + cell_pad_x,
                                cy - line.max_size_pt,
                            );
                            cy -= lh;
                        }
                    }

                    y = row_bottom;
                }
                y -= 8.0;
            }
        }
    }

    if !cur_stream.is_empty() || page_streams.is_empty() {
        page_streams.push(cur_stream);
    }

    let num_pages = page_streams.len();

    // Object numbering:
    // 1: Catalog
    // 2: Pages
    // 3..=7: 5 WinAnsiEncoding Type1 fonts (/F1..=/F5)
    // For page i (0..num_pages): page obj = 8 + i*2, content obj = 9 + i*2
    let mut objects: Vec<Vec<u8>> = Vec::new();
    objects.push(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n".to_vec());

    let kids = (0..num_pages)
        .map(|i| format!("{} 0 R", 8 + i * 2))
        .collect::<Vec<_>>()
        .join(" ");
    objects.push(
        format!("2 0 obj\n<< /Type /Pages /Kids [ {kids} ] /Count {num_pages} >>\nendobj\n")
            .into_bytes(),
    );

    for (obj_id, base_font) in [
        (3, "Helvetica"),
        (4, "Helvetica-Bold"),
        (5, "Helvetica-Oblique"),
        (6, "Helvetica-BoldOblique"),
        (7, "Courier"),
    ] {
        objects.push(
            format!(
                "{obj_id} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /{base_font} /Encoding /WinAnsiEncoding >>\nendobj\n"
            )
            .into_bytes(),
        );
    }

    for (i, stream) in page_streams.iter().enumerate() {
        let page_id = 8 + i * 2;
        let content_id = 9 + i * 2;
        objects.push(
            format!(
                "{page_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R /F5 7 0 R >> >> /Contents {content_id} 0 R >>\nendobj\n"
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

/// Generate a formatted multi-page PDF 1.4 document from Markdown / plain text with full WinAnsi support.
#[must_use]
pub fn markdown_to_pdf(text: &str) -> Vec<u8> {
    let blocks = parse_markdown_blocks(text);
    blocks_to_pdf(&blocks)
}

/// Converts document bytes between supported text, Markdown, HTML, DOCX, and PDF formats.
pub fn convert_document(
    input: &[u8],
    from: DocumentFormat,
    to: DocumentFormat,
) -> Result<BinaryOutput> {
    if matches!(from, DocumentFormat::Pdf) {
        return Err(OgunError::UnsupportedFormat(
            "PDF text extraction is handled by the PDF tool suite".to_string(),
        ));
    }

    // Direct rich DOCX -> PDF conversion preserves headings, bold, italic, underline, colors,
    // alignment, lists, tables, page breaks, and Spanish/Latin accents.
    if matches!(from, DocumentFormat::Docx) && matches!(to, DocumentFormat::Pdf) {
        let blocks = parse_docx_blocks(input)?;
        let bytes = blocks_to_pdf(&blocks);
        return Ok(
            BinaryOutput::new(bytes, "application/pdf", "pdf").with_stat("inputBytes", input.len())
        );
    }

    // Normalize to intermediate Markdown (preserving structure from DOCX and HTML)
    let text = match from {
        DocumentFormat::Txt | DocumentFormat::Markdown => String::from_utf8(input.to_vec())
            .map_err(|e| OgunError::InvalidInput(format!("Input is not valid UTF-8: {e}")))?,
        DocumentFormat::Html => {
            let html_str = String::from_utf8(input.to_vec())
                .map_err(|e| OgunError::InvalidInput(format!("HTML is not valid UTF-8: {e}")))?;
            html_to_markdown(&html_str)?
        }
        DocumentFormat::Docx => {
            if matches!(to, DocumentFormat::Txt) {
                docx_to_text(input)?
            } else {
                let blocks = parse_docx_blocks(input)?;
                blocks_to_markdown(&blocks)
            }
        }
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

    fn build_rich_spanish_docx() -> Vec<u8> {
        let mut buf = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut buf);
            let opts =
                SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

            zip.start_file("[Content_Types].xml", opts).unwrap();
            zip.write_all(
                br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>"#,
            )
            .unwrap();

            zip.start_file("_rels/.rels", opts).unwrap();
            zip.write_all(
                br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#,
            )
            .unwrap();

            zip.start_file("word/styles.xml", opts).unwrap();
            zip.write_all(
                br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Ttulo1">
    <w:name w:val="heading 1"/>
    <w:pPr><w:outlineLvl w:val="0"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="1F4E79"/></w:rPr>
  </w:style>
</w:styles>"#,
            )
            .unwrap();

            zip.start_file("word/numbering.xml", opts).unwrap();
            zip.write_all(
                br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="1">
    <w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>"#,
            )
            .unwrap();

            zip.start_file("word/document.xml", opts).unwrap();
            zip.write_all(
                r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Ttulo1"/><w:jc w:val="center"/></w:pPr>
      <w:r><w:t>¡Informe Económico de España y Latinoamérica!</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t xml:space="preserve">¿Cómo evolucionó la </w:t></w:r>
      <w:r><w:rPr><w:b/></w:rPr><w:t>inflación</w:t></w:r>
      <w:r><w:t xml:space="preserve"> y el </w:t></w:r>
      <w:r><w:rPr><w:i/><w:u w:val="single"/></w:rPr><w:t>año</w:t></w:r>
      <w:r><w:t xml:space="preserve"> con pingüino y café?</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
      <w:r><w:t>Primera acción rápida</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
      <w:r><w:t>Segunda revisión técnica</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>País</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Variación</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>España</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>+3,5%</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>"#
                    .as_bytes(),
            )
            .unwrap();
            zip.finish().unwrap();
        }
        buf.into_inner()
    }

    #[test]
    fn converts_markdown_html_docx_and_pdf() {
        let md = b"# Hello ogun\n\nThis is **local** conversion.";
        let html = convert_document(md, DocumentFormat::Markdown, DocumentFormat::Html).unwrap();
        assert!(
            String::from_utf8(html.bytes.clone())
                .unwrap()
                .contains("<h1>Hello ogun</h1>")
        );

        let back_md =
            convert_document(&html.bytes, DocumentFormat::Html, DocumentFormat::Markdown).unwrap();
        assert!(
            String::from_utf8(back_md.bytes)
                .unwrap()
                .contains("Hello ogun")
        );

        let docx = convert_document(md, DocumentFormat::Markdown, DocumentFormat::Docx).unwrap();
        let extracted = docx_to_text(&docx.bytes).unwrap();
        assert!(extracted.contains("Hello ogun"));

        let pdf = convert_document(md, DocumentFormat::Markdown, DocumentFormat::Pdf).unwrap();
        assert!(pdf.bytes.starts_with(b"%PDF-1.4"));
    }

    #[test]
    fn docx_to_pdf_preserves_spanish_accents_and_formatting() {
        let docx = build_rich_spanish_docx();
        let pdf = convert_document(&docx, DocumentFormat::Docx, DocumentFormat::Pdf).unwrap();
        let raw = String::from_utf8_lossy(&pdf.bytes);

        // Must declare WinAnsiEncoding on fonts and use Bold (/F2) + Italic (/F3)
        assert!(raw.contains("/Encoding /WinAnsiEncoding"));
        assert!(raw.contains("/F2 "));
        assert!(raw.contains("/F3 "));

        // Must NOT replace Spanish accents with '?'
        assert!(!raw.contains("Econ?mico"));
        assert!(!raw.contains("Espa?a"));
        assert!(!raw.contains("inflaci?n"));

        // Must emit WinAnsi octal escapes for Spanish characters:
        // ¡ (0241), ó (0363), ñ (0361), é (0351), ¿ (0277), ü (0374), á (0341), í (0355)
        assert!(raw.contains("\\241Informe Econ\\363mico"));
        assert!(raw.contains("Espa\\361a"));
        assert!(raw.contains("inflaci\\363n"));
        assert!(raw.contains("ping\\374ino"));
        assert!(raw.contains("caf\\351"));
        assert!(raw.contains("Pa\\355s"));
        assert!(raw.contains("Variaci\\363n"));

        // Must render underline rule, numbered list markers, and table borders/shading
        assert!(raw.contains("0.6 w "));
        assert!(raw.contains("(1.) Tj"));
        assert!(raw.contains("(2.) Tj"));
        assert!(raw.contains(" re S"));
        assert!(raw.contains(" re f"));

        // DOCX -> Markdown also preserves headings, bold, italic, numbered list, and table
        let md = convert_document(&docx, DocumentFormat::Docx, DocumentFormat::Markdown).unwrap();
        let md_str = String::from_utf8(md.bytes).unwrap();
        assert!(md_str.contains("# ¡Informe Económico de España y Latinoamérica!"));
        assert!(md_str.contains("**inflación**"));
        assert!(md_str.contains("*año*"));
        assert!(md_str.contains("1. Primera acción rápida"));
        assert!(md_str.contains("| País | Variación |"));
    }
}
