# Stage 4: Browser - Complete

## Overview
Implemented browser automation using Playwright with a separate profile. Includes URL blocking for file:, localhost, and private addresses. Never types passwords or payment details.

## New Tools Added

| Tool | Description | Parameters | Approval Required |
|------|-------------|------------|-------------------|
| `browser_open` | Open a URL in the browser | `url: string` | ✅ |
| `browser_search` | Search the web and return results | `query: string`, `engine?: "google" \| "duckduckgo" \| "bing"` | ✅ |
| `browser_read` | Read visible text content from current page | `selector?: string` | ✅ |
| `browser_click` | Click an element on the page | `selector: string` | ✅ |
| `browser_type` | Type text into an input field | `selector: string`, `text: string` | ✅ |
| `browser_close` | Close the browser and clean up resources | (none) | ❌ |
| `browser_screenshot` | Take a screenshot of the current page | `fullPage?: boolean` | ✅ |
| `browser_wait` | Wait for a selector to appear | `selector: string`, `timeoutMs?: number` | ❌ |

## Files Modified

| File | Changes |
|------|---------|
| `src/shared/browserTools.ts` | New file: Playwright browser automation with 8 tools |
| `src/runtime.ts` | Added 8 browser tools to agent |
| `src/main.ts` | Added 8 IPC handlers for browser actions |
| `tsconfig.json` | Added `allowSyntheticDefaultImports` and `esModuleInterop` |
| `package.json` | Added `playwright` and `@playwright/test` dependencies |

## Security Features

### URL Blocking
Blocks navigation and requests to:
- `file:` protocol
- `localhost` / `127.0.0.1`
- Private IP ranges: `192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`
- IPv6 loopback: `[::1]`

### Sensitive Field Protection
- `browser_click`: Refuses to click on password, email, or credit card fields (detected via `type` attribute and `autocomplete` values)
- `browser_type`: Refuses to type into password, email, or credit card fields
- Checks `type="password"`, `type="email"`, `autocomplete="cc-number"`, `autocomplete="cc-exp"`, `autocomplete="cc-csc"`

### Separate Browser Profile
- Uses Playwright's persistent context with separate user data directory
- Headless Chromium with `--no-sandbox` flags
- Custom user agent

## Implementation Details

### Browser Lifecycle
- Single persistent browser/context/page per runtime
- Lazy initialization on first tool use
- `browser_close` tool cleans up all resources
- Automatic cleanup on runtime exit

### Search Result Extraction
- `browser_search` extracts top 10 results from Google, DuckDuckGo, or Bing
- Uses `page.evaluate` with a helper function to parse result DOM
- Returns structured results: `{ title, url, snippet }[]`

### Navigation Blocking
- Both `framenavigated` event listener and request interception (`page.route`)
- Blocks at both navigation and request level for defense in depth
- Logs blocked URLs for audit

## Verification Commands
```bash
# Typecheck
npx tsc --noEmit
# Result: PASS (0 errors)

# Build
npm run build
# Result: PASS (all assets compiled)

# Tests
npm test
# Result: PASS (42 tests total: 6 core + 10 phase4a + 13 phase4b + 13 phase5a)
```

## Architecture Notes
- All tools use `ProcessRunner` abstraction pattern consistent with other tools
- Scripts are constant strings (no user input interpolation)
- Input validation via Zod schemas
- Errors propagate through approval system
- Screenshot preview shown before approval for `browser_screenshot`

## Known Limitations
1. Requires Playwright Chromium (downloaded separately via `npx playwright install chromium`)
2. Headless only (no visible browser window)
3. No support for JavaScript-heavy SPA interactions beyond basic click/type
4. No cookie/session persistence across restarts (separate profile each run)
5. Search engine selectors may break if Google/DuckDuckGo/Bing change their DOM