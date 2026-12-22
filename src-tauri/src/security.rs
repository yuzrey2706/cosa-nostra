use crate::error::{AppError, AppResult};
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::{Component, Path, PathBuf};

/// Identifiers end up in filesystem paths, so they are strictly validated.
pub fn validate_id(id: &str, what: &str) -> AppResult<()> {
    let ok = !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        && !id.starts_with('.')
        && id.chars().next().map(|c| c.is_ascii_alphanumeric()).unwrap_or(false);
    if ok {
        Ok(())
    } else {
        Err(AppError::Invalid(format!(
            "{what} identifier is invalid: expected 1-64 characters [a-z0-9._-], got {id:?}"
        )))
    }
}

/// Lexically normalises a path without touching the filesystem.
pub fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// Ensures `candidate` stays inside `root` (defence against path traversal).
pub fn ensure_within(root: &Path, candidate: &Path) -> AppResult<PathBuf> {
    let root = normalize(root);
    let candidate = normalize(candidate);
    if candidate == root || candidate.starts_with(&root) {
        Ok(candidate)
    } else {
        Err(AppError::Security(format!(
            "path escapes the managed directory: {}",
            candidate.display()
        )))
    }
}

pub fn safe_join(root: &Path, relative: &str) -> AppResult<PathBuf> {
    let rel = Path::new(relative);
    if rel.is_absolute() {
        return Err(AppError::Security("absolute paths are not accepted".into()));
    }
    ensure_within(root, &root.join(rel))
}

pub fn sha256_file(path: &Path) -> AppResult<String> {
    let file = File::open(path)?;
    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let read = reader.read(&mut buf)?;
        if read == 0 {
            break;
        }
        hasher.update(&buf[..read]);
    }
    Ok(hex::encode(hasher.finalize()))
}

pub fn sha256_bytes(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

/// Human readable byte size used in UI payloads.
pub fn human_size(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    if unit == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.1} {}", UNITS[unit])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_identifiers() {
        assert!(validate_id("my-plugin_1.2", "plugin").is_ok());
        assert!(validate_id("../evil", "plugin").is_err());
        assert!(validate_id("", "plugin").is_err());
        assert!(validate_id(".hidden", "plugin").is_err());
        assert!(validate_id("a b", "plugin").is_err());
        assert!(validate_id("x".repeat(65).as_str(), "plugin").is_err());
    }

    #[test]
    fn blocks_path_traversal() {
        let root = Path::new("C:/data");
        assert!(ensure_within(root, Path::new("C:/data/plugins/a")).is_ok());
        assert!(ensure_within(root, Path::new("C:/data/../Windows")).is_err());
        assert!(ensure_within(root, Path::new("C:/other")).is_err());
        assert!(safe_join(root, "../../evil").is_err());
        assert!(safe_join(root, "C:/absolute").is_err());
    }
}
