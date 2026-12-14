# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Both everyday privacy-conscious users and technical builders/students who carry local AI models on a portable USB drive and plug into different Windows PCs (home, school, lab, or work machines). Users need plain-English, approachable defaults up front, with deeper power controls (custom hardware limits, GGUF specs, engine activity logs) one click away.

## Product Purpose

PARE (Pendrive AI Runtime Engine) lets users run private local LLMs, multimodal Vision models, and Stable Diffusion image generation on any host Windows PC's GPU and RAM directly from a portable USB drive, without installing software or leaving traces on the host computer. Success means users can plug in, pick or download a model that fits the host hardware, chat or generate images fluidly, and safely unplug in seconds.

## Positioning

True zero-trace portable AI execution: a single self-contained Rust + Tauri v2 desktop executable that redirects WebView2, TEMP/TMP, CUDA shader caches, Hugging Face caches, SQLite history, and generated outputs onto the portable drive before startup, supervises local `llama-server` and `sd-server` runtimes via a Windows Job Object (`KILL_ON_JOB_CLOSE`), parses GGUF headers natively without loading weights, and offers RAM-only Incognito mode plus one-click Safe Unplug.

## Operating Context

- Desktop Windows application (Tauri v2 WebView2) typically launched from a removable USB drive (e.g. `A:\`) or portable folder.
- Frequently runs fully offline on borrowed or shared PCs; optionally connects online for Hugging Face model downloads, first-run runtime setup, or on-demand `Web: Auto` search.
- Core workflows across five primary views: Chat & Vision (`ChatView`), Image Creator (`ImageStudioView`), USB Models & Hugging Face Catalog (`ModelsView`), Device / Hardware Lab (`HardwareLabView`), and Engine Activity Logs (`LogsView`), plus Safe Unplug and First-Run Setup modals.

## Capabilities and Constraints

- **Must preserve every existing feature and control:**
  - Chat & Vision Studio: session list, New Chat, Incognito Chat (`RAM Only` with Burn Session), model selector, Start/Switch/Stop controls, clipboard/drag-and-drop image & file attachments, `Web: Auto` / `Offline` toggle, reasoning depth presets (`none`, `low`, `high`, `max`) with collapsible thinking traces, live `tok/s` speed telemetry, Markdown + code highlighting, copy/retry actions.
  - Image Studio: SD model selector, prompt/negative prompt, size presets (512/768/1024), steps, CFG scale, seed, mutual-exclusion VRAM swap, portable `.pare/outputs/` gallery.
  - Models & Hugging Face Catalog: local USB model cards with GGUF metadata and Fit Badges (`FULL GPU`, `HYBRID`, `CPU ONLY`, `WON'T FIT`), Hugging Face curated recommendations & live search, repo quant inspector, resumable downloads, automatic `mmproj` pairing.
  - Device / Hardware Lab: live GPU/VRAM/temperature, CPU/RAM telemetry, USB sequential read speed benchmark, installed runtime engines status + Install/Update trigger, Quick Presets, Custom GPU/RAM limits, backend/offload/context/KV-compression/Flash-Attention controls, live "How Your Models Will Run" preview.
  - Activity Logs: live runtime stdout/stderr log viewer and clear/copy controls.
  - Persistent shell controls: portable drive path & zero-trace verification indicator, active engine state, GPU/RAM/speed telemetry, Incognito toggle, Safe Unplug modal (stops engines, wipes ephemeral caches, closes app), and First-Run Setup Wizard.
- **Technical constraints:**
  - 100% offline-bundled fonts (`@fontsource/*`) and icons (`@phosphor-icons/react`); zero external CDN font/asset requests at runtime.
  - Tauri v2 + React 19 + TypeScript + Tailwind CSS v4 + Zustand store (`usePareStore.ts`) + existing Rust IPC commands (`src/lib/tauri.ts`).
  - Redesign scope is frontend UI/UX only; keep Rust backend IPC contracts intact.

## Brand Commitments

- Product name: **PARE** (Pendrive AI Runtime Engine).
- Plain-English, human-friendly labels across the interface so non-technical users understand what is happening, while keeping exact metrics (`tok/s`, VRAM GB, layer splits) accessible for builders.

## Evidence on Hand

- Live working screenshots of the current UI in `docs/images/pare_chat_studio.png`, `docs/images/pare_models_fit_engine.jpg`, `docs/images/pare_hardware_lab.jpg`, and `docs/images/pare_image_studio.jpg` (incumbent visual evidence and anti-reference for redesign).
- Full React + TypeScript + Tailwind v4 frontend in `src/`.

## Product Principles

1. **Zero-trace trust at a glance** — Users always know which drive is active, whether host isolation is verified, and how to unplug safely.
2. **Clarity before density** — Plain-English defaults welcome everyday users; technical depth (GGUF specs, hardware overrides, raw logs) opens smoothly without cluttering primary tasks.
3. **Hardware honesty** — Surface real VRAM/RAM fit, loading progress, and mutual-exclusion swaps transparently so users never hit blind errors.
4. **Everything stays reachable** — Redesigning hierarchy and breathing room must never hide or delete any existing workflow control.

## Accessibility & Inclusion

Standard keyboard navigation, visible focus states, sufficient text contrast across dark/light surfaces, and screen-reader-friendly labels on icon-only controls.
