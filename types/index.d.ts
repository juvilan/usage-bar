export type Limit = { kind: string; percent: number; resetsAt?: string }
export type Usage = { limits: Limit[]; contextPercent?: number }
// windows already warned about past the threshold, by kind
export type Warned = string[]

declare module 'claude-code' {
  interface PluginState {
    'usage-bar': { usage: Usage | null; warned: Warned }
  }
}
