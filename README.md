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

**强制覆盖配置（带备份）:**

```bash
./install.sh -f
# 或
./install.sh --force
```

这会用默认配置覆盖现有配置，并自动备份旧配置到 `~/.config/opencode/tshook.json.backup.{timestamp}`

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
| `actions` | object | - | 功能开关: `{toast, command, agent}` |
| `title` | string | - | 通知标题 |
| `message` | string | - | 通知消息内容 |
| `variant` | string | `"info"` | 通知类型: `info`, `warning`, `success`, `error` |
| `command` | string | `""` | 事件触发时执行的 shell 命令（可选） |
| `agentMessage` | string | - | 发送给 Agent 的消息内容（可选，默认使用 message） |
| `agentName` | string | `null` | 指定接收消息的 Agent 名称（可选） |
| `noReply` | boolean | `false` | 是否不期望 Agent 回复。`false`=需要回复，`true`=仅通知 |
| `stopWord` | string | - | 停止词，当 Agent 回复包含该词时，停止后续自动触发 |
| `maxTriggers` | number | `10` | 同一 session 的最大触发次数，防止无限循环 |

**actions 配置:**

```json
{
  "actions": {
    "toast": true,    // 是否显示 TUI toast 通知
    "command": true,  // 是否执行 command 字段的命令
    "agent": true     // 是否发送 agentMessage 给 Agent
  }
}
```

#### 全局配置 (global)

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `messageTemplate` | string | - | 消息模板 |
| `showVerificationToast` | boolean | `true` | 是否显示验证相关的 toast |
| `debug` | object | - | 调试配置 |

**debug 配置:**

```json
{
  "debug": {
    "enabled": true,              // 总开关：同时控制日志文件和调试 toast
    "showStopWordMatch": true,    // 显示 stopWord 匹配信息
    "showMessageCapture": true,   // 显示消息捕获信息
    "showLoopPrevention": true    // 显示循环预防信息
  }
}
```

日志文件位置: `.opencode/tshook.log`

### 消息模板变量

在 `global.messageTemplate` 中可使用以下变量：

- `{event}` - 事件类型（如 `session.completed`）
- `{title}` - 通知标题
- `{message}` - 事件消息内容
- `{timestamp}` - ISO 格式时间戳

### 发送消息给 Agent

配置 `sendToAgent: true` 可以在事件触发时向当前会话的 Agent 发送消息：

#### 示例 1：简单通知（不需要回复）

```json
{
  "session.completed": {
    "enabled": true,
    "title": "🤖 Task Completed",
    "message": "Task completed successfully!",
    "variant": "success",
    "sendToAgent": true,
    "agentMessage": "请总结刚才完成的任务",
    "noReply": true
  }
}
```

#### 示例 2：分阶段被动检查（带防循环机制）

适用于需要 Agent 自检任务状态的场景，使用 `stopWord` 防止无限循环：

```json
{
  "session.idle": {
    "enabled": true,
    "title": "🤖 检查任务状态",
    "message": "Agent 进入空闲状态",
    "variant": "warning",
    "sendToAgent": true,
    "noReply": false,
    "agentMessage": "请检查当前任务状态：\n1. 如果任务已完成，回复「✅ 任务已完成」并总结结果\n2. 如果未完成，回复「⏳ 继续执行」并继续工作",
    "stopWord": "✅ 任务已完成",
    "maxTriggers": 10
  }
}
```

**工作机制：**
1. 当 Agent 完成一轮工作进入空闲，`session.idle` 事件触发
2. Hook 发送 `agentMessage` 给 Agent（`noReply: false` 表示需要处理）
3. Agent 读取消息，自检任务状态：
   - **已完成** → 回复包含 `stopWord`（如"✅ 任务已完成"）
   - **未完成** → 继续执行，完成后再次触发 `session.idle`
4. Hook **监听** `message.assistant` 事件，检测 Agent 回复是否包含 `stopWord`
5. 一旦检测到 `stopWord`，标记该 session 为"已完成"，后续 `session.idle` 不再触发

**防循环机制：**
- **`stopWord`**：当 Agent 回复包含该词时，停止对该 session 的后续自动触发
- **`maxTriggers`**：同一 session 的最大触发次数（默认 10 次），达到上限后停止
- **状态追踪**：跨事件维护每个 session 的完成状态和触发计数

**配置说明：**
- `sendToAgent`: 启用后，事件触发时向 Agent 发送消息
- `agentMessage`: 发送给 Agent 的消息内容（用户完全自定义，需指导 Agent 何时输出 stopWord）
- `stopWord`: 停止词，Agent 回复包含该词则停止循环
- `maxTriggers`: 最大触发次数，兜底保护防止死循环
- `noReply`: 
  - `false`（默认）- Agent 会处理消息并生成回复
  - `true` - 仅推送消息，不触发 AI 处理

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
| `message.updated` | 消息更新（流式输出） | ❌ |
| `message.completed` | 消息完成 | ❌ |
| `message.part.updated` | 消息片段更新（核心事件） | ❌ |

**注意**: `message.part.updated` 是核心事件，用于捕获 Assistant 的完整回复。通过 `part.time.end` 判断消息完成，通过 `part.type` 区分 text/reasoning。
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
