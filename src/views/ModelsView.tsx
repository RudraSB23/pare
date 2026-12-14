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
    <div className="h-full flex flex-col min-h-0 bg-[var(--bg-canvas)]">
      {/* Sub-navigation Header */}
      <div className="shrink-0 px-6 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] flex items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)]">
          <button
            onClick={() => setSubTab("local")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              subTab === "local"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-default)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
            }`}
          >
            My USB models ({localModels.length})
          </button>
          <button
            onClick={() => setSubTab("discover")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === "discover"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "text-[var(--accent-text)] hover:bg-[var(--accent-soft)] border border-transparent"
            }`}
          >
            <DownloadSimple size={14} weight="bold" />
            Download from Hugging Face
          </button>
        </div>

        <button
          onClick={refreshModelsAndCatalog}
          disabled={rescanningModels}
          className="h-8 px-3 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
        >
          <ArrowCounterClockwise
            size={13}
            className={rescanningModels ? "animate-spin text-[var(--accent)]" : ""}
          />
          {rescanningModels ? "Scanning..." : "Refresh list"}
        </button>
      </div>

      {(rescanningModels || searching) && (
        <div className="h-[2px] w-full bg-[var(--bg-canvas)] overflow-hidden shrink-0">
          <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
        </div>
      )}

      {/* Active Downloads Bar */}
      {activeDownloads.length > 0 && (
        <div className="shrink-0 px-6 py-3 bg-[var(--bg-panel)] border-b border-[var(--border-subtle)] space-y-2.5 max-h-40 overflow-y-auto">
          {activeDownloads.map((dl) => {
            const pct =
              dl.total_bytes > 0
                ? Math.min(100, (dl.downloaded_bytes / dl.total_bytes) * 100)
                : 0;
            return (
              <div key={dl.download_id} className="max-w-6xl mx-auto space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-4">
                  <span className="font-mono text-[var(--text-primary)] truncate max-w-[380px]">
                    {dl.filename}
                  </span>
                  <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                    {dl.status === "downloading" && (
                      <span className="text-[var(--accent-text)]">
                        {formatBytes(dl.downloaded_bytes)} /{" "}
                        {formatBytes(dl.total_bytes)} · {formatSpeed(dl.speed_bps)} ·
                        ETA {formatEta(dl.eta_secs)}
                      </span>
                    )}
                    {dl.status === "finished" && (
                      <span className="font-sans text-[var(--spruce-text)] inline-flex items-center gap-1">
                        <Check size={12} weight="bold" /> Saved to pendrive
                      </span>
                    )}
                    {dl.status === "cancelled" && (
                      <span className="font-sans text-[var(--ochre-text)]">
                        Cancelled (resumable)
                      </span>
                    )}
                    {dl.status === "error" && (
                      <span className="font-sans text-[var(--danger-text)] truncate max-w-[260px]">
                        {dl.error}
                      </span>
                    )}
                    {dl.status === "downloading" && (
                      <button
                        onClick={() => cancelDownload(dl.download_id)}
                        className="font-sans text-[var(--danger-text)] hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
                {dl.status === "downloading" && (
                  <div className="h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-200"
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
        <div className="max-w-6xl mx-auto h-full">
          {subTab === "local" ? (
            bootstrapping && localModels.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center">
                <div className="max-w-md space-y-3">
                  <CircleNotch
                    size={34}
                    className="mx-auto text-[var(--accent)] animate-spin"
                  />
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    Scanning drive for models...
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Reading GGUF headers, matching{" "}
                    <span className="font-mono text-[var(--text-primary)]">
                      mmproj
                    </span>{" "}
                    vision projectors, and computing VRAM fit.
                  </p>
                </div>
              </div>
            ) : localModels.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center">
                <div className="max-w-md space-y-3">
                  <FolderOpen size={38} className="mx-auto text-[var(--text-muted)]" />
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    No AI models found on this USB drive yet
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Download free AI models picked specifically for your
                    computer’s hardware.
                  </p>
                  <button
                    onClick={() => setSubTab("discover")}
                    className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Browse models to download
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
                      className={`bg-[var(--bg-card)] border rounded-2xl p-5 space-y-4 transition-colors ${
                        isRunning
                          ? "border-[var(--spruce-border)] shadow-[var(--shadow-elevated)]"
                          : "border-[var(--border-default)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {m.name}
                            </h3>
                            <span className="px-2 py-0.5 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[11px] font-medium capitalize text-[var(--text-secondary)]">
                              {m.kind}
                            </span>
                            {m.kind === "vision" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--spruce-soft)] border border-[var(--spruce-border)] text-[var(--spruce-text)] text-[11px] font-medium">
                                <Eye size={11} /> Vision
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                            {m.filename}
                          </div>
                        </div>
                        <FitBadge fit={m.fit} />
                      </div>

                      {/* Flush 4-column Metadata Strip (no nested card shadows) */}
                      <div className="grid grid-cols-4 gap-3 py-3 border-y border-[var(--border-subtle)] text-xs">
                        <div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Quality
                          </div>
                          <div className="font-mono tabular-nums text-[var(--text-primary)] mt-0.5">
                            {m.quant}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            File size
                          </div>
                          <div className="font-mono tabular-nums text-[var(--text-primary)] mt-0.5">
                            {formatBytes(m.size_bytes + m.mmproj_size_bytes)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Architecture
                          </div>
                          <div className="font-mono text-[var(--text-primary)] mt-0.5">
                            {m.gguf?.architecture ?? m.kind}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Est. speed
                          </div>
                          <div className="font-mono tabular-nums text-[var(--spruce-text)] mt-0.5">
                            {m.fit.estimated_tps > 0
                              ? `~${m.fit.estimated_tps} w/s`
                              : "--"}
                          </div>
                        </div>
                      </div>

                      <div className="text-xs text-[var(--text-secondary)]">
                        {m.fit.reason}
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <button
                          onClick={() => deleteModel(m)}
                          className="text-xs text-[var(--text-muted)] hover:text-[var(--danger-text)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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
                          className={`h-8 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors ${
                            isRunning
                              ? "bg-[var(--spruce-soft)] border border-[var(--spruce-border)] text-[var(--spruce-text)]"
                              : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)]"
                          }`}
                        >
                          <Play size={13} weight="fill" />
                          {isRunning
                            ? "Running now"
                            : m.kind === "image"
                            ? "Open image creator"
                            : "Start & chat"}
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
              <div className="p-4 rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-default)] flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--spruce-text)]">
                    <Sparkle size={14} weight="fill" />
                    Recommended for your computer
                    {eff?.is_overridden && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--ochre-soft)] border border-[var(--ochre-border)] text-[var(--ochre-text)] text-[11px] font-medium">
                        Custom Specs Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Models are ranked for{" "}
                    <span className="font-mono tabular-nums text-[var(--text-primary)]">
                      {eff?.active_backend === "cuda"
                        ? `${formatMb(eff.vram_total_mb)} GPU (${eff.gpu_name ?? "NVIDIA"})`
                        : `CPU Mode (${eff?.cpu_threads ?? 4} cores)`}{" "}
                      · {formatMb(eff?.ram_available_mb ?? 0)} Free RAM
                    </span>
                    . Adjust device caps anytime in the Device tab.
                  </p>
                </div>
                <button
                  onClick={() => setTab("hardware")}
                  className="px-3.5 py-2 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  Adjust device specs
                </button>
              </div>

              {/* Live Hugging Face Search Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[240px]">
                  <MagnifyingGlass
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    placeholder="Search any AI model online (e.g. qwen, llama, gemma, deepseek, stable diffusion)..."
                    className="w-full h-10 bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-xl pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                  />
                </div>

                <select
                  aria-label="Model type filter"
                  value={searchKind}
                  onChange={(e) => setSearchKind(e.target.value as "llm" | "image")}
                  className="h-10 bg-[var(--bg-panel)] border border-[var(--border-default)] rounded-xl px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                >
                  <option value="llm">Chat & Vision Models</option>
                  <option value="image">Image Models</option>
                </select>

                <button
                  onClick={handleSearch}
                  disabled={searching}
                  className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {searching ? (
                    <CircleNotch size={14} className="animate-spin" />
                  ) : (
                    <MagnifyingGlass size={14} weight="bold" />
                  )}
                  Search online
                </button>

                {searchResults && (
                  <button
                    onClick={() => setSearchResults(null)}
                    className="h-10 px-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    Clear search
                  </button>
                )}
              </div>

              {searchError && (
                <div className="p-3.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)] text-xs text-[var(--danger-text)] font-mono">
                  {searchError}
                </div>
              )}

              {/* Search Results OR Hardware-Ranked Curated Catalog */}
              {searchResults ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {searchResults.map((r) => (
                    <div
                      key={r.repo_id}
                      className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-4 flex flex-col justify-between gap-3.5"
                    >
                      <div className="space-y-1.5">
                        <div className="text-xs font-mono font-semibold text-[var(--text-primary)] break-all">
                          {r.repo_id}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                          <span>{formatCount(r.downloads)} DLs</span>
                          <span>{formatCount(r.likes)} likes</span>
                          {r.pipeline_tag && (
                            <span className="text-[var(--spruce-text)]">
                              {r.pipeline_tag}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => openInspector(r.repo_id, searchKind === "image")}
                        className="w-full h-8 rounded-lg bg-[var(--bg-control)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        View download sizes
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
                        className={`px-3 py-1.5 rounded-lg text-xs capitalize cursor-pointer border transition-colors ${
                          catFilter === c
                            ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)] font-semibold"
                            : "bg-[var(--bg-panel)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
                        className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                                  {m.name}
                                </h3>
                                <span className="px-2 py-0.5 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]">
                                  {m.params_label}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[11px] capitalize text-[var(--spruce-text)]">
                                  {m.category}
                                </span>
                              </div>
                              <div className="text-xs font-mono text-[var(--text-muted)] mt-0.5 truncate">
                                {m.repo_id}
                              </div>
                            </div>
                            <FitBadge fit={m.fit} />
                          </div>

                          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                            {m.description}
                          </p>
                        </div>

                        <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[var(--spruce-text)]">
                              {m.match_badge}
                            </span>
                            <span className="font-mono tabular-nums text-[var(--text-secondary)]">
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
                              className="h-8 px-3.5 rounded-lg bg-[var(--bg-control)] hover:bg-[var(--bg-control-hover)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] cursor-pointer transition-colors"
                            >
                              All versions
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
                              className="flex-1 h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <DownloadSimple size={14} weight="bold" />
                              Download best match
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
      </div>

      {/* Repo Quant Inspector Modal */}
      {inspectRepo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="repo-inspector-title"
            className="w-full max-w-2xl max-h-[82vh] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-elevated)] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="repo-inspector-title"
                  className="text-sm font-semibold font-mono text-[var(--text-primary)] truncate"
                >
                  {inspectRepo.repoId}
                </h3>
                <p className="text-xs text-[var(--spruce-text)]">
                  Compatible versions ranked for your device
                </p>
              </div>
              <button
                onClick={() => setInspectRepo(null)}
                aria-label="Close version inspector"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded-md"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {loadingFiles ? (
                <div className="py-12 space-y-3">
                  <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
                    <CircleNotch
                      size={16}
                      className="animate-spin text-[var(--accent)]"
                    />
                    Fetching Hugging Face files and checking compatibility...
                  </div>
                  <div className="h-1.5 w-64 mx-auto rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                    <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
                  </div>
                </div>
              ) : filesError ? (
                <div className="p-3.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)] text-xs text-[var(--danger-text)] font-mono">
                  {filesError}
                </div>
              ) : repoFiles.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  No compatible GGUF / Safetensors weights found in main branch.
                </div>
              ) : (
                repoFiles.map((f) => (
                  <div
                    key={f.path}
                    className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="text-xs font-mono text-[var(--text-primary)] truncate">
                        {f.filename}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="font-mono text-[var(--text-secondary)]">
                          {f.quant}
                        </span>
                        <span className="text-[var(--text-muted)]">·</span>
                        <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                          {formatBytes(f.size_bytes + f.paired_mmproj_size)}
                        </span>
                        {f.paired_mmproj && (
                          <span className="text-[var(--spruce-text)] font-medium">
                            + auto mmproj
                          </span>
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
                      className="shrink-0 h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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
