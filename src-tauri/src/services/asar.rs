//! Minimal ASAR reader/writer.
//!
//! ASAR layout:
//!   u32 = 4 | u32 header_len | u32 header_payload_len | u32 json_len | JSON | padding | file data
//!
//! Design choice: COSA NOSTRA never rebuilds the file section. Modified and
//! added files are appended and only their header entries are updated, so all
//! untouched entries keep their exact offsets, metadata, `unpacked` flags and
//! integrity fields. This makes patching a real Discord archive much safer.

use crate::error::{AppError, AppResult};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq)]
enum Entry {
    File { offset: usize, size: usize },
    Unpacked,
    Link,
}

#[derive(Debug, Clone)]
pub struct AsarArchive {
    /// Full parsed header, always an object containing a `files` object.
    header: Value,
    /// Original data section followed by appended files.
    data: Vec<u8>,
    entries: BTreeMap<String, Entry>,
}

impl AsarArchive {
    pub fn parse(bytes: &[u8]) -> AppResult<Self> {
        if bytes.len() < 16 {
            return Err(AppError::Invalid("asar archive is too small".into()));
        }
        // The first pickle word is always 4 (u32 payload); the header length is
        // the second word. Data starts 8 bytes after that length.
        let header_size = u32::from_le_bytes(bytes[4..8].try_into().unwrap()) as usize;
        let json_len = u32::from_le_bytes(bytes[12..16].try_into().unwrap()) as usize;
        let data_offset = 8usize
            .checked_add(header_size)
            .ok_or_else(|| AppError::Invalid("asar header size overflow".into()))?;
        let json_end = 16usize
            .checked_add(json_len)
            .ok_or_else(|| AppError::Invalid("asar json length overflow".into()))?;
        if data_offset > bytes.len() || json_end > bytes.len() || json_end > data_offset {
            return Err(AppError::Invalid("truncated or corrupted asar archive".into()));
        }
        let header: Value = serde_json::from_slice(&bytes[16..json_end])
            .map_err(|e| AppError::Invalid(format!("asar header is not valid JSON: {e}")))?;
        let root = header
            .get("files")
            .and_then(Value::as_object)
            .ok_or_else(|| AppError::Invalid("asar header has no files map".into()))?;
        let data = bytes[data_offset..].to_vec();
        let mut entries = BTreeMap::new();
        walk_entries(root, "", &mut entries)?;
        for (path, entry) in &entries {
            if let Entry::File { offset, size } = entry {
                let end = offset
                    .checked_add(*size)
                    .ok_or_else(|| AppError::Invalid(format!("asar entry {path} overflows")))?;
                if end > data.len() {
                    return Err(AppError::Invalid(format!("asar entry {path} exceeds archive data")));
                }
            }
        }
        Ok(Self { header, data, entries })
    }

    pub fn from_files(files: BTreeMap<String, Vec<u8>>) -> Self {
        let mut archive = Self { header: json!({ "files": {} }), data: Vec::new(), entries: BTreeMap::new() };
        for (path, content) in files {
            archive.set_file(&path, content);
        }
        archive
    }

    pub fn paths(&self) -> Vec<String> {
        self.entries.keys().cloned().collect()
    }

    pub fn files(&self) -> impl Iterator<Item = (&String, &[u8])> {
        self.entries.iter().filter_map(move |(path, entry)| match entry {
            Entry::File { offset, size } => Some((path, &self.data[*offset..*offset + *size])),
            _ => None,
        })
    }

    pub fn exists(&self, path: &str) -> bool {
        self.entries.contains_key(&normalize_entry(path))
    }

    pub fn read_file(&self, path: &str) -> AppResult<&[u8]> {
        let path = normalize_entry(path);
        match self.entries.get(&path) {
            Some(Entry::File { offset, size }) => Ok(&self.data[*offset..*offset + *size]),
            Some(Entry::Unpacked) => Err(AppError::Unsupported(format!(
                "asar entry {path} is stored in app.asar.unpacked"
            ))),
            Some(Entry::Link) => Err(AppError::Unsupported(format!("asar entry {path} is a link"))),
            None => Err(AppError::NotFound(format!("asar entry {path} does not exist"))),
        }
    }

    /// Adds or replaces a file. Existing data is never moved, so every other
    /// entry keeps its offset and metadata.
    pub fn set_file(&mut self, path: &str, content: Vec<u8>) {
        let path = normalize_entry(path);
        let parts: Vec<&str> = path.split('/').filter(|p| !p.is_empty()).collect();
        if parts.is_empty() {
            return;
        }
        let offset = self.data.len();
        let size = content.len();
        self.data.extend_from_slice(&content);
        if let Some(map) = self.header.get_mut("files").and_then(Value::as_object_mut) {
            let _ = insert_file_entry(map, &parts, size, offset);
        }
        self.entries.insert(path, Entry::File { offset, size });
    }

    pub fn remove_file(&mut self, path: &str) -> bool {
        let path = normalize_entry(path);
        let parts: Vec<&str> = path.split('/').filter(|p| !p.is_empty()).collect();
        let removed = self
            .header
            .get_mut("files")
            .and_then(Value::as_object_mut)
            .map(|map| remove_entry(map, &parts))
            .unwrap_or(false);
        self.entries.remove(&path);
        removed
    }

    pub fn to_bytes(&self) -> AppResult<Vec<u8>> {
        let json = serde_json::to_vec(&self.header)?;
        let padded = (json.len() + 3) / 4 * 4;
        let header_len = 8 + padded;
        let mut out = Vec::with_capacity(8 + header_len + self.data.len());
        out.extend_from_slice(&4u32.to_le_bytes());
        out.extend_from_slice(&(header_len as u32).to_le_bytes());
        out.extend_from_slice(&((4 + padded) as u32).to_le_bytes());
        out.extend_from_slice(&(json.len() as u32).to_le_bytes());
        out.extend_from_slice(&json);
        out.extend(std::iter::repeat_n(b' ', padded - json.len()));
        out.extend_from_slice(&self.data);
        Ok(out)
    }
}

fn normalize_entry(path: &str) -> String {
    path.replace('\\', "/").trim_start_matches('/').to_string()
}

fn walk_entries(entries: &Map<String, Value>, prefix: &str, out: &mut BTreeMap<String, Entry>) -> AppResult<()> {
    for (name, entry) in entries {
        let path = if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") };
        if let Some(children) = entry.get("files").and_then(Value::as_object) {
            walk_entries(children, &path, out)?;
        } else if entry.get("offset").is_some() {
            let size = entry
                .get("size")
                .and_then(Value::as_u64)
                .ok_or_else(|| AppError::Invalid(format!("asar entry {path} has no size")))? as usize;
            let offset: usize = entry
                .get("offset")
                .and_then(Value::as_str)
                .ok_or_else(|| AppError::Invalid(format!("asar entry {path} has no offset")))?
                .parse()
                .map_err(|_| AppError::Invalid(format!("asar entry {path} has an invalid offset")))?;
            out.insert(path, Entry::File { offset, size });
        } else if entry.get("unpacked").and_then(Value::as_bool) == Some(true) {
            out.insert(path, Entry::Unpacked);
        } else if entry.get("link").is_some() {
            out.insert(path, Entry::Link);
        }
    }
    Ok(())
}

fn insert_file_entry(entries: &mut Map<String, Value>, parts: &[&str], size: usize, offset: usize) -> AppResult<()> {
    let (head, rest) = parts.split_first().ok_or_else(|| AppError::Invalid("empty asar path".into()))?;
    if rest.is_empty() {
        // Replace the entry entirely: stale integrity data would no longer match.
        entries.insert((*head).to_string(), json!({ "size": size, "offset": offset.to_string() }));
        return Ok(());
    }
    let entry = entries.entry((*head).to_string()).or_insert_with(|| json!({ "files": {} }));
    if entry.get("files").is_none() {
        *entry = json!({ "files": {} });
    }
    let children = entry
        .get_mut("files")
        .and_then(Value::as_object_mut)
        .ok_or_else(|| AppError::Invalid("asar entry collision".into()))?;
    insert_file_entry(children, rest, size, offset)
}

fn remove_entry(entries: &mut Map<String, Value>, parts: &[&str]) -> bool {
    let Some((head, rest)) = parts.split_first() else { return false };
    if rest.is_empty() {
        return entries.remove(*head).is_some();
    }
    let mut removed = false;
    let mut empty = false;
    if let Some(children) = entries.get_mut(*head).and_then(|e| e.get_mut("files")).and_then(Value::as_object_mut) {
        if remove_entry(children, rest) {
            removed = true;
            empty = children.is_empty();
        }
    }
    if empty {
        entries.remove(*head);
    }
    removed
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> AsarArchive {
        let mut files = BTreeMap::new();
        files.insert("package.json".into(), br#"{"main":"index.js"}"#.to_vec());
        files.insert("index.js".into(), b"console.log('hi');".to_vec());
        files.insert("assets/logo.txt".into(), b"logo".to_vec());
        files.insert("empty/binary.bin".into(), vec![0u8, 1, 2, 3, 0, 255]);
        AsarArchive::from_files(files)
    }

    #[test]
    fn round_trips_all_entries() {
        let bytes = sample().to_bytes().unwrap();
        let parsed = AsarArchive::parse(&bytes).unwrap();
        assert_eq!(parsed.read_file("index.js").unwrap(), b"console.log('hi');");
        assert_eq!(parsed.read_file("assets/logo.txt").unwrap(), b"logo");
        assert_eq!(parsed.read_file("empty/binary.bin").unwrap(), &[0u8, 1, 2, 3, 0, 255]);
        assert!(parsed.exists("package.json"));
        assert_eq!(parsed.paths().len(), 4);
    }

    #[test]
    fn modifies_and_removes_entries() {
        let mut archive = sample();
        let untouched_before = archive.entries.get("package.json").cloned();
        archive.set_file("cosa-nostra/loader.js", b"// loader".to_vec());
        archive.set_file("index.js", b"patched".to_vec());
        assert!(archive.remove_file("assets/logo.txt"));
        let parsed = AsarArchive::parse(&archive.to_bytes().unwrap()).unwrap();
        assert_eq!(parsed.read_file("cosa-nostra/loader.js").unwrap(), b"// loader");
        assert_eq!(parsed.read_file("index.js").unwrap(), b"patched");
        assert!(!parsed.exists("assets/logo.txt"));
        // The untouched file kept its original byte offset.
        assert_eq!(parsed.entries.get("package.json"), untouched_before.as_ref());
    }

    #[test]
    fn preserves_unpacked_entries() {
        let mut archive = sample();
        archive
            .header
            .get_mut("files")
            .unwrap()
            .as_object_mut()
            .unwrap()
            .insert("native".into(), json!({"files": {"addon.node": {"size": 42, "unpacked": true}}}));
        archive.set_file("index.js", b"changed".to_vec());
        let parsed = AsarArchive::parse(&archive.to_bytes().unwrap()).unwrap();
        assert!(parsed.exists("native/addon.node"));
        assert!(matches!(parsed.entries.get("native/addon.node"), Some(Entry::Unpacked)));
        assert!(parsed.read_file("native/addon.node").is_err());
        assert_eq!(parsed.read_file("index.js").unwrap(), b"changed");
    }

    #[test]
    fn rejects_truncated_and_garbage() {
        assert!(AsarArchive::parse(&[]).is_err());
        assert!(AsarArchive::parse(&[0u8; 32]).is_err());
        let bytes = sample().to_bytes().unwrap();
        assert!(AsarArchive::parse(&bytes[..bytes.len() - 3]).is_err());
    }
}
