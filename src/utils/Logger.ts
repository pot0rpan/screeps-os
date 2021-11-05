import { isPserver, isSim } from '.';

declare global {
  interface Memory {
    logLevel: LogLevel;
  }
}

type LogLevel = 'error' | 'warn' | 'info' | 'debug';

const logLevels: { [type in LogLevel]: { level: number; color: string } } = {
  error: { level: 0, color: '#ff4488' },
  warn: { level: 1, color: '#ff8844' },
  info: { level: 2, color: '#ffffff' },
  debug: { level: 3, color: '#ff4444' },
};

export class Logger {
  private prefix: string;

  constructor(prefix: string) {
    this.prefix = prefix;

    if (!Memory.logLevel) {
      Memory.logLevel = isSim() || isPserver() ? 'debug' : 'info';
    }
  }

  private get level(): LogLevel {
    return Memory.logLevel;
  }

  private log(color: string, ...args: any[]): void {
    console.log(
      '<span style="color:' + color + '">',
      '[' + this.prefix + ']',
      ...args,
      '</span>'
    );
  }

  private shouldLog(level: LogLevel): boolean {
    return logLevels[level].level <= logLevels[this.level].level;
  }

  public debug(...args: any[]): void {
    if (this.shouldLog('debug')) this.log(logLevels.debug.color, ...args);
  }

  public info(...args: any[]): void {
    if (this.shouldLog('info')) this.log(logLevels.info.color, ...args);
  }

  public warn(...args: any[]): void {
    if (this.shouldLog('warn')) this.log(logLevels.warn.color, ...args);
  }

  public error(...args: any[]): void {
    if (this.shouldLog('error')) this.log(logLevels.error.color, ...args);
  }
}
