//! In-memory ring buffer + file logger for real-time diagnostics (Mode Debug).

use std::collections::VecDeque;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

const MAX_ENTRIES: usize = 500;

struct LogEntry {
    id: u64,
    ts: String,
    level: &'static str,
    cat: &'static str,
    msg: String,
}

static ENABLED: AtomicBool = AtomicBool::new(false);
static NEXT_ID: AtomicU64 = AtomicU64::new(1);
static LOGS: OnceLock<Mutex<VecDeque<LogEntry>>> = OnceLock::new();

fn store() -> &'static Mutex<VecDeque<LogEntry>> {
    LOGS.get_or_init(|| Mutex::new(VecDeque::with_capacity(MAX_ENTRIES)))
}

pub fn log_file_path() -> PathBuf {
    std::env::temp_dir().join("lumiflow-studio-debug.log")
}

pub fn is_enabled() -> bool {
    ENABLED.load(Ordering::Relaxed)
}

pub fn set_enabled(on: bool) {
    ENABLED.store(on, Ordering::Relaxed);
    push(
        "INFO",
        "DEBUG",
        if on {
            "Mode Debug activé (journal en direct + écriture disque)"
        } else {
            "Mode Debug désactivé"
        },
    );
}

fn timestamp_hms_ms() -> String {
    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let total_secs = dur.as_secs();
    let ms = dur.subsec_millis();
    let h = (total_secs / 3600) % 24;
    let m = (total_secs / 60) % 60;
    let s = total_secs % 60;
    format!("{h:02}:{m:02}:{s:02}.{ms:03}")
}

/// Records one diagnostic line in the live ring buffer, stderr, and (when debug mode is enabled
/// or level is WARN/ERROR) the temp log file on disk.
pub fn push(level: &'static str, cat: &'static str, msg: impl Into<String>) {
    let msg = msg.into();
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let ts = timestamp_hms_ms();

    if let Ok(mut guard) = store().lock() {
        if guard.len() >= MAX_ENTRIES {
            guard.pop_front();
        }
        guard.push_back(LogEntry {
            id,
            ts: ts.clone(),
            level,
            cat,
            msg: msg.clone(),
        });
    }

    let line = format!("[{ts}] [{level}] [{cat}] {msg}");
    eprintln!("lumiflow: {line}");

    if is_enabled() || level == "ERROR" || level == "WARN" {
        if let Ok(mut f) = OpenOptions::new()
            .create(true)
            .append(true)
            .open(log_file_path())
        {
            let _ = writeln!(f, "[v{}] {line}", env!("CARGO_PKG_VERSION"));
        }
    }
}

pub fn clear() {
    if let Ok(mut guard) = store().lock() {
        guard.clear();
    }
    push("INFO", "DEBUG", "Journal effacé");
}

pub fn snapshot(since: u64) -> Value {
    let entries: Vec<Value> = store()
        .lock()
        .map(|guard| {
            guard
                .iter()
                .filter(|e| e.id > since)
                .map(|e| {
                    json!({
                        "id": e.id,
                        "ts": e.ts,
                        "level": e.level,
                        "cat": e.cat,
                        "msg": e.msg,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let last_id = NEXT_ID.load(Ordering::Relaxed).saturating_sub(1);
    json!({
        "enabled": is_enabled(),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "version": env!("CARGO_PKG_VERSION"),
        "log_file": log_file_path().to_string_lossy(),
        "last_id": last_id,
        "entries": entries,
    })
}
