import { expect, mock, test } from 'claude-code/testing'

import { bar, formatReset, label, row, tone } from './format'

const BAND = { plugin: 'usage-bar', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: false } as never } as const

// 2026-10-16 03:00 UTC = 12:00 KST
const NOW = Date.UTC(2026, 9, 16, 3, 0)

const measure = (
  limits: { kind: string; percentUsed: number; resetsAt?: string }[],
  percent?: number,
  tokens?: number,
) => ({
  context: { window: 200000, percent, tokens },
  rateLimits: limits,
  changed: ['rateLimits'],
}) as never

// the engine beneath the plugin: an empty band, and measurements echoed back
function fakeEngine(on: any, toasts: string[] = []) {
  mock.clock(on, { now: NOW })
  on('ui.render', () => h('Box', {}))
  on('session.measure', (_$: unknown, e: { changed: string[] }) => ({ changed: e.changed }))
  on('ui.toast', (_$: unknown, e: { text: string }) => {
    toasts.push(e.text)

    return { value: undefined }
  })
}

test('bar fills by tenths', () => {
  expect(bar(0)).toBe('░░░░░░░░░░')
  expect(bar(62)).toBe('██████░░░░')
  expect(bar(100)).toBe('██████████')
  expect(bar(130)).toBe('██████████')
})

test('tone is success below 70, warning from 70, error from 90', () => {
  expect(tone(0)).toBe('success')
  expect(tone(69.9)).toBe('success')
  expect(tone(70)).toBe('warning')
  expect(tone(90)).toBe('error')
})

test('a reset within a day reads as a KST time, later ones as a date', () => {
  expect(formatReset('2026-10-16T06:30:00Z', NOW)).toBe('15:30')
  expect(formatReset('2026-10-16T15:05:00Z', NOW)).toBe('00:05')
  expect(formatReset('2026-10-20T01:00:00Z', NOW)).toBe('10/20')
  expect(formatReset('not a date', NOW)).toBeUndefined()
})

test('a row lines up its name, bar and percent', () => {
  expect(row('5h', 62)).toBe('5h  ██████░░░░  62%')
  expect(row('ctx', 7.4)).toBe('ctx ░░░░░░░░░░   7%')
  expect(row('7d', 100)).toBe('7d  ██████████ 100%')
})

test('windows get short names', () => {
  expect(label('five_hour')).toBe('5h')
  expect(label('seven_day')).toBe('7d')
  expect(label('spend_limit')).toBe('spend_limit')
})

test('no band before the first reading', async ($, on) => {
  fakeEngine(on)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ key: 'five_hour' })).toBeUndefined()
    await ui.unmount()
  }
})

test('a measurement draws each window and the context', async ($, on) => {
  fakeEngine(on)
  await $.session.measure(measure([
    { kind: 'five_hour', percentUsed: 62, resetsAt: '2026-10-16T06:30:00Z' },
    { kind: 'seven_day', percentUsed: 31 },
  ], 40))

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const five = await ui.find({ key: 'five_hour' })
    expect(five?.text).toContain('5h')
    expect(five?.text).toContain('5h  ██████░░░░  62%  15:30 리셋')
    expect((await ui.find({ key: 'seven_day' }))?.text).toContain('31%')
    expect((await ui.find({ key: 'context' }))?.text).toContain('ctx ████░░░░░░  40%')
    await ui.unmount()
  }
})

test('the band yields to a survey', async ($, on) => {
  fakeEngine(on)
  await $.session.measure(measure([{ kind: 'five_hour', percentUsed: 10 }]))

  const ui = await $.ui.mount({ ...BAND, props: { hasSurvey: true, isWorking: false } as never, surface: 'terminal' })
  expect(await ui.find({ key: 'five_hour' })).toBeUndefined()
  await ui.unmount()
})

test('crossing 90% toasts once per window until it drops back', async ($, on) => {
  const toasts: string[] = []
  fakeEngine(on, toasts)

  await $.session.measure(measure([{ kind: 'five_hour', percentUsed: 85 }]))
  await $.session.measure(measure([{ kind: 'five_hour', percentUsed: 91 }]))
  await $.session.measure(measure([{ kind: 'five_hour', percentUsed: 95 }]))
  expect(toasts).toHaveLength(1)
  expect(toasts[0]).toContain('5h')

  await $.session.measure(measure([{ kind: 'five_hour', percentUsed: 3 }]))
  await $.session.measure(measure([{ kind: 'five_hour', percentUsed: 92 }]))
  expect(toasts).toHaveLength(2)
})

test('the context percent is worked out from tokens when none is reported', async ($, on) => {
  fakeEngine(on)
  await $.session.measure(measure([{ kind: 'five_hour', percentUsed: 10 }], undefined, 80000))

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ key: 'context' }))?.text).toContain('ctx ████░░░░░░  40%')
  await ui.unmount()
})

test('every figure is coloured by how full it is', async ($, on) => {
  fakeEngine(on)
  await $.session.measure(measure([
    { kind: 'five_hour', percentUsed: 12 },
    { kind: 'seven_day', percentUsed: 75 },
  ], 95))

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const colorOf = async (key: string) => {
    const box = await ui.find({ key })
    const text = (box?.children as { props?: { color?: string } }[] | undefined)?.find(child => child.props)

    return text?.props?.color
  }
  expect(await colorOf('five_hour')).toBe('success')
  expect(await colorOf('seven_day')).toBe('warning')
  expect(await colorOf('context')).toBe('error')
  await ui.unmount()
})

test('the figures stack one per line', async ($, on) => {
  fakeEngine(on)
  await $.session.measure(measure([
    { kind: 'five_hour', percentUsed: 62 },
    { kind: 'seven_day', percentUsed: 31 },
  ], 40))

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  const [band] = await ui.findAll({})
  expect(band?.props.flexDirection).toBe('column')
  await ui.unmount()
})
