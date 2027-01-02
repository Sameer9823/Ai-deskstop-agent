import { useState, useEffect } from "react";
import { X, Save, Loader2, Settings as SettingsIcon, Key, Trash2, Eye, EyeOff } from "lucide-react";
import {
  Button,
  Input,
  Select,
  Label,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Separator,
  Badge,
} from ".";
import { cn } from "@/shared/utils";
import { Settings as SettingsType, Provider, DEFAULT_SETTINGS, PROVIDER_MODELS, SettingsSchema } from "@/shared/settings";

interface SettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  currentSettings: SettingsType;
  onSave: (settings: SettingsType) => void;
  isLoading?: boolean;
}

export function SettingsDialog({ isOpen, onClose, currentSettings, onSave, isLoading }: SettingsDialogProps) {
  const [settings, setSettings] = useState<SettingsType>(currentSettings);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{ hasKey: boolean; loading: boolean }>({ hasKey: false, loading: true });
  const [keyError, setKeyError] = useState<string | null>(null);
  const [automationDisabled, setAutomationDisabled] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [allowedFolders, setAllowedFolders] = useState<string[]>([]);

  useEffect(() => {
    window.jarvis.settings.allowedFolders().then((r) => {
      if (r.success && r.settings) setAllowedFolders(r.settings.allowedFolders || []);
    }).catch(() => {});
    window.jarvis.settings.getWakeWord().then((r) => {
      if (r.success) setWakeWordEnabled(r.enabled);
    }).catch(() => {});
  }, [isOpen]);

  const refreshFolders = async () => {
    const r = await window.jarvis.settings.allowedFolders();
    if (r.success && r.settings) setAllowedFolders(r.settings.allowedFolders || []);
  };

  const addFolder = async () => {
    const r = await window.jarvis.settings.addAllowedFolder();
    if (r.success) await refreshFolders();
  };

  const removeFolder = async (folder: string) => {
    if (!confirm(`Remove "${folder}" from allowed folders?`)) return;
    const r = await window.jarvis.settings.removeAllowedFolder(folder);
    if (r.success) await refreshFolders();
  };

  useEffect(() => {
    window.jarvis.settings.getAutomation().then((r) => {
      if (r.success) setAutomationDisabled(r.disabled);
    }).catch(() => {});
  }, [isOpen]);

  const toggleAutomation = async () => {
    const next = !automationDisabled;
    setAutomationDisabled(next);
    try {
      await window.jarvis.settings.setAutomation(next);
    } catch {
      setAutomationDisabled(!next);
    }
  };

  const toggleWakeWord = async () => {
    const next = !wakeWordEnabled;
    setWakeWordEnabled(next);
    try {
      const result = await window.jarvis.settings.setWakeWord(next);
      if (!result.success) {
        setWakeWordEnabled(!next);
        setKeyError(result.error || "Failed to update wake word setting");
      }
    } catch {
      setWakeWordEnabled(!next);
      setKeyError("Failed to update wake word setting");
    }
  };

  useEffect(() => {
    setSettings(currentSettings);
    setTestResult(null);
    setApiKey("");
    setKeyError(null);
    checkKeyStatus(currentSettings.provider);
  }, [currentSettings, isOpen]);

  const checkKeyStatus = async (provider: Provider) => {
    setKeyStatus({ hasKey: false, loading: true });
    try {
      const result = await window.jarvis.settings.getApiKey(provider);
      if (result.success) {
        setKeyStatus({ hasKey: !!result.hasKey, loading: false });
      } else {
        setKeyStatus({ hasKey: false, loading: false });
        setKeyError(result.error || "Failed to check key status");
      }
    } catch {
      setKeyStatus({ hasKey: false, loading: false });
      setKeyError("Failed to check key status");
    }
  };

  const handleProviderChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const provider = e.target.value as Provider;
    setSettings((prev) => ({ ...prev, provider, model: PROVIDER_MODELS[provider][0] || "" }));
    setApiKey("");
    setKeyError(null);
    checkKeyStatus(provider);
  };

  const handleModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSettings((prev) => ({ ...prev, model: e.target.value }));
  };

  const handleSetApiKey = async () => {
    if (!apiKey.trim()) {
      setKeyError("Please enter an API key");
      return;
    }
    setKeyError(null);
    try {
      const result = await window.jarvis.settings.setApiKey(settings.provider, apiKey.trim());
      if (result.success) {
        setApiKey("");
        setKeyStatus({ hasKey: true, loading: false });
        setKeyError(null);
        setTestResult({ success: true, message: "API key saved successfully" });
      } else {
        setKeyError(result.error || "Failed to save key");
      }
    } catch {
      setKeyError("Failed to save key");
    }
  };

  const handleDeleteApiKey = async () => {
    if (!confirm("Delete the API key for this provider?")) return;
    try {
      const result = await window.jarvis.settings.deleteApiKey(settings.provider);
      if (result.success) {
        setKeyStatus({ hasKey: false, loading: false });
        setTestResult({ success: true, message: "API key deleted" });
      } else {
        setKeyError(result.error || "Failed to delete key");
      }
    } catch {
      setKeyError("Failed to delete key");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = SettingsSchema.safeParse(settings);
    if (result.success) {
      onSave(result.data);
      try {
        await window.jarvis.settings.update({ provider: result.data.provider, model: result.data.model, allowedFolders: result.data.allowedFolders, wakeWordEnabled: result.data.wakeWordEnabled });
      } catch (err) {
        setKeyError(err instanceof Error ? err.message : "Failed to update settings");
      }
    }
  };

  const handleTestConnection = async () => {
    if (!settings.model) {
      setTestResult({ success: false, message: "Please select a model first" });
      return;
    }
    if (!keyStatus.hasKey) {
      setTestResult({ success: false, message: "Please set an API key first" });
      return;
    }
    setTestResult({ success: true, message: "Connection test would run with saved API key" });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <Card className="w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <CardHeader className="flex items-center justify-between p-4 border-b border-cyan-900">
          <CardTitle className="flex items-center gap-2">
            <SettingsIcon className="h-5 w-5" />
            Settings
          </CardTitle>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close settings">
            <X className="h-5 w-5" />
          </Button>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4 p-4">
            <div className="space-y-2">
              <Label htmlFor="provider">Provider</Label>
              <Select
                id="provider"
                value={settings.provider}
                onChange={handleProviderChange}
                className="w-full"
              >
                <option value="" disabled>Select provider</option>
                {(["openai", "anthropic", "google", "groq", "ollama"] as Provider[]).map((p) => (
                  <option key={p} value={p}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="model">Model</Label>
              <Select
                id="model"
                value={settings.model}
                onChange={handleModelChange}
                disabled={!settings.provider}
                className="w-full"
              >
                <option value="" disabled>Select model</option>
                {(settings.provider && PROVIDER_MODELS[settings.provider] || []).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
              {!settings.provider && <p className="text-xs text-cyan-600">Select a provider first</p>}
            </div>

            <Separator />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="mb-0">
                  <Key className="h-4 w-4" />
                  <span>API Key for {settings.provider.charAt(0).toUpperCase() + settings.provider.slice(1)}</span>
                </Label>
                {keyStatus.hasKey && (
                  <Badge variant={keyStatus.loading ? "default" : "success"} className="text-xs">
                    {keyStatus.loading ? "Checking…" : "Configured"}
                  </Badge>
                )}
              </div>
              {keyError && <p className="text-xs text-red-400">{keyError}</p>}
              <div className="flex gap-2">
                <Input
                  type={showApiKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={keyStatus.hasKey ? "Enter new key to replace" : "Enter API key"}
                  disabled={isLoading}
                  className="flex-1"
                  autoComplete="off"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowApiKey(!showApiKey)}
                  aria-label={showApiKey ? "Hide key" : "Show key"}
                >
                  {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleSetApiKey} disabled={isLoading || !apiKey.trim() || keyStatus.loading}>
                  {keyStatus.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Key className="h-4 w-4 mr-1" />}
                  {keyStatus.hasKey ? "Update Key" : "Save Key"}
                </Button>
                {keyStatus.hasKey && (
                  <Button type="button" variant="destructive" size="sm" onClick={handleDeleteApiKey} disabled={isLoading || keyStatus.loading}>
                    <Trash2 className="h-4 w-4 mr-1" />
                    Delete
                  </Button>
                )}
              </div>
              <p className="text-xs text-cyan-600">
                Keys are encrypted and stored in Windows Credential Manager. The renderer never sees them.
              </p>
            </div>

            <Separator />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="mb-0">Disable automation</Label>
                <input
                  type="checkbox"
                  checked={automationDisabled}
                  onChange={toggleAutomation}
                  aria-label="Disable automation"
                  className="h-4 w-4"
                />
              </div>
              <p className="text-xs text-cyan-600">
                When enabled, tool execution is blocked and pending approvals are denied. This persists across restarts.
              </p>
            </div>

            <Separator />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="mb-0">Wake word ("Hey JARVIS")</Label>
                <input
                  type="checkbox"
                  checked={wakeWordEnabled}
                  onChange={toggleWakeWord}
                  aria-label="Enable wake word"
                  className="h-4 w-4"
                />
              </div>
              <p className="text-xs text-cyan-600">
                When enabled, JARVIS listens continuously for "Hey JARVIS" using the Web Speech API.
                This sends audio to Google for recognition. For a fully local wake word, a licensed engine like Porcupine would be required.
              </p>
            </div>

            <Separator />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="mb-0">Allowed folders</Label>
                <Button type="button" variant="outline" size="sm" onClick={addFolder}>
                  Add folder…
                </Button>
              </div>
              {allowedFolders.length === 0 ? (
                <p className="text-xs text-cyan-600">No folders allowed yet. File tools cannot read anything until a folder is added.</p>
              ) : (
                <ul className="space-y-1">
                  {allowedFolders.map((f) => (
                    <li key={f} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate" title={f}>{f}</span>
                      <Button type="button" variant="ghost" size="icon" onClick={() => removeFolder(f)} aria-label={`Remove ${f}`}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-cyan-600">
                JARVIS can only read files inside these folders. The system folder picker is used.
              </p>
            </div>

            <Separator />

            <div className="space-y-2">
              <Button type="button" variant="outline" size="sm" onClick={handleTestConnection} disabled={isLoading || !settings.model || !keyStatus.hasKey}>
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Test Connection
              </Button>
              {testResult && (
                <p className={cn("text-xs", testResult.success ? "text-green-400" : "text-red-400")}>
                  {testResult.message}
                </p>
              )}
            </div>
          </CardContent>
          <CardContent className="flex items-center justify-end gap-2 p-4 border-t border-cyan-900">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}
              Save Settings
            </Button>
          </CardContent>
        </form>
      </Card>
    </div>
  );
}
