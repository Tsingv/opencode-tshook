# OpenCode TSHook Plugin

🤖 **opencode-tshook** - 一个 OpenCode 插件，用于 hook agent 停止工作的时机，并发送通知。

## 功能特性

- 📱 **桌面通知**: 支持 macOS、Linux、Windows 桌面通知
- 🔊 **声音提醒**: 可选的声音通知
- ⚡ **自定义命令**: 支持执行自定义 shell 命令
- 🎯 **事件监听**: 监听多种 agent 生命周期事件

## 支持的事件

| 事件 | 说明 |
|------|------|
| `session.idle` | Agent 进入空闲状态 |
| `session.completed` | 任务完成 |
| `session.stopped` | 会话被停止 |
| `session.error` | 发生错误 |
| `background.completed` | 后台任务完成 |
| `background.error` | 后台任务失败 |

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
  "plugin": ["~/opencode-tshook"]
}

# 创建配置文件
cp .opencode/tshook.json ~/.config/opencode/
```

## 配置说明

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
    "command": ""
  },
  "messageTemplate": "🤖 {message}"
}
```

### 配置项

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `enabled` | boolean | `true` | 是否启用插件 |
| `events` | string[] | 见上 | 要监听的事件列表 |
| `notifications.desktop` | boolean | `true` | 启用桌面通知 |
| `notifications.sound` | boolean | `false` | 启用声音通知 |
| `notifications.command` | string | `""` | 自定义命令（可选） |
| `messageTemplate` | string | - | 消息模板 |

### 自定义命令环境变量

- `TSHOOK_TITLE` - 通知标题
- `TSHOOK_MESSAGE` - 通知消息
- `TSHOOK_EVENT` - 事件类型
- `TSHOOK_TIMESTAMP` - ISO 格式时间戳

## 文件结构

```
opencode-tshook/
├── src/                    # TypeScript 源码
│   └── index.ts            # 主入口
├── dist/                   # 编译输出（OpenCode 加载）
│   └── index.js            
├── .opencode/
│   └── tshook.json         # 默认配置模板
├── install.sh              # 安装脚本
├── package.json            
├── tsconfig.json           
└── README.md               
```

## 开发

```bash
# 修改代码后重新编译
npm run build

# 测试
opencode run "echo 'test'"
```

## 许可证

MIT
