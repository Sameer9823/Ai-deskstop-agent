import * as fs from "node:fs";
import * as path from "node:path";

export interface VisionAnalysisResult {
  success: boolean;
  description?: string;
  text?: string;
  error?: string;
}

const VISION_DIR = path.join(process.env.APPDATA || "", "JARVIS", "vision");
const CONSENT_FILE = path.join(VISION_DIR, "consent.json");

interface ConsentRecord {
  granted: boolean;
  grantedAt?: number;
  revokedAt?: number;
}

function ensureVisionDir(): void {
  if (!fs.existsSync(VISION_DIR)) {
    fs.mkdirSync(VISION_DIR, { recursive: true });
  }
}

export function getVisionConsent(): { granted: boolean; grantedAt?: number; revokedAt?: number } {
  ensureVisionDir();
  if (!fs.existsSync(CONSENT_FILE)) return { granted: false };
  try {
    const data = fs.readFileSync(CONSENT_FILE, "utf-8");
    return JSON.parse(data) as ConsentRecord;
  } catch {
    return { granted: false };
  }
}

export function setVisionConsent(granted: boolean): void {
  ensureVisionDir();
  const current = getVisionConsent();
  const record: ConsentRecord = {
    granted,
    grantedAt: granted && !current.granted ? Date.now() : current.grantedAt,
    revokedAt: !granted && current.granted ? Date.now() : current.revokedAt,
  };
  fs.writeFileSync(CONSENT_FILE, JSON.stringify(record, null, 2));
}

export async function analyzeScreenshot(
  imagePath: string,
  prompt: string = "Describe this screenshot in detail, including any text, UI elements, and overall context."
): Promise<VisionAnalysisResult> {
  const consent = getVisionConsent();
  if (!consent.granted) {
    return { success: false, error: "Vision consent not granted. User must enable screenshot analysis in settings." };
  }

  if (!fs.existsSync(imagePath)) {
    return { success: false, error: "Screenshot file not found" };
  }

  // For now, return a placeholder - actual vision analysis would use a model like GPT-4V or local LLaVA
  // This is a stub that will be replaced when vision model integration is added
  try {
    const stats = fs.statSync(imagePath);
    return {
      success: true,
      description: `[Vision analysis placeholder] Screenshot: ${path.basename(imagePath)} (${Math.round(stats.size / 1024)} KB). Prompt: ${prompt}. Actual vision model integration pending.`,
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Analysis failed" };
  }
}

export function saveScreenshotForAnalysis(imageBuffer: Buffer, prefix = "screenshot"): string {
  ensureVisionDir();
  const filename = `${prefix}-${Date.now()}.png`;
  const fullPath = path.join(VISION_DIR, filename);
  fs.writeFileSync(fullPath, imageBuffer);
  return fullPath;
}

export function listSavedScreenshots(): string[] {
  ensureVisionDir();
  return fs
    .readdirSync(VISION_DIR)
    .filter((f) => f.endsWith(".png") || f.endsWith(".jpg") || f.endsWith(".jpeg"))
    .map((f) => path.join(VISION_DIR, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
}

export function deleteScreenshot(imagePath: string): boolean {
  try {
    if (fs.existsSync(imagePath) && imagePath.startsWith(VISION_DIR)) {
      fs.unlinkSync(imagePath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}