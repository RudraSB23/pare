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
  const sdReady = runtime.running && runtime.ready && runtime.engine === "stable_diffusion";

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
      {/* Left Controls */}
      <aside className="w-80 shrink-0 bg-[#0D0F13] border-r border-[#232730] p-4 overflow-y-auto space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono font-semibold text-emerald-400">
            <ImageSquare size={15} />
            IMAGE CREATOR
          </div>
          <p className="text-[11px] text-[#8A94A6]">
            Creates images offline on your GPU and saves them in your USB’s{" "}
            <span className="font-mono">outputs/</span> folder.
          </p>
        </div>

        {runtime.running && runtime.engine === "llama" && (
          <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
            <Warning size={15} className="text-amber-400 shrink-0 mt-0.5" />
            <span>
              Your chat model is currently loaded. Creating an image will pause
              it first to free up GPU memory.
            </span>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-[11px] font-mono text-[#8A94A6]">
            IMAGE MODEL
          </label>
          {imageModels.length === 0 ? (
            <div className="p-3 rounded-lg bg-[#151820] border border-[#252B36] space-y-2">
              <div className="text-xs text-[#9CA3AF]">
                No image models found on your USB drive yet.
              </div>
              <button
                onClick={() => setTab("models")}
                className="w-full py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold cursor-pointer"
              >
                Download Image Model
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <select
                value={activeSdPath}
                onChange={(e) => setSelectedSdPath(e.target.value)}
                className="w-full h-9 bg-[#161920] border border-[#282D38] rounded-md px-2.5 text-xs font-mono text-[#E4E7EC]"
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
                  <div className="flex items-center justify-between">
                    <FitBadge fit={chosen.fit} compact />
                    {!sdReady && (
                      <button
                        onClick={() => startSd(chosen.path)}
                        disabled={runtimeLoading}
                        className="text-[11px] font-mono text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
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
          <label className="block text-[11px] font-mono text-[#8A94A6]">
            DESCRIBE YOUR IMAGE
          </label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            className="w-full bg-[#161920] border border-[#282D38] rounded-md p-2.5 text-xs text-[#E4E7EC] focus:outline-none focus:border-emerald-500/50"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-mono text-[#8A94A6]">
            WHAT TO AVOID
          </label>
          <textarea
            value={negativePrompt}
            onChange={(e) => setNegativePrompt(e.target.value)}
            rows={2}
            className="w-full bg-[#161920] border border-[#282D38] rounded-md p-2.5 text-xs text-[#E4E7EC] focus:outline-none focus:border-emerald-500/50"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-mono text-[#8A94A6]">
            IMAGE SIZE
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  setWidth(p.w);
                  setHeight(p.h);
                }}
                className={`py-1.5 rounded text-[11px] font-mono border cursor-pointer ${
                  width === p.w && height === p.h
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    : "bg-[#161920] border-[#282D38] text-[#9CA3AF] hover:text-white"
                }`}
              >
                {p.w}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono">
              <span className="text-[#8A94A6]">DETAIL STEPS</span>
              <span className="text-emerald-400">{steps}</span>
            </div>
            <input
              type="range"
              min={1}
              max={50}
              value={steps}
              onChange={(e) => setSteps(parseInt(e.target.value, 10))}
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono">
              <span className="text-[#8A94A6]">PROMPT STRENGTH</span>
              <span className="text-emerald-400">{cfgScale.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={1}
              max={15}
              step={0.5}
              value={cfgScale}
              onChange={(e) => setCfgScale(parseFloat(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-mono text-[#8A94A6]">
            SEED (-1 = RANDOM)
          </label>
          <input
            type="number"
            value={seed}
            onChange={(e) => setSeed(parseInt(e.target.value || "-1", 10))}
            className="w-full h-8 bg-[#161920] border border-[#282D38] rounded-md px-2.5 text-xs font-mono text-[#E4E7EC]"
          />
        </div>

        <button
          onClick={handleGenerate}
          disabled={imageModels.length === 0 || isGeneratingImage || runtimeLoading}
          className="w-full h-10 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:pointer-events-none text-[#07100C] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {isGeneratingImage || runtimeLoading ? (
            <>
              <CircleNotch size={16} className="animate-spin" />
              {runtimeLoading ? "Loading image model..." : "Creating image..."}
            </>
          ) : (
            <>
              <Sparkle size={16} weight="fill" />
              Create Image
            </>
          )}
        </button>
      </aside>

      {/* Right Portable Gallery */}
      <main className="flex-1 bg-[#0A0B0D] flex flex-col min-w-0 overflow-hidden">
        {incognito && (
          <div className="shrink-0 px-4 py-2 bg-amber-500/10 border-b border-amber-500/25 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200 font-mono text-[11px]">
              <Detective size={14} weight="fill" className="text-amber-300 shrink-0" />
              <span>
                INCOGNITO · RAM ONLY — Generated PNGs are never saved to outputs/ or SQLite.
              </span>
            </div>
            <button
              onClick={burnIncognitoSession}
              className="px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-200 text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Flame size={12} weight="fill" />
              Burn Gallery
            </button>
          </div>
        )}
        <div className="flex-1 p-6 overflow-y-auto">
        {(isGeneratingImage || runtimeLoading) && (
          <div className="mb-4 p-4 rounded-xl bg-[#111317] border border-emerald-500/30 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-300">
              <CircleNotch size={15} className="animate-spin" />
              <span>
                {runtimeLoading
                  ? "Loading image generator into GPU memory..."
                  : `Creating ${width}x${height} image (${steps} steps)...`}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#1B2028] overflow-hidden">
              <div className="h-full bg-emerald-400 pare-progress-indeterminate" />
            </div>
          </div>
        )}
        {generatedImages.length === 0 && !isGeneratingImage && !runtimeLoading ? (
          <div className="h-full flex items-center justify-center text-center">
            <div className="max-w-sm space-y-2">
              <ImageSquare size={36} className="mx-auto text-[#374151]" />
              <div className="text-sm font-medium text-[#D1D5DB]">
                {incognito ? "Ephemeral Incognito Gallery" : "Portable Image Gallery"}
              </div>
              <p className="text-xs text-[#6B7280]">
                {incognito
                  ? "Images stay in RAM for this session only and vanish when cleared or exited."
                  : (
                    <>
                      Generated PNGs are saved directly inside{" "}
                      <span className="font-mono text-[#9CA3AF]">outputs/</span> on
                      your pendrive — zero host footprint.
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
                className="bg-[#111317] border border-[#232730] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-square bg-[#08090B] flex items-center justify-center overflow-hidden">
                  {img.data_url ? (
                    <img
                      src={img.data_url}
                      alt={img.prompt}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-[#6B7280]">Image missing</span>
                  )}
                </div>
                <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                  <p className="text-xs text-[#D1D5DB] line-clamp-2">
                    {img.prompt}
                  </p>
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#6B7280] pt-1 border-t border-[#1D212A]">
                    <span>
                      {img.width}x{img.height} · {(img.elapsed_ms / 1000).toFixed(1)}s
                    </span>
                    <button
                      onClick={() => removeGeneratedImage(img.id)}
                      className="text-[#8A94A6] hover:text-red-400 cursor-pointer"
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
