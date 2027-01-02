import { chromium, Browser, BrowserContext, Page } from "playwright";
import { z } from "zod";

let browser: Browser | null = null;
let context: BrowserContext | null = null;
let page: Page | null = null;

// Blocked URL patterns
const BLOCKED_PATTERNS = [
  /^file:/i,
  /^https?:\/\/localhost/i,
  /^https?:\/\/127\.0\.0\.1/i,
  /^https?:\/\/192\.168\./i,
  /^https?:\/\/10\./i,
  /^https?:\/\/172\.(1[6-9]|2[0-9]|3[0-1])\./i,
  /^https?:\/\/\[::1\]/i,
];

function isUrlAllowed(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    for (const pattern of BLOCKED_PATTERNS) {
      if (pattern.test(url)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function getOrCreateBrowser(): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
  if (!browser) {
    browser = await chromium.launch({
      headless: false, // the user has to see the browser
      channel: "msedge", // ships with Windows, so nothing to download
    });
    // If the user closes the window, start fresh next time.
    browser.on("disconnected", () => { browser = null; context = null; page = null; });
  }
  
  if (!context) {
    context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });
  }
  
  if (!page) {
    page = await context.newPage();
    page.on("close", () => { page = null; });
    
    // Block navigation to restricted URLs
    page.on("framenavigated", (frame) => {
      const url = frame.url();
      if (!isUrlAllowed(url)) {
        console.error(`Blocked navigation to: ${url}`);
        page?.goBack().catch(() => {});
      }
    });
    
    // Block requests to restricted URLs
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (!isUrlAllowed(url)) {
        console.error(`Blocked request to: ${url}`);
        route.abort("blockedbyclient");
      } else {
        route.continue();
      }
    });
  }
  
  return { browser: browser!, context: context!, page: page! };
}

async function closeBrowser(): Promise<void> {
  if (page) {
    await page.close().catch(() => {});
    page = null;
  }
  if (context) {
    await context.close().catch(() => {});
    context = null;
  }
  if (browser) {
    await browser.close().catch(() => {});
    browser = null;
  }
}

function extractSearchResults(eng: string): { title: string; url: string; snippet: string }[] {
  const items: { title: string; url: string; snippet: string }[] = [];
  if (eng === "google") {
    const nodes = document.querySelectorAll("div.g");
    nodes.forEach((el: Element) => {
      const link = el.querySelector("a");
      const title = el.querySelector("h3");
      const snippet = el.querySelector("div.VwiC3b, div.gsrt, span.st");
      if (link && title) {
        items.push({
          title: title.textContent || "",
          url: link.getAttribute("href") || "",
          snippet: snippet?.textContent || "",
        });
      }
    });
  } else if (eng === "duckduckgo") {
    const nodes = document.querySelectorAll("article.result");
    nodes.forEach((el: Element) => {
      const link = el.querySelector("a.result__url");
      const title = el.querySelector("h2.result__title");
      const snippet = el.querySelector("a.result__snippet");
      if (link && title) {
        items.push({
          title: title.textContent || "",
          url: link.getAttribute("href") || "",
          snippet: snippet?.textContent || "",
        });
      }
    });
  } else if (eng === "bing") {
    const nodes = document.querySelectorAll("li.b_algo");
    nodes.forEach((el: Element) => {
      const link = el.querySelector("h2 a");
      const snippet = el.querySelector("p");
      if (link) {
        items.push({
          title: link.textContent || "",
          url: link.getAttribute("href") || "",
          snippet: snippet?.textContent || "",
        });
      }
    });
  }
  return items;
}

// Helper functions that extract the execute logic
async function executeBrowserOpen(url: string) {
  if (!isUrlAllowed(url)) {
    return { success: false, error: "URL blocked: not allowed (file:, localhost, private IPs)" };
  }
  try {
    const { page } = await getOrCreateBrowser();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    return { success: true, result: `Opened ${url}` };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Navigation failed" };
  }
}

async function executeBrowserSearch(query: string, engine: "google" | "duckduckgo" | "bing" = "bing") {
  const searchUrls: Record<string, string> = {
    google: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
    duckduckgo: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
    bing: `https://www.bing.com/search?q=${encodeURIComponent(query)}`,
  };
  const url = searchUrls[engine];
  if (!isUrlAllowed(url)) {
    return { success: false, error: "Search URL blocked" };
  }
  try {
    const { page } = await getOrCreateBrowser();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    
    // The function itself must be passed: the page cannot see names from this file.
    const results = (await page.evaluate(extractSearchResults, engine)).slice(0, 10);
    
    return { success: true, results };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Search failed" };
  }
}

async function executeBrowserRead(selector?: string) {
  try {
    const { page } = await getOrCreateBrowser();
    const text = await page.evaluate((sel) => {
      const root = sel ? document.querySelector(sel) : document.body;
      if (!root) return "Selector not found";
      return (root.textContent || "").slice(0, 50000);
    }, selector);
    return { success: true, text };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Read failed" };
  }
}

async function executeBrowserClick(selector: string) {
  try {
    const { page } = await getOrCreateBrowser();
    
    // Check if element is a sensitive field
    const isSensitive = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return true;
      const tag = el.tagName.toLowerCase();
      const type = (el as HTMLInputElement).type?.toLowerCase();
      const autocomplete = el.getAttribute("autocomplete")?.toLowerCase();
      return (
        tag === "input" && 
        (type === "password" || type === "email" || autocomplete === "cc-number" || autocomplete === "cc-exp" || autocomplete === "cc-csc")
      );
    }, selector);
    
    if (isSensitive) {
      return { success: false, error: "Cannot interact with password/payment fields" };
    }
    
    await page.click(selector, { timeout: 10000 });
    return { success: true, result: `Clicked ${selector}` };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Click failed" };
  }
}

async function executeBrowserType(selector: string, text: string) {
  try {
    const { page } = await getOrCreateBrowser();
    
    // Check if element is a sensitive field
    const isSensitive = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return true;
      const tag = el.tagName.toLowerCase();
      const type = (el as HTMLInputElement).type?.toLowerCase();
      const autocomplete = el.getAttribute("autocomplete")?.toLowerCase();
      return (
        tag === "input" && 
        (type === "password" || type === "email" || autocomplete === "cc-number" || autocomplete === "cc-exp" || autocomplete === "cc-csc")
      );
    }, selector);
    
    if (isSensitive) {
      return { success: false, error: "Cannot type into password/payment fields" };
    }
    
    await page.fill(selector, text, { timeout: 10000 });
    return { success: true, result: `Typed into ${selector}` };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Type failed" };
  }
}

async function executeBrowserClose() {
  await closeBrowser();
  return { success: true, result: "Browser closed" };
}

async function executeBrowserScreenshot(fullPage: boolean = false) {
  try {
    const { page } = await getOrCreateBrowser();
    const screenshot = await page.screenshot({ fullPage, type: "png" });
    const base64 = screenshot.toString("base64");
    return { success: true, screenshotBase64: base64, mimeType: "image/png" };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Screenshot failed" };
  }
}

async function executeBrowserWait(selector: string, timeoutMs: number = 10000) {
  try {
    const { page } = await getOrCreateBrowser();
    await page.waitForSelector(selector, { timeout: timeoutMs });
    return { success: true, result: `Found ${selector}` };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Wait failed" };
  }
}

// Tool definitions
export const browserOpen = {
  name: "browser_open",
  description: "Open a URL in the browser. Blocks file:, localhost, and private addresses.",
  parameters: z.object({
    url: z.string().url(),
  }),
  requiresApproval: true,
  execute: async ({ url }: { url: string }) => executeBrowserOpen(url),
};

export const browserSearch = {
  name: "browser_search",
  description: "Search the web using a search engine and return results.",
  parameters: z.object({
    query: z.string().min(1).max(500),
    engine: z.enum(["google", "duckduckgo", "bing"]).default("bing") // Google often blocks automated browsers,
  }),
  requiresApproval: true,
  execute: async ({ query, engine }: { query: string; engine: "google" | "duckduckgo" | "bing" }) => executeBrowserSearch(query, engine),
};

export const browserRead = {
  name: "browser_read",
  description: "Read visible text content from the current page.",
  parameters: z.object({
    selector: z.string().optional(),
  }),
  requiresApproval: true,
  execute: async ({ selector }: { selector?: string }) => executeBrowserRead(selector),
};

export const browserClick = {
  name: "browser_click",
  description: "Click an element on the page. Never clicks on password/payment fields.",
  parameters: z.object({
    selector: z.string(),
  }),
  requiresApproval: true,
  execute: async ({ selector }: { selector: string }) => executeBrowserClick(selector),
};

export const browserType = {
  name: "browser_type",
  description: "Type text into an input field. Never types into password/payment fields.",
  parameters: z.object({
    selector: z.string(),
    text: z.string().max(1000),
  }),
  requiresApproval: true,
  execute: async ({ selector, text }: { selector: string; text: string }) => executeBrowserType(selector, text),
};

export const browserClose = {
  name: "browser_close",
  description: "Close the browser and clean up resources.",
  parameters: z.object({}),
  requiresApproval: false,
  execute: async () => executeBrowserClose(),
};

export const browserScreenshot = {
  name: "browser_screenshot",
  description: "Take a screenshot of the current page.",
  parameters: z.object({
    fullPage: z.boolean().default(false),
  }),
  requiresApproval: true,
  execute: async ({ fullPage }: { fullPage?: boolean }) => executeBrowserScreenshot(fullPage),
};

export const browserWait = {
  name: "browser_wait",
  description: "Wait for a selector to appear on the page.",
  parameters: z.object({
    selector: z.string(),
    timeoutMs: z.number().int().min(1).default(10000),
  }),
  requiresApproval: false,
  execute: async ({ selector, timeoutMs }: { selector: string; timeoutMs?: number }) => executeBrowserWait(selector, timeoutMs),
};

// Export the execute functions for use in main.ts
export {
  executeBrowserOpen,
  executeBrowserSearch,
  executeBrowserRead,
  executeBrowserClick,
  executeBrowserType,
  executeBrowserClose,
  executeBrowserScreenshot,
  executeBrowserWait,
};
