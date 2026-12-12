import {
  ArrowCounterClockwise,
  Check,
  CircleNotch,
  DownloadSimple,
  Eye,
  FolderOpen,
  MagnifyingGlass,
  Play,
  Sparkle,
  Trash,
  X,
} from "@phosphor-icons/react";
import { useState } from "react";
import { FitBadge } from "../components/FitBadge";
import {
  formatBytes,
  formatCount,
  formatEta,
  formatMb,
  formatSpeed,
} from "../lib/format";
import { api } from "../lib/tauri";
import { usePareStore } from "../store/usePareStore";
import type { HfRepoFile, HfSearchResult } from "../types/pare";

export function ModelsView() {
  const localModels = usePareStore((s) => s.localModels);
  const bootstrapping = usePareStore((s) => s.bootstrapping);
  const rescanningModels = usePareStore((s) => s.rescanningModels);
  const subTab = usePareStore((s) => s.modelsSubTab);
  const setSubTab = usePareStore((s) => s.setModelsSubTab);
  const recommendations = usePareStore((s) => s.recommendations);
  const hardware = usePareStore((s) => s.hardware);
  const runtime = usePareStore((s) => s.runtime);
  const runtimeLoading = usePareStore((s) => s.runtimeLoading);
  const downloads = usePareStore((s) => s.downloads);

  const startLlm = usePareStore((s) => s.startLlm);
  const startSd = usePareStore((s) => s.startSd);
  const deleteModel = usePareStore((s) => s.deleteModel);
  const startDownload = usePareStore((s) => s.startDownload);
  const cancelDownload = usePareStore((s) => s.cancelDownload);
  const refreshModelsAndCatalog = usePareStore((s) => s.refreshModelsAndCatalog);
  const setTab = usePareStore((s) => s.setTab);

  const [catFilter, setCatFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchKind, setSearchKind] = useState<"llm" | "image">("llm");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<HfSearchResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Repo file inspector modal state
  const [inspectRepo, setInspectRepo] = useState<{
    repoId: string;
    isImage: boolean;
  } | null>(null);
  const [repoFiles, setRepoFiles] = useState<HfRepoFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);

  const activeDownloads = Object.values(downloads);

  const handleSearch = async () => {
    setSearching(true);
    setSearchError(null);
    try {
      const res = await api.searchHfModels(searchQuery, searchKind);
      setSearchResults(res);
    } catch (e) {
      setSearchError(String(e));
    } finally {
      setSearching(false);
    }
  };

  const openInspector = async (repoId: string, isImage: boolean) => {
    setInspectRepo({ repoId, isImage });
    setRepoFiles([]);
    setFilesError(null);
    setLoadingFiles(true);
    try {
      const files = await api.listHfRepoFiles(repoId, isImage);
      setRepoFiles(files);
    } catch (e) {
      setFilesError(String(e));
    } finally {
      setLoadingFiles(false);
    }
  };

  const eff = hardware?.effective;

  const filteredRecs = recommendations.filter((m) =>
    catFilter === "all" ? true : m.category === catFilter
  );

  return (
    <div className="h-full flex flex-col min-h-0 bg-[#0A0B0D]">
      {/* Header Tabs */}
      <div className="shrink-0 px-6 py-3 border-b border-[#232730] bg-[#111317] flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSubTab("local")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              subTab === "local"
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
                : "text-[#9CA3AF] hover:text-white border border-transparent"
            }`}
          >
            My USB Models ({localModels.length})
          </button>
          <button
            onClick={() => setSubTab("discover")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === "discover"
                ? "bg-emerald-500 text-[#07100C]"
                : "bg-emerald-500/12 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/20"
            }`}
          >
            <DownloadSimple size={14} weight="bold" />
            Download from Hugging Face
          </button>
        </div>

        <div className="flex items-center gap-2">
          {subTab === "local" && (
            <button
              onClick={() => setSubTab("discover")}
              className="h-8 px-3 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <DownloadSimple size={14} weight="bold" />
              Get More Models
            </button>
          )}
          <button
            onClick={refreshModelsAndCatalog}
            disabled={rescanningModels}
            className="h-8 px-2.5 rounded-md bg-[#181B21] hover:bg-[#222630] border border-[#2A303C] text-xs font-mono text-[#C9D1D9] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowCounterClockwise
              size={13}
              className={rescanningModels ? "animate-spin text-emerald-400" : ""}
            />
            {rescanningModels ? "Scanning..." : "Refresh List"}
          </button>
        </div>
      </div>

      {(rescanningModels || searching) && (
        <div className="h-[2px] w-full bg-[#1C212B] overflow-hidden shrink-0">
          <div className="h-full bg-emerald-400 pare-progress-indeterminate" />
        </div>
      )}

      {/* Active Downloads Bar */}
      {activeDownloads.length > 0 && (
        <div className="shrink-0 px-6 py-2.5 bg-[#0E1216] border-b border-[#232730] space-y-2 max-h-40 overflow-y-auto">
          {activeDownloads.map((dl) => {
            const pct =
              dl.total_bytes > 0
                ? Math.min(100, (dl.downloaded_bytes / dl.total_bytes) * 100)
                : 0;
            return (
              <div key={dl.download_id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-[#E4E7EC] truncate max-w-[380px]">
                    {dl.filename}
                  </span>
                  <div className="flex items-center gap-3">
                    {dl.status === "downloading" && (
                      <span className="text-emerald-400">
                        {formatBytes(dl.downloaded_bytes)} /{" "}
                        {formatBytes(dl.total_bytes)} ·{" "}
                        {formatSpeed(dl.speed_bps)} · ETA{" "}
                        {formatEta(dl.eta_secs)}
                      </span>
                    )}
                    {dl.status === "finished" && (
                      <span className="text-emerald-400 inline-flex items-center gap-1">
                        <Check size={12} weight="bold" /> Saved to pendrive
                      </span>
                    )}
                    {dl.status === "cancelled" && (
                      <span className="text-amber-400">Cancelled (resumable)</span>
                    )}
                    {dl.status === "error" && (
                      <span className="text-red-400 truncate max-w-[260px]">
                        {dl.error}
                      </span>
                    )}
                    {dl.status === "downloading" && (
                      <button
                        onClick={() => cancelDownload(dl.download_id)}
                        className="text-red-400 hover:text-red-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
                {dl.status === "downloading" && (
                  <div className="h-1.5 rounded-full bg-[#1E232D] overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {subTab === "local" ? (
          bootstrapping && localModels.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center">
              <div className="max-w-md space-y-3">
                <CircleNotch
                  size={34}
                  className="mx-auto text-emerald-400 animate-spin"
                />
                <div className="text-sm font-semibold text-[#E4E7EC]">
                  Scanning drive for models...
                </div>
                <p className="text-xs text-[#8A94A6]">
                  Reading GGUF headers, matching{" "}
                  <span className="font-mono text-[#D1D5DB]">mmproj</span>{" "}
                  vision projectors, and computing VRAM fit.
                </p>
              </div>
            </div>
          ) : localModels.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center">
              <div className="max-w-md space-y-3">
                <FolderOpen size={38} className="mx-auto text-[#3B4252]" />
                <div className="text-sm font-semibold text-[#E4E7EC]">
                  No AI models found on this USB drive yet
                </div>
                <p className="text-xs text-[#8A94A6]">
                  Download free AI models picked specifically for your
                  computer’s hardware.
                </p>
                <button
                  onClick={() => setSubTab("discover")}
                  className="px-4 py-2 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold cursor-pointer"
                >
                  Browse Models to Download
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {localModels.map((m) => {
                const isRunning = runtime.running && runtime.model_path === m.path;
                return (
                  <div
                    key={m.path}
                    className={`bg-[#111317] border rounded-xl p-4 space-y-3 transition-colors ${
                      isRunning
                        ? "border-emerald-500/50 shadow-[0_0_24px_-10px_rgba(16,185,129,0.5)]"
                        : "border-[#232730]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-semibold text-[#F3F4F6] truncate">
                            {m.name}
                          </h3>
                          <span className="px-1.5 py-0.5 rounded bg-[#181B21] border border-[#282D38] text-[10px] font-mono uppercase text-[#9CA3AF]">
                            {m.kind}
                          </span>
                          {m.kind === "vision" && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300 text-[10px] font-mono">
                              <Eye size={11} /> SEES IMAGES
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[#6B7280] truncate">
                          {m.filename}
                        </div>
                      </div>
                      <FitBadge fit={m.fit} />
                    </div>

                    {/* Model Details */}
                    <div className="grid grid-cols-4 gap-2 bg-[#0D0F13] border border-[#1E222B] rounded-lg p-2.5 text-[11px] font-mono">
                      <div>
                        <div className="text-[#6B7280] text-[10px]">QUALITY</div>
                        <div className="text-[#E4E7EC]">{m.quant}</div>
                      </div>
                      <div>
                        <div className="text-[#6B7280] text-[10px]">FILE SIZE</div>
                        <div className="text-[#E4E7EC]">
                          {formatBytes(m.size_bytes + m.mmproj_size_bytes)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#6B7280] text-[10px]">TYPE</div>
                        <div className="text-[#E4E7EC]">
                          {m.gguf?.architecture ?? m.kind}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#6B7280] text-[10px]">EST. SPEED</div>
                        <div className="text-emerald-400">
                          {m.fit.estimated_tps > 0
                            ? `~${m.fit.estimated_tps} w/s`
                            : "--"}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-[#8A94A6]">
                      {m.fit.reason}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        onClick={() => deleteModel(m)}
                        className="text-xs text-[#6B7280] hover:text-red-400 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash size={14} />
                        Remove
                      </button>

                      <button
                        onClick={async () => {
                          if (m.kind === "image") {
                            await startSd(m.path);
                            setTab("image");
                          } else {
                            await startLlm(m.path);
                            setTab("chat");
                          }
                        }}
                        disabled={runtimeLoading}
                        className="h-8 px-3.5 rounded-md bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-[#07100C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play size={13} weight="fill" />
                        {isRunning
                          ? "Running Now"
                          : m.kind === "image"
                          ? "Open Image Creator"
                          : "Start & Chat"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="space-y-6">
            {/* Dynamic Hardware Banner */}
            <div className="p-4 rounded-xl bg-[#111317] border border-[#232730] flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
                  <Sparkle size={14} weight="fill" />
                  RECOMMENDED FOR YOUR COMPUTER
                  {eff?.is_overridden && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]">
                      CUSTOM SPECS ACTIVE
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#9CA3AF]">
                  Models are automatically ranked for{" "}
                  <span className="font-mono text-[#E4E7EC]">
                    {eff?.active_backend === "cuda"
                      ? `${formatMb(eff.vram_total_mb)} GPU Memory (${eff.gpu_name ?? "NVIDIA"})`
                      : `CPU Mode (${eff?.cpu_threads ?? 4} cores)`}{" "}
                    · {formatMb(eff?.ram_available_mb ?? 0)} Free RAM
                  </span>
                  . You can adjust hardware limits in the Device tab.
                </p>
              </div>
              <button
                onClick={() => setTab("hardware")}
                className="px-3 py-1.5 rounded-md bg-[#181B21] hover:bg-[#222732] border border-[#2B313E] text-xs text-[#E4E7EC] cursor-pointer"
              >
                Adjust Device Specs
              </button>
            </div>

            {/* Live Hugging Face Search Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[240px]">
                <MagnifyingGlass
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280]"
                />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="Search any AI model online (e.g. qwen, llama, gemma, deepseek, stable diffusion)..."
                  className="w-full h-9 bg-[#111317] border border-[#282D38] rounded-lg pl-9 pr-3 text-xs text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-emerald-500/60"
                />
              </div>

              <select
                value={searchKind}
                onChange={(e) => setSearchKind(e.target.value as "llm" | "image")}
                className="h-9 bg-[#111317] border border-[#282D38] rounded-lg px-2.5 text-xs font-mono text-[#D1D5DB]"
              >
                <option value="llm">Chat & Vision Models</option>
                <option value="image">Image Models</option>
              </select>

              <button
                onClick={handleSearch}
                disabled={searching}
                className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {searching ? (
                  <CircleNotch size={14} className="animate-spin" />
                ) : (
                  <MagnifyingGlass size={14} weight="bold" />
                )}
                Search Online
              </button>

              {searchResults && (
                <button
                  onClick={() => setSearchResults(null)}
                  className="h-9 px-3 rounded-lg bg-[#181B21] border border-[#282D38] text-xs text-[#9CA3AF] hover:text-white cursor-pointer"
                >
                  Clear Search
                </button>
              )}
            </div>

            {searchError && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/30 text-xs text-red-200 font-mono">
                {searchError}
              </div>
            )}

            {/* Search Results OR Hardware-Ranked Curated Catalog */}
            {searchResults ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {searchResults.map((r) => (
                  <div
                    key={r.repo_id}
                    className="bg-[#111317] border border-[#232730] rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="text-xs font-mono font-semibold text-[#F3F4F6] break-all">
                        {r.repo_id}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-mono text-[#8A94A6]">
                        <span>{formatCount(r.downloads)} DLs</span>
                        <span>{formatCount(r.likes)} likes</span>
                        {r.pipeline_tag && (
                          <span className="text-emerald-400">{r.pipeline_tag}</span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => openInspector(r.repo_id, searchKind === "image")}
                      className="w-full h-8 rounded-md bg-[#181B21] hover:bg-[#222732] border border-[#2B313E] text-xs font-medium text-[#E4E7EC] cursor-pointer"
                    >
                      View Download Sizes
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {["all", "text", "vision", "code", "reasoning", "image"].map((c) => (
                    <button
                      key={c}
                      onClick={() => setCatFilter(c)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono uppercase cursor-pointer border ${
                        catFilter === c
                          ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                          : "bg-[#111317] border-[#232730] text-[#8A94A6] hover:text-white"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredRecs.map((m) => (
                    <div
                      key={m.id}
                      className="bg-[#111317] border border-[#232730] rounded-xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-[#F3F4F6]">
                                {m.name}
                              </h3>
                              <span className="px-1.5 py-0.5 rounded bg-[#181B21] border border-[#282D38] text-[10px] font-mono text-[#9CA3AF]">
                                {m.params_label}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[#181B21] border border-[#282D38] text-[10px] font-mono uppercase text-emerald-300">
                                {m.category}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-[#6B7280] mt-0.5">
                              {m.repo_id}
                            </div>
                          </div>
                          <FitBadge fit={m.fit} />
                        </div>

                        <p className="text-xs text-[#9CA3AF] leading-relaxed">
                          {m.description}
                        </p>
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-[#1D212A]">
                        <div className="flex items-center justify-between text-[11px] font-mono">
                          <span className="text-emerald-400">{m.match_badge}</span>
                          <span className="text-[#8A94A6]">
                            {m.recommended_quant} ·{" "}
                            {formatBytes(m.approx_size_bytes + m.mmproj_size_bytes)}
                            {m.mmproj_filename ? " (+mmproj)" : ""}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() =>
                              openInspector(m.repo_id, m.category === "image")
                            }
                            className="h-8 px-3 rounded-md bg-[#181B21] hover:bg-[#212630] border border-[#2A303C] text-xs text-[#D1D5DB] cursor-pointer"
                          >
                            All Versions
                          </button>
                          <button
                            onClick={() =>
                              startDownload({
                                repoId: m.repo_id,
                                remotePath: m.recommended_filename,
                                category: m.category,
                                mmprojRemotePath: m.mmproj_filename,
                              })
                            }
                            className="flex-1 h-8 px-3 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <DownloadSimple size={14} weight="bold" />
                            Download Best Match
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Repo Quant Inspector Modal */}
      {inspectRepo && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[82vh] bg-[#111317] border border-[#282D38] rounded-xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#232730] flex items-center justify-between">
              <div>
                <div className="text-xs font-mono text-emerald-400">
                  AVAILABLE VERSIONS FOR YOUR PC
                </div>
                <div className="text-sm font-semibold font-mono text-white">
                  {inspectRepo.repoId}
                </div>
              </div>
              <button
                onClick={() => setInspectRepo(null)}
                className="text-[#8A94A6] hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {loadingFiles ? (
                <div className="py-12 space-y-3">
                  <div className="flex items-center justify-center gap-2 text-xs font-mono text-[#8A94A6]">
                    <CircleNotch size={16} className="animate-spin text-emerald-400" />
                    Fetching Hugging Face files and checking compatibility...
                  </div>
                  <div className="h-1 w-64 mx-auto rounded-full bg-[#1B2028] overflow-hidden">
                    <div className="h-full bg-emerald-400 pare-progress-indeterminate" />
                  </div>
                </div>
              ) : filesError ? (
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/30 text-xs text-red-200 font-mono">
                  {filesError}
                </div>
              ) : repoFiles.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#8A94A6]">
                  No compatible GGUF / Safetensors weights found in main branch.
                </div>
              ) : (
                repoFiles.map((f) => (
                  <div
                    key={f.path}
                    className="p-3 rounded-lg bg-[#161920] border border-[#242934] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs font-mono text-[#F3F4F6] truncate">
                        {f.filename}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-[#8A94A6]">
                        <span>{f.quant}</span>
                        <span>·</span>
                        <span>
                          {formatBytes(f.size_bytes + f.paired_mmproj_size)}
                        </span>
                        {f.paired_mmproj && (
                          <span className="text-emerald-400">+ auto mmproj</span>
                        )}
                        <FitBadge fit={f.fit} compact />
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        startDownload({
                          repoId: inspectRepo.repoId,
                          remotePath: f.path,
                          category: inspectRepo.isImage
                            ? "image"
                            : f.paired_mmproj
                            ? "vision"
                            : "text",
                          mmprojRemotePath: f.paired_mmproj,
                        });
                        setInspectRepo(null);
                      }}
                      className="shrink-0 h-8 px-3 rounded-md bg-emerald-500 hover:bg-emerald-400 text-[#07100C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <DownloadSimple size={14} weight="bold" />
                      Download
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
