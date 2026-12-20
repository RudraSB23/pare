export type AppTab = "chat" | "image" | "models" | "hardware" | "logs" | "settings";

export type ThemePreference = "light" | "dark" | "system";

export interface LightboxImageItem {
  src: string;
  alt?: string;
  caption?: string;
  meta?: string;
  filename?: string;
}

export type FitTier = "full_gpu" | "hybrid" | "cpu_only" | "wont_fit";

export interface FitAssessment {
  tier: FitTier;
  recommended_ngl: number;
  total_layers: number;
  estimated_vram_mb: number;
  estimated_ram_mb: number;
  estimated_tps: number;
  reason: string;
}

export interface GgufMetadata {
  version: number;
  tensor_count: number;
  kv_count: number;
  architecture: string;
  name: string | null;
  size_label: string | null;
  quant: string;
  block_count: number | null;
  context_length: number | null;
  embedding_length: number | null;
  head_count_kv: number | null;
  is_mmproj: boolean;
}

export type ModelKind = "text" | "vision" | "image";

export interface LocalModel {
  id: string;
  name: string;
  filename: string;
  path: string;
  kind: ModelKind;
  size_bytes: number;
  mmproj_path: string | null;
  mmproj_filename: string | null;
  mmproj_size_bytes: number;
  gguf: GgufMetadata | null;
  quant: string;
  fit: FitAssessment;
}

export interface GpuInfo {
  name: string;
  vendor: string;
  vram_total_mb: number;
  vram_used_mb: number;
  vram_free_mb: number;
  utilization_pct: number;
  temperature_c: number | null;
  driver_version: string;
}

export interface DetectedHardware {
  cpu_brand: string;
  cpu_physical_cores: number;
  cpu_logical_cores: number;
  ram_total_mb: number;
  ram_available_mb: number;
  ram_used_mb: number;
  gpus: GpuInfo[];
  cuda_runtime_available: boolean;
  vulkan_runtime_available: boolean;
  cpu_runtime_available: boolean;
  sd_runtime_available: boolean;
  sd_cuda_runtime_available: boolean;
  sd_vulkan_runtime_available: boolean;
  drive_read_mbps: number | null;
}

export interface HardwareConfig {
  override_enabled: boolean;
  custom_vram_mb: number | null;
  custom_ram_mb: number | null;
  backend: "auto" | "cuda" | "vulkan" | "cpu";
  sd_backend: "auto" | "cuda" | "vulkan";
  gpu_layers_mode: "auto" | "manual";
  gpu_layers_manual: number;
  cpu_threads: number;
  ctx_size: number;
  flash_attn: "auto" | "on" | "off";
  kv_cache_type: "f16" | "q8_0" | "q4_0";
  no_mmap: boolean;
  sd_offload_to_cpu: boolean;
  sd_flash_attn: boolean;
  clear_cache_on_exit: boolean;
}

export interface EffectiveHardware {
  vram_total_mb: number;
  vram_free_mb: number;
  ram_total_mb: number;
  ram_available_mb: number;
  cpu_threads: number;
  active_backend: "cuda" | "vulkan" | "cpu";
  is_overridden: boolean;
  gpu_name: string | null;
}

export interface HardwareSnapshot {
  detected: DetectedHardware;
  config: HardwareConfig;
  effective: EffectiveHardware;
}

export interface IsolationStatus {
  portable_root: string;
  drive_label: string;
  is_removable_hint: boolean;
  redirected_env_vars: Record<string, string>;
  ephemeral_cache_bytes: number;
  webview_cache_bytes: number;
  db_bytes: number;
  zero_trace_verified: boolean;
}

export interface CatalogModel {
  id: string;
  repo_id: string;
  name: string;
  author: string;
  description: string;
  params_label: string;
  category: "text" | "vision" | "code" | "reasoning" | "image";
  recommended_filename: string;
  recommended_quant: string;
  approx_size_bytes: number;
  approx_layers: number;
  mmproj_filename: string | null;
  mmproj_size_bytes: number;
  fit: FitAssessment;
  match_score: number;
  match_badge: string;
}

export interface HfSearchResult {
  repo_id: string;
  downloads: number;
  likes: number;
  pipeline_tag: string | null;
  tags: string[];
  last_modified: string | null;
  gated: boolean;
  library_name: string | null;
  runtime_supported: boolean;
  compatibility_note: string | null;
}

export interface HfRepoFile {
  path: string;
  filename: string;
  size_bytes: number;
  quant: string;
  is_mmproj: boolean;
  is_lora: boolean;
  paired_mmproj: string | null;
  paired_mmproj_size: number;
  runtime_supported: boolean;
  compatibility_note: string | null;
  fit: FitAssessment;
}

export interface LocalLora {
  id: string;
  name: string;
  filename: string;
  path: string;
  size_bytes: number;
  architecture: string | null;
}

export interface ActiveLoraConfig {
  path: string;
  scale: number;
}

export type DownloadEvent =
  | { event: "Started"; data: { download_id: string; filename: string; total_bytes: number } }
  | {
      event: "Progress";
      data: {
        download_id: string;
        filename: string;
        downloaded_bytes: number;
        total_bytes: number;
        speed_bps: number;
        eta_secs: number | null;
      };
    }
  | { event: "Finished"; data: { download_id: string; filename: string; saved_path: string } }
  | { event: "Cancelled"; data: { download_id: string; filename: string } }
  | { event: "Error"; data: { download_id: string; message: string } };

export interface ActiveDownload {
  download_id: string;
  repo_id: string;
  filename: string;
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  eta_secs: number | null;
  status: "downloading" | "finished" | "cancelled" | "error";
  error?: string;
}

export type EngineKind = "none" | "llama" | "stable_diffusion";
export type EnginePhase = "idle" | "loading" | "ready";

export interface RuntimeStatus {
  running: boolean;
  ready: boolean;
  phase: EnginePhase;
  engine: EngineKind;
  backend_used: string;
  port: number | null;
  model_name: string | null;
  model_path: string | null;
  is_vision: boolean;
  ngl_used: number | null;
  ctx_size: number | null;
  api_base_url: string | null;
  active_loras?: string[];
}

export interface Conversation {
  id: string;
  title: string;
  model_id: string | null;
  system_prompt: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  reasoning: string | null;
  images: string[];
  tokens_per_sec: number | null;
  completion_tokens: number | null;
  sources?: WebSearchResult[];
  created_at: string;
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface AttachedFile {
  name: string;
  size: number;
  content: string;
}

export interface EphemeralTurn {
  role: "user" | "assistant";
  content: string;
  images: string[];
}

export type ReasoningPreset = "none" | "low" | "high" | "max";

export interface ChatGenParams {
  temperature: number;
  top_p: number;
  max_tokens: number;
  system_prompt: string;
  web_search: boolean;
  reasoning_effort: ReasoningPreset;
}

export type ChatStreamEvent =
  | { event: "Token"; data: { text: string } }
  | { event: "Reasoning"; data: { text: string } }
  | { event: "ToolStatus"; data: { label: string; query: string } }
  | { event: "Sources"; data: { sources: WebSearchResult[] } }
  | { event: "Stats"; data: { tokens_per_sec: number; completion_tokens: number } }
  | { event: "Done"; data: { message: ChatMessage } }
  | { event: "Error"; data: { message: string } };

export interface ImageGenRequest {
  prompt: string;
  negative_prompt: string;
  width: number;
  height: number;
  steps: number;
  cfg_scale: number;
  seed: number;
  incognito?: boolean;
  loras?: ActiveLoraConfig[];
}

export interface GeneratedImageRecord {
  id: string;
  prompt: string;
  negative_prompt: string;
  model_name: string;
  width: number;
  height: number;
  steps: number;
  cfg_scale: number;
  seed: number;
  file_path: string;
  data_url: string | null;
  elapsed_ms: number;
  created_at: string;
}

export interface SafeEjectReport {
  engines_stopped: boolean;
  bytes_freed: number;
  zero_trace_verified: boolean;
  portable_root: string;
}

export interface SetupStatus {
  needs_setup: boolean;
  has_llama_cpu: boolean;
  has_llama_vulkan: boolean;
  has_llama_cuda: boolean;
  has_sd_vulkan: boolean;
  has_sd_cuda: boolean;
  llama_cpu_bytes: number;
  llama_vulkan_bytes: number;
  llama_cuda_bytes: number;
  sd_vulkan_bytes: number;
  sd_cuda_bytes: number;
  has_nvidia_gpu: boolean;
  has_any_gpu: boolean;
  gpu_name: string | null;
  gpu_vendor: string | null;
  local_model_count: number;
  portable_root: string;
}

export type ImportProgressEvent =
  | { event: "Started"; data: { total_files: number } }
  | {
      event: "Progress";
      data: {
        filename: string;
        file_index: number;
        total_files: number;
        copied_bytes: number;
        total_bytes: number;
      };
    }
  | { event: "Completed"; data: { imported_files: string[] } }
  | { event: "Cancelled" };

export interface ImageGenProgress {
  step: number;
  totalSteps: number;
  elapsedSecs: number;
  etaSecs: number | null;
  secsPerStep: number | null;
  phase: string;
}

export type ImageGenProgressEvent = {
  event: "Progress";
  data: {
    step: number;
    total_steps: number;
    elapsed_secs: number;
    eta_secs: number | null;
    secs_per_step: number | null;
    phase: string;
  };
};

export interface StarterModelOption {
  repo_id: string;
  remote_path: string;
  category: string;
  mmproj_remote_path: string | null;
  display_name: string;
}

export interface SetupOptions {
  install_llama_cpu: boolean;
  install_llama_vulkan: boolean;
  install_llama_cuda: boolean;
  install_sd_vulkan: boolean;
  install_sd_cuda: boolean;
  starter_model: StarterModelOption | null;
}

export type SetupProgressEvent =
  | {
      event: "Stage";
      data: {
        step_index: number;
        total_steps: number;
        label: string;
        detail: string;
      };
    }
  | {
      event: "DownloadProgress";
      data: {
        label: string;
        downloaded_bytes: number;
        total_bytes: number;
        speed_bps: number;
        eta_secs: number | null;
      };
    }
  | { event: "Extracting"; data: { label: string } }
  | {
      event: "Completed";
      data: {
        installed_cpu: boolean;
        installed_vulkan: boolean;
        installed_cuda: boolean;
        installed_sd_vulkan: boolean;
        installed_sd: boolean;
        installed_model: boolean;
      };
    }
  | { event: "Cancelled" }
  | { event: "Error"; data: { message: string } };

export interface AppSettings {
  auto_check_updates: boolean;
  auto_download_updates: boolean;
  include_prereleases: boolean;
  start_in_incognito: boolean;
  default_web_search: boolean;
  default_reasoning_effort: "none" | "low" | "high" | "max";
  clear_cache_on_exit: boolean;
  auto_benchmark_drive: boolean;
  skipped_version: string | null;
}

export interface UpdateInfo {
  current_version: string;
  latest_version: string;
  tag_name: string;
  release_name: string;
  release_notes: string;
  release_url: string;
  published_at: string | null;
  prerelease: boolean;
  update_available: boolean;
  asset_name: string;
  asset_download_url: string;
  asset_size: number;
  checksum_url: string | null;
  staged_path: string | null;
}

export type UpdateProgressEvent =
  | {
      event: "Downloading";
      data: {
        downloaded_bytes: number;
        total_bytes: number;
        speed_bps: number;
        eta_secs: number | null;
      };
    }
  | { event: "Verifying" }
  | {
      event: "ReadyToInstall";
      data: {
        version: string;
        staged_path: string;
        sha256_verified: boolean;
      };
    }
  | { event: "Cancelled" }
  | { event: "Error"; data: { message: string } };

export interface UpdateDownloadState {
  status: "idle" | "downloading" | "verifying" | "ready" | "error";
  downloadedBytes: number;
  totalBytes: number;
  speedBps: number;
  etaSecs: number | null;
  sha256Verified: boolean;
  stagedPath: string | null;
  error: string | null;
}
