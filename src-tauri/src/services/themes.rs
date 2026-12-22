use crate::error::{AppError, AppResult};
use crate::models::{CssValidation, InstalledTheme, ThemeMeta};
use crate::security::validate_id;
use crate::services::settings;
use crate::storage::Store;
use chrono::Utc;
use std::path::Path;

pub const BUILTIN_ID: &str = "cosa-nostra";
pub const BUILTIN_CSS: &str = include_str!("../../resources/builtin-theme.css");
pub const MAX_CSS_SIZE: usize = 256 * 1024;

fn slugify(name: &str) -> String {
    let mut slug: String = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    while slug.contains("--") {
        slug = slug.replace("--", "-");
    }
    let slug = slug.trim_matches('-').to_string();
    let slug = if slug.is_empty() { "theme".to_string() } else { slug };
    if slug.chars().next().map(|c| c.is_ascii_digit()).unwrap_or(false) {
        format!("theme-{slug}")
    } else {
        slug
    }
}

pub fn ensure_builtin(store: &Store) -> AppResult<()> {
    store.ensure()?;
    if store.path(&format!("themes/{BUILTIN_ID}/theme.json"))?.exists() {
        return Ok(());
    }
    let meta = ThemeMeta {
        id: BUILTIN_ID.into(),
        name: "COSA NOSTRA".into(),
        author: "COSA NOSTRA".into(),
        version: env!("CARGO_PKG_VERSION").into(),
        description: "The official theme: obsidian black, deep violet panels and metallic lavender accents.".into(),
        builtin: true,
        updated_at: Utc::now().to_rfc3339(),
        favorite: true,
        size: BUILTIN_CSS.len() as u64,
    };
    store.write_json(&format!("themes/{BUILTIN_ID}/theme.json"), &meta)?;
    store.write_text(&format!("themes/{BUILTIN_ID}/theme.css"), BUILTIN_CSS)?;
    Ok(())
}

pub fn list(store: &Store, active_id: &str) -> AppResult<Vec<InstalledTheme>> {
    ensure_builtin(store)?;
    let mut themes = Vec::new();
    let dir = store.path("themes")?;
    if dir.is_dir() {
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            if !entry.file_type()?.is_dir() {
                continue;
            }
            let meta: Option<ThemeMeta> = store.read_json(&format!(
                "themes/{}/theme.json",
                entry.file_name().to_string_lossy()
            ))?;
            if let Some(meta) = meta {
                themes.push(InstalledTheme { active: meta.id == active_id, meta });
            }
        }
    }
    themes.sort_by(|a, b| b.meta.builtin.cmp(&a.meta.builtin).then(a.meta.name.cmp(&b.meta.name)));
    Ok(themes)
}

pub fn validate_css(css: &str) -> CssValidation {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    if css.len() > MAX_CSS_SIZE {
        errors.push(format!("CSS exceeds the {} KB limit", MAX_CSS_SIZE / 1024));
    }
    let lower = css.to_lowercase();
    if lower.contains("@import") {
        errors.push("CSS @import is not allowed: themes must be self-contained".into());
    }
    if lower.contains("expression(") || lower.contains("javascript:") || lower.contains("-moz-binding") {
        errors.push("CSS contains a forbidden executable construct".into());
    }
    if lower.contains("http://") {
        errors.push("Insecure http:// resources are not allowed; use https:// or data:".into());
    }
    if lower.contains("https://") {
        warnings.push("This theme loads remote resources over HTTPS; they may leak requests.".into());
    }
    let opens = css.matches('{').count();
    let closes = css.matches('}').count();
    if opens != closes {
        errors.push(format!("Unbalanced braces: {opens} opening, {closes} closing"));
    }
    if !css.contains('{') {
        warnings.push("No CSS rule detected.".into());
    }
    CssValidation { valid: errors.is_empty(), errors, warnings }
}

fn write_css_checked(store: &Store, id: &str, css: &str) -> AppResult<CssValidation> {
    let validation = validate_css(css);
    if !validation.valid {
        return Err(AppError::Invalid(validation.errors.join("; ")));
    }
    store.write_text(&format!("themes/{id}/theme.css"), css)?;
    Ok(validation)
}

pub fn create(store: &Store, name: &str, author: &str, description: &str, css: &str) -> AppResult<InstalledTheme> {
    if name.trim().is_empty() || name.len() > 80 {
        return Err(AppError::Invalid("theme name must be 1-80 characters".into()));
    }
    let mut id = slugify(name);
    let mut n = 2;
    while store.path(&format!("themes/{id}"))?.exists() {
        id = format!("{}-{n}", slugify(name));
        n += 1;
    }
    validate_id(&id, "theme")?;
    let validation = validate_css(css);
    if !validation.valid {
        return Err(AppError::Invalid(validation.errors.join("; ")));
    }
    let meta = ThemeMeta {
        id: id.clone(),
        name: name.trim().into(),
        author: if author.trim().is_empty() { "Unknown".into() } else { author.trim().into() },
        version: "1.0.0".into(),
        description: description.trim().into(),
        builtin: false,
        updated_at: Utc::now().to_rfc3339(),
        favorite: false,
        size: css.len() as u64,
    };
    store.write_json(&format!("themes/{id}/theme.json"), &meta)?;
    write_css_checked(store, &id, css)?;
    Ok(InstalledTheme { meta, active: false })
}

pub fn import_css(store: &Store, path: &Path) -> AppResult<InstalledTheme> {
    if path.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("css")) != Some(true) {
        return Err(AppError::Invalid("only .css theme files can be imported".into()));
    }
    let css = std::fs::read_to_string(path)?;
    let name = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Imported theme".into());
    create(store, &name, "Imported", "Theme imported from a CSS file.", &css)
}

pub fn save_css(store: &Store, id: &str, css: &str) -> AppResult<InstalledTheme> {
    validate_id(id, "theme")?;
    let mut meta: ThemeMeta = store
        .read_json(&format!("themes/{id}/theme.json"))?
        .ok_or_else(|| AppError::NotFound(format!("theme {id} does not exist")))?;
    if meta.builtin && css != BUILTIN_CSS {
        // Editing the official theme is allowed, but it is stored as a copy so
        // the original can always be restored.
        return create(store, &format!("{} (custom)", meta.name), &meta.author, &meta.description, css);
    }
    write_css_checked(store, id, css)?;
    meta.updated_at = Utc::now().to_rfc3339();
    meta.size = css.len() as u64;
    store.write_json(&format!("themes/{id}/theme.json"), &meta)?;
    Ok(InstalledTheme { meta, active: false })
}

pub fn toggle_favorite(store: &Store, id: &str) -> AppResult<()> {
    validate_id(id, "theme")?;
    let mut meta: ThemeMeta = store
        .read_json(&format!("themes/{id}/theme.json"))?
        .ok_or_else(|| AppError::NotFound(format!("theme {id} does not exist")))?;
    meta.favorite = !meta.favorite;
    store.write_json(&format!("themes/{id}/theme.json"), &meta)?;
    Ok(())
}

pub fn delete(store: &Store, id: &str) -> AppResult<Vec<InstalledTheme>> {
    validate_id(id, "theme")?;
    if id == BUILTIN_ID {
        return Err(AppError::Conflict("the official COSA NOSTRA theme cannot be deleted".into()));
    }
    let mut current = settings::load(store)?;
    if !store.path(&format!("themes/{id}"))?.exists() {
        return Err(AppError::NotFound(format!("theme {id} does not exist")));
    }
    store.remove(&format!("themes/{id}"))?;
    if current.appearance.theme_id == id {
        current.appearance.theme_id = BUILTIN_ID.into();
        settings::save(store, &current)?;
    }
    list(store, &current.appearance.theme_id)
}

pub fn set_active(store: &Store, id: &str) -> AppResult<Vec<InstalledTheme>> {
    validate_id(id, "theme")?;
    if !store.path(&format!("themes/{id}/theme.css"))?.is_file() {
        return Err(AppError::NotFound(format!("theme {id} is not installed")));
    }
    let mut current = settings::load(store)?;
    current.appearance.theme_id = id.to_string();
    settings::save(store, &current)?;
    list(store, &current.appearance.theme_id)
}

pub fn read_css(store: &Store, id: &str) -> AppResult<String> {
    validate_id(id, "theme")?;
    store
        .read_text(&format!("themes/{id}/theme.css"))?
        .ok_or_else(|| AppError::NotFound(format!("theme {id} has no stylesheet")))
}

pub fn export(store: &Store, id: &str, destination: &Path) -> AppResult<()> {
    let css = read_css(store, id)?;
    if destination.exists() {
        return Err(AppError::Conflict(format!("{} already exists", destination.display())));
    }
    if let Some(parent) = destination.parent() {
        if !parent.exists() {
            return Err(AppError::NotFound("destination folder does not exist".into()));
        }
    }
    std::fs::write(destination, css)?;
    Ok(())
}

pub fn active_css(store: &Store) -> AppResult<Option<(String, String)>> {
    let current = settings::load(store)?;
    let id = current.appearance.theme_id;
    if let Some(css) = store.read_text(&format!("themes/{id}/theme.css"))? {
        return Ok(Some((id, css)));
    }
    // Never leave Discord without a theme because a theme folder disappeared.
    Ok(Some((BUILTIN_ID.to_string(), BUILTIN_CSS.to_string())))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seeds_and_protects_builtin() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let themes = list(&store, BUILTIN_ID).unwrap();
        assert_eq!(themes.len(), 1);
        assert!(themes[0].meta.builtin);
        assert!(themes[0].active);
        assert!(delete(&store, BUILTIN_ID).is_err());
    }

    #[test]
    fn creates_unique_ids_and_activates() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let a = create(&store, "Midnight", "me", "dark", body()).unwrap();
        let b = create(&store, "Midnight", "me", "dark", body()).unwrap();
        assert_ne!(a.meta.id, b.meta.id);
        set_active(&store, &a.meta.id).unwrap();
        assert!(list(&store, &a.meta.id).unwrap().iter().any(|t| t.active && t.meta.id == a.meta.id));
        delete(&store, &a.meta.id).unwrap();
        let current = settings::load(&store).unwrap();
        assert_eq!(current.appearance.theme_id, BUILTIN_ID);
    }

    #[test]
    fn rejects_dangerous_css() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        assert!(create(&store, "Bad", "x", "", "@import url('http://evil');").is_err());
        assert!(create(&store, "Bad2", "x", "", "body { background: url(javascript:alert(1)); }").is_err());
        assert!(create(&store, "Unbalanced", "x", "", "body { color: red;").is_err());
        assert!(validate_css("body { color: red; }").valid);
        assert!(!validate_css("body { color: red; } @import 'x';").valid);
    }

    #[test]
    fn importing_requires_css_extension() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::new(dir.path());
        let file = dir.path().join("theme.txt");
        std::fs::write(&file, "body{}").unwrap();
        assert!(import_css(&store, &file).is_err());
        let css = dir.path().join("My Theme.css");
        std::fs::write(&css, "body { color: #fff; }").unwrap();
        let imported = import_css(&store, &css).unwrap();
        assert_eq!(imported.meta.name, "My Theme");
    }

    fn body() -> &'static str {
        "body { background: #08070d; color: #f7f3ff; }"
    }
}
