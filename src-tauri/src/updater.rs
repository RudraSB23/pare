use crate::portable::PortablePaths;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{BufReader, Read};
use std::path::Path;
#[cfg(not(debug_assertions))]
use std::path::PathBuf;
#[cfg(not(debug_assertions))]
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Instant;
use tauri::ipc::Channel;
use tokio::fs::OpenOptions;
use tokio::io::AsyncWriteExt;

#[cfg(all(windows, not(debug_assertions)))]
use std::os::windows::process::CommandExt;

#[cfg(all(windows, not(debug_assertions)))]
const CREATE_NO_WINDOW: u32 = 0x08000000;
#[cfg(all(windows, not(debug_assertions)))]
const DETACHED_PROCESS: u32 = 0x00000008;

pub const GITHUB_REPO: &str = "RudraSB23/pare";
const STAGED_EXE_NAME: &str = "PARE.update.exe";
const STAGED_PART_NAME: &str = "PARE.update.part";
const STAGED_VERSION_NAME: &str = "PARE.update.version";
const SWAP_SCRIPT_NAME: &str = "pare-apply-update.cmd";

fn default_true() -> bool {
    true
}

fn default_reasoning() -> String {
    "low".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default)]
    pub auto_download_updates: bool,
    #[serde(default)]
    pub include_prereleases: bool,
    #[serde(default)]
    pub start_in_incognito: bool,
    #[serde(default = "default_true")]
    pub default_web_search: bool,
    #[serde(default = "default_reasoning")]
    pub default_reasoning_effort: String,
    #[serde(default = "default_true")]
    pub clear_cache_on_exit: bool,
    #[serde(default = "default_true")]
    pub auto_benchmark_drive: bool,
    #[serde(default)]
    pub skipped_version: Option<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            auto_check_updates: true,
            auto_download_updates: false,
            include_prereleases: false,
            start_in_incognito: false,
            default_web_search: true,
            default_reasoning_effort: "low".to_string(),
            clear_cache_on_exit: true,
            auto_benchmark_drive: true,
            skipped_version: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub tag_name: String,
    pub release_name: String,
    pub release_notes: String,
    pub release_url: String,
    pub published_at: Option<String>,
    pub prerelease: bool,
    pub update_available: bool,
    pub asset_name: String,
    pub asset_download_url: String,
    pub asset_size: u64,
    pub checksum_url: Option<String>,
    pub staged_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", content = "data")]
pub enum UpdateProgressEvent {
    Downloading {
        downloaded_bytes: u64,
        total_bytes: u64,
        speed_bps: f64,
        eta_secs: Option<u64>,
    },
    Verifying,
    ReadyToInstall {
        version: String,
        staged_path: String,
        sha256_verified: bool,
    },
    Cancelled,
    Error {
        message: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
pub struct GhReleaseAsset {
    pub name: String,
    pub browser_download_url: String,
    #[serde(default)]
    pub size: u64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GhUpdateRelease {
    #[serde(default)]
    pub tag_name: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub html_url: String,
    #[serde(default)]
    pub published_at: Option<String>,
    #[serde(default)]
    pub draft: bool,
    #[serde(default)]
    pub prerelease: bool,
    #[serde(default)]
    pub assets: Vec<GhReleaseAsset>,
}

pub struct UpdateManager {
    cancel_flag: Arc<AtomicBool>,
    client: reqwest::Client,
}

impl UpdateManager {
    pub fn new() -> Self {
        let ua = format!("PARE-Updater/{}", env!("CARGO_PKG_VERSION"));
        let client = reqwest::Client::builder()
            .user_agent(ua)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
            client,
        }
    }

    pub fn reset_cancel(&self) {
        self.cancel_flag.store(false, Ordering::SeqCst);
    }

    pub fn cancel(&self) {
        self.cancel_flag.store(true, Ordering::SeqCst);
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedSemver {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
    pub pre: Option<String>,
}

pub fn parse_semver(raw: &str) -> Option<ParsedSemver> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let without_build = trimmed.split('+').next()?.trim();
    let (core, pre) = match without_build.split_once('-') {
        Some((c, p)) => (
            c,
            if p.trim().is_empty() {
                None
            } else {
                Some(p.trim().to_string())
            },
        ),
        None => (without_build, None),
    };
    let parts: Vec<&str> = core.split('.').collect();
    if parts.is_empty() || parts.len() > 3 {
        return None;
    }
    let major = parts[0].parse::<u64>().ok()?;
    let minor = parts.get(1).and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let patch = parts.get(2).and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    Some(ParsedSemver {
        major,
        minor,
        patch,
        pre,
    })
}

fn compare_pre(a: &Option<String>, b: &Option<String>) -> std::cmp::Ordering {
    use std::cmp::Ordering as Cmp;
    match (a, b) {
        (None, None) => Cmp::Equal,
        (None, Some(_)) => Cmp::Greater,
        (Some(_), None) => Cmp::Less,
        (Some(pa), Some(pb)) => {
            let a_parts: Vec<&str> = pa.split('.').collect();
            let b_parts: Vec<&str> = pb.split('.').collect();
            let len = a_parts.len().max(b_parts.len());
            for i in 0..len {
                match (a_parts.get(i), b_parts.get(i)) {
                    (None, Some(_)) => return Cmp::Less,
                    (Some(_), None) => return Cmp::Greater,
                    (Some(sa), Some(sb)) => {
                        let ord = match (sa.parse::<u64>(), sb.parse::<u64>()) {
                            (Ok(na), Ok(nb)) => na.cmp(&nb),
                            (Ok(_), Err(_)) => Cmp::Less,
                            (Err(_), Ok(_)) => Cmp::Greater,
                            (Err(_), Err(_)) => sa.cmp(sb),
                        };
                        if ord != Cmp::Equal {
                            return ord;
                        }
                    }
                    (None, None) => break,
                }
            }
            Cmp::Equal
        }
    }
}

pub fn compare_semver(a: &ParsedSemver, b: &ParsedSemver) -> std::cmp::Ordering {
    (a.major, a.minor, a.patch)
        .cmp(&(b.major, b.minor, b.patch))
        .then_with(|| compare_pre(&a.pre, &b.pre))
}

pub fn is_newer_version(latest: &str, current: &str) -> bool {
    match (parse_semver(latest), parse_semver(current)) {
        (Some(l), Some(c)) => compare_semver(&l, &c) == std::cmp::Ordering::Greater,
        _ => false,
    }
}

// Pure-Rust FIPS 180-4 SHA-256 implementation (zero extra crate dependencies)
const SHA256_K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

struct Sha256 {
    state: [u32; 8],
    bit_len: u64,
    buf: [u8; 64],
    buf_len: usize,
}

impl Sha256 {
    fn new() -> Self {
        Self {
            state: [
                0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
                0x5be0cd19,
            ],
            bit_len: 0,
            buf: [0u8; 64],
            buf_len: 0,
        }
    }

    fn compress(state: &mut [u32; 8], block: &[u8; 64]) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            let j = i * 4;
            w[i] = u32::from_be_bytes([block[j], block[j + 1], block[j + 2], block[j + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = *state;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = h
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(SHA256_K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            h = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        state[0] = state[0].wrapping_add(a);
        state[1] = state[1].wrapping_add(b);
        state[2] = state[2].wrapping_add(c);
        state[3] = state[3].wrapping_add(d);
        state[4] = state[4].wrapping_add(e);
        state[5] = state[5].wrapping_add(f);
        state[6] = state[6].wrapping_add(g);
        state[7] = state[7].wrapping_add(h);
    }

    fn update(&mut self, data: &[u8]) {
        self.bit_len = self.bit_len.wrapping_add((data.len() as u64) * 8);
        let mut idx = 0;
        if self.buf_len > 0 {
            let need = 64 - self.buf_len;
            if data.len() >= need {
                self.buf[self.buf_len..].copy_from_slice(&data[..need]);
                let block = self.buf;
                Self::compress(&mut self.state, &block);
                self.buf_len = 0;
                idx = need;
            } else {
                self.buf[self.buf_len..self.buf_len + data.len()].copy_from_slice(data);
                self.buf_len += data.len();
                return;
            }
        }
        while idx + 64 <= data.len() {
            let mut block = [0u8; 64];
            block.copy_from_slice(&data[idx..idx + 64]);
            Self::compress(&mut self.state, &block);
            idx += 64;
        }
        if idx < data.len() {
            let rem = data.len() - idx;
            self.buf[..rem].copy_from_slice(&data[idx..]);
            self.buf_len = rem;
        }
    }

    fn finalize_hex(mut self) -> String {
        self.buf[self.buf_len] = 0x80;
        self.buf_len += 1;
        if self.buf_len > 56 {
            for b in &mut self.buf[self.buf_len..] {
                *b = 0;
            }
            let block = self.buf;
            Self::compress(&mut self.state, &block);
            self.buf_len = 0;
        }
        for b in &mut self.buf[self.buf_len..56] {
            *b = 0;
        }
        self.buf[56..64].copy_from_slice(&self.bit_len.to_be_bytes());
        let block = self.buf;
        Self::compress(&mut self.state, &block);

        let mut out = String::with_capacity(64);
        for word in self.state {
            out.push_str(&format!("{word:08x}"));
        }
        out
    }
}

pub fn sha256_bytes_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    h.finalize_hex()
}

pub fn sha256_file_hex(path: &Path) -> Result<String, String> {
    let file = File::open(path).map_err(|e| format!("Failed opening {}: {e}", path.display()))?;
    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut chunk = [0u8; 65536];
    loop {
        let n = reader
            .read(&mut chunk)
            .map_err(|e| format!("Failed reading {}: {e}", path.display()))?;
        if n == 0 {
            break;
        }
        hasher.update(&chunk[..n]);
    }
    Ok(hasher.finalize_hex())
}

pub fn parse_sha256sums(contents: &str, target_filename: &str) -> Option<String> {
    let clean = contents.trim_start_matches('\u{FEFF}');
    let target_lower = target_filename.trim().to_lowercase();
    for line in clean.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hash = parts.next()?;
        let fname = parts.next()?;
        if fname.to_lowercase() == target_lower
            && hash.len() == 64
            && hash.chars().all(|c| c.is_ascii_hexdigit())
        {
            return Some(hash.to_lowercase());
        }
    }
    None
}

fn pick_exe_asset(assets: &[GhReleaseAsset]) -> Option<GhReleaseAsset> {
    assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("PARE.exe"))
        .or_else(|| {
            assets
                .iter()
                .find(|a| a.name.to_lowercase().ends_with(".exe"))
        })
        .cloned()
}

fn pick_checksum_asset(assets: &[GhReleaseAsset]) -> Option<GhReleaseAsset> {
    assets
        .iter()
        .find(|a| {
            let l = a.name.to_lowercase();
            l == "sha256sums.txt" || l.contains("sha256")
        })
        .cloned()
}

fn check_staged_path(paths: &PortablePaths, version: &str) -> Option<String> {
    let exe_path = paths.temp_dir.join(STAGED_EXE_NAME);
    let ver_path = paths.temp_dir.join(STAGED_VERSION_NAME);
    if !exe_path.is_file() {
        return None;
    }
    let staged_ver = fs::read_to_string(&ver_path).ok()?;
    if staged_ver.trim().trim_start_matches(['v', 'V']) == version {
        Some(exe_path.to_string_lossy().to_string())
    } else {
        None
    }
}

pub fn select_update_from_releases(
    releases: &[GhUpdateRelease],
    current_version: &str,
    include_prereleases: bool,
    paths: Option<&PortablePaths>,
) -> Option<UpdateInfo> {
    let mut best: Option<(ParsedSemver, &GhUpdateRelease, GhReleaseAsset, Option<GhReleaseAsset>)> =
        None;

    for rel in releases {
        if rel.draft {
            continue;
        }
        if !include_prereleases && rel.prerelease {
            continue;
        }
        let Some(ver) = parse_semver(&rel.tag_name) else {
            continue;
        };
        let Some(exe) = pick_exe_asset(&rel.assets) else {
            continue;
        };
        let checksum = pick_checksum_asset(&rel.assets);

        let is_better = match &best {
            None => true,
            Some((best_ver, _, _, _)) => compare_semver(&ver, best_ver) == std::cmp::Ordering::Greater,
        };
        if is_better {
            best = Some((ver, rel, exe, checksum));
        }
    }

    let (_, rel, exe, checksum) = best?;
    let latest_clean = rel
        .tag_name
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let update_available = is_newer_version(&latest_clean, current_version);
    let staged_path = if update_available {
        paths.and_then(|p| check_staged_path(p, &latest_clean))
    } else {
        None
    };

    Some(UpdateInfo {
        current_version: current_version.to_string(),
        latest_version: latest_clean.clone(),
        tag_name: rel.tag_name.clone(),
        release_name: rel
            .name
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| rel.tag_name.clone()),
        release_notes: rel.body.clone().unwrap_or_default(),
        release_url: rel.html_url.clone(),
        published_at: rel.published_at.clone(),
        prerelease: rel.prerelease,
        update_available,
        asset_name: exe.name,
        asset_download_url: exe.browser_download_url,
        asset_size: exe.size,
        checksum_url: checksum.map(|c| c.browser_download_url),
        staged_path,
    })
}

pub async fn check_for_updates(
    manager: &UpdateManager,
    paths: &PortablePaths,
    include_prereleases: bool,
) -> Result<UpdateInfo, String> {
    let url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases?per_page=10");
    let resp = manager
        .client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Could not contact GitHub Releases: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub Releases API returned HTTP {}", resp.status()));
    }

    let releases: Vec<GhUpdateRelease> = resp
        .json()
        .await
        .map_err(|e| format!("Failed reading GitHub Releases JSON: {e}"))?;

    let current_version = env!("CARGO_PKG_VERSION");
    select_update_from_releases(&releases, current_version, include_prereleases, Some(paths))
        .ok_or_else(|| {
            format!(
                "No published {} release with a Windows binary was found yet.",
                if include_prereleases {
                    "PARE"
                } else {
                    "stable PARE"
                }
            )
        })
}

pub async fn download_and_verify_update(
    manager: &UpdateManager,
    paths: &PortablePaths,
    info: &UpdateInfo,
    channel: &Channel<UpdateProgressEvent>,
) -> Result<String, String> {
    manager.reset_cancel();
    let _ = paths.ensure_dirs();

    let part_path = paths.temp_dir.join(STAGED_PART_NAME);
    let staged_path = paths.temp_dir.join(STAGED_EXE_NAME);
    let version_path = paths.temp_dir.join(STAGED_VERSION_NAME);

    let resp = manager
        .client
        .get(&info.asset_download_url)
        .send()
        .await
        .map_err(|e| format!("Update download failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Update download returned HTTP {}",
            resp.status()
        ));
    }

    let total_bytes = resp.content_length().unwrap_or(info.asset_size);
    let mut file = OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(&part_path)
        .await
        .map_err(|e| format!("Failed writing update file: {e}"))?;

    let mut stream = resp.bytes_stream();
    let mut downloaded = 0u64;
    let started = Instant::now();
    let mut last_emit = Instant::now();

    let _ = channel.send(UpdateProgressEvent::Downloading {
        downloaded_bytes: 0,
        total_bytes,
        speed_bps: 0.0,
        eta_secs: None,
    });

    while let Some(chunk_res) = stream.next().await {
        if manager.cancel_flag.load(Ordering::SeqCst) {
            let _ = file.flush().await;
            drop(file);
            let _ = tokio::fs::remove_file(&part_path).await;
            let _ = channel.send(UpdateProgressEvent::Cancelled);
            return Err("Update download cancelled.".to_string());
        }

        let chunk = chunk_res.map_err(|e| format!("Update stream error: {e}"))?;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Disk write error during update: {e}"))?;
        downloaded += chunk.len() as u64;

        if last_emit.elapsed().as_millis() >= 180 {
            let elapsed = started.elapsed().as_secs_f64().max(0.05);
            let speed_bps = downloaded as f64 / elapsed;
            let eta_secs = if total_bytes > downloaded && speed_bps > 100.0 {
                Some(((total_bytes - downloaded) as f64 / speed_bps) as u64)
            } else {
                None
            };
            let _ = channel.send(UpdateProgressEvent::Downloading {
                downloaded_bytes: downloaded,
                total_bytes,
                speed_bps,
                eta_secs,
            });
            last_emit = Instant::now();
        }
    }

    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);

    if staged_path.exists() {
        let _ = tokio::fs::remove_file(&staged_path).await;
    }
    tokio::fs::rename(&part_path, &staged_path)
        .await
        .map_err(|e| format!("Failed finalizing downloaded update: {e}"))?;

    let _ = channel.send(UpdateProgressEvent::Downloading {
        downloaded_bytes: downloaded,
        total_bytes: total_bytes.max(downloaded),
        speed_bps: 0.0,
        eta_secs: Some(0),
    });

    let _ = channel.send(UpdateProgressEvent::Verifying);

    let mut sha256_verified = false;
    if let Some(ref csum_url) = info.checksum_url {
        let csum_resp = manager
            .client
            .get(csum_url)
            .send()
            .await
            .map_err(|e| format!("Failed downloading SHA256SUMS.txt: {e}"))?;
        if !csum_resp.status().is_success() {
            let _ = tokio::fs::remove_file(&staged_path).await;
            return Err(format!(
                "SHA256SUMS.txt download returned HTTP {}",
                csum_resp.status()
            ));
        }
        let body = csum_resp
            .text()
            .await
            .map_err(|e| format!("Failed reading SHA256SUMS.txt: {e}"))?;
        if let Some(expected_hash) = parse_sha256sums(&body, &info.asset_name) {
            let sp = staged_path.clone();
            let actual_hash = tokio::task::spawn_blocking(move || sha256_file_hex(&sp))
                .await
                .map_err(|e| e.to_string())??;
            if actual_hash != expected_hash {
                let _ = tokio::fs::remove_file(&staged_path).await;
                return Err(format!(
                    "SHA-256 verification failed for {}. Update discarded for safety.",
                    info.asset_name
                ));
            }
            sha256_verified = true;
        }
    }

    let _ = tokio::fs::write(&version_path, &info.latest_version).await;
    let staged_str = staged_path.to_string_lossy().to_string();

    let _ = channel.send(UpdateProgressEvent::ReadyToInstall {
        version: info.latest_version.clone(),
        staged_path: staged_str.clone(),
        sha256_verified,
    });

    Ok(staged_str)
}

pub fn spawn_portable_swap_and_restart(paths: &PortablePaths) -> Result<(), String> {
    #[cfg(debug_assertions)]
    {
        let _ = paths;
        return Err(
            "Self-update restart only runs from the packaged PARE.exe binary, not dev mode."
                .to_string(),
        );
    }

    #[cfg(not(debug_assertions))]
    {
        let staged = paths.temp_dir.join(STAGED_EXE_NAME);
        if !staged.is_file() {
            return Err("No downloaded update binary is staged yet.".to_string());
        }
        let current_exe: PathBuf = std::env::current_exe()
            .map_err(|e| format!("Could not resolve current PARE.exe path: {e}"))?;
        let script_path = paths.temp_dir.join(SWAP_SCRIPT_NAME);
        let ver_path = paths.temp_dir.join(STAGED_VERSION_NAME);

        let script = format!(
            "@echo off\r\n\
             setlocal enableextensions\r\n\
             set \"PID=%~1\"\r\n\
             set \"SRC=%~2\"\r\n\
             set \"DST=%~3\"\r\n\
             set \"VER=%~4\"\r\n\
             :waitloop\r\n\
             tasklist /FI \"PID eq %PID%\" 2>NUL | findstr /R \"\\<%PID%\\>\" >NUL\r\n\
             if not errorlevel 1 (\r\n\
               timeout /t 1 /nobreak >NUL\r\n\
               goto waitloop\r\n\
             )\r\n\
             set /a tries=0\r\n\
             :moveloop\r\n\
             move /Y \"%SRC%\" \"%DST%\" >NUL 2>&1\r\n\
             if errorlevel 1 (\r\n\
               set /a tries+=1\r\n\
               if %tries% LSS 15 (\r\n\
                 timeout /t 1 /nobreak >NUL\r\n\
                 goto moveloop\r\n\
               )\r\n\
               exit /b 1\r\n\
             )\r\n\
             if exist \"%VER%\" del /F /Q \"%VER%\" >NUL 2>&1\r\n\
             start \"\" \"%DST%\"\r\n\
             del \"%~f0\" >NUL 2>&1\r\n"
        );

        fs::write(&script_path, script)
            .map_err(|e| format!("Failed writing portable updater script: {e}"))?;

        let pid = std::process::id().to_string();
        let mut cmd = Command::new("cmd.exe");
        cmd.arg("/C")
            .arg(&script_path)
            .arg(&pid)
            .arg(&staged)
            .arg(&current_exe)
            .arg(&ver_path);
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS);

        cmd.spawn()
            .map_err(|e| format!("Failed launching portable update helper: {e}"))?;

        Ok(())
    }
}

pub fn cleanup_old_update_artifacts(paths: &PortablePaths) {
    let _ = fs::remove_file(paths.temp_dir.join(SWAP_SCRIPT_NAME));
    let _ = fs::remove_file(paths.temp_dir.join(STAGED_PART_NAME));

    let ver_path = paths.temp_dir.join(STAGED_VERSION_NAME);
    let exe_path = paths.temp_dir.join(STAGED_EXE_NAME);
    if let Ok(staged_ver) = fs::read_to_string(&ver_path) {
        if !is_newer_version(staged_ver.trim(), env!("CARGO_PKG_VERSION")) {
            let _ = fs::remove_file(&exe_path);
            let _ = fs::remove_file(&ver_path);
        }
    } else if exe_path.is_file() {
        let _ = fs::remove_file(&exe_path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_handles_stable_and_prerelease() {
        assert!(is_newer_version("1.1.0", "1.0.0"));
        assert!(is_newer_version("v1.0.1", "1.0.0"));
        assert!(!is_newer_version("1.0.0", "1.0.0"));
        assert!(!is_newer_version("0.9.9", "1.0.0"));
        assert!(is_newer_version("1.1.0", "1.1.0-rc.1"));
        assert!(is_newer_version("1.1.0-beta.10", "1.1.0-beta.2"));
        assert!(!is_newer_version("1.0.0-rc.1", "1.0.0"));
    }

    #[test]
    fn sha256_matches_nist_vector_and_parses_bom_checksum_file() {
        assert_eq!(
            sha256_bytes_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );

        let sums = "\u{FEFF}ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  PARE.exe\r\n0000000000000000000000000000000000000000000000000000000000000000  PARE-windows-x64-portable.zip\r\n";
        assert_eq!(
            parse_sha256sums(sums, "PARE.exe").as_deref(),
            Some("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        );
    }

    #[test]
    fn selects_highest_eligible_release_and_skips_drafts_and_prereleases() {
        let exe = |name: &str| GhReleaseAsset {
            name: name.to_string(),
            browser_download_url: format!("https://example.com/{name}"),
            size: 17_000_000,
        };
        let releases = vec![
            GhUpdateRelease {
                tag_name: "v2.0.0".to_string(),
                name: Some("Draft".to_string()),
                body: None,
                html_url: "https://github.com/RudraSB23/pare/releases/tag/v2.0.0".to_string(),
                published_at: None,
                draft: true,
                prerelease: false,
                assets: vec![exe("PARE.exe"), exe("SHA256SUMS.txt")],
            },
            GhUpdateRelease {
                tag_name: "v1.2.0-beta.1".to_string(),
                name: Some("Beta".to_string()),
                body: Some("Beta notes".to_string()),
                html_url: "https://github.com/RudraSB23/pare/releases/tag/v1.2.0-beta.1"
                    .to_string(),
                published_at: None,
                draft: false,
                prerelease: true,
                assets: vec![exe("PARE.exe"), exe("SHA256SUMS.txt")],
            },
            GhUpdateRelease {
                tag_name: "v1.1.0".to_string(),
                name: Some("PARE v1.1.0".to_string()),
                body: Some("Release notes".to_string()),
                html_url: "https://github.com/RudraSB23/pare/releases/tag/v1.1.0".to_string(),
                published_at: None,
                draft: false,
                prerelease: false,
                assets: vec![exe("PARE.exe"), exe("SHA256SUMS.txt")],
            },
        ];

        let stable = select_update_from_releases(&releases, "1.0.0", false, None).expect("stable");
        assert_eq!(stable.latest_version, "1.1.0");
        assert!(stable.update_available);
        assert!(stable.checksum_url.is_some());

        let pre = select_update_from_releases(&releases, "1.0.0", true, None).expect("pre");
        assert_eq!(pre.latest_version, "1.2.0-beta.1");
        assert!(pre.prerelease);
    }
}
