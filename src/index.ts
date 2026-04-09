/**
 * TSHook Plugin - Main Entry Point
 *
 * 配置驱动的事件通知插件
 * src/index.ts 只负责实现能力，具体行为由 tshook.json 配置决定
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// ============================================
// 配置类型定义
// ============================================

interface EventConfig {
  enabled: boolean;
  title: string;
  message: string;
  variant: 'info' | 'warning' | 'success' | 'error';
  command?: string;
  sendToAgent?: boolean;
  agentMessage?: string;
  agentName?: string;
  agentContinueMessage?: string;
  noReply?: boolean;
  stopWord?: string;
  maxTriggers?: number;
}

interface GlobalConfig {
  messageTemplate: string;
}

interface PluginConfig {
  enabled: boolean;
  events: Record<string, EventConfig>;
  global: GlobalConfig;
}

// ============================================
// 默认配置 - 所有事件默认不启用
// ============================================

const DEFAULT_CONFIG: PluginConfig = {
  enabled: true,
  events: {},
  global: {
    messageTemplate: '{message}\n\n⏰ {timestamp}',
  },
};

// ============================================
// 配置加载
// ============================================

function loadConfig(directory: string): PluginConfig {
  const configPaths = [
    path.join(directory, '.opencode', 'tshook.json'),
    path.join(directory, 'tshook.json'),
    path.join(os.homedir(), '.config', 'opencode', 'tshook.json'),
    path.join(os.homedir(), '.opencode', 'tshook.json'),
  ];

  for (const configPath of configPaths) {
    try {
      if (fs.existsSync(configPath)) {
        const content = fs.readFileSync(configPath, 'utf-8');
        const userConfig = JSON.parse(content);
        return {
          ...DEFAULT_CONFIG,
          ...userConfig,
          events: { ...DEFAULT_CONFIG.events, ...userConfig.events },
          global: { ...DEFAULT_CONFIG.global, ...userConfig.global },
        };
      }
    } catch {
      // 静默忽略配置加载错误
    }
  }

  return DEFAULT_CONFIG;
}

// ============================================
// 构建消息 (模板渲染)
// ============================================

function renderTemplate(
  template: string,
  variables: Record<string, string>
): string {
  return template.replace(/\{(\w+)\}/g, (match, key) => {
    return variables[key] !== undefined ? variables[key] : match;
  });
}

// ============================================
// 执行自定义命令
// ============================================

async function executeCommand(
  command: string,
  context: {
    eventType: string;
    title: string;
    message: string;
    variant: string;
  }
): Promise<void> {
  const env = {
    ...process.env,
    TSHOOK_EVENT: context.eventType,
    TSHOOK_TITLE: context.title,
    TSHOOK_MESSAGE: context.message,
    TSHOOK_VARIANT: context.variant,
    TSHOOK_TIMESTAMP: new Date().toISOString(),
  };

  try {
    await execAsync(command, { env });
  } catch {
    // 静默忽略命令执行错误
  }
}

// ============================================
// 主插件函数
// ============================================

export async function server(ctx: any) {
  const config = loadConfig(ctx.directory);

  if (config.enabled === false) {
    return {};
  }

  // 缓存最近的 Agent 消息（按 session）
  const recentAssistantMessages = new Map<string, string>();
  // 触发计数器（按 session）
  const triggerCounts = new Map<string, number>();

  return {
    event: async ({
      event,
    }: {
      event: { type: string; properties?: Record<string, unknown> };
    }) => {
      // 获取 session ID
      const sessionId =
        (event.properties?.sessionId as string) ||
        (event.properties?.sessionID as string);

      // ============================================
      // 缓存 Agent 回复消息（监听所有可能的事件）
      // ============================================
      const agentResponseEvents = ['message.assistant', 'agent.sending_message', 'agent.llm_response'];
      if (agentResponseEvents.includes(event.type) && sessionId) {
        // 尝试从各种可能的字段中提取消息内容
        const messageContent =
          (event.properties?.content as string) ||
          (event.properties?.text as string) ||
          (event.properties?.message as string) ||
          (event.properties?.response as string) ||
          (event.properties?.body as string) ||
          '';
        
        if (messageContent) {
          recentAssistantMessages.set(sessionId, messageContent);
        }
        return;
      }

      const eventConfig = config.events[event.type];

      // 如果事件未配置或未启用，直接返回
      if (!eventConfig || eventConfig.enabled === false) {
        return;
      }

      // 准备模板变量
      const timestamp = new Date().toISOString();
      const message = renderTemplate(config.global.messageTemplate, {
        event: event.type,
        title: eventConfig.title,
        message: eventConfig.message,
        timestamp: timestamp,
      });

      const { title, variant } = eventConfig;

      // 发送 TUI toast 通知
      try {
        await ctx.client.tui.showToast({
          body: { title, message, variant, duration: 5000 },
        });
      } catch {
        // 静默忽略
      }

      // 执行事件特定的命令
      if (eventConfig.command) {
        await executeCommand(eventConfig.command, {
          eventType: event.type,
          title,
          message,
          variant,
        });
      }

      // ============================================
      // 发送消息给 Agent（带防循环机制）
      // ============================================
      if (eventConfig.sendToAgent && sessionId) {
        try {
          if (ctx.client?.session?.promptAsync) {
            // 检查 1：发送前立即检查最近的 Agent 消息是否包含 stopWord
            if (eventConfig.stopWord) {
              const recentMessage = recentAssistantMessages.get(sessionId) || '';
              if (recentMessage.includes(eventConfig.stopWord)) {
                // 发现 stopWord，跳过发送
                return;
              }
            }

            // 检查 2：最大触发次数限制
            const currentCount = triggerCounts.get(sessionId) || 0;
            const maxTriggers = eventConfig.maxTriggers ?? 10;
            if (currentCount >= maxTriggers) {
              return;
            }

            // 增加触发计数
            triggerCounts.set(sessionId, currentCount + 1);

            const agentMessage = eventConfig.agentMessage || message;
            const noReply = eventConfig.noReply ?? false;

            await ctx.client.session.promptAsync({
              path: { id: sessionId },
              body: {
                noReply: noReply,
                agent: eventConfig.agentName,
                parts: [{ type: 'text', text: agentMessage }],
              },
              query: { directory: ctx.directory },
            });
          }
        } catch {
          // 静默忽略发送错误
        }
      }
    },
  };
}

export default server;
