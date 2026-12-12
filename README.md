# PARE — Pendrive AI Runtime Engine

[![CI](https://github.com/RudraSB23/pare/actions/workflows/ci.yml/badge.svg)](https://github.com/RudraSB23/pare/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/RudraSB23/pare)](https://github.com/RudraSB23/pare/releases)

**Plug a USB drive into any PC. Run private multimodal LLMs & Stable Diffusion on the host’s GPU. Unplug and leave zero trace.**

PARE is a portable desktop AI runtime engine built with **Rust**, **Tauri v2**, **React**, **TypeScript**, and **Tailwind CSS**. It evolved from a single Windows batch launcher ([v1.bat](v1.bat)) into a full-featured native application that keeps models, inference binaries, chat history, generated images, and runtime caches self-contained on a portable drive.

---

## Architecture

```text
USB_DRIVE:\
├── pare.exe                    # Portable Rust + Tauri v2 desktop binary
├── runtimes\
│   ├── llama-cuda\             # CUDA-accelerated llama-server.exe
│   ├── llama-cpu\              # AVX2 / x64 CPU fallback llama-server.exe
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

```mermaid
flowchart LR
    UI["React + TypeScript Studio UI"] <-->|Tauri IPC + Channels| CORE["Rust Core (pare_lib)"]
    CORE --> ISO["Zero-Trace Isolation (.pare/)"]
    CORE --> GGUF["Native GGUF Header Parser"]
    CORE --> HW["Hardware Profiler + Custom Overrides"]
    HW --> FIT["VRAM Fit Engine (-ngl / KV Quant)"]
    CORE --> HF["HF Catalog & Resumable Downloader"]
    CORE --> SUP["Process Supervisor (Windows Job Object)"]
    SUP -->|Loopback 127.0.0.1| LLAMA["llama-server (CUDA / CPU)"]
    SUP -->|Loopback 127.0.0.1| SD["sd-server (CUDA)"]
```

---

## Key Capabilities

### 1. Zero-Trace Host Isolation & Incognito Mode
Before WebView2 or any child inference engine initializes, PARE resolves its portable root directory and redirects host-dirtying environment variables (`WEBVIEW2_USER_DATA_FOLDER`, `TEMP`, `TMP`, `CUDA_CACHE_PATH`, `HF_HOME`) inside `<PORTABLE_ROOT>/.pare/`.
- Conversations, parameters, and generated image records are stored in `<PORTABLE_ROOT>/.pare/pare.db` (SQLite).
- **Incognito Mode** (`RAM Only`): Toggle Incognito from the top bar for zero writes even to the pendrive itself — chats and generated PNGs stay purely in memory and vanish on **Burn Session** or exit.
- All child processes are bound to a Windows **Job Object** (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) so no orphaned `llama-server` or `sd-server` processes survive app exit.
- **Safe Eject** gracefully terminates active engines, releases file locks, wipes ephemeral temp/CUDA caches, and verifies isolation paths.

### 2. Native GGUF Binary Introspection & Hardware Fit Engine
PARE parses GGUF v1/v2/v3 headers directly in Rust (`src-tauri/src/gguf.rs`) in milliseconds without loading tensor weights into memory — extracting architecture, quantization (`Q4_K_M`, `Q8_0`, etc.), layer count (`block_count`), context length, and vision projector flags (`clip` / `mmproj`).

The Fit Engine (`src-tauri/src/fit_engine.rs`) pairs parsed model metadata with live host GPU/VRAM (`nvidia-smi`), system RAM (`sysinfo`), and user hardware overrides to classify every local and Hugging Face model:
- `FULL GPU` — Entire model + KV cache + vision projector fits in VRAM.
- `HYBRID` — Automatically computes optimal `-ngl` GPU layer count and spills remaining layers to system RAM.
- `CPU ONLY` — Routes execution to `llama-cpu` when no compatible GPU or VRAM headroom is present.
- `WON'T FIT` — Warns before loading or downloading weights that exceed active memory budgets.

### 3. Custom Hardware Lab
Users can inspect real host specs, run a 32 MiB sequential read benchmark on the portable drive, and toggle **Hardware Overrides** (custom VRAM/RAM budgets, `Auto`/`CUDA`/`CPU` backend switching, manual `-ngl`, context length, `q8_0`/`q4_0`/`f16` KV cache quantization, Flash Attention, and `--no-mmap` USB mode) to tune runtime flags or simulate target host machines.

### 4. In-App Chat Studio, Vision & Image Studio
- **Native Streaming Chat**: Communicates directly with the managed loopback `llama-server` over Server-Sent Events via Tauri `Channel` — no external browser tab required. Supports Markdown, syntax-highlighted code blocks, collapsible `<think>` reasoning traces, live `tok/s` telemetry, and drag-and-drop images when a paired `mmproj` Vision model is loaded.
- **SD-CUDA Image Studio**: Drives `sd-server.exe` with automatic mutual-exclusion VRAM swapping (unloading any active LLM before launching Stable Diffusion) and stores generated PNGs inside `outputs/`.
- **Hugging Face Catalog & Resumable Downloader**: Ranks curated GGUF/SD models dynamically for the active hardware profile, searches Hugging Face live, inspects exact repository quantizations with per-file Fit Badges, supports HTTP `Range` resume, and automatically downloads companion `mmproj` files for Vision models.

---

## Development & Building

### Prerequisites
- Just drop **`PARE.exe`** into any folder or USB drive! On first run, PARE automatically checks for `runtimes/` (`llama-cpu`, `llama-cuda`, `sd-cuda`) and launches a **1-click First-Run Setup Wizard** that downloads and extracts the required binaries + a starter model directly onto the drive.
- To build from source: [Rust](https://rustup.rs/) (stable MSVC toolchain), Visual Studio C++ Build Tools, [Node.js](https://nodejs.org/), and `pnpm`.

### Run Locally in Dev Mode
```bash
pnpm install
pnpm tauri dev
```

### Run Backend Tests & Build Portable Binary
```bash
cargo test --manifest-path src-tauri/Cargo.toml
pnpm build
pnpm tauri build --no-bundle
# Or directly via Cargo with embedded frontend assets:
cargo build --release --features custom-protocol --manifest-path src-tauri/Cargo.toml
```
The compiled portable executable is output to `src-tauri/target/release/pare.exe` and can be placed directly at the root of your USB drive alongside `models/` and `runtimes/`.
