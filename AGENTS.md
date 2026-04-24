# TSHook Plugin

OpenCode 插件，用于捕获 Agent 生命周期事件并发送通知。

## 技术路线

- **语言**: TypeScript
- **运行时**: Node.js (ES Module)
- **构建**: tsc 编译到 dist/
- **配置**: JSON 文件，支持多层级加载

## 项目结构

```
src/index.ts      # 主入口 (TypeScript)
dist/index.js     # 编译输出 (OpenCode 加载)
.opencode/        # 配置模板
```

## 核心机制

1. OpenCode 加载 `dist/index.js`
2. 调用导出的 `server(ctx)` 函数
3. 返回 `{ event: handler }` 钩子对象
4. 事件触发时执行通知逻辑

## 架构设计

**配置驱动**: `src/index.ts` 只负责实现能力（捕获事件、发送 TUI 通知、执行命令），具体行为（通知内容、启用哪些事件、执行什么命令）完全由 `tshook.json` 配置决定。

## 支持的事件

| 事件名 | 说明 | 默认启用 |
|--------|------|----------|
| `session.started` | 会话开始 | ❌ |
| `session.idle` | Agent 进入空闲状态 | ✅ |
| `session.resumed` | 会话恢复 | ❌ |
| `session.stopped` | 会话被停止 | ✅ |
| `session.completed` | 任务完成 | ✅ |
| `session.error` | 发生错误 | ✅ |
| `background.started` | 后台任务开始 | ❌ |
| `background.completed` | 后台任务完成 | ✅ |
| `background.error` | 后台任务失败 | ✅ |
| `agent.tool_called` | Agent 调用工具 | ❌ |
| `agent.llm_request` | Agent 发送 LLM 请求 | ❌ |
| `agent.llm_response` | Agent 收到 LLM 响应 | ❌ |
| `agent.sending_message` | Agent 发送消息 | ❌ |
| `message.user` | 用户发送消息 | ❌ |
| `message.assistant` | 助手发送消息 | ❌ |
| `message.updated` | 消息更新（流式输出） | ❌ |
| `message.completed` | 消息完成 | ❌ |
| `message.part.updated` | 消息片段更新（核心事件） | ❌ |
| `skill.called` | Skill 被调用 | ❌ |
| `command.called` | 命令被调用 | ❌ |

## 核心机制: message.part.updated

**为什么使用 `message.part.updated`?**

OpenCode 的流式输出通过 `message.part.updated` 事件传递，每个片段包含：

```typescript
{
  part: {
    id: "prt_xxx",
    messageID: "msg_xxx",
    type: "text" | "reasoning" | "step-start",
    text: "...",
    time: {
      start: 1234567890,
      end: 1234567999  // 只有完成时才有
    }
  }
}
```

**判断逻辑:**

1. **Assistant vs User**: 检查 `part.time.end` 是否存在
   - `part.time.end` 存在 → Assistant 消息完成
   - 只有 `part.time` 或没有 → User 消息或未完成

2. **内容类型过滤**: 检查 `part.type`
   - `type === "text"` → 保留实际回复内容
   - `type === "reasoning"` → 跳过思考过程
   - `type === "step-start"` → 跳过步骤标记

3. **Think 标签过滤**: 自动移除 `<think>...</think>` 内容

**示例:**

```typescript
// Assistant 完成消息
{
  type: "text",
  text: "任务已完成 ✅ IDLE_VERIFIED_DONE",
  time: { start: 123, end: 456 }  // 有 end，是 Assistant
}

// User 消息
{
  type: "text", 
  text: "hi",
  time: { created: 789 }  // 没有 end，是 User
}
```

## 配置加载顺序

1. `./.opencode/tshook.json`
2. `./tshook.json`
3. `~/.config/opencode/tshook.json`
4. `~/.opencode/tshook.json`

注意当前文件夹中存放的默认配置，用户安装时可以用该配置覆盖现有的配置

## 开发

```bash
npm run build   # 编译
npm run dev     # 监听模式
```

**注意**: 只修改 src/，dist/ 是编译输出。
