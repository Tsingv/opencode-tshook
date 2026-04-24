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
// 日志功能
// ============================================

let logFilePath: string | null = null;
let debugConfig: DebugConfig | undefined = undefined;

function initLogger(directory: string, config: DebugConfig | undefined): void {
  debugConfig = config;
  if (config?.enabled) {
    logFilePath = path.join(directory, '.opencode', 'tshook.log');
    // 写入启动标记
    const timestamp = new Date().toISOString();
    try {
      fs.appendFileSync(logFilePath, `\n[${timestamp}] === TSHook Started ===\n`);
    } catch {
      logFilePath = null;
    }
  }
}

function log(message: string): void {
  // 只有 debug.enabled 为 true 时才记录日志
  if (!debugConfig?.enabled) {
    return;
  }
  
  const timestamp = new Date().toISOString();
  const logLine = `[${timestamp}] ${message}\n`;
  
  // 写入日志文件
  if (logFilePath) {
    try {
      fs.appendFileSync(logFilePath, logLine);
    } catch {
      // 写入失败时静默处理
    }
  }
}

// ============================================
// 配置类型定义
// ============================================

interface EventActions {
  toast?: boolean;
  command?: boolean;
  agent?: boolean;
}

interface EventConfig {
  enabled: boolean;
  actions?: EventActions;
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
  showVerificationToast?: boolean;
}

interface DebugConfig {
  enabled?: boolean;  // 统一控制：toast 显示 + 日志文件记录
  showStopWordMatch?: boolean;
  showMessageCapture?: boolean;
  showLoopPrevention?: boolean;
}

interface GlobalConfig {
  messageTemplate: string;
  showVerificationToast?: boolean;
  debug?: DebugConfig;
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

  // 初始化日志（如果启用了 debug）
  initLogger(ctx.directory, config.global?.debug);
  log(`[TSHook] Plugin loaded, debug.enabled: ${config.global?.debug?.enabled || false}`);

  if (config.enabled === false) {
    return {};
  }

  // 缓存最近的 Agent 消息（按 session，包含时间戳和事件类型）
  const recentAssistantMessages = new Map<string, { content: string; timestamp: number; eventType: string; messageId?: string }>();
  // 触发计数器（按 session）
  const triggerCounts = new Map<string, number>();
  // 最近一次基于哪条 assistant 消息触发过检查（按 session）
  const lastTriggeredMessageIds = new Map<string, string>();
  // 标记因错误/停止而进入 idle 的 session（按 session）
  const errorStoppedSessions = new Set<string>();

  // 清理 session 的所有状态
  const clearSessionState = (sessionId: string) => {
    recentAssistantMessages.delete(sessionId);
    triggerCounts.delete(sessionId);
    lastTriggeredMessageIds.delete(sessionId);
    errorStoppedSessions.delete(sessionId);
  };

  // 获取所有已启用事件的 stopWord
  const getAllStopWords = (): string[] => {
    const stopWords: string[] = [];
    for (const eventName in config.events) {
      const eventConfig = config.events[eventName];
      if (eventConfig.enabled && eventConfig.stopWord) {
        stopWords.push(eventConfig.stopWord);
      }
    }
    return stopWords;
  };

  // 检查消息是否包含任何 stopWord
  const messageContainsStopWord = (message: string): boolean => {
    const stopWords = getAllStopWords();
    return stopWords.some(word => message.includes(word));
  };

  // 获取 session 的最近消息（带时效性检查，默认60秒内有效）
  const getRecentMessage = (sessionId: string, maxAgeMs: number = 60000): { content: string; eventType: string; messageId?: string } | null => {
    const record = recentAssistantMessages.get(sessionId);
    if (!record) return null;
    
    const now = Date.now();
    if (now - record.timestamp > maxAgeMs) {
      // 消息太旧，清除并返回空
      recentAssistantMessages.delete(sessionId);
      return null;
    }
    
    return { content: record.content, eventType: record.eventType, messageId: record.messageId };
  };

  // 发送调试信息 toast（根据 debug 配置决定）
  const showDebugToast = async (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'success' | 'error' = 'info'
  ) => {
    const debugConfig = config.global?.debug;
    // 如果 debug 未启用或未配置，不显示
    if (!debugConfig?.enabled) {
      return;
    }
    try {
      await ctx.client.tui.showToast({
        body: { title, message, variant, duration: 5000 },
      });
    } catch {
      // 静默忽略
    }
  };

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
      // 全局事件记录：记录所有事件（用于分析）
      // ============================================
      if (config.global?.debug?.enabled) {
        const props = event.properties || {};
        const propsKeys = Object.keys(props);
        
        // 提取可能有内容的字段（递归查找）
        const findPotentialContent = (obj: any, depth: number = 0): Record<string, string> => {
          const results: Record<string, string> = {};
          if (!obj || typeof obj !== 'object' || depth > 3) return results;
          
          for (const [key, value] of Object.entries(obj)) {
            if (typeof value === 'string' && value.length > 0) {
              results[key] = value.substring(0, 200);
            } else if (Array.isArray(value) && key === 'parts') {
              // 特殊处理 parts 数组
              value.forEach((part: any, idx: number) => {
                if (part?.text) results[`parts[${idx}].text`] = String(part.text).substring(0, 200);
                if (part?.content) results[`parts[${idx}].content`] = String(part.content).substring(0, 200);
              });
            } else if (typeof value === 'object' && value !== null) {
              const nested = findPotentialContent(value, depth + 1);
              Object.entries(nested).forEach(([k, v]) => {
                results[`${key}.${k}`] = v;
              });
            }
          }
          return results;
        };
        
        const contentFields = findPotentialContent(props);
        const contentSummary = Object.entries(contentFields)
          .map(([k, v]) => `${k}="${v.substring(0, 50)}${v.length > 50 ? '...' : ''}"`)
          .join(', ');
        
        log(`[TSHook] [EVENT] ${event.type}`);
        log(`[TSHook] [EVENT] SessionID: ${sessionId || 'none'}`);
        log(`[TSHook] [EVENT] Properties keys: ${propsKeys.join(', ')}`);
        if (contentSummary) {
          log(`[TSHook] [EVENT] Content fields: ${contentSummary.substring(0, 500)}`);
        }
        log(`[TSHook] [EVENT] Full properties: ${JSON.stringify(props, null, 2).substring(0, 1500)}`);
        log(`[TSHook] [EVENT] ---`);
      }

      // ============================================
      // 处理 Session 生命周期事件：清理状态
      if (event.type === 'session.resumed' && sessionId) {
        lastTriggeredMessageIds.delete(sessionId);
        errorStoppedSessions.delete(sessionId);
        return;
      }

      if (event.type === 'session.stopped' && sessionId) {
        clearSessionState(sessionId);
        return;
      }

      // 标记因错误/停止而进入 idle 的 session
      // 用户按 ESC 停止后会触发 session.error，随后会进入 session.idle
      // 此时应跳过 idle 的自动操作，避免在手动停止后继续执行
      if (event.type === 'session.error' && sessionId) {
        errorStoppedSessions.add(sessionId);
      }

      // session 进入 retry 状态时同样跳过后续 idle 的自动操作
      if (event.type === 'session.status' && sessionId) {
        const statusType = (event.properties as any)?.status?.type;
        if (statusType === 'retry') {
          errorStoppedSessions.add(sessionId);
        }
      }

      // ============================================
      // 诊断模式：显示所有事件类型（临时调试用）
      // ============================================
      // 只监听 message.part.updated，通过 part.time.end 判断 assistant 完成
      if (event.type === 'message.part.updated' && sessionId) {
        // 任何消息活动（user 或 assistant）都表明 session 已恢复活跃
        // 清除 error/stop 标记，允许后续 idle 正常触发
        errorStoppedSessions.delete(sessionId);

        const part = (event.properties as any)?.part;
        
        if (!part || typeof part !== 'object') {
          return;
        }
        
        // 判断是否是 assistant 的完成消息：part.time.end 存在
        const hasTimeEnd = part.time && typeof part.time === 'object' && part.time.end;
        
        if (!hasTimeEnd) {
          // 用户消息或未完成的消息，跳过
          log(`[TSHook] 跳过: messageID=${part.messageID}, 无 time.end`);
          return;
        }
        
        // 只处理 type === 'text' 的内容
        if (part.type !== 'text') {
          log(`[TSHook] 跳过: type=${part.type}, 非 text 类型`);
          return;
        }
        
        // 提取消息内容
        const messageContent = part.text;
        if (!messageContent || typeof messageContent !== 'string') {
          log(`[TSHook] 跳过: messageID=${part.messageID}, 无 text 内容`);
          return;
        }
        
        // 过滤 think 标签
        const filteredContent = messageContent
          .replace(/<think>[\s\S]*?<\/think>/gi, '')
          .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
          .trim();
        
        log(`[TSHook] ✓ 捕获 Assistant 消息: messageID=${part.messageID}, text=${filteredContent.substring(0, 100)}`);
        
        // Debug: 显示捕获到的消息
        if (config.global?.debug?.showMessageCapture) {
          await showDebugToast(
            '🐛 [Debug] 捕获消息',
            `messageID: ${part.messageID}\n内容: ${filteredContent.substring(0, 80)}`,
            'info'
          );
        }
        
        // 保存消息
        recentAssistantMessages.set(sessionId, {
          content: filteredContent,
          timestamp: Date.now(),
          eventType: event.type,
          messageId: part.messageID
        });
        
        // 检查 stopWord
        const hasStopWord = messageContainsStopWord(filteredContent);
        if (hasStopWord) {
          const matchedStopWord = getAllStopWords().find(word => filteredContent.includes(word));
          log(`[TSHook] ✓ 匹配到 stopWord: ${matchedStopWord}`);
          
          if (matchedStopWord && config.global?.debug?.showStopWordMatch) {
            await showDebugToast(
              '🐛 [Debug] StopWord 匹配',
              `messageID: ${part.messageID}\n匹配: ${matchedStopWord}`,
              'success'
            );
          }
        }
        
        return;
      }

      const eventConfig = config.events[event.type];

      // 如果事件未配置或未启用，直接返回
      if (!eventConfig || eventConfig.enabled === false) {
        return;
      }

      // 如果 session 因错误/停止（如用户按 ESC）而进入 idle，跳过执行操作
      // 这是为了防止手动停止后继续触发自动验证/操作
      // 注意：flag 不由 idle 清除，而是由 message.part.updated（新消息活动）清除
      if (event.type === 'session.idle' && sessionId && errorStoppedSessions.has(sessionId)) {
        log(`[TSHook] 跳过 session.idle：session ${sessionId} 由 session.error/stop 触发`);
        return;
      }

      // 获取功能开关（默认全部启用以兼容旧配置）
      const actions = eventConfig.actions || {
        toast: true,
        command: true,
        agent: eventConfig.sendToAgent || false
      };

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
      if (actions.toast !== false) {
        try {
          await ctx.client.tui.showToast({
            body: { title, message, variant, duration: 5000 },
          });
        } catch {
          // 静默忽略
        }
      }

      // 执行事件特定的命令
      if (actions.command !== false && eventConfig.command) {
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
      if (actions.agent !== false && sessionId) {
        try {
          if (ctx.client?.session?.promptAsync) {
            // 检查 1：发送前立即检查最近的 Agent 消息是否包含 stopWord
            if (eventConfig.stopWord) {
              const recentRecord = getRecentMessage(sessionId);
              if (recentRecord && messageContainsStopWord(recentRecord.content)) {
                // stopWord 检测提示已在消息捕获时显示，这里直接返回
                return;
              }
            }

            // 检查 2：同一条 assistant 最终消息只触发一次，避免重复进入检查流程
            const recentRecord = getRecentMessage(sessionId);
            if (recentRecord?.messageId) {
              const lastTriggeredMessageId = lastTriggeredMessageIds.get(sessionId);
              if (lastTriggeredMessageId === recentRecord.messageId) {
                if (config.global?.debug?.showLoopPrevention) {
                  await showDebugToast(
                    '🐛 [Debug] 循环预防',
                    `同一条消息已触发过检查，跳过重复触发`,
                    'warning'
                  );
                }
                return;
              }
            }

            // 检查 3：最大触发次数限制
            const currentCount = triggerCounts.get(sessionId) || 0;
            const maxTriggers = eventConfig.maxTriggers ?? 10;
            if (currentCount >= maxTriggers) {
              // 根据 debug 配置显示循环预防信息
              if (config.global?.debug?.showLoopPrevention) {
                await showDebugToast(
                  '🐛 [Debug] 达到上限',
                  `已达最大次数 ${maxTriggers}，停止验证`,
                  'warning'
                );
              }
              return;
            }

            // 增加触发计数
            triggerCounts.set(sessionId, currentCount + 1);
            if (recentRecord?.messageId) {
              lastTriggeredMessageIds.set(sessionId, recentRecord.messageId);
            }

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
          // 静默忽略发送失败
        }
      }
    },
  };
}

export default server;
