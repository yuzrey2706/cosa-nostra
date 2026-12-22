use crate::error::AppResult;
use crate::storage::Store;
use log::{LevelFilter, Log, Metadata, Record};
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::Mutex;

pub const LOG_FILE: &str = "logs/cosa-nostra.log";

struct FileLogger {
    file: Mutex<File>,
}

impl Log for FileLogger {
    fn enabled(&self, _metadata: &Metadata) -> bool {
        true
    }

    fn log(&self, record: &Record) {
        if !self.enabled(record.metadata()) {
            return;
        }
        if let Ok(mut file) = self.file.lock() {
            let _ = writeln!(
                file,
                "{} [{}] {}: {}",
                chrono::Utc::now().to_rfc3339(),
                record.level(),
                record.target(),
                record.args()
            );
        }
    }

    fn flush(&self) {
        if let Ok(mut file) = self.file.lock() {
            let _ = file.flush();
        }
    }
}

pub fn init(data_dir: &Path, level: LevelFilter) -> AppResult<()> {
    let log_path = data_dir.join(LOG_FILE);
    if let Some(parent) = log_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let file = OpenOptions::new().create(true).append(true).open(&log_path)?;
    let logger = FileLogger { file: Mutex::new(file) };
    log::set_max_level(level);
    // set_boxed_logger can only be called once per process.
    let _ = log::set_boxed_logger(Box::new(logger));
    Ok(())
}

pub fn read_tail(store: &Store, max_lines: usize) -> AppResult<String> {
    let Some(text) = store.read_text(LOG_FILE)? else {
        return Ok(String::new());
    };
    let lines: Vec<&str> = text.lines().collect();
    let start = lines.len().saturating_sub(max_lines.clamp(1, 5000));
    Ok(lines[start..].join("\n"))
}

pub fn clear(store: &Store) -> AppResult<()> {
    store.write_text(LOG_FILE, "")
}
