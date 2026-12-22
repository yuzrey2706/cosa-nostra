use crate::error::{AppError, AppResult};
use crate::models::DiscordInstallation;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

/// Hides the console window of helper processes on Windows. Without this,
/// tasklist/taskkill briefly flash a console window when called from the GUI.
#[cfg(windows)]
fn hide_console(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console(_command: &mut Command) {}

/// Finds the Discord client executable (Discord.exe / DiscordPTB.exe / …),
/// excluding updater helpers.
pub fn client_executable(installation: &DiscordInstallation) -> AppResult<PathBuf> {
    let dir = Path::new(&installation.app_path);
    let entries = std::fs::read_dir(dir).map_err(|_| {
        AppError::NotFound("Discord installation folder is not readable.".into())
    })?;
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let lower = name.to_lowercase();
        if path.is_file()
            && lower.starts_with("discord")
            && lower.ends_with(".exe")
            && !lower.contains("updater")
        {
            return Ok(path);
        }
    }
    Err(AppError::NotFound("Discord executable not found in this installation.".into()))
}

/// Returns the running process IDs for an image name (Windows tasklist).
fn pids_for_image(image: &str) -> Vec<String> {
    let mut command = Command::new("tasklist");
    command.args(["/FI", &format!("IMAGENAME eq {image}"), "/FO", "CSV", "/NH"]);
    hide_console(&mut command);
    let Ok(output) = command.output() else { return Vec::new() };
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines()
        .filter(|line| line.starts_with('"'))
        .filter_map(|line| line.split("\",\"").nth(1).map(|pid| pid.trim_matches('"').to_string()))
        .filter(|pid| pid.chars().all(|c| c.is_ascii_digit()))
        .collect()
}

pub fn is_running(installation: &DiscordInstallation) -> bool {
    let Ok(exe) = client_executable(installation) else { return false };
    let image = exe.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    !pids_for_image(&image).is_empty()
}

/// Force-closes the Discord client of this installation.
pub fn close(installation: &DiscordInstallation) -> AppResult<()> {
    let exe = client_executable(installation)?;
    let image = exe.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    for pid in pids_for_image(&image) {
        let mut command = Command::new("taskkill");
        command.args(["/PID", &pid, "/T", "/F"]);
        hide_console(&mut command);
        let _ = command.output();
    }
    let deadline = Instant::now() + Duration::from_secs(8);
    while !pids_for_image(&image).is_empty() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(250));
    }
    Ok(())
}

/// Force-closes the Discord client of this installation and starts it again.
/// The caller must have asked the user for confirmation: unsent messages can be
/// lost when a client is terminated.
pub fn restart(installation: &DiscordInstallation) -> AppResult<()> {
    let exe = client_executable(installation)?;
    close(installation)?;
    Command::new(&exe)
        .spawn()
        .map_err(|e| AppError::Io(std::io::Error::other(format!("cannot start Discord: {e}"))))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_client_executable_and_ignores_updaters() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("Update.exe"), b"x").unwrap();
        std::fs::write(dir.path().join("DiscordPTB.exe"), b"x").unwrap();
        let installation = DiscordInstallation {
            id: "discordptb".into(),
            branch: "PTB".into(),
            version: "1.0.0".into(),
            app_path: dir.path().to_string_lossy().to_string(),
            resources_path: dir.path().join("resources").to_string_lossy().to_string(),
            has_asar: false,
        };
        let exe = client_executable(&installation).unwrap();
        assert_eq!(exe.file_name().unwrap(), "DiscordPTB.exe");
    }

    #[test]
    fn errors_when_no_client_exists() {
        let dir = tempfile::tempdir().unwrap();
        let installation = DiscordInstallation {
            id: "discord".into(),
            branch: "Stable".into(),
            version: "1.0.0".into(),
            app_path: dir.path().to_string_lossy().to_string(),
            resources_path: dir.path().join("resources").to_string_lossy().to_string(),
            has_asar: false,
        };
        assert!(client_executable(&installation).is_err());
        assert!(!is_running(&installation));
    }
}
