pub mod commands;
pub mod error;
pub mod logging;
pub mod models;
pub mod security;
pub mod services;
pub mod storage;

use storage::Store;

/// Shared application state injected into every Tauri command.
#[derive(Clone)]
pub struct AppState {
    pub store: Store,
}
