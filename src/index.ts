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

  return {
    event: async ({ event }: { event: { type: string; properties?: Record<string, unknown> } }) => {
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
    },
  };
}

export default server;
