import {
  ArrowCounterClockwise,
  CircleNotch,
  DownloadSimple,
  FolderOpen,
  MagnifyingGlass,
  Play,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { useState } from "react";
import { FitBadge } from "../components/FitBadge";
import { Select } from "../components/Select";
import {
  formatBytes,
  formatCount,
  formatEta,
  formatMb,
  formatSpeed,
} from "../lib/format";
import { api } from "../lib/tauri";
import { usePareStore } from "../store/usePareStore";
import type {
  HfRepoFile,
  HfSearchResult,
  LocalLora,
  LocalModel,
} from "../types/pare";

type DeleteTarget =
  | { kind: "model"; model: LocalModel }
  | { kind: "lora"; lora: LocalLora };

export function ModelsView() {
  const localModels = usePareStore((s) => s.localModels);
  const localLoras = usePareStore((s) => s.localLoras);
  const selectedLoras = usePareStore((s) => s.selectedLoras);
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
  const deleteLora = usePareStore((s) => s.deleteLora);
  const toggleLora = usePareStore((s) => s.toggleLora);
  const setLoraScale = usePareStore((s) => s.setLoraScale);
  const startDownload = usePareStore((s) => s.startDownload);
  const cancelDownload = usePareStore((s) => s.cancelDownload);
  const dismissDownload = usePareStore((s) => s.dismissDownload);
  const importingFiles = usePareStore((s) => s.importingFiles);
  const importLocalFiles = usePareStore((s) => s.importLocalFiles);
  const refreshModelsAndCatalog = usePareStore((s) => s.refreshModelsAndCatalog);
  const setTab = usePareStore((s) => s.setTab);

  const [catFilter, setCatFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchKind, setSearchKind] = useState<"llm" | "image" | "lora">("llm");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<HfSearchResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [inspectRepo, setInspectRepo] = useState<{
    repoId: string;
    isImage: boolean;
    isLora?: boolean;
  } | null>(null);
  const [repoFiles, setRepoFiles] = useState<HfRepoFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Never keep a finished download banner stuck at the top after download completes.
  const activeDownloads = Object.values(downloads).filter(
    (d) => d.status !== "finished"
  );

  const runSearch = async (query: string, kind: "llm" | "image" | "lora") => {
    setSearching(true);
    setSearchError(null);
    try {
      const res = await api.searchHfModels(query, kind);
      setSearchResults(res);
    } catch (e) {
      setSearchError(String(e));
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = async () => {
    await runSearch(searchQuery, searchKind);
  };

  const openFindLorasOnline = async () => {
    setSubTab("discover");
    setSearchKind("lora");
    setSearchQuery("sdxl");
    await runSearch("sdxl", "lora");
  };

  const openInspector = async (
    repoId: string,
    isImage: boolean,
    isLora = false
  ) => {
    setInspectRepo({ repoId, isImage, isLora });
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

  const strengthLabel = (scale: number) =>
    scale < 0.5 ? "Subtle" : scale <= 1.05 ? "Balanced" : "Strong";

  const handleConfirmDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      if (confirmDelete.kind === "model") {
        await deleteModel(confirmDelete.model);
      } else {
        await deleteLora(confirmDelete.lora);
      }
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const eff = hardware?.effective;

  const filteredRecs = recommendations.filter((m) =>
    catFilter === "all" ? true : m.category === catFilter
  );

  return (
    <div className="h-full flex flex-col min-h-0 bg-[var(--bg-canvas)]">
      {/* Sub-navigation Header */}
      <div className="shrink-0 px-6 py-2.5 border-b border-[var(--border-default)] bg-[var(--bg-panel)] flex items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-soft)]">
          <button
            onClick={() => setSubTab("local")}
            className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors duration-150 ${
              subTab === "local"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-default)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
            }`}
          >
            My USB models ({localModels.length})
          </button>
          <button
            onClick={() => setSubTab("loras")}
            className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors duration-150 ${
              subTab === "loras"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-default)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
            }`}
          >
            Image LoRAs ({localLoras.length})
          </button>
          <button
            onClick={() => setSubTab("discover")}
            className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 ${
              subTab === "discover"
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-default)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
            }`}
          >
            <DownloadSimple
              size={13}
              weight="bold"
              className={subTab === "discover" ? "text-[var(--accent)]" : ""}
            />
            Discover & download
          </button>
        </div>

        <button
          onClick={refreshModelsAndCatalog}
          disabled={rescanningModels}
          className="h-8 px-3 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
        >
          <ArrowCounterClockwise
            size={13}
            className={rescanningModels ? "animate-spin text-[var(--accent)]" : ""}
          />
          {rescanningModels ? "Scanning..." : "Refresh"}
        </button>
      </div>

      {(rescanningModels || searching) && (
        <div className="h-[2px] w-full bg-[var(--bg-subtle)] overflow-hidden shrink-0">
          <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
        </div>
      )}

      {/* Local File Import Strip */}
      {importingFiles && (
        <div className="shrink-0 px-6 py-2.5 bg-[var(--bg-panel)] border-b border-[var(--border-default)]">
          <div className="max-w-5xl mx-auto space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="font-mono text-[var(--text-primary)] truncate">
                Importing {importingFiles.filename} ({importingFiles.fileIndex} /{" "}
                {importingFiles.totalFiles})
              </span>
              <span className="font-mono tabular-nums text-[11px] text-[var(--text-secondary)] shrink-0">
                {formatBytes(importingFiles.copiedBytes)} /{" "}
                {formatBytes(importingFiles.totalBytes)}
              </span>
            </div>
            <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-150"
                style={{
                  width: `${
                    importingFiles.totalBytes > 0
                      ? Math.min(
                          100,
                          (importingFiles.copiedBytes / importingFiles.totalBytes) * 100
                        )
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Active Downloads Strip (in-progress, cancelled, or error only) */}
      {activeDownloads.length > 0 && (
        <div className="shrink-0 px-6 py-3 bg-[var(--bg-panel)] border-b border-[var(--border-default)] space-y-2 max-h-40 overflow-y-auto">
          {activeDownloads.map((dl) => {
            const pct =
              dl.total_bytes > 0
                ? Math.min(100, (dl.downloaded_bytes / dl.total_bytes) * 100)
                : 0;
            return (
              <div key={dl.download_id} className="max-w-5xl mx-auto space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-4">
                  <span className="font-mono text-[var(--text-primary)] truncate max-w-[380px]">
                    {dl.filename}
                  </span>
                  <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                    {dl.status === "downloading" && (
                      <span className="text-[var(--text-secondary)]">
                        {formatBytes(dl.downloaded_bytes)} /{" "}
                        {formatBytes(dl.total_bytes)} · {formatSpeed(dl.speed_bps)} ·
                        ETA {formatEta(dl.eta_secs)}
                      </span>
                    )}
                    {dl.status === "cancelled" && (
                      <span className="font-sans text-[var(--status-warn-text)]">
                        Cancelled (resumable)
                      </span>
                    )}
                    {dl.status === "error" && (
                      <span className="font-sans text-[var(--status-err-text)] truncate max-w-[260px]">
                        {dl.error}
                      </span>
                    )}
                    {dl.status === "downloading" ? (
                      <button
                        onClick={() => cancelDownload(dl.download_id)}
                        className="font-sans text-[var(--status-err-text)] hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        onClick={() => dismissDownload(dl.download_id)}
                        aria-label="Dismiss download status"
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-0.5"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>
                {dl.status === "downloading" && (
                  <div className="h-[3px] rounded-full bg-[var(--bg-strong)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-150"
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
        <div className="max-w-5xl mx-auto h-full">
          {subTab === "local" ? (
            bootstrapping && localModels.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center">
                <div className="max-w-md space-y-2.5">
                  <CircleNotch
                    size={28}
                    className="mx-auto text-[var(--accent)] animate-spin"
                  />
                  <div className="text-sm font-medium text-[var(--text-primary)]">
                    Scanning drive for models...
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Reading GGUF headers, matching{" "}
                    <span className="font-mono text-[var(--text-primary)]">
                      mmproj
                    </span>{" "}
                    vision projectors, and computing hardware fit.
                  </p>
                </div>
              </div>
            ) : localModels.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center">
                <div className="max-w-md space-y-3">
                  <FolderOpen size={32} className="mx-auto text-[var(--text-muted)]" />
                  <div className="text-[22px] font-normal tracking-[-0.015em] text-[var(--text-primary)]">
                    No models on this drive yet
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Browse hardware-matched models from Hugging Face or upload local files directly into .pare/models/.
                  </p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      onClick={() => void importLocalFiles("model")}
                      disabled={Boolean(importingFiles)}
                      className="h-9 px-4 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                    >
                      <UploadSimple size={14} />
                      Upload model
                    </button>
                    <button
                      onClick={() => setSubTab("discover")}
                      className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-medium cursor-pointer transition-colors duration-150"
                    >
                      Browse Hugging Face catalog
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-baseline gap-3">
                    <h1 className="text-[22px] font-normal tracking-[-0.015em] text-[var(--text-primary)]">
                      Local USB models
                    </h1>
                    <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                      {localModels.length} stored in .pare/models/
                    </span>
                  </div>
                  <button
                    onClick={() => void importLocalFiles("model")}
                    disabled={Boolean(importingFiles)}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                  >
                    <UploadSimple size={13} />
                    Upload model
                  </button>
                </div>

                <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl divide-y divide-[var(--border-soft)] overflow-hidden">
                  {localModels.map((m) => {
                    const isRunning = runtime.running && runtime.model_path === m.path;
                    const totalBytes = m.size_bytes + m.mmproj_size_bytes;
                    return (
                      <div
                        key={m.path}
                        className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors duration-150 ${
                          isRunning ? "bg-[var(--status-ok-soft)]" : "hover:bg-[var(--bg-panel)]"
                        }`}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            {isRunning && (
                              <span
                                title="Currently running"
                                className="w-2 h-2 rounded-full bg-[var(--status-ok)] shrink-0"
                              />
                            )}
                            <h3 className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                              {m.name}
                            </h3>
                            {m.kind !== "text" && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-medium capitalize">
                                {m.kind}
                              </span>
                            )}
                            <FitBadge fit={m.fit} compact />
                          </div>

                          <div className="flex items-center gap-2 flex-wrap text-xs font-mono tabular-nums text-[var(--text-muted)]">
                            <span>{m.quant}</span>
                            <span>·</span>
                            <span>{formatBytes(totalBytes)}</span>
                            <span>·</span>
                            <span>{m.gguf?.architecture ?? m.kind}</span>
                            {m.fit.estimated_tps > 0 && (
                              <>
                                <span>·</span>
                                <span className="text-[var(--text-secondary)]">
                                  ~{m.fit.estimated_tps} tok/s
                                </span>
                              </>
                            )}
                          </div>

                          <div className="text-xs text-[var(--text-secondary)]">
                            {m.fit.reason}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => setConfirmDelete({ kind: "model", model: m })}
                            title={`Delete ${m.filename}`}
                            className="h-8 px-2.5 rounded-lg hover:bg-[var(--status-err-soft)] text-xs text-[var(--text-muted)] hover:text-[var(--status-err-text)] inline-flex items-center gap-1 cursor-pointer transition-colors duration-150"
                          >
                            <Trash size={13} />
                            Remove
                          </button>

                          {isRunning ? (
                            <span className="h-8 px-3 rounded-lg bg-[var(--bg-card)] border border-[var(--status-ok-border)] text-[var(--status-ok-text)] text-xs font-medium inline-flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-ok)]" />
                              Running
                            </span>
                          ) : (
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
                              className="h-8 px-3 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-strong)] border border-[var(--border-default)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors duration-150"
                            >
                              <Play size={11} weight="fill" className="text-[var(--accent)]" />
                              {m.kind === "image" ? "Open studio" : "Start"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          ) : subTab === "loras" ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <h1 className="text-[22px] font-normal tracking-[-0.015em] text-[var(--text-primary)]">
                    Image style add-ons (LoRA)
                  </h1>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Small plug-in files that customize the art style, subject, or look of your image models without downloading a full checkpoint.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    onClick={() => void importLocalFiles("lora")}
                    disabled={Boolean(importingFiles)}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                  >
                    <UploadSimple size={13} />
                    Upload LoRA
                  </button>
                  <button
                    onClick={() => {
                      void api.openLorasFolder();
                    }}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                  >
                    <FolderOpen size={13} />
                    Open folder
                  </button>
                  {localLoras.length > 0 && (
                    <button
                      onClick={() => setTab("image")}
                      className="h-8 px-3 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                    >
                      Open Image Studio
                    </button>
                  )}
                  <button
                    onClick={openFindLorasOnline}
                    className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                  >
                    <DownloadSimple size={13} weight="bold" />
                    Find image LoRAs
                  </button>
                </div>
              </div>

              {localLoras.length === 0 ? (
                <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--border-default)] overflow-hidden">
                  <div className="p-5 space-y-1.5">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      1. Get a style add-on
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Click <span className="font-medium text-[var(--text-primary)]">Find image LoRAs</span> to browse Hugging Face, or click <span className="font-medium text-[var(--text-primary)]">Open folder</span> to drop a{" "}
                      <span className="font-mono">.safetensors</span> file into{" "}
                      <span className="font-mono">.pare/models/loras/</span>.
                    </p>
                  </div>
                  <div className="p-5 space-y-1.5">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      2. Match your image model
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Pick a LoRA made for the same base family as your image model (such as SDXL, Flux, or SD 1.5). PARE tags common families automatically.
                    </p>
                  </div>
                  <div className="p-5 space-y-1.5">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      3. Toggle on & create
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Check the LoRA on here or inside Image Studio, tune its strength (Subtle, Balanced, or Strong), and click Create image. No restart needed.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl divide-y divide-[var(--border-soft)] overflow-hidden">
                  {localLoras.map((lora) => {
                    const selected = selectedLoras.find((s) => s.path === lora.path);

                    return (
                      <div
                        key={lora.path}
                        className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[var(--bg-panel)] transition-colors duration-150"
                      >
                        <label className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selected)}
                            onChange={() => toggleLora(lora)}
                            className="mt-0.5 w-4 h-4 accent-[var(--accent)] shrink-0"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                                {lora.name}
                              </span>
                              {selected && (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--status-ok-soft)] text-[var(--status-ok-text)] text-[11px] font-medium">
                                  Active in Image Studio
                                </span>
                              )}
                              {lora.architecture && (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-medium">
                                  {lora.architecture}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                              <span>{lora.filename}</span>
                              <span>·</span>
                              <span>{formatBytes(lora.size_bytes)}</span>
                            </div>
                          </div>
                        </label>

                        <div className="flex items-center gap-4 shrink-0">
                          {selected && (
                            <div className="w-44 space-y-1">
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
                                  setLoraScale(
                                    lora.path,
                                    parseFloat(e.target.value)
                                  )
                                }
                                className="pare-range"
                              />
                            </div>
                          )}

                          <button
                            onClick={() => setConfirmDelete({ kind: "lora", lora })}
                            title={`Delete ${lora.filename}`}
                            className="h-8 px-2.5 rounded-lg hover:bg-[var(--status-err-soft)] text-xs text-[var(--text-muted)] hover:text-[var(--status-err-text)] inline-flex items-center gap-1 cursor-pointer transition-colors duration-150"
                          >
                            <Trash size={13} />
                            Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="text-xs text-[var(--text-muted)]">
                Stored in <span className="font-mono">.pare/models/loras/</span> and applied automatically in Image Studio without restarting.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Calm Hardware Ranking Strip */}
              <div className="px-4 py-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                    <span>Ranked for this computer</span>
                    {eff?.is_overridden && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--status-warn-soft)] text-[var(--status-warn-text)] text-[11px] font-medium">
                        Custom specs
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Showing fit estimates for{" "}
                    <span className="font-mono tabular-nums text-[var(--text-primary)]">
                      {eff?.active_backend !== "cpu" && eff
                        ? `${formatMb(eff.vram_total_mb)} GPU (${eff.gpu_name ?? "GPU"} · ${
                            eff.active_backend === "cuda" ? "CUDA" : "Vulkan"
                          })`
                        : `CPU (${eff?.cpu_threads ?? 4} cores)`}{" "}
                      · {formatMb(eff?.ram_available_mb ?? 0)} Free RAM
                    </span>
                    .
                  </p>
                </div>
                <button
                  onClick={() => setTab("hardware")}
                  className="h-8 px-3 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
                >
                  Adjust device specs
                </button>
              </div>

              {/* Live Hugging Face Search Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[240px]">
                  <MagnifyingGlass
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    placeholder={
                      searchKind === "lora"
                        ? "Search image LoRAs (e.g. sdxl anime, flux pixel art, watercolor)..."
                        : searchKind === "image"
                        ? "Search image checkpoints (e.g. sdxl, flux, dreamshaper)..."
                        : "Search Hugging Face (e.g. qwen, llama, gemma, deepseek)..."
                    }
                    className="w-full h-9 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </div>

                <Select
                  ariaLabel="Model type filter"
                  value={searchKind}
                  onChange={(val) => setSearchKind(val as "llm" | "image" | "lora")}
                  options={[
                    { value: "llm", label: "Chat & Vision models" },
                    { value: "lora", label: "Image LoRAs (SD / Flux)" },
                    { value: "image", label: "Image models" },
                  ]}
                  className="w-48"
                />

                <button
                  onClick={handleSearch}
                  disabled={searching}
                  className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-ink)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                >
                  {searching ? (
                    <CircleNotch size={13} className="animate-spin" />
                  ) : (
                    <MagnifyingGlass size={13} weight="bold" />
                  )}
                  Search
                </button>

                {searchResults && (
                  <button
                    onClick={() => setSearchResults(null)}
                    className="h-9 px-3 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
                  >
                    Clear
                  </button>
                )}
              </div>

              {searchError && (
                <div className="p-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-xs text-[var(--status-err-text)] font-mono">
                  {searchError}
                </div>
              )}

              {/* Search Results OR Hardware-Ranked Curated Catalog */}
              {searchResults ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {searchResults.map((r) => (
                    <div
                      key={r.repo_id}
                      className={`bg-[var(--bg-card)] border rounded-xl p-4 flex flex-col justify-between gap-3.5 ${
                        r.runtime_supported
                          ? "border-[var(--border-default)]"
                          : "border-[var(--status-err-border)] bg-[var(--bg-panel)]"
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-mono font-medium text-[var(--text-primary)] break-all">
                            {r.repo_id}
                          </div>
                          {!r.runtime_supported && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-[var(--status-err-soft)] text-[var(--status-err-text)] text-[11px] font-medium">
                              Unsupported
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                          <span>{formatCount(r.downloads)} DLs</span>
                          <span>{formatCount(r.likes)} likes</span>
                          {r.pipeline_tag && (
                            <span className="text-[var(--text-secondary)]">
                              {r.pipeline_tag}
                            </span>
                          )}
                        </div>
                        {r.compatibility_note && (
                          <div
                            className={`text-[11px] leading-snug ${
                              r.runtime_supported
                                ? "text-[var(--status-warn-text)]"
                                : "text-[var(--status-err-text)]"
                            }`}
                          >
                            {r.compatibility_note}
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() =>
                          openInspector(
                            r.repo_id,
                            searchKind === "image" || searchKind === "lora",
                            searchKind === "lora"
                          )
                        }
                        disabled={!r.runtime_supported}
                        className="w-full h-8 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none text-xs font-medium text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
                      >
                        {r.runtime_supported
                          ? "View versions"
                          : searchKind === "image" || searchKind === "lora"
                          ? "Not supported by sd-server"
                          : "Not supported by llama.cpp"}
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
                        className={`px-3 py-1 rounded-md text-xs capitalize cursor-pointer border transition-colors duration-150 ${
                          catFilter === c
                            ? "bg-[var(--bg-card)] border-[var(--border-strong)] text-[var(--text-primary)] font-medium"
                            : "bg-transparent border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    {filteredRecs.map((m) => (
                      <div
                        key={m.id}
                        className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-[14px] font-medium text-[var(--text-primary)]">
                                  {m.name}
                                </h3>
                                <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[11px] font-mono text-[var(--text-secondary)]">
                                  {m.params_label}
                                </span>
                                <span className="text-[11px] capitalize text-[var(--text-muted)]">
                                  {m.category}
                                </span>
                              </div>
                              <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
                                {m.repo_id}
                              </div>
                            </div>
                            <FitBadge fit={m.fit} compact />
                          </div>

                          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                            {m.description}
                          </p>
                        </div>

                        <div className="space-y-3 pt-3 border-t border-[var(--border-soft)]">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-[var(--status-ok-text)] truncate">
                              {m.match_badge}
                            </span>
                            <span className="font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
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
                              className="h-8 px-3 rounded-lg bg-[var(--bg-panel)] hover:bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] cursor-pointer transition-colors duration-150"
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
                              className="flex-1 h-8 px-3 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-strong)] border border-[var(--border-default)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150"
                            >
                              <DownloadSimple size={13} weight="bold" className="text-[var(--accent)]" />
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "var(--backdrop)" }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="repo-inspector-title"
            className="w-full max-w-2xl max-h-[82vh] bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[var(--border-default)] flex items-center justify-between gap-3 bg-[var(--bg-panel)]">
              <div className="min-w-0">
                <h3
                  id="repo-inspector-title"
                  className="text-sm font-medium font-mono text-[var(--text-primary)] truncate"
                >
                  {inspectRepo.repoId}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Compatible versions ranked for your device
                </p>
              </div>
              <button
                onClick={() => setInspectRepo(null)}
                aria-label="Close version inspector"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded-md"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-soft)]">
              {loadingFiles ? (
                <div className="py-12 px-4 space-y-3">
                  <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
                    <CircleNotch
                      size={15}
                      className="animate-spin text-[var(--accent)]"
                    />
                    Fetching Hugging Face files and checking compatibility...
                  </div>
                  <div className="h-[2px] w-56 mx-auto rounded-full bg-[var(--bg-strong)] overflow-hidden">
                    <div className="h-full bg-[var(--accent)] pare-progress-indeterminate" />
                  </div>
                </div>
              ) : filesError ? (
                <div className="m-4 p-3 rounded-lg bg-[var(--status-err-soft)] border border-[var(--status-err-border)] text-xs text-[var(--status-err-text)] font-mono">
                  {filesError}
                </div>
              ) : repoFiles.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  No compatible GGUF or Safetensors weights found on main branch.
                </div>
              ) : (
                repoFiles.map((f) => (
                  <div
                    key={f.path}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-panel)] transition-colors duration-150"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono text-[var(--text-primary)] truncate">
                          {f.filename}
                        </span>
                        {(f.is_lora || inspectRepo.isLora) && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-medium">
                            LoRA
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <span className="font-mono text-[var(--text-secondary)]">
                          {f.quant}
                        </span>
                        <span className="text-[var(--text-muted)]">·</span>
                        <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                          {formatBytes(f.size_bytes + f.paired_mmproj_size)}
                        </span>
                        {f.paired_mmproj && !inspectRepo.isLora && (
                          <span className="text-[var(--status-ok-text)] font-medium">
                            + mmproj
                          </span>
                        )}
                        {!f.is_lora && !inspectRepo.isLora && (
                          <FitBadge fit={f.fit} compact />
                        )}
                      </div>
                      {f.compatibility_note && (
                        <div
                          className={`text-[11px] ${
                            f.runtime_supported
                              ? "text-[var(--text-secondary)]"
                              : "text-[var(--status-err-text)]"
                          }`}
                        >
                          {f.compatibility_note}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={() => {
                        const isLoraDownload = Boolean(f.is_lora || inspectRepo.isLora);
                        startDownload({
                          repoId: inspectRepo.repoId,
                          remotePath: f.path,
                          category: isLoraDownload
                            ? "lora"
                            : inspectRepo.isImage
                            ? "image"
                            : f.paired_mmproj
                            ? "vision"
                            : "text",
                          mmprojRemotePath: isLoraDownload ? null : f.paired_mmproj,
                        });
                        setInspectRepo(null);
                      }}
                      disabled={!f.runtime_supported}
                      className="shrink-0 h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-subtle)] disabled:text-[var(--text-disabled)] disabled:pointer-events-none text-[var(--accent-ink)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                    >
                      <DownloadSimple size={13} weight="bold" />
                      {f.runtime_supported ? "Download" : "Unsupported"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "var(--backdrop)" }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-title"
            className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[var(--border-default)] bg-[var(--bg-panel)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <WarningCircle size={15} className="text-[var(--status-err)]" weight="fill" />
                <h2
                  id="confirm-delete-title"
                  className="text-sm font-medium text-[var(--text-primary)]"
                >
                  {confirmDelete.kind === "model"
                    ? "Delete model from drive?"
                    : "Delete LoRA adapter?"}
                </h2>
              </div>
              <button
                onClick={() => !deleting && setConfirmDelete(null)}
                aria-label="Cancel deletion"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1 rounded-md"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {confirmDelete.kind === "model" ? (
                <>
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    This permanently deletes{" "}
                    <span className="font-medium text-[var(--text-primary)]">
                      {confirmDelete.model.name}
                    </span>{" "}
                    from{" "}
                    <span className="font-mono text-[var(--text-primary)]">
                      .pare/models/
                    </span>{" "}
                    and frees{" "}
                    <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                      {formatBytes(
                        confirmDelete.model.size_bytes +
                          confirmDelete.model.mmproj_size_bytes
                      )}
                    </span>
                    .
                  </p>
                  <div className="p-3 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-default)] font-mono text-[11px] text-[var(--text-secondary)] space-y-1">
                    <div className="truncate">{confirmDelete.model.filename}</div>
                    {confirmDelete.model.mmproj_filename && (
                      <div className="truncate text-[var(--text-muted)]">
                        + {confirmDelete.model.mmproj_filename}
                      </div>
                    )}
                  </div>
                  {runtime.running && runtime.model_path === confirmDelete.model.path && (
                    <div className="text-[var(--status-warn-text)] font-medium">
                      This model is currently running and will be stopped before deletion.
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    This permanently deletes LoRA adapter{" "}
                    <span className="font-medium text-[var(--text-primary)]">
                      {confirmDelete.lora.name}
                    </span>{" "}
                    and frees{" "}
                    <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                      {formatBytes(confirmDelete.lora.size_bytes)}
                    </span>
                    .
                  </p>
                  <div className="p-3 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-default)] font-mono text-[11px] text-[var(--text-secondary)] truncate">
                    {confirmDelete.lora.filename}
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setConfirmDelete(null)}
                  disabled={deleting}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors duration-150"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmDelete}
                  disabled={deleting}
                  className="h-8 px-3.5 rounded-lg bg-[var(--status-err)] hover:opacity-90 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
                >
                  <Trash size={13} />
                  {deleting ? "Deleting..." : "Delete permanently"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
