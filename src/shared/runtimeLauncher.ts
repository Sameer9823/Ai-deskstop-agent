export interface LauncherDeps {
  spawn: (args: string[]) => { postMessage: (m: unknown) => void; kill: () => void };
  getRuntimeArgs: () => Promise<{ provider: string; model: string }>;
  getApiKey: (provider: string) => Promise<string | undefined>;
  sessionsDir: string;
}

export class RuntimeLauncher {
  deps: LauncherDeps;
  process: ReturnType<LauncherDeps["spawn"]> | null = null;
  constructor(deps: LauncherDeps) {
    this.deps = deps;
  }
  async launch() {
    const { provider, model } = await this.deps.getRuntimeArgs();
    const args = [this.deps.sessionsDir, provider, model, ""];
    const p = this.deps.spawn(args);
    this.process = p;
    const key = await this.deps.getApiKey(provider);
    if (key) p.postMessage({ type: "set-api-key", apiKey: key });
    return p;
  }
}
