---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["src/index.css","src/components/NavRail.tsx","src/components/TopBar.tsx","src/components/StatusBar.tsx","src/views/ChatView.tsx","src/views/ModelsView.tsx","src/views/HardwareLabView.tsx","src/views/ImageStudioView.tsx","src/views/LogsView.tsx"]
---

# Surface Brief: PARE Desktop Application Shell & Views

- **Mode:** operate
- **Scope:** Full desktop UI overhaul across `src/App.tsx`, `src/index.css`, shared shell & modal components, and the 5 primary studio views (`ChatView`, `ImageStudioView`, `ModelsView`, `HardwareLabView`, `LogsView`).
- **Audience & Task:** Everyday privacy-conscious users and technical builders running local LLMs, Vision models, and Stable Diffusion directly from a portable USB drive with zero host trace.

## Direction contract

- **THESIS:** Replace PARE's flat pitch-black hacker-terminal chrome with a calm, layered Nordic Architectural Slate studio where every workspace region separates by matte surface depth, warm copper-amber anchors human actions, and spruce green signals verified zero-trace readiness.
- **OWN-WORLD:** Four-tier matte smoked slate (`#111418` rail, `#161A20` canvas, `#1C2129` panels, `#212731` cards, `#272E3A` controls), warm stone ink (`#ECEAE4` / `#A4ABB7`), brushed copper-amber (`#E08A48`) primary actions, Nordic spruce (`#4BA884`) zero-trace/ready/full-GPU states, warm ochre (`#D9A441`) incognito/hybrid states, slate sky (`#6096D8`) web/CPU states, muted crimson (`#E05A5A`) stop/danger states; `IBM Plex Sans` fixed rem scale with sentence-case UI copy and `JetBrains Mono` strictly for tabular numbers, paths, and code.
- **STORY:** Users plug a USB drive into any PC, immediately verify drive isolation and hardware headroom from the unified shell, launch or download a hardware-matched model without guesswork, chat or generate images in an unhurried workspace, and safely unplug in one click.
- **FIRST VIEWPORT:** 72px recessed left NavRail with copper active bar, unified 56px TopBar combining runtime status, Incognito toggle, and grouped model switcher + Start/Stop action, centered 780px Chat reading canvas with floating unified composer card (attachments, Web Auto, Reasoning, Settings, Send inside one frame), and a 36px bottom Live Drive & Memory Ribbon with proportional GPU/RAM bars and Safe Unplug.
- **FORM:** Candidate 5 of 7 grounded Operate directions (Nordic Architectural Slate), `seed:580eef1ee5567a52`.
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
