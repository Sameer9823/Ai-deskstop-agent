import { z } from "zod";
import { defineTool } from "samai-sdk";
import {
  getVisionConsent,
  setVisionConsent,
  analyzeScreenshot,
  saveScreenshotForAnalysis,
  listSavedScreenshots,
  deleteScreenshot,
} from "./visionTools";

export interface VisionToolDeps {
  isAutomationDisabled: () => boolean;
  getConversationId: () => string | undefined;
  requestApproval: (toolName: string, args: unknown, onId: (id: string) => void, message?: string) => Promise<boolean>;
  audit: (tool: string, action: string, decision: "allowed" | "denied" | "blocked", result: string) => void;
  getApprovalId: () => string | null;
  setApprovalId: (id: string | null) => void;
  postApprovalResult: (id: string | null, success: boolean, result: string) => void;
}

export function createVisionTools(deps: VisionToolDeps) {
  const getVisionConsentTool = defineTool({
    name: "get_vision_consent",
    description: "Check if vision/screenshot analysis consent is granted.",
    parameters: z.object({}),
    execute: async () => {
      const consent = getVisionConsent();
      return { success: true, granted: consent.granted, grantedAt: consent.grantedAt };
    },
  });

  const setVisionConsentTool = defineTool({
    name: "set_vision_consent",
    description: "Grant or revoke vision/screenshot analysis consent.",
    parameters: z.object({ granted: z.boolean() }),
    execute: async ({ granted }: { granted: boolean }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      setVisionConsent(granted);
      return { success: true, granted };
    },
  });

  const analyzeScreenshotTool = defineTool({
    name: "analyze_screenshot",
    description: "Analyze a screenshot using vision AI. Requires user consent (set_vision_consent) and approval per analysis.",
    parameters: z.object({
      imagePath: z.string(),
      prompt: z.string().max(2000).default("Describe this screenshot in detail, including any text, UI elements, and overall context."),
    }),
    execute: async ({ imagePath, prompt }: { imagePath: string; prompt: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("analyze_screenshot", { imagePath, prompt: prompt.slice(0, 100) + "..." }, (id) => deps.setApprovalId(id), "Screenshot will be sent to vision AI for analysis.");
      if (!ok) {
        deps.audit("analyze_screenshot", imagePath, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const result = await analyzeScreenshot(imagePath, prompt);
      deps.audit("analyze_screenshot", imagePath, result.success ? "allowed" : "blocked", result.success ? "Analyzed" : (result.error ?? "failed"));
      deps.postApprovalResult(deps.getApprovalId(), result.success, result.success ? "Analyzed" : (result.error ?? "failed"));
      deps.setApprovalId(null);
      return result;
    },
  });

  const saveScreenshotTool = defineTool({
    name: "save_screenshot_for_analysis",
    description: "Save a screenshot buffer to disk for later analysis.",
    parameters: z.object({
      imageBase64: z.string(),
      prefix: z.string().max(50).default("screenshot"),
    }),
    execute: async ({ imageBase64, prefix }: { imageBase64: string; prefix?: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      try {
        const buffer = Buffer.from(imageBase64, "base64");
        const path = saveScreenshotForAnalysis(buffer, prefix);
        return { success: true, path };
      } catch (e) {
        return { success: false, error: e instanceof Error ? e.message : "Save failed" };
      }
    },
  });

  const listScreenshotsTool = defineTool({
    name: "list_screenshots",
    description: "List saved screenshots available for analysis.",
    parameters: z.object({}),
    execute: async () => {
      const files = listSavedScreenshots();
      return { success: true, files, count: files.length };
    },
  });

  const deleteScreenshotTool = defineTool({
    name: "delete_screenshot",
    description: "Delete a saved screenshot.",
    parameters: z.object({ imagePath: z.string() }),
    execute: async ({ imagePath }: { imagePath: string }) => {
      if (deps.isAutomationDisabled()) return { success: false, error: "Automation disabled" };
      const ok = await deps.requestApproval("delete_screenshot", { imagePath }, (id) => deps.setApprovalId(id), "Deleting a saved screenshot.");
      if (!ok) {
        deps.audit("delete_screenshot", imagePath, "denied", "Denied");
        deps.postApprovalResult(deps.getApprovalId(), false, "Denied");
        deps.setApprovalId(null);
        return { success: false, error: "Denied" };
      }
      const success = deleteScreenshot(imagePath);
      deps.audit("delete_screenshot", imagePath, success ? "allowed" : "blocked", success ? "Deleted" : "Not found");
      deps.postApprovalResult(deps.getApprovalId(), success, success ? "Deleted" : "Not found");
      deps.setApprovalId(null);
      return { success, error: success ? undefined : "Screenshot not found or access denied" };
    },
  });

  return {
    getVisionConsentTool,
    setVisionConsentTool,
    analyzeScreenshotTool,
    saveScreenshotTool,
    listScreenshotsTool,
    deleteScreenshotTool,
  };
}