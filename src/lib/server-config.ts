import "server-only";
import { modelsFromEnv, type ServerStatus } from "./fireworks/models";

export function fireworksConfig() {
  const apiKey = process.env.FIREWORKS_API_KEY?.trim() || "";
  const models = modelsFromEnv(process.env.FIREWORKS_MODELS);
  const timeout = Number.parseInt(process.env.FIREWORKS_TIMEOUT_MS ?? "", 10);
  return {
    apiKey,
    baseUrl: (process.env.FIREWORKS_BASE_URL?.trim() || "https://api.fireworks.ai/inference/v1").replace(/\/+$/, ""),
    models,
    defaultModel: process.env.FIREWORKS_DEFAULT_MODEL?.trim() || models[0].id,
    timeoutMs: Number.isFinite(timeout) && timeout >= 2000 ? Math.min(timeout, 120_000) : 20_000,
  };
}

export function serverStatus(): ServerStatus {
  const c = fireworksConfig();
  return { live: Boolean(c.apiKey), models: c.models, defaultModel: c.defaultModel, timeoutMs: c.timeoutMs };
}
