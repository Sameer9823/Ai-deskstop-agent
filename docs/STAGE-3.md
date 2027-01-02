# Stage 3: Desktop Control - Complete

## Overview
Implemented desktop control tools: mouse movement, clicking, dragging, keyboard typing, hotkeys, and window closing. All tools require approval and have automation disable switch.

## New Tools Added

| Tool | Description | Parameters | Approval Required |
|------|-------------|------------|-------------------|
| `move_mouse` | Move cursor to screen coordinates | `x: number`, `y: number` | ✅ |
| `click_mouse` | Click at current position | `button: "left" \| "right" \| "middle"` | ✅ |
| `drag_mouse` | Drag from start to end | `startX`, `startY`, `endX`, `endY`, `durationMs?` | ✅ |
| `type_text` | Type text via keyboard | `text: string`, `delayMs?` | ✅ |
| `send_hotkey` | Send key combination | `keys: number[]`, `delayMs?` | ✅ |
| `close_window` | Close window by handle | `handle: string \| number` | ✅ |

## Files Modified

| File | Changes |
|------|---------|
| `src/shared/permissions.ts` | Expanded `ALLOWED_APPS` (11 apps), `APP_EXECUTABLES` |
| `src/shared/windowTools.ts` | Added 6 PowerShell scripts + 6 async wrapper functions |
| `src/runtime.ts` | Added 6 tool definitions + runner integration |
| `src/main.ts` | Added 6 IPC handlers for window actions |
| `test-phase4a.mjs` | Updated test to use truly unknown app |
| `test-phase4b.mjs` | Added 6 new unit tests |

## Implementation Details

### PowerShell Scripts
All scripts use C# P/Invoke via `Add-Type` for native Windows API calls:
- **Mouse**: `SetCursorPos`, `mouse_event` (user32.dll)
- **Keyboard**: `keybd_event`, `VkKeyScan` (user32.dll)
- **Window**: `PostMessage` with `WM_CLOSE` (user32.dll)

### Approval & Safety
- All tools have `requiresApproval: true`
- Respects `automationDisabled` flag (persisted in settings)
- Emergency stop via `stop` command aborts all pending approvals
- DesktopCapturer screenshot preview shown for verification

### Hotkey Key Codes (Virtual Key Codes)
Common combinations:
- `Ctrl+S` = `[17, 83]`
- `Ctrl+C` = `[17, 67]`
- `Ctrl+V` = `[17, 86]`
- `Alt+F4` = `[18, 115]`
- `Win+D` = `[91, 68]`

### Expanded Allowed Apps (11 total)
| App | Executable |
|-----|------------|
| notepad | notepad.exe |
| calculator | calc.exe |
| vscode | code.exe |
| chrome | chrome.exe |
| edge | msedge.exe |
| firefox | firefox.exe |
| cmd | cmd.exe |
| powershell | powershell.exe |
| terminal | wt.exe |
| explorer | explorer.exe |
| snippingtool | snippingtool.exe |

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

## New Test Coverage (Phase 4b)
- `testMoveMouse` - verifies coordinate movement
- `testClickMouse` - verifies left/right click
- `testDragMouse` - verifies drag with interpolation
- `testTypeText` - verifies text input
- `testSendHotkey` - verifies key combinations
- `testCloseWindow` - verifies window close via handle

## Architecture Notes
- All tools use `ProcessRunner` abstraction for PowerShell execution
- Scripts are constant strings (no user input interpolation)
- Input validation via Zod schemas
- Errors propagate through approval system
- Screenshot preview shown before approval for `close_window` verification

## Known Limitations
1. Mouse coordinates are absolute screen coordinates
2. Keyboard typing uses `VkKeyScan` - may not handle all Unicode
3. Drag uses 10 interpolation steps for smoothness
4. Requires Windows (PowerShell + user32.dll)
5. No support for relative mouse movement yet