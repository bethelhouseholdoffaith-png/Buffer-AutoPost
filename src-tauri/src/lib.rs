use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;
use url::Url;

const MAX_DESKTOP_VIDEO_BYTES: u64 = 200 * 1024 * 1024;
const TRUSTED_RELEASE_PREFIX: &str =
    "https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/";
const COMPILED_UPDATER_PUBKEY: Option<&'static str> = option_env!("TAURI_UPDATER_PUBKEY");

pub struct PreparedDesktopUpdate {
    update: Update,
    bytes: Vec<u8>,
    version: String,
    notes: Option<String>,
    pub_date: Option<String>,
}

#[derive(Default)]
pub struct PendingUpdateState {
    checked: Mutex<Option<Update>>,
    prepared: Mutex<Option<PreparedDesktopUpdate>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopAppInfo {
    pub app_name: String,
    pub version: String,
    pub identifier: String,
    pub platform: String,
    pub os: String,
    pub arch: String,
    pub default_channel: String,
    pub signed_updates_configured: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopUpdateMetadata {
    pub version: String,
    pub current_version: String,
    pub body: Option<String>,
    pub date: Option<String>,
    pub download_url: String,
    pub is_signed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopDownloadProgressEvent {
    pub version: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<u8>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopUpdateReadyEvent {
    pub version: String,
    pub notes: Option<String>,
    pub pub_date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedDesktopMediaFile {
    pub name: String,
    pub mime_type: String,
    pub size: u64,
    pub bytes: Vec<u8>,
}

fn resolve_updater_pubkey() -> Option<String> {
    if let Some(pk) = COMPILED_UPDATER_PUBKEY {
        let trimmed = pk.trim();
        if !trimmed.is_empty() && !trimmed.contains("REPLACE_WITH") {
            return Some(trimmed.to_string());
        }
    }
    None
}

fn validate_trusted_manifest_url(raw_url: &str) -> Result<Url, String> {
    let trimmed = raw_url.trim();
    if !trimmed.starts_with(TRUSTED_RELEASE_PREFIX) {
        return Err(
            "Rejected untrusted update endpoint. Updates are only allowed from the official BufferPlus GitHub Releases repository."
                .to_string(),
        );
    }
    let parsed = Url::parse(trimmed).map_err(|e| format!("Invalid update endpoint URL: {e}"))?;
    if parsed.scheme() != "https" {
        return Err("Update endpoints must use HTTPS.".to_string());
    }
    Ok(parsed)
}

fn is_trusted_download_url(raw_url: &str) -> bool {
    raw_url.starts_with("https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/")
        || raw_url.starts_with("https://objects.githubusercontent.com/")
        || raw_url.starts_with("https://github-releases.githubusercontent.com/")
        || raw_url.starts_with("https://release-assets.githubusercontent.com/")
}

#[tauri::command]
fn get_desktop_app_info(app: AppHandle) -> DesktopAppInfo {
    let pkg = app.package_info();
    DesktopAppInfo {
        app_name: pkg.name.clone(),
        version: pkg.version.to_string(),
        identifier: app.config().identifier.clone(),
        platform: "windows-desktop".to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        default_channel: "beta".to_string(),
        signed_updates_configured: resolve_updater_pubkey().is_some(),
    }
}

#[tauri::command]
async fn get_prepared_desktop_update(
    state: State<'_, PendingUpdateState>,
) -> Result<Option<DesktopUpdateReadyEvent>, String> {
    let guard = state.prepared.lock().await;
    Ok(guard.as_ref().map(|item| DesktopUpdateReadyEvent {
        version: item.version.clone(),
        notes: item.notes.clone(),
        pub_date: item.pub_date.clone(),
    }))
}

#[tauri::command]
async fn check_desktop_update(
    app: AppHandle,
    state: State<'_, PendingUpdateState>,
    manifest_url: String,
) -> Result<Option<DesktopUpdateMetadata>, String> {
    let endpoint = validate_trusted_manifest_url(&manifest_url)?;
    let pubkey = resolve_updater_pubkey().ok_or_else(|| {
        "UPDATE_PUBKEY_NOT_CONFIGURED: Signing verification key is not embedded in this build."
            .to_string()
    })?;

    let mut last_err = String::new();
    let mut found_update: Option<Update> = None;

    for attempt in 0..3 {
        let builder = app
            .updater_builder()
            .endpoints(vec![endpoint.clone()])
            .map_err(|e| format!("Failed to configure updater endpoint: {e}"))?
            .pubkey(pubkey.clone());

        let updater = builder
            .build()
            .map_err(|e| format!("Failed to initialize updater: {e}"))?;

        match updater.check().await {
            Ok(opt) => {
                found_update = opt;
                last_err.clear();
                break;
            }
            Err(err) => {
                last_err = err.to_string();
                if attempt < 2 {
                    let delay_ms = 600u64 * (1u64 << attempt);
                    tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                }
            }
        }
    }

    if !last_err.is_empty() {
        return Err(format!("Could not check signed desktop update manifest: {last_err}"));
    }

    let Some(update) = found_update else {
        let mut checked_guard = state.checked.lock().await;
        *checked_guard = None;
        return Ok(None);
    };

    let download_url = update.download_url.to_string();
    if !is_trusted_download_url(&download_url) {
        return Err("Rejected desktop update package from untrusted download host.".to_string());
    }

    let meta = DesktopUpdateMetadata {
        version: update.version.clone(),
        current_version: update.current_version.clone(),
        body: update.body.clone(),
        date: update.date.map(|d| d.to_string()),
        download_url,
        is_signed: true,
    };

    let mut checked_guard = state.checked.lock().await;
    *checked_guard = Some(update);

    Ok(Some(meta))
}

#[tauri::command]
async fn download_and_prepare_desktop_update(
    app: AppHandle,
    state: State<'_, PendingUpdateState>,
    manifest_url: Option<String>,
) -> Result<DesktopUpdateReadyEvent, String> {
    // Check if an identical update is already prepared in memory
    let mut update_opt = {
        let mut checked_guard = state.checked.lock().await;
        checked_guard.take()
    };

    if update_opt.is_none() {
        if let Some(url) = manifest_url {
            let endpoint = validate_trusted_manifest_url(&url)?;
            let pubkey = resolve_updater_pubkey().ok_or_else(|| {
                "UPDATE_PUBKEY_NOT_CONFIGURED: Signing verification key is not embedded in this build."
                    .to_string()
            })?;
            let updater = app
                .updater_builder()
                .endpoints(vec![endpoint])
                .map_err(|e| format!("Failed to configure updater endpoint: {e}"))?
                .pubkey(pubkey)
                .build()
                .map_err(|e| format!("Failed to initialize updater: {e}"))?;
            update_opt = updater
                .check()
                .await
                .map_err(|e| format!("Update check failed: {e}"))?;
        }
    }

    let update = update_opt.ok_or_else(|| "No desktop update is currently available.".to_string())?;
    let download_url = update.download_url.to_string();
    if !is_trusted_download_url(&download_url) {
        return Err("Rejected untrusted update binary URL.".to_string());
    }

    let version = update.version.clone();
    let notes = update.body.clone();
    let pub_date = update.date.map(|d| d.to_string());

    let app_for_progress = app.clone();
    let version_for_progress = version.clone();
    let mut downloaded_bytes: u64 = 0;

    // Downloads and cryptographically verifies the Ed25519 signature WITHOUT applying/restarting yet
    let bytes = update
        .download(
            move |chunk_length, content_length| {
                downloaded_bytes += chunk_length as u64;
                let percent = content_length.and_then(|total| {
                    if total == 0 {
                        None
                    } else {
                        Some(((downloaded_bytes.saturating_mul(100)) / total).min(100) as u8)
                    }
                });
                let _ = app_for_progress.emit(
                    "desktop-updater://progress",
                    DesktopDownloadProgressEvent {
                        version: version_for_progress.clone(),
                        downloaded_bytes,
                        total_bytes: content_length,
                        percent,
                    },
                );
            },
            || {},
        )
        .await
        .map_err(|e| format!("Desktop update download or signature verification failed: {e}"))?;

    let ready_event = DesktopUpdateReadyEvent {
        version: version.clone(),
        notes: notes.clone(),
        pub_date: pub_date.clone(),
    };

    {
        let mut prepared_guard = state.prepared.lock().await;
        *prepared_guard = Some(PreparedDesktopUpdate {
            update,
            bytes,
            version: version.clone(),
            notes,
            pub_date,
        });
    }

    let _ = app.emit("desktop-updater://ready", ready_event.clone());

    let _ = app
        .notification()
        .builder()
        .title("BufferPlus update ready")
        .body(format!(
            "Version {} has been downloaded and verified. Restart to update when ready.",
            version
        ))
        .show();

    Ok(ready_event)
}

#[tauri::command]
async fn install_desktop_update_and_restart(
    app: AppHandle,
    state: State<'_, PendingUpdateState>,
) -> Result<(), String> {
    let prepared = {
        let mut guard = state.prepared.lock().await;
        guard.take()
    };

    let prepared = prepared.ok_or_else(|| {
        "No downloaded desktop update is waiting to be installed.".to_string()
    })?;

    if let Err(err) = prepared.update.install(&prepared.bytes) {
        let mut guard = state.prepared.lock().await;
        *guard = Some(prepared);
        return Err(format!("Failed to install verified desktop update: {err}"));
    }

    app.restart();
}

#[tauri::command]
fn send_desktop_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| format!("Notification error: {e}"))
}

#[tauri::command]
async fn pick_media_file(app: AppHandle) -> Result<Option<PickedDesktopMediaFile>, String> {
    let app_handle = app.clone();
    tokio::task::spawn_blocking(move || {
        let picked = app_handle
            .dialog()
            .file()
            .add_filter("Video Files", &["mp4", "mov", "webm", "m4v"])
            .blocking_pick_file();

        let Some(file_path) = picked else {
            return Ok(None);
        };

        let path = file_path
            .into_path()
            .map_err(|e| format!("Unsupported file path: {e}"))?;

        let meta = std::fs::metadata(&path)
            .map_err(|e| format!("Could not read selected file metadata: {e}"))?;
        if meta.len() > MAX_DESKTOP_VIDEO_BYTES {
            return Err("Selected file exceeds the 200 MB upload limit.".to_string());
        }

        let bytes = std::fs::read(&path)
            .map_err(|e| format!("Could not read selected file bytes: {e}"))?;

        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("video.mp4")
            .to_string();

        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();

        let mime_type = match ext.as_str() {
            "mov" => "video/quicktime",
            "webm" => "video/webm",
            "m4v" => "video/x-m4v",
            _ => "video/mp4",
        }
        .to_string();

        Ok(Some(PickedDesktopMediaFile {
            name,
            mime_type,
            size: meta.len(),
            bytes,
        }))
    })
    .await
    .map_err(|e| format!("File picker task failed: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(PendingUpdateState::default())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![
            get_desktop_app_info,
            get_prepared_desktop_update,
            check_desktop_update,
            download_and_prepare_desktop_update,
            install_desktop_update_and_restart,
            send_desktop_notification,
            pick_media_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BufferPlus desktop application");
}
