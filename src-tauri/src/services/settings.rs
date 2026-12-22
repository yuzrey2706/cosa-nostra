use crate::error::{AppError, AppResult};
use crate::models::Settings;
use crate::storage::Store;

pub const SETTINGS_FILE: &str = "settings.json";

pub fn load(store: &Store) -> AppResult<Settings> {
    match store.read_json::<serde_json::Value>(SETTINGS_FILE)? {
        Some(value) => {
            // Tolerate older or partial configuration files: missing fields
            // fall back to defaults instead of failing the whole application.
            let defaults = serde_json::to_value(Settings::default())?;
            Ok(serde_json::from_value(merge(defaults, value))?)
        }
        None => Ok(Settings::default()),
    }
}

fn merge(base: serde_json::Value, override_value: serde_json::Value) -> serde_json::Value {
    match (base, override_value) {
        (serde_json::Value::Object(mut base_map), serde_json::Value::Object(override_map)) => {
            for (key, value) in override_map {
                let existing = base_map.remove(&key).unwrap_or(serde_json::Value::Null);
                base_map.insert(key, merge(existing, value));
            }
            serde_json::Value::Object(base_map)
        }
        (_, value) => value,
    }
}

pub fn save(store: &Store, settings: &Settings) -> AppResult<Settings> {
    validate(settings)?;
    store.ensure()?;
    store.write_json(SETTINGS_FILE, settings)?;
    Ok(settings.clone())
}

pub fn validate(settings: &Settings) -> AppResult<()> {
    if !matches!(settings.general.language.as_str(), "fr" | "en") {
        return Err(AppError::Invalid("language must be 'fr' or 'en'".into()));
    }
    if !matches!(settings.appearance.density.as_str(), "comfortable" | "compact") {
        return Err(AppError::Invalid("density must be 'comfortable' or 'compact'".into()));
    }
    if !(80..=130).contains(&settings.discord_preferences.font_scale) {
        return Err(AppError::Invalid("Discord font scale must be between 80 and 130".into()));
    }
    if !matches!(settings.discord_preferences.message_density.as_str(), "cozy" | "compact") {
        return Err(AppError::Invalid("Discord message density must be 'cozy' or 'compact'".into()));
    }
    if !matches!(settings.discord.preferred_channel.as_str(), "stable" | "ptb" | "canary") {
        return Err(AppError::Invalid("preferred Discord channel must be stable, ptb or canary".into()));
    }
    let accent = &settings.appearance.accent;
    let valid_hex = accent.len() == 7
        && accent.starts_with('#')
        && accent[1..].chars().all(|c| c.is_ascii_hexdigit());
    if !valid_hex {
        return Err(AppError::Invalid("accent colour must be a #RRGGBB value".into()));
    }
    let feed_url = settings.updates.feed_url.trim();
    if !feed_url.is_empty() && !feed_url.starts_with("https://") && !feed_url.starts_with("http://localhost") && !feed_url.starts_with("http://127.0.0.1") {
        return Err(AppError::Invalid("update feed must use HTTPS".into()));
    }
    let marketplace_url = settings.marketplace.url.trim();
    if !marketplace_url.is_empty() && !marketplace_url.starts_with("https://") && !marketplace_url.starts_with("http://localhost") && !marketplace_url.starts_with("http://127.0.0.1") {
        return Err(AppError::Invalid("marketplace URL must use HTTPS".into()));
    }
    let repo = settings.updates.github_repo.trim();
    if !repo.is_empty() {
        let valid = repo.split_once('/').map(|(owner, name)| {
            !owner.is_empty()
                && !name.is_empty()
                && !name.contains('/')
                && owner.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
                && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        }).unwrap_or(false);
        if !valid {
            return Err(AppError::Invalid("GitHub repository must look like owner/repo".into()));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_and_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let settings = load(&store).unwrap();
        assert_eq!(settings.appearance.accent, "#8B5CF6");
        let mut changed = settings.clone();
        changed.appearance.accent = "#B99AFF".into();
        save(&store, &changed).unwrap();
        assert_eq!(load(&store).unwrap().appearance.accent, "#B99AFF");
    }

    #[test]
    fn rejects_invalid_values() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let mut settings = load(&store).unwrap();
        settings.appearance.accent = "purple".into();
        assert!(save(&store, &settings).is_err());
        settings.appearance.accent = "#8B5CF6".into();
        settings.updates.feed_url = "http://example.com/feed.json".into();
        assert!(save(&store, &settings).is_err());
        settings.updates.feed_url = "https://example.com/feed.json".into();
        assert!(save(&store, &settings).is_ok());
    }
}
