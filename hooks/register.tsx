import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Limit, Usage, Warned } from '../types'
import { ALERT_AT, bar, formatReset, label, tone } from './format'

const usage = atom({ plugin: 'usage-bar', key: 'usage' } as const, null as Usage | null)
const warned = atom({ plugin: 'usage-bar', key: 'warned' } as const, [] as Warned)

type Reading = {
  context: { percent?: number; tokens?: number; window: number }
  rateLimits: readonly { kind: string; percentUsed: number; resetsAt?: string }[]
}

// the engine's percent when it gives one, else the tokens over the window
const contextPercent = ({ percent, tokens, window }: Reading['context']) =>
  percent ?? (tokens !== undefined && window > 0 ? (tokens / window) * 100 : undefined)

const toUsage = (reading: Reading): Usage => ({
  limits: reading.rateLimits.map(({ kind, percentUsed, resetsAt }) => ({ kind, percent: percentUsed, resetsAt })),
  contextPercent: contextPercent(reading.context),
})

// toast a window the first time it passes the threshold; forget it once it drops back
async function warnPastThreshold($: any, limits: Limit[]) {
  const before = await read($, warned)
  const over = limits.filter(limit => limit.percent >= ALERT_AT).map(limit => limit.kind)
  for (const limit of limits) {
    if (over.includes(limit.kind) && !before.includes(limit.kind)) {
      $.ui.toast(`사용 제한 ${label(limit.kind)} ${limit.percent}% — 리셋 전까지 아껴 쓰세요`)
    }
  }
  await update($, warned, () => over)
}

export const register: Register = on => {
  // a reload starts the module over: pick up the figures the session already has
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const reading = await $.session.usage()
    if (reading.rateLimits.length > 0) await update($, usage, () => toUsage(reading))

    return started
  })

  on('session.measure', async ($, e, next) => {
    const now = toUsage(e)
    await update($, usage, () => now)
    await warnPastThreshold($, now.limits)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const current = await read($, usage)
    if (e.props.hasSurvey || current === null || current.limits.length === 0) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const now = await $.clock.now()

    return (
      <Box flexDirection="row">
        {current.limits.map((limit, i) => {
          const reset = limit.resetsAt === undefined ? undefined : formatReset(limit.resetsAt, now)

          return (
            <Box key={limit.kind}>
              <Text color={tone(limit.percent)}>
                {`${i > 0 ? ' · ' : ''}${label(limit.kind)} ${bar(limit.percent)} ${limit.percent}%`}
                {reset === undefined ? '' : ` (${reset} 리셋)`}
              </Text>
            </Box>
          )
        })}
        {current.contextPercent !== undefined && (
          <Box key="context">
            <Text color={tone(current.contextPercent)}>{` · ctx ${bar(current.contextPercent)} ${Math.round(current.contextPercent)}%`}</Text>
          </Box>
        )}
      </Box>
    )
  })
}
