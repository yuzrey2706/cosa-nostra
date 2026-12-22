use crate::error::{AppError, AppResult};
use serde::de::DeserializeOwned;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

/// Filesystem-backed JSON storage rooted in the application data directory.
/// Writes are atomic (temporary file + rename) to avoid corrupting state on
/// power loss or a crash mid-write.
#[derive(Debug, Clone)]
pub struct Store {
    root: PathBuf,
}

impl Store {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn ensure(&self) -> AppResult<()> {
        fs::create_dir_all(&self.root)?;
        Ok(())
    }

    pub fn path(&self, relative: &str) -> AppResult<PathBuf> {
        crate::security::safe_join(&self.root, relative)
    }

    pub fn read_json<T: DeserializeOwned>(&self, relative: &str) -> AppResult<Option<T>> {
        let path = self.path(relative)?;
        match fs::read(&path) {
            Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes)?)),
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(err) => Err(err.into()),
        }
    }

    pub fn write_json<T: Serialize>(&self, relative: &str, value: &T) -> AppResult<()> {
        let path = self.path(relative)?;
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_vec_pretty(value)?;
        write_atomic(&path, &json)
    }

    pub fn read_text(&self, relative: &str) -> AppResult<Option<String>> {
        let path = self.path(relative)?;
        match fs::read_to_string(&path) {
            Ok(text) => Ok(Some(text)),
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(err) => Err(err.into()),
        }
    }

    pub fn write_text(&self, relative: &str, text: &str) -> AppResult<()> {
        let path = self.path(relative)?;
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        write_atomic(&path, text.as_bytes())
    }

    pub fn remove(&self, relative: &str) -> AppResult<()> {
        let path = self.path(relative)?;
        if path.is_dir() {
            fs::remove_dir_all(&path)?;
        } else if path.exists() {
            fs::remove_file(&path)?;
        }
        Ok(())
    }
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> AppResult<()> {
    let parent = path
        .parent()
        .ok_or_else(|| AppError::Invalid("target has no parent directory".into()))?;
    fs::create_dir_all(parent)?;
    let tmp = parent.join(format!(".{}.tmp", uuid::Uuid::new_v4()));
    fs::write(&tmp, bytes)?;
    // On Windows, rename over an existing file fails; remove first, keeping the
    // window of inconsistency minimal.
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp, path)?;
    Ok(())
}

/// Replaces a file while keeping the previous version until the new one is in
/// place. Used for Discord archives, where a failed write must never leave a
/// half-patched client.
pub fn replace_file(target: &Path, bytes: &[u8]) -> AppResult<()> {
    let parent = target
        .parent()
        .ok_or_else(|| AppError::Invalid("target has no parent directory".into()))?;
    let token = uuid::Uuid::new_v4();
    let name = target.file_name().unwrap_or_default().to_string_lossy();
    let tmp = parent.join(format!(".{name}.{token}.new"));
    let old = parent.join(format!(".{name}.{token}.old"));
    fs::write(&tmp, bytes)?;
    fs::rename(target, &old)?;
    match fs::rename(&tmp, target) {
        Ok(()) => {
            let _ = fs::remove_file(&old);
            Ok(())
        }
        Err(err) => {
            let _ = fs::rename(&old, target);
            let _ = fs::remove_file(&tmp);
            Err(err.into())
        }
    }
}

/// Probes a directory for write access by creating and deleting a temp file.
pub fn ensure_writable_dir(dir: &Path) -> AppResult<()> {
    if !dir.is_dir() {
        return Err(AppError::NotFound(format!("directory does not exist: {}", dir.display())));
    }
    let probe = dir.join(format!(".cosa-write-test-{}", uuid::Uuid::new_v4()));
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
        .map_err(|_| {
            AppError::Security(
                "COSA NOSTRA cannot write to the Discord folder. Close Discord and run the application as administrator."
                    .into(),
            )
        })?;
    use std::io::Write;
    let _ = file.write_all(b"cosa");
    drop(file);
    let _ = fs::remove_file(&probe);
    Ok(())
}

/// Recursively copies a directory, preserving the relative layout.
pub fn copy_dir(from: &Path, to: &Path) -> AppResult<()> {
    for entry in walkdir::WalkDir::new(from) {
        let entry = entry.map_err(|e| AppError::Io(std::io::Error::other(e)))?;
        let rel = entry.path().strip_prefix(from).unwrap_or(entry.path());
        let target = to.join(rel);
        if entry.file_type().is_dir() {
            fs::create_dir_all(&target)?;
        } else {
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent)?;
            }
            fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

/// Directory size in bytes.
pub fn dir_size(path: &Path) -> u64 {
    walkdir::WalkDir::new(path)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .filter_map(|e| e.metadata().ok())
        .map(|m| m.len())
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn round_trips_json() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        store.ensure().unwrap();
        assert!(store.read_json::<serde_json::Value>("settings.json").unwrap().is_none());
        store.write_json("settings.json", &json!({"theme": "cosa"})).unwrap();
        let read: serde_json::Value = store.read_json("settings.json").unwrap().unwrap();
        assert_eq!(read["theme"], "cosa");
    }

    #[test]
    fn rejects_escaping_paths() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        assert!(store.write_text("../escape.txt", "nope").is_err());
    }
}
