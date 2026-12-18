export interface ModelOption {
  id: string;
  label: string;
  note: string;
}

/**
 * Default picker entries. Fireworks rotates its serverless catalogue, so the list can be
 * replaced without a code change through FIREWORKS_MODELS (comma separated model ids),
 * and any model id can be typed in Settings.
 */
export const DEFAULT_MODELS: ModelOption[] = [
  {
    id: "accounts/fireworks/routers/deepseek-v4p1-flash-1017-ultrafast",
    label: "DeepSeek Flash · ultrafast",
    note: "Ultra-fast router. Best time to first token.",
  },
  {
    id: "accounts/fireworks/routers/kimi-k3p1-pro-ultrafast",
    label: "Kimi Pro · ultrafast",
    note: "Ultra-fast router. Stronger on long, tangled inputs.",
  },
  {
    id: "accounts/fireworks/models/llama-v3p3-70b-instruct",
    label: "Llama 3.3 70B Instruct",
    note: "General-purpose serverless model.",
  },
];

export function labelForModel(id: string, models: ModelOption[] = DEFAULT_MODELS): string {
  return models.find((m) => m.id === id)?.label ?? id.split("/").pop() ?? id;
}

export function modelsFromEnv(raw: string | undefined): ModelOption[] {
  const ids = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!ids.length) return DEFAULT_MODELS;
  return ids.map((id) => DEFAULT_MODELS.find((m) => m.id === id) ?? { id, label: id.split("/").pop() ?? id, note: "Configured on the server." });
}

export interface ServerStatus {
  /** True when the server has a Fireworks API key. The key itself never leaves the server. */
  live: boolean;
  models: ModelOption[];
  defaultModel: string;
  timeoutMs: number;
}
