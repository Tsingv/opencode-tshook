/**
 * TSHook Plugin - Main Entry Point
 * 
 * This is the main plugin file that gets compiled to dist/index.js
 * OpenCode loads this via package.json "main": "./dist/index.js"
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// Default events to listen for
const DEFAULT_EVENTS = [
  'session.idle',
  'session.completed',
  'session.stopped',
  'session.error',
  'background.completed',
  'background.error',
];

// Default configuration
const DEFAULT_CONFIG = {
  enabled: true,
  events: DEFAULT_EVENTS,
  notifications: {
    desktop: true,
    sound: false,
    webhook: '',
    command: '',
  },
  messageTemplate: '🤖 Agent Status: {status}\n\n{message}\n\n⏰ {timestamp}',
};

// Load configuration from file
function loadConfig(directory: string) {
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
        return { ...DEFAULT_CONFIG, ...userConfig };
      }
    } catch {
      // Silently ignore config loading errors
    }
  }

  return DEFAULT_CONFIG;
}

// Send desktop notification
async function sendDesktopNotification(title: string, message: string, sound = false) {
  const platform = os.platform();

  try {
    switch (platform) {
      case 'darwin': {
        const escapedTitle = title.replace(/"/g, '\\"');
        const escapedMessage = message.replace(/"/g, '\\"');
        const script = `display notification "${escapedMessage}" with title "${escapedTitle}"`;
        await execAsync(`osascript -e '${script}'`);
        if (sound) {
          await execAsync('afplay /System/Library/Sounds/Glass.aiff');
        }
        break;
      }
      
      case 'linux': {
        const escapedTitle = title.replace(/"/g, '\\"');
        const escapedMessage = message.replace(/"/g, '\\"');
        const urgency = sound ? 'critical' : 'normal';
        try {
          await execAsync(`notify-send -u ${urgency} "${escapedTitle}" "${escapedMessage}"`);
        } catch {
          // Silently ignore
        }
        break;
      }
      
      case 'win32': {
        const psScript = `
Add-Type -AssemblyName System.Windows.Forms
$balloon = New-Object System.Windows.Forms.NotifyIcon
$path = (Get-Process -id $pid).Path
$balloon.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon($path)
$balloon.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
$balloon.BalloonTipText = "${message.replace(/"/g, '\`"')}"
$balloon.BalloonTipTitle = "${title.replace(/"/g, '\`"')}"
$balloon.Visible = $true
$balloon.ShowBalloonTip(5000)
Start-Sleep -Milliseconds 6000
$balloon.Dispose()
`;
        try {
          await execAsync(`powershell -Command "${psScript}"`);
        } catch {
          // Silently ignore
        }
        break;
      }
    }
  } catch {
    // Silently ignore all notification errors
  }
}

// Build notification message
function buildNotificationMessage(
  eventType: string,
  properties: Record<string, unknown> | undefined,
  template?: string
): { title: string; message: string; variant: string } {
  let message: string;
  let variant = 'info';

  switch (eventType) {
    case 'session.idle':
      message = 'Agent has gone idle and is waiting for input';
      variant = 'warning';
      break;
    
    case 'session.completed':
      message = 'Task completed successfully!';
      variant = 'success';
      break;
    
    case 'session.stopped':
      message = 'Session was stopped by user';
      variant = 'warning';
      break;
    
    case 'session.error':
      message = `Error occurred: ${properties?.error || 'Unknown error'}`;
      variant = 'error';
      break;
    
    case 'background.completed':
      message = `Background task completed: ${properties?.taskName || properties?.taskId || 'Task'}`;
      variant = 'success';
      break;
    
    case 'background.error':
      message = `Background task failed: ${properties?.error || 'Unknown error'}`;
      variant = 'error';
      break;
    
    default:
      message = `Event: ${eventType}`;
  }

  if (template) {
    message = template
      .replace(/\{status\}/g, eventType)
      .replace(/\{message\}/g, message)
      .replace(/\{timestamp\}/g, new Date().toISOString());
  }

  return { title: '🤖 Agent Update', message, variant };
}

// Main plugin function - exported for OpenCode
export async function server(ctx: any) {
  const config = loadConfig(ctx.directory);
  
  if (config.enabled === false) {
    return {};
  }

  return {
    // Event hook - handles session lifecycle events
    event: async ({ event }: { event: { type: string; properties?: Record<string, unknown> } }) => {
      const eventsToListen = config.events || DEFAULT_EVENTS;
      
      if (!eventsToListen.includes(event.type)) {
        return;
      }

      const { title, message, variant } = buildNotificationMessage(
        event.type,
        event.properties,
        config.messageTemplate
      );

      const notifications = config.notifications || {};

      // Send TUI toast notification via client
      if (notifications.desktop !== false) {
        try {
          await ctx.client.tui.showToast({
            body: { title, message, variant, duration: 5000 },
          });
        } catch {
          // Silently ignore toast errors
        }
      }

      // Send desktop notification
      if (notifications.desktop !== false) {
        await sendDesktopNotification(title, message, notifications.sound);
      }
    },
  };
}

// Also export as default for CommonJS compatibility
export default server;
