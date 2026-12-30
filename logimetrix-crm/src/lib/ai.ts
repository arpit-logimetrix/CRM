import { db } from "./db";

export interface AiConfig {
  provider: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  isConfigured: boolean;
}

export interface AiCallOptions {
  system?: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
}

export interface AiCallResult {
  status: "success" | "unconfigured" | "error";
  content: string;
  provider: string;
  model: string;
  durationMs: number;
  error?: string;
}

export const AI_UNCONFIGURED_NOTE =
  "AI provider is not configured. Add your API key in Setup → AI Settings (or switch the provider to Ollama for a local model).";

const AI_SETTING_KEYS = ["ai_provider", "ai_model", "ai_base_url", "ai_api_key"];

export async function getAiConfig(): Promise<AiConfig> {
  const rows = await db.setting.findMany({
    where: { key: { in: AI_SETTING_KEYS } },
  });

  const map = new Map<string, string>();
  for (const row of rows) {
    map.set(row.key, (row.value ?? "").trim());
  }

  const provider = (map.get("ai_provider") || "openai").toLowerCase();
  const isOllama = provider === "ollama";

  const defaultBaseUrl = isOllama ? "http://localhost:11434" : "https://api.openai.com";
  const defaultModel = isOllama ? "llama3.2" : "gpt-4o-mini";

  const baseUrl = map.get("ai_base_url") || defaultBaseUrl;
  const model = map.get("ai_model") || defaultModel;
  const apiKey = map.get("ai_api_key") || "";

  const isConfigured = isOllama ? Boolean(baseUrl) : Boolean(apiKey);

  return { provider, model, baseUrl, apiKey, isConfigured };
}

function resolveChatCompletionsUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, "");
  if (clean.endsWith("/chat/completions")) return clean;
  if (clean.endsWith("/v1")) return `${clean}/chat/completions`;
  return `${clean}/v1/chat/completions`;
}

function redactSecret(text: string, secret?: string): string {
  if (!text) return "";
  let out = text;
  if (secret && secret.length >= 4) {
    out = out.split(secret).join("[REDACTED]");
  }
  return out.length > 8000 ? `${out.slice(0, 8000)}…` : out;
}

export async function callAi(options: AiCallOptions): Promise<AiCallResult> {
  const config = await getAiConfig();

  if (!config.isConfigured) {
    return {
      status: "unconfigured",
      content: "",
      provider: config.provider,
      model: config.model,
      durationMs: 0,
      error: AI_UNCONFIGURED_NOTE,
    };
  }

  const url = resolveChatCompletionsUrl(config.baseUrl);
  const timeoutMs = options.timeoutMs ?? 25000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();

  try {
    const messages: Array<{ role: "system" | "user"; content: string }> = [];
    if (options.system) {
      messages.push({ role: "system", content: options.system });
    }
    messages.push({ role: "user", content: options.prompt });

    const body: Record<string, unknown> = {
      model: config.model,
      messages,
      temperature: options.temperature ?? 0.3,
    };
    if (options.maxTokens) {
      body.max_tokens = options.maxTokens;
    }
    if (options.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const rawText = await res.text();
    const durationMs = Date.now() - start;

    let parsed: {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    } | null = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errMsg = parsed?.error?.message || `HTTP ${res.status} from ${config.provider}`;
      return {
        status: "error",
        content: "",
        provider: config.provider,
        model: config.model,
        durationMs,
        error: redactSecret(errMsg, config.apiKey),
      };
    }

    const content = parsed?.choices?.[0]?.message?.content?.trim() ?? "";
    if (!content) {
      return {
        status: "error",
        content: "",
        provider: config.provider,
        model: config.model,
        durationMs,
        error: `Empty response returned by ${config.provider} (${config.model}).`,
      };
    }

    return {
      status: "success",
      content,
      provider: config.provider,
      model: config.model,
      durationMs,
    };
  } catch (err) {
    const durationMs = Date.now() - start;
    const rawMsg =
      err instanceof Error
        ? err.name === "AbortError"
          ? `AI request timed out after ${timeoutMs}ms.`
          : err.message
        : "Unknown AI request error.";
    return {
      status: "error",
      content: "",
      provider: config.provider,
      model: config.model,
      durationMs,
      error: redactSecret(rawMsg, config.apiKey),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function logAiPrompt(params: {
  userId?: string | null;
  feature: string;
  provider: string;
  model: string;
  prompt: string;
  response: string;
  status: "success" | "unconfigured" | "error";
  durationMs: number;
  redactKey?: string;
}): Promise<void> {
  try {
    await db.aiPromptLog.create({
      data: {
        userId: params.userId ?? null,
        feature: params.feature,
        provider: params.provider,
        model: params.model,
        prompt: redactSecret(params.prompt, params.redactKey),
        response: redactSecret(params.response, params.redactKey),
        status: params.status,
        durationMs: Math.max(0, Math.round(params.durationMs)),
      },
    });
  } catch {
    // Non-blocking AI audit log
  }
}

export function safeParseJson<T>(input: string): T | null {
  if (!input) return null;
  const trimmed = input.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    const firstBracket = candidate.indexOf("[");
    const lastBracket = candidate.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(candidate.slice(firstBracket, lastBracket + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}
