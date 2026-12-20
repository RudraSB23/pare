import {
  CaretDown,
  CaretRight,
  CircleNotch,
  Detective,
  Flame,
  ImageSquare,
  Play,
  Stop,
  Trash,
  Warning,
} from "@phosphor-icons/react";
import { useState } from "react";
import { FitBadge } from "../components/FitBadge";
import { Select } from "../components/Select";
import { formatBytes, formatEta } from "../lib/format";
import { useLoadingEta } from "../lib/useLoadingEta";
import { usePareStore } from "../store/usePareStore";
import type { HardwareConfig } from "../types/pare";

const PRESETS = [
  { label: "512", w: 512, h: 512 },
  { label: "768", w: 768, h: 768 },
  { label: "1024", w: 1024, h: 1024 },
];

export function ImageStudioView() {
  const localModels = usePareStore((s) => s.localModels);
  const localLoras = usePareStore((s) => s.localLoras);
  const selectedLoras = usePareStore((s) => s.selectedLoras);
  const toggleLora = usePareStore((s) => s.toggleLora);
  const setLoraScale = usePareStore((s) => s.setLoraScale);
  const openModelsLoras = usePareStore((s) => s.openModelsLoras);
  const hardware = usePareStore((s) => s.hardware);
  const saveHardwareConfig = usePareStore((s) => s.saveHardwareConfig);
  const runtime = usePareStore((s) => s.runtime);
  const runtimeLoading = usePareStore((s) => s.runtimeLoading);
  const incognito = usePareStore((s) => s.incognito);
  const persistentImages = usePareStore((s) => s.generatedImages);
  const incognitoImages = usePareStore((s) => s.incognitoImages);
  const burnIncognitoSession = usePareStore((s) => s.burnIncognitoSession);
  const isGeneratingImage = usePareStore((s) => s.isGeneratingImage);
  const imageGenProgress = usePareStore((s) => s.imageGenProgress);
  const openLightbox = usePareStore((s) => s.openLightbox);

  const generatedImages = incognito ? incognitoImages : persistentImages;

  const startSd = usePareStore((s) => s.startSd);
  const stopEngine = usePareStore((s) => s.stopEngine);
  const generateSdImage = usePareStore((s) => s.generateSdImage);
  const removeGeneratedImage = usePareStore((s) => s.removeGeneratedImage);
  const setTab = usePareStore((s) => s.setTab);

  const imageModels = localModels.filter((m) => m.kind === "image");
  const [selectedSdPath, setSelectedSdPath] = useState<string>("");
  const [lorasOpen, setLorasOpen] = useState(false);
  const [prompt, setPrompt] = useState(
    "isometric cutaway of a futuristic portable solid-state hardware module, dark carbon anodized aluminum, studio product photography"
  );
  const [negativePrompt, setNegativePrompt] = useState(
    "blurry, watermark, low quality, deformed, text"
  );
  const [width, setWidth] = useState(512);
  const [height, setHeight] = useState(512);
  const [steps, setSteps] = useState(20);
  const [cfgScale, setCfgScale] = useState(7.0);
  const [seed, setSeed] = useState(-1);

  const activeSdPath = selectedSdPath || imageModels[0]?.path || "";
  const loadEta = useLoadingEta();
  const sdReady =
    runtime.running && runtime.ready && runtime.engine === "stable_diffusion";
  const sdBackendPref = hardware?.config.sd_backend ?? "auto";
  const hasSdCuda = Boolean(hardware?.detected.sd_cuda_runtime_available);
  const hasSdVulkan = Boolean(hardware?.detected.sd_vulkan_runtime_available);
  const strengthLabel = (scale: number) =>
    scale < 0.5 ? "Subtle" : scale <= 1.05 ? "Balanced" : "Strong";

  const handleSdBackendChange = async (val: string) => {
    if (!hardware) return;
    const next = val as HardwareConfig["sd_backend"];
    await saveHardwareConfig({ ...hardware.config, sd_backend: next });
    if (runtime.running && runtime.engine === "stable_diffusion" && runtime.model_path) {
      await startSd(runtime.model_path);
    }
  };

  const lightboxItems = generatedImages
    .filter((img) => Boolean(img.data_url))
    .map((img) => ({
      src: img.data_url as string,
      alt: img.prompt,
      caption: img.prompt,
      meta: `${img.model_name} · ${img.width}x${img.height} · ${(img.elapsed_ms / 1000).toFixed(1)}s`,
      filename: `pare-${img.id.slice(0, 8)}.png`,
    }));

  const handleGenerate = async () => {
    if (!prompt.trim() || isGeneratingImage) return;
    if (!sdReady && activeSdPath) {
      await startSd(activeSdPath);
    }
    await generateSdImage({
      prompt,
      negative_prompt: negativePrompt,
      width,
      height,
      steps,
      cfg_scale: cfgScale,
      seed,
    });
  };

  return (
    <div className="flex h-full min-h-0">
      {/* Left Inspector Panel */}
      <aside className="w-[320px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border-default)] p-5 overflow-y-auto space-y-5">
        <div className="space-y-1 pb-4 border-b border-[var(--border-soft)]">
          <h1 className="text-[16px] font-medium text-[var(--text-primary)] tracking-tight">
            Image studio
          </h1>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Renders offline on your GPU and saves PNGs inside{" "}
            <span className="font-mono text-[var(--text-primary)]">.pare/outputs/</span>.
          </p>
        </div>

        {runtime.running && runtime.engine === "llama" && (
          <div className="p-3 rounded-lg bg-[var(--status-warn-soft)] border border-[var(--status-warn-border)] text-xs text-[var(--status-warn-text)] flex items-start gap-2">
            <Warning size={14} className="shrink-0 mt-0.5" />
            <span>
              Your chat model is loaded. Generating an image pauses it first to free GPU memory.
            </span>
          </div>
        )}

        <div className="space-y-2">
          <label
            htmlFor="sd-model"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Image model
          </label>
          {imageModels.length === 0 ? (
            <div className="p-3.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] space-y-2.5">
              <div className="text-xs text-[var(--text-secondary)]">
                No image models found on your USB drive yet.
              </div>
              <button
                onClick={() => setTab("models")}
                className="w-full h-8 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-medium cursor-pointer transition-colors duration-150"
              >
                Download image model
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <Select
                id="sd-model"
                ariaLabel="Image model"
                value={activeSdPath}
                onChange={setSelectedSdPath}
                options={imageModels.map((m) => ({
                  value: m.path,
                  label: m.name,
                  meta: formatBytes(m.size_bytes),
                }))}
              />

              {(() => {
                const chosen = imageModels.find((m) => m.path === activeSdPath);
                return chosen ? (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <FitBadge fit={chosen.fit} compact />
                    {sdReady && runtime.model_path === chosen.path ? (
                      <button
                        onClick={stopEngine}
                        className="text-xs font-medium text-[var(--status-err-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Stop size={11} weight="fill" />
                        Stop
                      </button>
                    ) : (
                      <button
                        onClick={() => startSd(chosen.path)}
                        disabled={runtimeLoading}
                        className="text-xs font-medium text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play size={11} weight="fill" />
                        Preload engine
                      </button>
                    )}
                  </div>
                ) : null;
              })()}
            </div>
          )}
        </div>

        {/* Image Engine Switcher */}
        <div className="space-y-1.5">
          <label
            htmlFor="sd-engine"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Image engine
          </label>
          <Select
            id="sd-engine"
            ariaLabel="Image engine"
            value={sdBackendPref}
            onChange={handleSdBackendChange}
            disabled={runtimeLoading || isGeneratingImage || (!hasSdCuda && !hasSdVulkan)}
            options={[
              { value: "auto", label: "Automatic (best available)" },
              {
                value: "cuda",
                label: hasSdCuda ? "NVIDIA CUDA" : "NVIDIA CUDA (not installed)",
                disabled: !hasSdCuda,
              },
              {
                value: "vulkan",
                label: hasSdVulkan
                  ? "Universal Vulkan"
                  : "Universal Vulkan (not installed)",
                disabled: !hasSdVulkan,
              },
            ]}
          />
          {sdReady && (
            <div className="text-[11px] font-mono text-[var(--text-muted)]">
              Active: {runtime.backend_used}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="sd-prompt"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Prompt
          </label>
          <textarea
            id="sd-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            className="w-full resize-none bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)] leading-relaxed"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="sd-negative"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Negative prompt
          </label>
          <textarea
            id="sd-negative"
            value={negativePrompt}
            onChange={(e) => setNegativePrompt(e.target.value)}
            rows={2}
            className="w-full resize-none bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
          />
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-[var(--text-secondary)]">
            Dimensions (px)
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)]">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  setWidth(p.w);
                  setHeight(p.h);
                }}
                className={`py-1 rounded-md text-xs font-mono tabular-nums cursor-pointer transition-colors duration-150 ${
                  width === p.w && height === p.h
                    ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-medium border border-[var(--border-default)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
                }`}
              >
                {p.w}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-1">
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <label
                htmlFor="sd-steps"
                className="text-[var(--text-secondary)]"
              >
                Steps
              </label>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {steps}
              </span>
            </div>
            <input
              id="sd-steps"
              type="range"
              min={1}
              max={50}
              value={steps}
              onChange={(e) => setSteps(parseInt(e.target.value, 10))}
              className="pare-range"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <label
                htmlFor="sd-cfg"
                className="text-[var(--text-secondary)]"
              >
                Guidance
              </label>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {cfgScale.toFixed(1)}
              </span>
            </div>
            <input
              id="sd-cfg"
              type="range"
              min={1}
              max={15}
              step={0.5}
              value={cfgScale}
              onChange={(e) => setCfgScale(parseFloat(e.target.value))}
              className="pare-range"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="sd-seed"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Seed (-1 for random)
          </label>
          <input
            id="sd-seed"
            type="number"
            value={seed}
            onChange={(e) => setSeed(parseInt(e.target.value || "-1", 10))}
            className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg px-3 text-xs font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
          />
        </div>

        <button
          onClick={handleGenerate}
          disabled={imageModels.length === 0 || isGeneratingImage || runtimeLoading}
          className="w-full h-9 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none text-[var(--accent-ink)] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
        >
          {isGeneratingImage || runtimeLoading ? (
            <>
              <CircleNotch size={14} className="animate-spin" />
              {runtimeLoading
                ? "Loading image model..."
                : imageGenProgress && imageGenProgress.step > 0
                ? `Step ${imageGenProgress.step} / ${imageGenProgress.totalSteps}...`
                : "Creating image..."}
            </>
          ) : (
            <>
              <ImageSquare size={15} weight="bold" />
              Create image
            </>
          )}
        </button>

        {/* Collapsed-by-default LoRA Accordion at Bottom */}
        <div className="pt-4 border-t border-[var(--border-soft)] space-y-2.5">
          <button
            type="button"
            aria-expanded={lorasOpen}
            onClick={() => setLorasOpen((v) => !v)}
            className="w-full py-1 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              {lorasOpen ? (
                <CaretDown size={12} className="text-[var(--text-muted)]" />
              ) : (
                <CaretRight size={12} className="text-[var(--text-muted)]" />
              )}
              Style add-ons (LoRA)
            </span>
            <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
              {selectedLoras.length > 0 ? `${selectedLoras.length} active` : "0"}
            </span>
          </button>

          {lorasOpen && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-muted)]">
                  Applied on next render.
                </span>
                <button
                  type="button"
                  onClick={openModelsLoras}
                  className="font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Manage
                </button>
              </div>

              {localLoras.length === 0 ? (
                <div className="p-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] space-y-2">
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Apply a custom art style, look, or subject to your generated images.
                  </p>
                  <button
                    type="button"
                    onClick={openModelsLoras}
                    className="w-full h-7 rounded-md bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
                  >
                    Find image LoRAs
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {localLoras.map((lora) => {
                    const selected = selectedLoras.find((s) => s.path === lora.path);
                    return (
                      <div
                        key={lora.path}
                        className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] space-y-2"
                      >
                        <label className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selected)}
                            onChange={() => toggleLora(lora)}
                            className="mt-0.5 w-3.5 h-3.5 accent-[var(--accent)] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {lora.name}
                            </div>
                            {lora.architecture && (
                              <div className="text-[11px] font-mono text-[var(--text-muted)]">
                                {lora.architecture}
                              </div>
                            )}
                          </div>
                        </label>
                        {selected && (
                          <div className="space-y-1 pt-1">
                            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                              <span>Strength</span>
                              <span>
                                {selected.scale.toFixed(2)}x ({strengthLabel(selected.scale)})
                              </span>
                            </div>
                            <input
                              aria-label={`Strength for ${lora.name}`}
                              type="range"
                              min={0.1}
                              max={1.5}
                              step={0.05}
                              value={selected.scale}
                              onChange={(e) =>
                                setLoraScale(lora.path, parseFloat(e.target.value))
                              }
                              className="pare-range"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Right Light-Table Gallery */}
      <section
        aria-label="Image gallery"
        className="flex-1 bg-[var(--bg-canvas)] flex flex-col min-w-0 overflow-hidden"
      >
        {incognito && (
          <div className="shrink-0 px-5 py-2 bg-[var(--status-warn-soft)] border-b border-[var(--status-warn-border)] flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--status-warn-text)]">
              <Detective size={14} weight="fill" className="shrink-0" />
              <span>
                Incognito · RAM only. Generated PNGs stay in memory and never save to .pare/outputs/ or SQLite.
              </span>
            </div>
            <button
              onClick={burnIncognitoSession}
              className="px-2.5 py-1 rounded-md bg-[var(--bg-card)] hover:bg-[var(--status-err-soft)] border border-[var(--border-default)] text-[var(--status-err-text)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors duration-150"
            >
              <Flame size={12} weight="fill" />
              Burn gallery
            </button>
          </div>
        )}

        <div className="flex-1 p-6 overflow-y-auto">
          {(isGeneratingImage || runtimeLoading) && (
            <div className="mb-5 p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-primary)]">
                <div className="flex items-center gap-2 min-w-0">
                  <CircleNotch size={14} className="animate-spin text-[var(--accent)] shrink-0" />
                  <span className="truncate">
                    {runtimeLoading
                      ? "Loading image generator into GPU memory..."
                      : imageGenProgress?.phase === "decoding"
                      ? "Decoding final image..."
                      : imageGenProgress && imageGenProgress.step > 0
                      ? `Rendering ${width}x${height}`
                      : `Preparing ${width}x${height} render...`}
                  </span>
                </div>
                {runtimeLoading && loadEta.etaLabel ? (
                  <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] shrink-0">
                    {loadEta.etaLabel}
                  </span>
                ) : !runtimeLoading && imageGenProgress ? (
                  <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] shrink-0">
                    {imageGenProgress.etaSecs !== null
                      ? `ETA ${formatEta(imageGenProgress.etaSecs)}`
                      : "Estimating ETA..."}
                  </span>
                ) : null}
              </div>
              <div className="h-[3px] w-full rounded-full bg-[var(--bg-strong)] overflow-hidden">
                {runtimeLoading && loadEta.progressPct !== null ? (
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-300"
                    style={{ width: `${loadEta.progressPct}%` }}
                  />
                ) : !runtimeLoading && imageGenProgress && imageGenProgress.step > 0 ? (
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-200"
                    style={{
                      width: `${Math.min(
                        100,
                        (imageGenProgress.step / Math.max(1, imageGenProgress.totalSteps)) * 100
                      )}%`,
                    }}
                  />
                ) : (
                  <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
                )}
              </div>
              {!runtimeLoading && imageGenProgress && (
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  <span>
                    Step {imageGenProgress.step} / {imageGenProgress.totalSteps}
                    {imageGenProgress.secsPerStep !== null
                      ? ` · ${imageGenProgress.secsPerStep.toFixed(2)}s/step`
                      : ""}
                  </span>
                  <span>{imageGenProgress.elapsedSecs}s elapsed</span>
                </div>
              )}
            </div>
          )}

          {generatedImages.length === 0 && !isGeneratingImage && !runtimeLoading ? (
            <div className="h-full flex items-center justify-center text-center">
              <div className="max-w-sm space-y-2">
                <ImageSquare
                  size={32}
                  className="mx-auto text-[var(--text-muted)]"
                />
                <h2 className="text-[22px] font-normal tracking-[-0.015em] text-[var(--text-primary)]">
                  {incognito ? "Ephemeral gallery" : "Portable image gallery"}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {incognito ? (
                    "Images stay in RAM for this session only and vanish when cleared or closed."
                  ) : (
                    <>
                      Generated PNGs save inside{" "}
                      <span className="font-mono text-[var(--text-primary)]">
                        .pare/outputs/
                      </span>{" "}
                      on your drive with zero host trace.
                    </>
                  )}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {generatedImages.map((img) => (
                <div
                  key={img.id}
                  className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl overflow-hidden flex flex-col"
                >
                  <div className="aspect-square bg-[var(--bg-panel)] flex items-center justify-center overflow-hidden border-b border-[var(--border-soft)]">
                    {img.data_url ? (
                      <button
                        type="button"
                        onClick={() => {
                          const lbIndex = lightboxItems.findIndex(
                            (item) => item.src === img.data_url
                          );
                          openLightbox(lightboxItems, lbIndex >= 0 ? lbIndex : 0);
                        }}
                        aria-label={`View full-size image: ${img.prompt}`}
                        className="w-full h-full flex items-center justify-center cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      >
                        <img
                          src={img.data_url}
                          alt={img.prompt}
                          className="w-full h-full object-contain"
                        />
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--text-muted)]">
                        Image missing
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <p className="text-xs text-[var(--text-primary)] line-clamp-2 leading-relaxed">
                      {img.prompt}
                    </p>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)] pt-2 border-t border-[var(--border-soft)]">
                      <span>
                        {img.width}x{img.height} · {(img.elapsed_ms / 1000).toFixed(1)}s
                      </span>
                      <button
                        onClick={() => removeGeneratedImage(img.id)}
                        aria-label="Delete generated image"
                        className="text-[var(--text-muted)] hover:text-[var(--status-err-text)] cursor-pointer p-0.5 transition-colors duration-150"
                        title={incognito ? "Remove from RAM" : "Delete from drive"}
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
