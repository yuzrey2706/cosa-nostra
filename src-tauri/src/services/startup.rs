use crate::error::AppResult;

/// Registers or removes COSA NOSTRA from the current user's Windows startup
/// entries. This is transparent: the entry is visible in Task Manager.
#[cfg(windows)]
pub fn set_launch_on_startup(enabled: bool) -> AppResult<()> {
    use crate::error::AppError;
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu
        .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")
        .map_err(|e| AppError::Io(std::io::Error::other(format!("cannot access startup registry: {e}"))))?;
    if enabled {
        let exe = std::env::current_exe()?;
        key.set_value("COSA NOSTRA", &format!("\"{}\"", exe.display()))
            .map_err(|e| AppError::Io(std::io::Error::other(format!("cannot register startup entry: {e}"))))?;
    } else {
        let _ = key.delete_value("COSA NOSTRA");
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn set_launch_on_startup(_enabled: bool) -> AppResult<()> {
    Ok(())
}
