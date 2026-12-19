//! The tray's own log: one line per event, appended beside the rebuild log.

use crate::config::Config;
use std::fs::OpenOptions;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

/// Tray log rolls to `.1` (or truncates in place if locked) past this size.
const TRAY_LOG_MAX: u64 = 2 * 1024 * 1024;
/// Initial header preserved to `*.onset` on sharing-violation fallback.
const ONSET_MAX: u64 = 64 * 1024;

/// One line in the tray log, for the watchdog's own record.
pub fn tray_log(cfg: &Config, text: &str) {
    log_line(&log_path(cfg), text);
}

/// Where the tray's own log lives: beside the rebuild log, under the script dir.
pub(super) fn log_path(cfg: &Config) -> PathBuf {
    cfg.script_dir.join(&cfg.tray_log_name)
}

/// Append ONE line to the tray log (size-capped at 2 MiB), best effort.
pub(super) fn log_line(path: &Path, text: &str) {
    rotate_if_over(path, TRAY_LOG_MAX);
    append_line(path, text);
}

/// Append ONE line without rotating, best effort. A tray that cannot write its log still runs the
/// app: this is a witness, never a dependency, so every failure here is swallowed deliberately.
pub(super) fn append_line(path: &Path, text: &str) {
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "[{}] {text}", crate::win::local_timestamp());
    }
}

/// Roll `path` to `<path>.1` when its size exceeds `max_bytes`.
///
/// When Windows refuses the rename with a sharing violation (`ERROR_SHARING_VIOLATION`, 32) or
/// `PermissionDenied` (e.g. a child process still holds the log open without `FILE_SHARE_DELETE`),
/// preserve up to the first 64 KiB into `<path>.onset` (once, if absent) and truncate `path` in
/// place with `set_len(0)`.
pub(super) fn rotate_if_over(path: &Path, max_bytes: u64) {
    if !std::fs::metadata(path).is_ok_and(|m| m.len() > max_bytes) {
        return;
    }
    let rotated = suffixed_path(path, ".1");
    if let Err(err) = std::fs::rename(path, &rotated) {
        if err.raw_os_error() == Some(32) || err.kind() == std::io::ErrorKind::PermissionDenied {
            preserve_onset(path);
            if let Ok(file) = OpenOptions::new().write(true).open(path) {
                let _ = file.set_len(0);
            }
        }
    }
}

fn suffixed_path(path: &Path, suffix: &str) -> PathBuf {
    let mut s = path.as_os_str().to_os_string();
    s.push(suffix);
    PathBuf::from(s)
}

fn preserve_onset(path: &Path) {
    let onset = suffixed_path(path, ".onset");
    if onset.exists() {
        return;
    }
    let Ok(f) = std::fs::File::open(path) else {
        return;
    };
    let mut buf = Vec::new();
    if f.take(ONSET_MAX).read_to_end(&mut buf).is_err() {
        return;
    }
    if let Ok(mut out) = OpenOptions::new().write(true).create_new(true).open(&onset) {
        let _ = out.write_all(&buf);
    }
}
