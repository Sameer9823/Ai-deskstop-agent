export function buildRuntimeArgs(provider: string, model: string, sessionsDir: string): string[] {
  return [sessionsDir, provider, model, ""];
}

export function hasApiKeyInArgs(args: string[]): boolean {
  // API key must never be in process args (4th slot must be empty)
  return args.length >= 4 && args[3] !== "";
}
