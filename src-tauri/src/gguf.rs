use serde::Serialize;
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
pub struct GgufMetadata {
    pub version: u32,
    pub tensor_count: u64,
    pub kv_count: u64,
    pub architecture: String,
    pub name: Option<String>,
    pub size_label: Option<String>,
    pub quant: String,
    pub block_count: Option<u32>,
    pub context_length: Option<u32>,
    pub embedding_length: Option<u32>,
    pub head_count_kv: Option<u32>,
    pub is_mmproj: bool,
}

#[derive(Debug, Clone)]
enum KvVal {
    Str(String),
    U32(u32),
    Other,
}

fn read_u32<R: Read>(r: &mut R) -> std::io::Result<u32> {
    let mut b = [0u8; 4];
    r.read_exact(&mut b)?;
    Ok(u32::from_le_bytes(b))
}

fn read_i32<R: Read>(r: &mut R) -> std::io::Result<i32> {
    let mut b = [0u8; 4];
    r.read_exact(&mut b)?;
    Ok(i32::from_le_bytes(b))
}

fn read_u64<R: Read>(r: &mut R) -> std::io::Result<u64> {
    let mut b = [0u8; 8];
    r.read_exact(&mut b)?;
    Ok(u64::from_le_bytes(b))
}

fn read_gguf_string<R: Read + Seek>(r: &mut R, version: u32, read_text: bool) -> std::io::Result<Option<String>> {
    let len = if version == 1 {
        read_u32(r)? as u64
    } else {
        read_u64(r)?
    };
    if len > 64 * 1024 * 1024 {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "GGUF string length exceeds safety limit",
        ));
    }
    if !read_text || len > 4096 {
        r.seek(SeekFrom::Current(len as i64))?;
        return Ok(None);
    }
    let mut buf = vec![0u8; len as usize];
    r.read_exact(&mut buf)?;
    Ok(Some(String::from_utf8_lossy(&buf).into_owned()))
}

fn fixed_type_size(vtype: u32) -> Option<i64> {
    match vtype {
        0 | 1 | 7 => Some(1),  // uint8, int8, bool
        2 | 3 => Some(2),      // uint16, int16
        4 | 5 | 6 => Some(4),  // uint32, int32, float32
        10 | 11 | 12 => Some(8), // uint64, int64, float64
        _ => None,
    }
}

fn skip_or_read_value<R: Read + Seek>(
    r: &mut R,
    version: u32,
    vtype: u32,
    want_value: bool,
) -> std::io::Result<KvVal> {
    if let Some(sz) = fixed_type_size(vtype) {
        if want_value && vtype == 4 {
            return Ok(KvVal::U32(read_u32(r)?));
        }
        if want_value && vtype == 5 {
            let v = read_i32(r)?;
            return Ok(if v >= 0 { KvVal::U32(v as u32) } else { KvVal::Other });
        }
        if want_value && vtype == 10 {
            let v = read_u64(r)?;
            return Ok(KvVal::U32(v.min(u32::MAX as u64) as u32));
        }
        r.seek(SeekFrom::Current(sz))?;
        return Ok(KvVal::Other);
    }

    match vtype {
        8 => {
            // String
            let s = read_gguf_string(r, version, want_value)?;
            Ok(s.map(KvVal::Str).unwrap_or(KvVal::Other))
        }
        9 => {
            // Array
            let elem_type = read_u32(r)?;
            let count = if version == 1 {
                read_u32(r)? as u64
            } else {
                read_u64(r)?
            };
            if let Some(elem_sz) = fixed_type_size(elem_type) {
                let skip = (count as i64).saturating_mul(elem_sz);
                r.seek(SeekFrom::Current(skip))?;
            } else {
                for _ in 0..count {
                    skip_or_read_value(r, version, elem_type, false)?;
                }
            }
            Ok(KvVal::Other)
        }
        _ => Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            format!("Unsupported GGUF value type: {vtype}"),
        )),
    }
}

pub fn file_type_to_quant(ft: u32) -> Option<&'static str> {
    match ft {
        0 => Some("F32"),
        1 => Some("F16"),
        2 => Some("Q4_0"),
        3 => Some("Q4_1"),
        7 => Some("Q8_0"),
        8 => Some("Q5_0"),
        9 => Some("Q5_1"),
        10 => Some("Q2_K"),
        11 => Some("Q3_K_S"),
        12 => Some("Q3_K_M"),
        13 => Some("Q3_K_L"),
        14 => Some("Q4_K_S"),
        15 => Some("Q4_K_M"),
        16 => Some("Q5_K_S"),
        17 => Some("Q5_K_M"),
        18 => Some("Q6_K"),
        19 => Some("IQ2_XXS"),
        20 => Some("IQ2_XS"),
        21 => Some("Q2_K_S"),
        22 => Some("IQ3_XS"),
        23 => Some("IQ3_XXS"),
        24 => Some("IQ1_S"),
        25 => Some("IQ4_NL"),
        26 => Some("IQ3_S"),
        27 => Some("IQ3_M"),
        28 => Some("IQ2_S"),
        29 => Some("IQ2_M"),
        30 => Some("IQ4_XS"),
        31 => Some("IQ1_M"),
        32 => Some("BF16"),
        36 => Some("TQ1_0"),
        37 => Some("TQ2_0"),
        _ => None,
    }
}

pub fn infer_quant_from_filename(name: &str) -> Option<String> {
    let upper = name.to_uppercase();
    let known = [
        "IQ4_NL", "IQ4_XS", "IQ3_XXS", "IQ3_XS", "IQ3_S", "IQ3_M", "IQ2_XXS", "IQ2_XS",
        "IQ2_S", "IQ2_M", "IQ1_S", "IQ1_M", "Q8_0", "Q6_K", "Q5_K_M", "Q5_K_S", "Q5_1",
        "Q5_0", "Q4_K_M", "Q4_K_S", "Q4_1", "Q4_0", "Q3_K_L", "Q3_K_M", "Q3_K_S", "Q2_K_S",
        "Q2_K", "BF16", "F16", "F32", "UD-Q4_K_XL", "UD-Q3_K_XL", "UD-Q2_K_XL",
    ];
    for q in known {
        if upper.contains(q) {
            return Some(q.to_string());
        }
    }
    None
}

pub fn parse_gguf_header(path: &Path) -> Result<GgufMetadata, String> {
    let file = File::open(path).map_err(|e| format!("Failed to open {}: {e}", path.display()))?;
    let mut reader = BufReader::with_capacity(64 * 1024, file);
    parse_gguf_from_reader(&mut reader, path.file_name().and_then(|s| s.to_str()).unwrap_or(""))
}

pub fn parse_gguf_from_reader<R: Read + Seek>(
    reader: &mut R,
    filename_hint: &str,
) -> Result<GgufMetadata, String> {
    let mut magic = [0u8; 4];
    reader
        .read_exact(&mut magic)
        .map_err(|e| format!("Failed to read GGUF magic: {e}"))?;
    if &magic != b"GGUF" {
        return Err("Not a valid GGUF file (bad magic)".to_string());
    }

    let version = read_u32(reader).map_err(|e| format!("Failed to read GGUF version: {e}"))?;
    if !(1..=3).contains(&version) {
        return Err(format!("Unsupported GGUF version: {version}"));
    }

    let tensor_count = if version == 1 {
        read_u32(reader).map_err(|e| e.to_string())? as u64
    } else {
        read_u64(reader).map_err(|e| e.to_string())?
    };

    let kv_count = if version == 1 {
        read_u32(reader).map_err(|e| e.to_string())? as u64
    } else {
        read_u64(reader).map_err(|e| e.to_string())?
    };

    let mut architecture: Option<String> = None;
    let mut name: Option<String> = None;
    let mut size_label: Option<String> = None;
    let mut file_type: Option<u32> = None;
    let mut is_mmproj = false;

    let mut block_counts: Vec<(String, u32)> = Vec::new();
    let mut ctx_lengths: Vec<(String, u32)> = Vec::new();
    let mut emb_lengths: Vec<(String, u32)> = Vec::new();
    let mut kv_heads: Vec<(String, u32)> = Vec::new();

    // Cap KV iterations defensively against malformed files.
    let safe_kv = kv_count.min(200_000);
    for _ in 0..safe_kv {
        let key = read_gguf_string(reader, version, true)
            .map_err(|e| format!("Failed reading GGUF key: {e}"))?
            .unwrap_or_default();
        let vtype = read_u32(reader).map_err(|e| format!("Failed reading GGUF vtype: {e}"))?;

        let interesting = key == "general.architecture"
            || key == "general.name"
            || key == "general.size_label"
            || key == "general.file_type"
            || key.ends_with(".block_count")
            || key.ends_with(".context_length")
            || key.ends_with(".embedding_length")
            || key.ends_with(".attention.head_count_kv");

        if key.starts_with("clip.vision.") || key == "clip.has_vision_encoder" {
            is_mmproj = true;
        }

        let val = skip_or_read_value(reader, version, vtype, interesting)
            .map_err(|e| format!("Failed reading GGUF value for '{key}': {e}"))?;

        match (key.as_str(), val) {
            ("general.architecture", KvVal::Str(s)) => {
                if s == "clip" {
                    is_mmproj = true;
                }
                architecture = Some(s);
            }
            ("general.name", KvVal::Str(s)) => name = Some(s),
            ("general.size_label", KvVal::Str(s)) => size_label = Some(s),
            ("general.file_type", KvVal::U32(v)) => file_type = Some(v),
            (k, KvVal::U32(v)) if k.ends_with(".block_count") => {
                block_counts.push((k.to_string(), v));
            }
            (k, KvVal::U32(v)) if k.ends_with(".context_length") => {
                ctx_lengths.push((k.to_string(), v));
            }
            (k, KvVal::U32(v)) if k.ends_with(".embedding_length") => {
                emb_lengths.push((k.to_string(), v));
            }
            (k, KvVal::U32(v)) if k.ends_with(".attention.head_count_kv") => {
                kv_heads.push((k.to_string(), v));
            }
            _ => {}
        }
    }

    let arch = architecture.unwrap_or_else(|| "unknown".to_string());
    let find_for_arch = |items: &[(String, u32)], suffix: &str| -> Option<u32> {
        let exact = format!("{arch}.{suffix}");
        items
            .iter()
            .find(|(k, _)| k == &exact)
            .or_else(|| items.first())
            .map(|(_, v)| *v)
    };

    let quant = file_type
        .and_then(file_type_to_quant)
        .map(|s| s.to_string())
        .or_else(|| infer_quant_from_filename(filename_hint))
        .unwrap_or_else(|| "UNKNOWN".to_string());

    let block_count = find_for_arch(&block_counts, "block_count");
    let context_length = find_for_arch(&ctx_lengths, "context_length");
    let embedding_length = find_for_arch(&emb_lengths, "embedding_length");
    let head_count_kv = find_for_arch(&kv_heads, "attention.head_count_kv");

    Ok(GgufMetadata {
        version,
        tensor_count,
        kv_count,
        architecture: arch,
        name,
        size_label,
        quant,
        block_count,
        context_length,
        embedding_length,
        head_count_kv,
        is_mmproj,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn push_str(buf: &mut Vec<u8>, s: &str) {
        buf.extend_from_slice(&(s.len() as u64).to_le_bytes());
        buf.extend_from_slice(s.as_bytes());
    }

    #[test]
    fn parses_synthetic_gguf_v3_header() {
        let mut buf = Vec::new();
        buf.extend_from_slice(b"GGUF");
        buf.extend_from_slice(&3u32.to_le_bytes()); // version 3
        buf.extend_from_slice(&42u64.to_le_bytes()); // tensor_count
        buf.extend_from_slice(&5u64.to_le_bytes()); // kv_count

        // 1. general.architecture = "llama"
        push_str(&mut buf, "general.architecture");
        buf.extend_from_slice(&8u32.to_le_bytes());
        push_str(&mut buf, "llama");

        // 2. general.name = "TestModel"
        push_str(&mut buf, "general.name");
        buf.extend_from_slice(&8u32.to_le_bytes());
        push_str(&mut buf, "TestModel");

        // 3. general.file_type = 15 (Q4_K_M)
        push_str(&mut buf, "general.file_type");
        buf.extend_from_slice(&4u32.to_le_bytes());
        buf.extend_from_slice(&15u32.to_le_bytes());

        // 4. llama.block_count = 32
        push_str(&mut buf, "llama.block_count");
        buf.extend_from_slice(&4u32.to_le_bytes());
        buf.extend_from_slice(&32u32.to_le_bytes());

        // 5. tokenizer.ggml.tokens array of strings (skipped without huge alloc)
        push_str(&mut buf, "tokenizer.ggml.tokens");
        buf.extend_from_slice(&9u32.to_le_bytes());
        buf.extend_from_slice(&8u32.to_le_bytes());
        buf.extend_from_slice(&2u64.to_le_bytes());
        push_str(&mut buf, "<bos>");
        push_str(&mut buf, "hello");

        let mut cursor = Cursor::new(buf);
        let meta = parse_gguf_from_reader(&mut cursor, "test.gguf").expect("parsed");
        assert_eq!(meta.version, 3);
        assert_eq!(meta.architecture, "llama");
        assert_eq!(meta.name.as_deref(), Some("TestModel"));
        assert_eq!(meta.quant, "Q4_K_M");
        assert_eq!(meta.block_count, Some(32));
        assert!(!meta.is_mmproj);
    }

    #[test]
    fn parses_real_gemma4_if_present() {
        let model_path = Path::new("d:/PROJECTS/pendrive-ai/models/vision/gemma-4-E4B-uncensored-HauhauCS.gguf");
        if model_path.exists() {
            let meta = parse_gguf_header(model_path).expect("gemma4 parsed");
            assert!(!meta.architecture.is_empty());
            assert!(meta.tensor_count > 0);
            assert!(meta.block_count.unwrap_or(0) > 0);
        }

        let mm_path = Path::new("d:/PROJECTS/pendrive-ai/models/mmproj/gemma-4-E4B-uncensored-HauhauCS.gguf");
        if mm_path.exists() {
            let mm = parse_gguf_header(mm_path).expect("mmproj parsed");
            assert!(mm.is_mmproj || mm.architecture == "clip");
        }
    }
}
