// Shell helpers: hotkey matching (ported from legacy/tests/hotkey-sequences.test.mjs), realtime
// payload parsing and the settings sidebar filter.
import { describe, expect, it, vi } from 'vitest'
import type { ShortcutDefinition } from '../../../app/types/shortcuts'
import { createHotkeyHandler, createSequenceState, findSequenceMatch, formatShortcutKeys, hasCommandModifier, isModifierKey } from '../../../app/utils/shortcuts/hotkeys'
import { getReconnectDelay, getRealtimeWebSocketUrl, parseNewMessageEvent } from '../../../app/utils/realtime/client'
import { legacySettingsValue, parseSettingsParam, settingsQuery } from '../../../app/utils/settings/modal'
import { settingsNavFor } from '../../../app/utils/settings/modal-nav'

const shortcut = (key: string, extra: Partial<ShortcutDefinition> = {}): ShortcutDefinition => ({ key, label: key, category: 'General', action: vi.fn(), ...extra })

describe('hotkey sequences', () => {
  const shortcuts = [shortcut('g i'), shortcut('g !'), shortcut('e')]

  it('matches a sequence when it ends the buffer', () => {
    expect(findSequenceMatch(['g', 'i'], shortcuts)).toBe(shortcuts[0])
    expect(findSequenceMatch(['j', 'g', 'i'], shortcuts)).toBe(shortcuts[0])
    expect(findSequenceMatch(['g', '!'], shortcuts)).toBe(shortcuts[1])
  })

  it('matches a lone key only when it is the whole buffer', () => {
    expect(findSequenceMatch(['e'], shortcuts)).toBe(shortcuts[2])
    expect(findSequenceMatch(['j', 'e'], shortcuts)).toBeUndefined()
    expect(findSequenceMatch([], shortcuts)).toBeUndefined()
  })

  it('treats modifier keys as modifiers', () => {
    for (const key of ['shift', 'control', 'alt', 'meta']) expect(isModifierKey(key)).toBe(true)
    expect(isModifierKey('g')).toBe(false)
  })

  it('leaves command-modifier combinations to the browser', () => {
    expect(hasCommandModifier({ metaKey: true, ctrlKey: false, altKey: false })).toBe(true)
    expect(hasCommandModifier({ metaKey: false, ctrlKey: true, altKey: false })).toBe(true)
    expect(hasCommandModifier({ metaKey: false, ctrlKey: false, altKey: true })).toBe(true)
    expect(hasCommandModifier({ metaKey: false, ctrlKey: false, altKey: false })).toBe(false)
  })
})

describe('hotkey handler', () => {
  const key = (value: string, init: Partial<KeyboardEvent> = {}) => ({
    key: value, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, target: null, preventDefault: vi.fn(), ...init,
  }) as unknown as KeyboardEvent

  it('runs sequences, single keys and Cmd+K, but not Cmd+C', () => {
    const goInbox = shortcut('g i')
    const compose = shortcut('c')
    const palette = shortcut('k', { modifiers: ['meta', 'ctrl'] })
    const { handle, reset } = createHotkeyHandler(() => [goInbox, compose, palette])
    handle(key('g'))
    handle(key('i'))
    expect(goInbox.action).toHaveBeenCalledOnce()
    handle(key('c', { metaKey: true }))
    expect(compose.action).not.toHaveBeenCalled()
    handle(key('c'))
    expect(compose.action).toHaveBeenCalledOnce()
    handle(key('k', { ctrlKey: true }))
    expect(palette.action).toHaveBeenCalledOnce()
    reset()
  })

  it('shares one sequence buffer, so "g !" on one listener does not also fire "!" on another', () => {
    const state = createSequenceState()
    const goSpam = shortcut('g !')
    const reportSpam = shortcut('!')
    const layout = createHotkeyHandler(() => [goSpam], state)
    const message = createHotkeyHandler(() => [reportSpam], state)
    const g = key('g')
    layout.handle(g)
    message.handle(g)
    const bang = key('!')
    message.handle(bang)
    layout.handle(bang)
    expect(goSpam.action).toHaveBeenCalledOnce()
    expect(reportSpam.action).not.toHaveBeenCalled()
    layout.reset()
    layout.dispose()
    message.dispose()
  })

  it('formats key caps for the cheat sheet', () => {
    expect(formatShortcutKeys({ key: 'k', modifiers: ['meta', 'ctrl'] }, 'Ctrl')).toEqual(['⌘', 'Ctrl', 'K'])
    expect(formatShortcutKeys({ key: 'g i' }, 'Ctrl')).toEqual(['G', 'I'])
  })
})

describe('realtime', () => {
  it('parses new-message events and rejects anything else', () => {
    expect(parseNewMessageEvent(JSON.stringify({ type: 'new_message', messageId: 'm', mailboxId: 'b', from: 'a@b.c', subject: 'Hi' })))
      .toEqual({ type: 'new_message', messageId: 'm', mailboxId: 'b', from: 'a@b.c', fromName: null, subject: 'Hi' })
    expect(parseNewMessageEvent(JSON.stringify({ type: 'revision', revision: '1' }))).toBeNull()
    expect(parseNewMessageEvent('not json')).toBeNull()
  })

  it('backs off exponentially up to 30 seconds', () => {
    expect(getReconnectDelay(0)).toBe(1000)
    expect(getReconnectDelay(3)).toBe(8000)
    expect(getReconnectDelay(10)).toBe(30000)
  })

  it('uses wss on https', () => {
    expect(getRealtimeWebSocketUrl({ protocol: 'https:', host: 'mail.example.test' })).toBe('wss://mail.example.test/api/realtime')
    expect(getRealtimeWebSocketUrl({ protocol: 'http:', host: 'localhost:8787' })).toBe('ws://localhost:8787/api/realtime')
  })
})

describe('settings modal', () => {
  const values = (options: { canManageMailboxes?: boolean, email?: boolean, query?: string } = {}) => settingsNavFor({
    t: key => key,
    query: options.query ?? '',
    isAppVisible: id => id !== 'app-email' || options.email !== false,
    canManageMailboxes: options.canManageMailboxes ?? false,
    plugins: [{ id: 'email-notes', title: 'Notes' }],
  }).flatMap(group => group.entries.flatMap(entry => [entry.value, ...entry.children.map(child => child.value)]))

  it('hides mailbox settings from users who cannot manage mailboxes', () => {
    expect(values()).not.toContain('mailboxes')
    expect(values({ canManageMailboxes: true })).toContain('mailboxes')
  })
  it('lists Email and its plugins only while Email is on', () => {
    expect(values()).toEqual(expect.arrayContaining(['inbox', 'inbox/rules', 'import-export', 'plugins/email-notes']))
    expect(values({ email: false })).not.toEqual(expect.arrayContaining(['inbox']))
    expect(values({ email: false })).not.toContain('import-export')
    expect(values({ email: false })).not.toContain('plugins/email-notes')
  })
  it('filters the menu by the search', () => {
    expect(new Set(values({ query: 'settings.nav.rules' }))).toEqual(new Set(['inbox/rules']))
  })
  it('reads old section names and addresses', () => {
    expect(parseSettingsParam('security')).toEqual({ section: 'credentials', sub: 'password', id: undefined })
    expect(parseSettingsParam('credentials%2Fapi-keys')).toEqual({ section: 'credentials', sub: 'api-keys', id: undefined })
    expect(parseSettingsParam('mailboxes/abc')).toEqual({ section: 'mailboxes', sub: undefined, id: 'abc' })
    // Upstream 24e2568: a plugin picked in the menu opens that plugin's page, not the first one.
    expect(parseSettingsParam('plugins/spam-lite')).toEqual({ section: 'plugins', sub: undefined, id: 'spam-lite' })
    expect(parseSettingsParam('nonsense').section).toBe('appearance')
    expect(parseSettingsParam('inbox/subscriptions/all/mbx_1')).toEqual({ section: 'inbox', sub: 'subscriptions', id: undefined, detail: 'all/mbx_1' })
    expect(legacySettingsValue('/settings/rules')).toBe('inbox/rules')
    expect(legacySettingsValue('/settings/groups/g1')).toBe('groups/g1')
    expect(legacySettingsValue('/settings')).toBe('appearance')
  })
  it('opens and closes the modal over the current query', () => {
    expect(settingsQuery({ q: 'x' }, 'inbox')).toEqual({ q: 'x', settings: 'inbox' })
    expect(settingsQuery({ q: 'x', settings: 'inbox' }, null)).toEqual({ q: 'x' })
  })
})

describe('sidebar reordering', async () => {
  const { moveItem, resolveLayout } = await import('~/utils/nav/reorder')
  it('keeps saved order, drops unknown ids and appends new ones', () => {
    expect(resolveLayout({ main: ['a', 'b', 'c'], more: ['d'] }, { main: ['c', 'x', 'a'], more: ['b', 'c'] }))
      .toEqual({ main: ['c', 'a'], more: ['b', 'd'] })
  })
  it('moves an item between lists', () => {
    expect(moveItem({ main: ['a', 'b'], more: ['c'] }, 'a', 'more', 'c')).toEqual({ main: ['b'], more: ['a', 'c'] })
    expect(moveItem({ main: ['a', 'b'], more: ['c'] }, 'c', 'main', null)).toEqual({ main: ['a', 'b', 'c'], more: [] })
  })
})
