import {
  CircleNotch,
  Detective,
  Flame,
  ImageSquare,
  Play,
  Sparkle,
  Trash,
  Warning,
} from "@phosphor-icons/react";
import { useState } from "react";
import { FitBadge } from "../components/FitBadge";
import { formatBytes } from "../lib/format";
import { usePareStore } from "../store/usePareStore";

const PRESETS = [
  { label: "512 x 512", w: 512, h: 512 },
  { label: "768 x 768", w: 768, h: 768 },
  { label: "1024 x 1024", w: 1024, h: 1024 },
];

export function ImageStudioView() {
  const localModels = usePareStore((s) => s.localModels);
  const runtime = usePareStore((s) => s.runtime);
  const runtimeLoading = usePareStore((s) => s.runtimeLoading);
  const incognito = usePareStore((s) => s.incognito);
  const persistentImages = usePareStore((s) => s.generatedImages);
  const incognitoImages = usePareStore((s) => s.incognitoImages);
  const burnIncognitoSession = usePareStore((s) => s.burnIncognitoSession);
  const isGeneratingImage = usePareStore((s) => s.isGeneratingImage);

  const generatedImages = incognito ? incognitoImages : persistentImages;

  const startSd = usePareStore((s) => s.startSd);
  const generateSdImage = usePareStore((s) => s.generateSdImage);
  const removeGeneratedImage = usePareStore((s) => s.removeGeneratedImage);
  const setTab = usePareStore((s) => s.setTab);

  const imageModels = localModels.filter((m) => m.kind === "image");
  const [selectedSdPath, setSelectedSdPath] = useState<string>("");
  const [prompt, setPrompt] = useState(
    "isometric cutaway of a futuristic portable solid-state hardware module, dark carbon anodized aluminum, emerald LED telemetry, studio product photography"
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
  const sdReady =
    runtime.running && runtime.ready && runtime.engine === "stable_diffusion";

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
      {/* Left Controls Panel */}
      <aside className="w-[340px] shrink-0 bg-[var(--bg-panel)] border-r border-[var(--border-subtle)] p-5 overflow-y-auto space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <ImageSquare size={17} className="text-[var(--accent)]" />
            Image creator
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Creates images offline on your GPU and saves them inside{" "}
            <span className="font-mono text-[var(--text-primary)]">.pare/outputs/</span> on
            your drive.
          </p>
        </div>

        {runtime.running && runtime.engine === "llama" && (
          <div className="p-3 rounded-xl bg-[var(--ochre-soft)] border border-[var(--ochre-border)] text-xs text-[var(--ochre-text)] flex items-start gap-2">
            <Warning size={15} className="shrink-0 mt-0.5" />
            <span>
              Your chat model is loaded. Generating an image pauses it first to free
              GPU memory.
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
            <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] space-y-2.5">
              <div className="text-xs text-[var(--text-secondary)]">
                No image models found on your USB drive yet.
              </div>
              <button
                onClick={() => setTab("models")}
                className="w-full py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer transition-colors"
              >
                Download image model
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <select
                id="sd-model"
                value={activeSdPath}
                onChange={(e) => setSelectedSdPath(e.target.value)}
                className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
              >
                {imageModels.map((m) => (
                  <option key={m.path} value={m.path}>
                    {m.name} ({formatBytes(m.size_bytes)})
                  </option>
                ))}
              </select>

              {(() => {
                const chosen = imageModels.find((m) => m.path === activeSdPath);
                return chosen ? (
                  <div className="flex items-center justify-between gap-2">
                    <FitBadge fit={chosen.fit} compact />
                    {!sdReady && (
                      <button
                        onClick={() => startSd(chosen.path)}
                        disabled={runtimeLoading}
                        className="text-xs font-medium text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play size={12} weight="fill" />
                        Preload SD Server
                      </button>
                    )}
                  </div>
                ) : null;
              })()}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="sd-prompt"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Describe your image
          </label>
          <textarea
            id="sd-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            className="w-full bg-[var(--bg-canvas)] border border-[var(--border-default)] rounded-xl p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)] leading-relaxed"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="sd-negative"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            What to avoid
          </label>
          <textarea
            id="sd-negative"
            value={negativePrompt}
            onChange={(e) => setNegativePrompt(e.target.value)}
            rows={2}
            className="w-full bg-[var(--bg-canvas)] border border-[var(--border-default)] rounded-xl p-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
          />
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-[var(--text-secondary)]">
            Image size
          </span>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  setWidth(p.w);
                  setHeight(p.h);
                }}
                className={`py-1.5 rounded-lg text-xs font-mono tabular-nums cursor-pointer transition-colors ${
                  width === p.w && height === p.h
                    ? "bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {p.w}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <label
                htmlFor="sd-steps"
                className="text-[var(--text-secondary)]"
              >
                Detail steps
              </label>
              <span className="font-mono tabular-nums text-[var(--accent-text)]">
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
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <label
                htmlFor="sd-cfg"
                className="text-[var(--text-secondary)]"
              >
                Strength
              </label>
              <span className="font-mono tabular-nums text-[var(--accent-text)]">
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
              className="w-full accent-[var(--accent)]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="sd-seed"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Seed (-1 = Random)
          </label>
          <input
            id="sd-seed"
            type="number"
            value={seed}
            onChange={(e) => setSeed(parseInt(e.target.value || "-1", 10))}
            className="w-full h-9 bg-[var(--bg-canvas)] border border-[var(--border-default)] rounded-xl px-3 text-xs font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
          />
        </div>

        <button
          onClick={handleGenerate}
          disabled={imageModels.length === 0 || isGeneratingImage || runtimeLoading}
          className="w-full h-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-control)] disabled:text-[var(--text-muted)] disabled:border disabled:border-[var(--border-subtle)] disabled:pointer-events-none text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          {isGeneratingImage || runtimeLoading ? (
            <>
              <CircleNotch size={16} className="animate-spin" />
              {runtimeLoading ? "Loading image model..." : "Creating image..."}
            </>
          ) : (
            <>
              <Sparkle size={16} weight="fill" />
              Create image
            </>
          )}
        </button>
      </aside>

      {/* Right Portable Gallery */}
      <main className="flex-1 bg-[var(--bg-canvas)] flex flex-col min-w-0 overflow-hidden">
        {incognito && (
          <div className="shrink-0 px-5 py-2 bg-[var(--ochre-soft)] border-b border-[var(--ochre-border)] flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--ochre-text)]">
              <Detective size={15} weight="fill" className="shrink-0" />
              <span>
                Incognito · RAM Only — Generated PNGs stay in memory and are never
                saved to .pare/outputs/ or SQLite.
              </span>
            </div>
            <button
              onClick={burnIncognitoSession}
              className="px-2.5 py-1 rounded-md bg-[var(--danger-soft)] hover:bg-[rgba(224,90,90,0.24)] border border-[var(--danger-border)] text-[var(--danger-text)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
            >
              <Flame size={12} weight="fill" />
              Burn Gallery
            </button>
          </div>
        )}

        <div className="flex-1 p-6 overflow-y-auto">
          {(isGeneratingImage || runtimeLoading) && (
            <div className="mb-5 p-4 rounded-2xl bg-[var(--bg-panel)] border border-[var(--accent-border)] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-text)]">
                <CircleNotch size={15} className="animate-spin" />
                <span>
                  {runtimeLoading
                    ? "Loading image generator into GPU memory..."
                    : `Creating ${width}x${height} image (${steps} steps)...`}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
              </div>
            </div>
          )}

          {generatedImages.length === 0 && !isGeneratingImage && !runtimeLoading ? (
            <div className="h-full flex items-center justify-center text-center">
              <div className="max-w-sm space-y-2.5">
                <ImageSquare
                  size={38}
                  className="mx-auto text-[var(--text-muted)]"
                />
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {incognito
                    ? "Ephemeral Incognito Gallery"
                    : "Portable Image Gallery"}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {incognito ? (
                    "Images stay in RAM for this session only and vanish when cleared or exited."
                  ) : (
                    <>
                      Generated PNGs save directly inside{" "}
                      <span className="font-mono text-[var(--text-primary)]">
                        .pare/outputs/
                      </span>{" "}
                      on your pendrive with zero host footprint.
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
                  className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl overflow-hidden flex flex-col shadow-[var(--shadow-elevated)]"
                >
                  <div className="aspect-square bg-[var(--bg-code)] flex items-center justify-center overflow-hidden">
                    {img.data_url ? (
                      <img
                        src={img.data_url}
                        alt={img.prompt}
                        className="w-full h-full object-contain"
                      />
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
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)]">
                      <span>
                        {img.width}x{img.height} · {(img.elapsed_ms / 1000).toFixed(1)}s
                      </span>
                      <button
                        onClick={() => removeGeneratedImage(img.id)}
                        aria-label="Delete generated image"
                        className="text-[var(--text-muted)] hover:text-[var(--danger-text)] cursor-pointer p-0.5 transition-colors"
                        title={incognito ? "Remove from RAM" : "Delete from pendrive"}
                      >
                        <Trash size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
