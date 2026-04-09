# OpenCode TSHook Plugin

🤖 **opencode-tshook** - 配置驱动的 OpenCode 插件，用于捕获 Agent 生命周期事件并发送通知。

## 核心设计

**配置驱动**: `src/index.ts` 只负责实现能力（捕获事件、发送通知），具体行为完全由 `tshook.json` 配置决定。

## 功能特性

- 🔔 **TUI 通知**: 通过 OpenCode 客户端发送 toast 通知
- ⚡ **自定义命令**: 每个事件可配置独立的 shell 命令
- 🎯 **事件监听**: 支持所有 OpenCode Agent 事件

## 安装

### 1. 一键安装

```bash
cd ~/opencode-tshook
./install.sh
```

### 2. 手动安装

```bash
# 安装依赖
npm install
npm run build

# 配置 OpenCode
# 编辑 ~/.config/opencode/opencode.json，添加：
{
  "plugin": ["$HOME/opencode-tshook"]
}

# 复制配置模板
cp .opencode/tshook.json ~/.config/opencode/
# 然后根据需要编辑 ~/.config/opencode/tshook.json
```

## 配置说明

### 配置加载顺序

1. `./.opencode/tshook.json` (项目级)
2. `./tshook.json` (项目级)
3. `~/.config/opencode/tshook.json` (用户级)
4. `~/.opencode/tshook.json` (用户级-旧版)

### 完整配置示例

```json
{
  "enabled": true,

  "events": {
    "session.idle": {
      "enabled": true,
      "title": "🤖 Agent Idle",
      "message": "Agent has gone idle and is waiting for input",
      "variant": "warning",
      "command": ""
    },
    "session.completed": {
      "enabled": true,
      "title": "🤖 Task Completed",
      "message": "Task completed successfully!",
      "variant": "success",
      "command": "echo 'Done!' >> ~/tasks.log"
    },
    "session.error": {
      "enabled": true,
      "title": "🤖 Error",
      "message": "An error occurred",
      "variant": "error",
      "command": "./scripts/handle-error.sh"
    }
  },

  "global": {
    "messageTemplate": "{message}\n\n⏰ {timestamp}"
  }
}
```

### 配置项说明

#### 根级别

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `enabled` | boolean | `true` | 是否启用插件 |
| `events` | object | `{}` | 事件配置，键为事件名，值为事件配置 |
| `global` | object | - | 全局配置 |

#### 事件配置 (events.{eventName})

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `enabled` | boolean | `true` | 是否启用该事件 |
| `title` | string | - | 通知标题 |
| `message` | string | - | 通知消息内容 |
| `variant` | string | `"info"` | 通知类型: `info`, `warning`, `success`, `error` |
| `command` | string | `""` | 事件触发时执行的 shell 命令（可选） |

#### 全局配置 (global)

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `messageTemplate` | string | - | 消息模板 |

### 消息模板变量

在 `global.messageTemplate` 中可使用以下变量：

- `{event}` - 事件类型（如 `session.completed`）
- `{title}` - 通知标题
- `{message}` - 事件消息内容
- `{timestamp}` - ISO 格式时间戳

### 环境变量

配置的 `command` 执行时可访问以下环境变量：

| 变量名 | 说明 |
|--------|------|
| `TSHOOK_EVENT` | 事件类型 |
| `TSHOOK_TITLE` | 通知标题 |
| `TSHOOK_MESSAGE` | 通知消息 |
| `TSHOOK_VARIANT` | 通知类型 |
| `TSHOOK_TIMESTAMP` | ISO 格式时间戳 |

## 支持的事件

| 事件名 | 说明 | 默认启用 |
|--------|------|----------|
| **Session 事件** |||
| `session.started` | 会话开始 | ❌ |
| `session.idle` | Agent 进入空闲状态 | ✅ |
| `session.resumed` | 会话恢复 | ❌ |
| `session.stopped` | 会话被停止 | ✅ |
| `session.completed` | 任务完成 | ✅ |
| `session.error` | 发生错误 | ✅ |
| **后台任务事件** |||
| `background.started` | 后台任务开始 | ❌ |
| `background.completed` | 后台任务完成 | ✅ |
| `background.error` | 后台任务失败 | ✅ |
| **Agent 内部事件** |||
| `agent.tool_called` | Agent 调用工具 | ❌ |
| `agent.llm_request` | Agent 发送 LLM 请求 | ❌ |
| `agent.llm_response` | Agent 收到 LLM 响应 | ❌ |
| `agent.sending_message` | Agent 发送消息 | ❌ |
| **消息事件** |||
| `message.user` | 用户发送消息 | ❌ |
| `message.assistant` | 助手发送消息 | ❌ |
| **Skill/Command 事件** |||
| `skill.called` | Skill 被调用 | ❌ |
| `command.called` | 命令被调用 | ❌ |

**注意**：默认启用的事件已验证可用。其他事件取决于 OpenCode 版本是否触发相应事件。

## 文件结构

```
opencode-tshook/
├── src/
│   └── index.ts          # 插件源码（能力实现）
├── dist/
│   └── index.js          # 编译输出
├── .opencode/
│   └── tshook.json       # 配置模板
├── install.sh            # 安装脚本
├── package.json
├── tsconfig.json
├── README.md
└── AGENTS.md             # 开发文档
```

## 开发

```bash
# 编译
npm run build

# 监听模式
npm run dev

# 测试
opencode run "echo 'test'"
```

## 许可证

MIT
