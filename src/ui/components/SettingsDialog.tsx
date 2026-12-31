import { useState, useEffect } from "react";
import { X, Save, Loader2, Settings as SettingsIcon } from "lucide-react";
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

  useEffect(() => {
    setSettings(currentSettings);
    setTestResult(null);
  }, [currentSettings, isOpen]);

  const handleProviderChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const provider = e.target.value as Provider;
    setSettings((prev) => ({ ...prev, provider, model: PROVIDER_MODELS[provider][0] || "" }));
  };

  const handleModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSettings((prev) => ({ ...prev, model: e.target.value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = SettingsSchema.safeParse(settings);
    if (result.success) {
      onSave(result.data);
    }
  };

  const handleTestConnection = async () => {
    if (!settings.model) {
      setTestResult({ success: false, message: "Please select a model first" });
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
              <Label className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs">API Keys</Badge>
                <span>Managed securely in system keychain</span>
              </Label>
              <p className="text-xs text-cyan-600">
                API keys are encrypted and stored in Windows Credential Manager. 
                The renderer never sees them. Set keys via the system dialog when prompted.
              </p>
              <Button type="button" variant="outline" size="sm" onClick={handleTestConnection} disabled={isLoading || !settings.model}>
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