<p align="center">
  <img src="docs/images/pare_logo.png" alt="PARE logo" width="104" />
</p>

# PARE — Pendrive AI Runtime Engine

_Portable Rust and Tauri v2 desktop runtime for running private local LLMs, Vision models, and Stable Diffusion directly from a USB drive with zero host trace_

PARE is a self-contained native desktop application built with Rust, Tauri v2[^1], React, TypeScript, and Tailwind CSS. Models, inference runtimes, chat history, generated images, and caches stay inside the portable drive so you can plug into any Windows PC, use its GPU and RAM, and unplug cleanly.

[![CI](https://github.com/RudraSB23/pare/actions/workflows/ci.yml/badge.svg)](https://github.com/RudraSB23/pare/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/RudraSB23/pare)](https://github.com/RudraSB23/pare/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![PARE Chat Studio streaming Gemma-4 E2B Vision from USB drive A: at 86.2 tok/s with zero host trace](docs/images/pare_chat_studio.png)
_Figure 1: PARE Chat Studio running Gemma-4 E2B Vision directly from drive `A:\` at 86.2 tok/s with `NO PC TRACE` verification and live GPU/RAM telemetry_

---

## 📋 Table of contents

- [Quick start](#-quick-start)
- [Architecture](#-architecture)
- [Capabilities](#-capabilities)
- [Zero-trace isolation](#-zero-trace-isolation)
- [Build and release](#-build-and-release)
- [Troubleshooting](#-troubleshooting)
- [License](#-license)
- [References](#-references)

---

## 🚀 Quick start

### Portable download (recommended)

1. Download **`PARE.exe`** (or extract `PARE-windows-x64-portable.zip`) from the [GitHub Releases](https://github.com/RudraSB23/pare/releases) page.
2. Place `PARE.exe` at the root of any USB drive or portable folder.
3. Launch `PARE.exe` — the **First-Run Setup Wizard** checks `.pare/runtimes/` and automatically downloads `llama-cpu`, `llama-cuda`, `sd-cuda`, and an optional starter model inside `.pare/` so only `PARE.exe` and `.pare/` live at the drive root.

### Run from source

| Requirement | Version | Check command |
| --- | --- | --- |
| Rust MSVC toolchain | ≥ 1.80 | `rustc --version` |
| VS C++ Build Tools | 2019 / 2022 | `where cl.exe` |
| Node.js | ≥ 20 | `node --version` |
| pnpm | ≥ 10 | `pnpm --version` |

```bash
# Clone the repository
git clone https://github.com/RudraSB23/pare.git
cd pare

# Install frontend dependencies
pnpm install

# Launch Tauri desktop app in dev mode
pnpm tauri dev
```

> 💡 **First-time setup or MSVC linker issues?** See [Troubleshooting](#-troubleshooting) for fixes.

---

## 🧱 Architecture

### System overview

PARE separates UI rendering, native hardware introspection, portable sandbox isolation, and child-process management across a Tauri IPC bridge[^1]. The **Rust core** intercepts environment variables before WebView2 initializes, enforces loopback-only communication with `llama.cpp`[^2] and `stable-diffusion.cpp`[^3], and binds all child processes to a Windows Job Object[^5].

```mermaid
flowchart TB
    accTitle: PARE System Architecture Overview
    accDescr: Layered architecture showing the React Studio UI, Rust Core services, portable zero-trace sandbox, and Windows Job Object supervised local inference engines

    subgraph ui_layer ["🎨 Studio UI (React + TypeScript)"]
        chat_ui[💬 Chat & Vision Studio]
        image_ui[🎨 Image Studio]
        models_ui[📦 Models & HF Catalog]
        hw_ui[⚙️ Hardware Lab]
    end

    subgraph rust_core ["⚙️ Rust Core (pare_lib)"]
        ipc_bridge[🔌 Tauri Commands & Channels]
        gguf_parser[🔍 Native GGUF Parser]
        fit_engine[🧠 VRAM Fit Engine]
        supervisor[🛡️ Process Supervisor]
    end

    subgraph sandbox ["🛡️ Portable Sandbox (.pare/)"]
        sqlite_db[(💾 pare.db WAL)]
        models_store[📦 models/ & runtimes/]
        outputs_store[🖼️ outputs/]
        webview_cache[🌐 WebView2 Data]
        ephemeral_cache[🗂️ Temp, CUDA & HF Cache]
    end

    subgraph engines ["🖥️ Supervised Engines (127.0.0.1)"]
        llama_srv[⚙️ llama-server CUDA / CPU]
        sd_srv[⚙️ sd-server CUDA]
    end

    chat_ui & image_ui & models_ui & hw_ui <-->|IPC & SSE Streams| ipc_bridge
    ipc_bridge --> gguf_parser
    gguf_parser --> fit_engine
    ipc_bridge --> supervisor
    ipc_bridge --> sqlite_db
    supervisor -->|Redirect env vars| webview_cache & ephemeral_cache
    supervisor -->|Job Object + Loopback| llama_srv & sd_srv

    classDef ui_cls fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a5f
    classDef core_cls fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#3b0764
    classDef data_cls fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef engine_cls fill:#ffedd5,stroke:#ea580c,stroke-width:2px,color:#7c2d12

    class chat_ui,image_ui,models_ui,hw_ui ui_cls
    class ipc_bridge,gguf_parser,fit_engine,supervisor core_cls
    class sqlite_db,models_store,outputs_store,webview_cache,ephemeral_cache data_cls
    class llama_srv,sd_srv engine_cls
```

### Key components

| Component | Responsibility | Source |
| --- | --- | --- |
| **Studio Frontend** | Chat, Vision, Image Studio, Catalog, Hardware Lab, Logs | [`src/`](src/) |
| **Zero-Trace Isolation** | Resolves portable root and redirects host env vars | [`portable.rs`](src-tauri/src/portable.rs) |
| **GGUF Header Parser** | Reads GGUF v1–v3 metadata without loading tensors | [`gguf.rs`](src-tauri/src/gguf.rs) |
| **Hardware & Fit Engine** | Probes GPU/RAM, applies overrides, computes `-ngl` | [`fit_engine.rs`](src-tauri/src/fit_engine.rs) |
| **Process Supervisor** | Launches loopback servers bound to Windows Job Object | [`runtime.rs`](src-tauri/src/runtime.rs) |
| **Streaming Chat & Tools** | SSE token streaming, reasoning presets, web search | [`chat.rs`](src-tauri/src/chat.rs) |
| **Image Studio** | Loopback `sd-server` wrapper and `.pare/outputs/` gallery | [`image_gen.rs`](src-tauri/src/image_gen.rs) |
| **HF Catalog & Setup** | Curated recommendations, HTTP `Range` resume, wizard | [`setup.rs`](src-tauri/src/setup.rs) |

### Chat, vision, and web search flow

Every prompt flows through the Rust backend rather than exposing raw HTTP endpoints to the browser context. When **Web: Auto** is enabled, PARE evaluates whether fresh web context is needed before delegating token streaming to `llama-server`, and respects **Incognito Mode** (`RAM Only`) at persistence time.

```mermaid
sequenceDiagram
    accTitle: Streaming Chat and Tool Calling Lifecycle
    accDescr: Sequence showing prompt submission, optional on-demand web search and URL fetching, loopback SSE streaming from llama-server, and SQLite or RAM-only incognito storage

    participant ui as 🎨 Studio UI
    participant core as ⚙️ Rust Core
    participant web as 🌐 Web Search
    participant llama as 🖥️ llama-server
    participant store as 💾 Persistence

    ui->>core: 📤 send_chat_message (prompt, files, reasoning)

    opt 🔍 Web Auto triggered or tool called
        core->>web: 🔍 DuckDuckGo search / fetch_url
        web-->>core: 📥 Grounded text snippets
    end

    core->>llama: 🔌 POST /v1/chat/completions (SSE)

    loop ⚡ Token generation
        llama-->>core: 📥 Delta token + think tags + timings
        core-->>ui: 📊 Channel stream + tok/s speed
    end

    alt 🔒 Normal session
        core->>store: 💾 Persist message in pare.db
    else 🧠 Incognito (RAM Only)
        core-->>ui: ✅ Keep in memory only
    end
```

<details>
<summary><strong>📂 Portable Drive Directory Layout</strong></summary>

```text
USB_DRIVE:\
├── PARE.exe                    # Standalone Rust + Tauri v2 desktop binary
├── runtimes\
│   ├── llama-cuda\             # CUDA-accelerated llama-server.exe + CUDA DLLs
│   ├── llama-cpu\              # x64 CPU fallback llama-server.exe
│   └── sd-cuda\                # CUDA Stable Diffusion sd-server.exe
├── models\
│   ├── text\                   # Text-only GGUF weights
│   ├── vision\                 # Multimodal GGUF weights
│   ├── mmproj\                 # Auto-paired CLIP/ViT vision projectors
│   └── image\                  # Stable Diffusion GGUF / Safetensors checkpoints
├── outputs\                    # Portable generated PNG gallery
└── .pare\                      # Zero-trace isolation sandbox
    ├── pare.db                 # Portable SQLite (chats, settings, image index)
    ├── webview2\               # Redirected WebView2 user-data folder
    ├── temp\                   # Redirected TEMP / TMP
    ├── cuda_cache\             # Redirected CUDA_CACHE_PATH
    └── hf_cache\               # Redirected HF_HOME
```

</details>

---

## 🧠 Capabilities

### Native GGUF inspection and hardware fit engine

PARE parses GGUF v1, v2, and v3 binary headers directly in Rust (`src-tauri/src/gguf.rs`) in milliseconds without loading tensor weights into memory[^4]. Pairing parsed quantization, parameter size, context length, and vision projector flags with live `nvidia-smi` GPU probes, system RAM, and user **Hardware Lab** overrides allows every model to be classified before launch.

```mermaid
flowchart LR
    accTitle: Hardware Fit Classification Pipeline
    accDescr: Pipeline combining zero-load GGUF header metadata, live host GPU and RAM probes, and user hardware overrides to classify models into Full GPU, Hybrid, CPU Only, or Won't Fit

    gguf[🔍 GGUF Header Metadata] --> calc[⚙️ Fit Engine Estimator]
    probe[🖥️ Host GPU & RAM Probe] --> calc
    override[🔧 User Hardware Overrides] --> calc

    calc --> tier{📊 Memory Budget Check}
    tier -->|Fits VRAM + KV| full_gpu[✅ FULL GPU]
    tier -->|Partial VRAM + RAM| hybrid[🔵 HYBRID -ngl]
    tier -->|No GPU or low VRAM| cpu_only[⚠️ CPU ONLY]
    tier -->|Exceeds RAM + VRAM| wont_fit[❌ WON'T FIT]

    classDef success fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#14532d
    classDef primary fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a5f
    classDef warning fill:#fef9c3,stroke:#ca8a04,stroke-width:2px,color:#713f12
    classDef danger fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d

    class full_gpu success
    class hybrid primary
    class cpu_only warning
    class wont_fit danger
```

| Fit Badge | Condition | Runtime Behavior |
| --- | --- | --- |
| `FULL GPU` | Weights + KV cache + `mmproj` fit in VRAM | All layers offloaded to CUDA |
| `HYBRID` | Partial VRAM fits subset of transformer blocks | Auto-computes optimal `-ngl` GPU split |
| `CPU ONLY` | No compatible GPU or insufficient VRAM headroom | Routes to `llama-cpu` AVX2/x64 binary |
| `WON'T FIT` | Exceeds active VRAM + system RAM budgets | Warns before loading or downloading |

![PARE Models view showing native GGUF inspection with Full GPU and Hybrid VRAM layer splits](docs/images/pare_models_fit_engine.jpg)
_Figure 2: Local USB model library with automatic GGUF parsing, vision projector pairing, and `FULL GPU` / `HYBRID` layer offload predictions_

### Runtime engine and VRAM swap lifecycle

Because a portable laptop or workstation GPU cannot safely hold an LLM and a Stable Diffusion pipeline in VRAM simultaneously, the process supervisor enforces **mutual-exclusion swapping** and gates chat/image requests behind explicit `Idle`, `Loading`, and `Ready` states.

```mermaid
stateDiagram-v2
    accTitle: Engine and VRAM Swap State Machine
    accDescr: Runtime lifecycle state transitions across Idle, Loading, Ready, mutual-exclusion Swapping between LLM and Stable Diffusion, and Safe Unplug shutdown

    [*] --> Idle: ⚡ App initialized

    Idle --> Loading: 🚀 Launch llama or sd-server
    Loading --> Ready: ✅ Health probe 200 OK
    Loading --> Idle: ❌ Startup error or cancel

    Ready --> Swapping: 🔄 Switch LLM <-> Image Studio
    Swapping --> Loading: 🛡️ Terminate prior engine via Job Object

    Ready --> SafeUnplug: 🔌 User clicks Safe Unplug
    Idle --> SafeUnplug: 🔌 App exit
    SafeUnplug --> [*]: 🏁 Caches wiped and app closed

    note right of Ready
        🔒 Requests gated until Ready
        Prevents 503 Loading model races
    end note
```

### Studio features

- **Multimodal Chat & Vision** — Stream responses natively over SSE, paste or drop images and text/code files into the composer, auto-pair `mmproj` projectors, inspect collapsible `<think>` blocks, select reasoning depth (`none`, `low`, `high`, `max`), and monitor live `tok/s` throughput.
- **On-Demand Web Search** — Switch between `Web: Auto` and `Offline`; `web_search` and `fetch_url` invoke only when queries need fresh information rather than running blindly on every message.
- **Image Studio** — Generate PNGs locally via `sd-server.exe` CUDA, track generation progress, and store outputs inside `.pare/outputs/` (or RAM-only when Incognito is active).
- **Custom Hardware Lab** — Override VRAM/RAM budgets, switch `Auto`/`CUDA`/`CPU` backends, tune `-ngl`, KV cache quantization (`q8_0`, `q4_0`, `f16`), Flash Attention, and `--no-mmap`, or benchmark USB drive sequential read speed.
- **Hugging Face Catalog & Setup Wizard** — Discover hardware-ranked GGUF/SD models[^7], inspect exact quantizations with live Fit Badges, download with HTTP `Range` resume, and auto-install runtime binaries on blank drives.

![PARE Device and Hardware Lab showing live GPU, CPU, USB read speed, and custom memory limit presets](docs/images/pare_hardware_lab.jpg)
_Figure 3: Hardware Lab displaying live host GPU/CPU telemetry, USB sequential read benchmark, installed runtimes, and custom hardware simulation presets_

![PARE Image Studio generating an isometric hardware cutaway locally with SDXL Turbo](docs/images/pare_image_studio.jpg)
_Figure 4: Offline Image Studio running `sd_xl_turbo_1.0_fp16` on local CUDA with outputs saved directly to the portable drive_

---

## 🔒 Zero-trace isolation

### Environment redirection

Before WebView2[^6] or any inference binary spawns, [`init_isolation()`](src-tauri/src/portable.rs) anchors all host-dirtying paths inside `<PORTABLE_ROOT>/.pare/`:

| Environment Variable | Redirected Path | Purpose |
| --- | --- | --- |
| `WEBVIEW2_USER_DATA_FOLDER` | `.pare/webview2/` | Prevents Edge WebView2 profile writes in `%LOCALAPPDATA%` |
| `TEMP` | `.pare/temp/` | Keeps temporary extraction and runtime scratch files portable |
| `TMP` | `.pare/temp/` | Mirrors `TEMP` for Windows C/Rust runtime consumers |
| `CUDA_CACHE_PATH` | `.pare/cuda_cache/` | Captures NVIDIA PTX/JIT shader caches on the USB drive |
| `HF_HOME` | `.pare/hf_cache/` | Keeps any Hugging Face metadata off the host user directory |

### Process supervision, incognito mode, and safe unplug

- **Windows Job Object Supervision** — Child `llama-server.exe` and `sd-server.exe` processes inherit a `KILL_ON_JOB_CLOSE` Job Object[^5], ensuring zero orphaned background servers if the app exits unexpectedly.
- **Incognito Mode (`RAM Only`)** — Prevents writes even to `.pare/pare.db` and `.pare/outputs/`, keeping chats and generated PNGs purely in memory until **Burn Session** or exit.
- **Safe Unplug** — Gracefully stops active inference servers, releases drive file locks, wipes ephemeral caches (`temp/`, `cuda_cache/`, `hf_cache/`), and closes the application so the drive can be ejected immediately.

<details>
<summary><strong>💾 Portable SQLite Schema (.pare/pare.db)</strong></summary>

PARE configures SQLite in Write-Ahead Logging (`WAL`) mode[^8] with foreign keys enabled in [`db.rs`](src-tauri/src/db.rs):

```mermaid
erDiagram
    accTitle: Portable SQLite Database Schema
    accDescr: Entity relationship model for .pare/pare.db storing conversations, cascade-deleted chat messages, generated image records, and serialized hardware/app settings

    CONVERSATION ||--o{ MESSAGE : "contains"

    CONVERSATION {
        text id PK "🔑 UUID primary key"
        text title "📝 Session title"
        text model_id "🏷️ Active model ID"
        text system_prompt "📋 System instructions"
        text created_at "⏰ ISO-8601 timestamp"
        text updated_at "⏰ Last activity"
    }

    MESSAGE {
        text id PK "🔑 UUID primary key"
        text conversation_id FK "🔗 Conversation reference"
        text role "👤 user or assistant"
        text content "📝 Markdown body"
        text reasoning "🧠 Optional think trace"
        text images_json "🎨 Attached data URLs"
        real tokens_per_sec "📊 Generation throughput"
        int completion_tokens "📊 Token count"
        text created_at "⏰ ISO-8601 timestamp"
    }

    GENERATED_IMAGE {
        text id PK "🔑 UUID primary key"
        text prompt "📝 Positive prompt"
        text negative_prompt "📝 Negative prompt"
        text model_name "🏷️ SD checkpoint name"
        int width "📐 Width in pixels"
        int height "📐 Height in pixels"
        int steps "⚙️ Diffusion steps"
        real cfg_scale "⚙️ Guidance scale"
        int seed "🎲 RNG seed"
        text file_path "💾 Relative output path"
        int elapsed_ms "⏰ Render duration"
        text created_at "⏰ ISO-8601 timestamp"
    }

    SETTING {
        text key PK "🔑 Config key"
        text value "📋 JSON payload"
    }
```

</details>

---

## 🔧 Build and release

### Local verification and portable build

> 📌 **Important:** Always run `pnpm run build` before `cargo test` or `cargo build` on a clean checkout so `dist/` exists for Tauri's `generate_context!()` macro, and pass `--features custom-protocol` when compiling the standalone executable.

```powershell
# 1. Type-check and bundle frontend assets into dist/
pnpm run build

# 2. Run Rust unit tests (17 tests covering GGUF, Fit Engine, Web Search, Setup, Isolation)
cargo test --manifest-path src-tauri/Cargo.toml

# 3. Compile standalone Windows portable binary with embedded frontend assets
cargo build --release --features custom-protocol --manifest-path src-tauri/Cargo.toml
# Output: src-tauri\target\release\pare.exe
```

### Automated GitHub Actions releases

| Workflow | Trigger | Purpose | Source |
| --- | --- | --- | --- |
| **CI** | `push` / `pull_request` on `main` | Runs `pnpm run build` + `cargo test` | [`ci.yml`](.github/workflows/ci.yml) |
| **Release Portable Binary** | `v*` tags or `workflow_dispatch` | Builds `PARE.exe`, portable zip, and `SHA256SUMS.txt` | [`release.yml`](.github/workflows/release.yml) |

```bash
# Publish a new portable GitHub Release
git tag v1.0.0
git push origin v1.0.0
```

---

## ❓ Troubleshooting

| Symptom | Likely Cause | Resolution |
| --- | --- | --- |
| `linker link.exe not found` during Cargo build | MSVC environment not initialized in shell | Run from **x64 Native Tools Command Prompt** or call `vcvars64.bat` first |
| Standalone `pare.exe` shows `localhost refused to connect` | Binary compiled without embedded frontend flag | Rebuild with `cargo build --release --features custom-protocol` |
| `503 Loading model` on chat send | Model still warming up on slow USB storage | Wait for the header indicator to change from **Loading** to **Ready** |
| First-run setup fails to find CPU/CUDA binaries | Upstream `llama.cpp` `/releases/latest` points to tag-only asset | Use `v1.0.0+` where [`setup.rs`](src-tauri/src/setup.rs) scans `/releases?per_page=10` |
| NVIDIA GPU missing or slow CPU fallback | Missing `llama-cuda` DLLs or driver older than CUDA 12.4 | Re-run **Setup & AI Engines** and update NVIDIA GeForce/Studio drivers |

---

## 📜 License

PARE is open-source software licensed under the [MIT License](LICENSE).

---

## 🔗 References

[^1]: Tauri Authors. (2025). "Tauri v2 Architecture & Documentation." _Tauri_. https://v2.tauri.app/

[^2]: Gerganov, G., et al. "llama.cpp — LLM inference in C/C++." _GitHub_. https://github.com/ggml-org/llama.cpp

[^3]: leejet, et al. "stable-diffusion.cpp — Stable Diffusion and Flux in pure C/C++." _GitHub_. https://github.com/leejet/stable-diffusion.cpp

[^4]: ggml-org. "GGUF Binary Format Specification." _GitHub_. https://github.com/ggml-org/ggml/blob/master/docs/gguf.md

[^5]: Microsoft Learn. "Job Objects (Win32 Processes and Threads)." _Microsoft_. https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects

[^6]: Microsoft Learn. "Manage user data folders in WebView2 (`WEBVIEW2_USER_DATA_FOLDER`)." _Microsoft_. https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/user-data-folder

[^7]: Hugging Face. "Hugging Face Hub Documentation." _Hugging Face_. https://huggingface.co/docs/hub/index

[^8]: SQLite Consortium. "Write-Ahead Logging (`PRAGMA journal_mode = WAL`)." _SQLite_. https://www.sqlite.org/wal.html

---

_Last updated: 2026-12-12 · Maintained by [RudraSB23](https://github.com/RudraSB23)_
