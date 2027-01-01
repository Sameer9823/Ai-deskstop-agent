import { z } from "zod";

export const ProviderSchema = z.enum(["openai", "anthropic", "google", "groq", "ollama"]);

export const SettingsSchema = z.object({
  provider: ProviderSchema.default("openai"),
  model: z.string().default(""),
  allowedFolders: z.array(z.string()).default([]),
  wakeWordEnabled: z.boolean().default(false),
  // API keys are stored encrypted in main process, not in this config
});

export type Provider = z.infer<typeof ProviderSchema>;
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  provider: "openai",
  model: "",
  allowedFolders: [],
  wakeWordEnabled: false,
};

export const PROVIDER_MODELS: Record<Provider, string[]> = {
  openai: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-3.5-turbo"],
  anthropic: ["claude-3-5-sonnet-20241022", "claude-3-5-haiku-20241022", "claude-3-opus-20240229", "claude-3-sonnet-20240229"],
  google: ["gemini-1.5-pro", "gemini-1.5-flash", "gemini-1.0-pro"],
  groq: ["llama-3.1-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768", "gemma2-9b-it"],
  ollama: ["llama3.1", "llama3.2", "mistral", "codellama", "phi3"],
};