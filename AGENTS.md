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
| `skill.called` | Skill 被调用 | ❌ |
| `command.called` | 命令被调用 | ❌ |

## 配置加载顺序

1. `./.opencode/tshook.json`
2. `./tshook.json`
3. `~/.config/opencode/tshook.json`
4. `~/.opencode/tshook.json`

## 开发

```bash
npm run build   # 编译
npm run dev     # 监听模式
```

**注意**: 只修改 src/，dist/ 是编译输出。
