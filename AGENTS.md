# TSHook Plugin - Agent Development Guide

## Overview

TSHook is an OpenCode plugin that hooks into agent lifecycle events and sends notifications when agents stop working or complete tasks.

**Key Features:**
- Hooks into `session.idle`, `session.completed`, `session.error`, etc.
- Sends desktop notifications (Linux/macOS/Windows)
- Sends TUI toast notifications via OpenCode client
- Supports custom webhooks and commands
- Zero UI interference (silent operation)

---

## Architecture (Aligned with oh-my-openagent)

```
~/opencode-tshook/
├── src/                  # TypeScript source code (开发源码)
│   ├── index.ts          # Main plugin entry point
│   ├── config.ts         # Configuration management
│   └── notifications.ts  # Notification utilities
├── dist/                 # Compiled JavaScript (编译输出，OpenCode加载)
│   ├── index.js          # Main entry (ES Module)
│   ├── index.d.ts        # Type definitions
│   └── ...
├── .opencode/            # OpenCode-specific configuration (仅配置)
│   └── tshook.json       # Default config template
├── package.json          # npm config: "main": "./dist/index.js"
├── tsconfig.json         # TypeScript config
└── README.md             # Documentation
```

### How OpenCode Loads the Plugin

```
OpenCode Startup
    ↓
Read ~/.config/opencode/opencode.json
    ↓
Find "plugin": ["$HOME/opencode-tshook"]
    ↓
Load ~/opencode-tshook/package.json
    ↓
Read "main": "./dist/index.js"
    ↓
Execute dist/index.js (ES Module)
    ↓
Call exported server(ctx) function
    ↓
Return hooks object { event: handler }
    ↓
Plugin ready to receive events
```

---

## Key Components

### 1. Source Code (src/)

**src/index.ts** - Main plugin implementation:
```typescript
export async function server(ctx: any) {
  const config = loadConfig(ctx.directory);
  if (config.enabled === false) return {};
  
  return {
    event: async ({ event }) => {
      // Handle lifecycle events
    }
  };
}

export default server;
```

**Development workflow:**
```bash
# Edit TypeScript source
vim src/index.ts

# Compile to dist/
npm run build

# Or watch mode
npm run dev
```

### 2. Compiled Output (dist/)

**dist/index.js** - The file OpenCode actually loads:
- Compiled from src/index.ts
- ES Module format ("type": "module" in package.json)
- Contains the server() function export

**Why not .opencode/?**
Unlike our earlier temporary solution, we now follow oh-my-openagent's pattern:
- `.opencode/` = **Configuration only** (optional config files)
- `dist/` = **Compiled code** that OpenCode executes

### 3. Configuration (.opencode/)

**.opencode/tshook.json** - Default configuration template:
```json
{
  "enabled": true,
  "events": ["session.completed", "session.error", ...],
  "notifications": { "desktop": true, "sound": false }
}
```

---

## Development Guide

### Build System

**package.json:**
```json
{
  "type": "module",
  "main": "./dist/index.js",
  "scripts": {
    "build": "tsc",
    "dev": "tsc --watch",
    "clean": "rm -rf dist"
  }
}
```

**tsconfig.json:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "outDir": "./dist",
    "rootDir": "./src"
  }
}
```

### Making Changes

**Step 1: Edit source**
```bash
# Modify TypeScript files
vim src/index.ts
```

**Step 2: Build**
```bash
# Compile to dist/
npm run build
```

**Step 3: Test**
```bash
# Run OpenCode to test
opencode run "echo 'test'"

# Check for notifications in top-right corner
```

### Important Notes

1. **Never edit dist/ directly** - Always edit src/ and rebuild
2. **dist/ is compiled output** - Changes will be overwritten on build
3. **.opencode/ is for config only** - Don't put executable code there
4. **Silent operation** - No console.log in production code

---

## Project Comparison: Before vs After

### Before (Temporary Solution)
```
opencode-tshook/
├── src/                  # TypeScript (not used)
├── dist/                 # Compiled (not used)
├── .opencode/
│   ├── index.js          # CommonJS wrapper ⬅️ 临时方案
│   ├── plugin.mjs        # Actual code ⬅️ 临时方案
│   └── ...config files
└── package.json
    "main": ".opencode/index.js"
```

### After (Standard Structure)
```
opencode-tshook/          # Same as oh-my-openagent
├── src/                  # TypeScript source ⬅️ 开发这里
├── dist/                 # Compiled JS ⬅️ OpenCode加载这里
├── .opencode/            # Config only ⬅️ 纯配置
│   ├── skills/
│   ├── command/
│   └── ...config files
└── package.json
    "main": "./dist/index.js"
```

---

## Configuration System

### Config Loading Priority

1. `./.opencode/tshook.json` (Project-specific)
2. `./tshook.json` (Project root)
3. `~/.config/opencode/tshook.json` (Global user config)
4. `~/.opencode/tshook.json` (Legacy)
5. Default config (hardcoded in src/index.ts)

### Config Format

```json
{
  "enabled": true,
  "events": [
    "session.idle",
    "session.completed",
    "session.stopped",
    "session.error",
    "background.completed",
    "background.error"
  ],
  "notifications": {
    "desktop": true,
    "sound": false,
    "webhook": "",
    "command": ""
  },
  "messageTemplate": "🤖 Agent Status: {status}\n\n{message}\n\n⏰ {timestamp}"
}
```

---

## Event Handling

### Supported Events

| Event | Trigger | Variant |
|-------|---------|---------|
| `session.idle` | Agent goes idle | warning |
| `session.completed` | Task completed | success |
| `session.stopped` | Session stopped | warning |
| `session.error` | Error occurred | error |
| `background.completed` | Background task done | success |
| `background.error` | Background task failed | error |

### Notification Flow

```
Event emitted by OpenCode
    ↓
Plugin's event handler
    ↓
Build notification message
    ↓
Send TUI toast (top-right corner)
    ↓
Send desktop notification (OS native)
```

---

## Testing

### Local Test
```bash
cd ~/opencode-tshook
npm run build
node -e "
import('./dist/index.js').then(m => {
  m.server({
    directory: '$HOME',
    client: {
      tui: {
        showToast: async ({body}) => console.log('Toast:', body.title)
      }
    }
  }).then(hooks => {
    hooks.event({event: {type: 'session.completed'}});
  });
});
"
```

### OpenCode Integration Test
```bash
# Ensure plugin is registered
cat ~/.config/opencode/opencode.json | grep tshook

# Run a task
opencode run "echo 'test'"

# Watch for notification in top-right corner
```

---

## References

- **oh-my-openagent**: https://github.com/code-yeongyu/oh-my-openagent
- **OpenCode Plugin API**: `@opencode-ai/plugin`
- **TypeScript**: https://www.typescriptlang.org/

---

## Migration Notes (from temp structure)

If you have the old structure with `.opencode/index.js`:

1. Move code from `.opencode/plugin.mjs` to `src/index.ts`
2. Update `package.json` main field: `"main": "./dist/index.js"`
3. Add `"type": "module"` to package.json
4. Run `npm run build`
5. Delete `.opencode/*.js` and `.opencode/*.mjs`
6. Test with OpenCode

This aligns with oh-my-openagent's standard pattern.
