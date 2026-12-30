<script setup lang="ts">
// The time and copy button under a chat message, shown on hover. The row keeps its height while hidden,
// so the chat does not jump. Ported from upstream's MessageActions in src/components/agent/agent-turn.tsx.
import { useIntervalFn } from '@vueuse/core'
import { agentChatTime } from '~/utils/agent/agent-utils'

const props = defineProps<{ align: 'start' | 'end', when?: string, text: string, busy?: boolean, rewritable?: boolean, canRewrite?: boolean }>()
const emit = defineEmits<{ edit: [], regenerate: [] }>()
const { t } = useLanguage()
const { copy, copiedValue } = useCopy()
// Re-read every minute so "Just now" moves on.
const now = ref(Date.now())
useIntervalFn(() => { now.value = Date.now() }, 60_000)

const time = computed(() => {
  const value = agentChatTime(props.when, now.value)
  if (!value) return null
  if (value.kind === 'now') return { label: t('agent.message.justNow'), full: value.full }
  if (value.kind === 'minutes') return { label: t(value.n === 1 ? 'agent.message.minuteAgo' : 'agent.message.minutesAgo', { n: value.n ?? 0 }), full: value.full }
  if (value.kind === 'hours') return { label: t(value.n === 1 ? 'agent.message.hourAgo' : 'agent.message.hoursAgo', { n: value.n ?? 0 }), full: value.full }
  return { label: value.full, full: value.full }
})
const copied = computed(() => !!props.text && copiedValue.value === props.text)
</script>

<template>
  <div
    class="flex h-7 items-center gap-0.5"
    :class="[
      align === 'end' ? 'justify-end' : 'justify-start',
      busy ? 'pointer-events-none opacity-0' : 'opacity-0 transition-opacity group-hover/message:opacity-100 group-focus-within/message:opacity-100 [@media(hover:none)]:opacity-100',
    ]"
  >
    <span v-if="time" class="px-1 text-xs text-muted" :title="time.full">{{ time.label }}</span>
    <UTooltip :text="copied ? t('agent.message.copied') : t('agent.message.copy')">
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
        :aria-label="copied ? t('agent.message.copied') : t('agent.message.copy')"
        :disabled="!text"
        @click="copy(text)"
      />
    </UTooltip>
    <template v-if="rewritable">
      <UTooltip :text="canRewrite !== false ? t('agent.message.edit') : t('agent.message.editLater')">
        <UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-pencil" :aria-label="t('agent.message.edit')" :disabled="busy || canRewrite === false" @click="emit('edit')" />
      </UTooltip>
      <UTooltip :text="t('agent.message.regenerate')">
        <UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-refresh-cw" :aria-label="t('agent.message.regenerate')" :disabled="busy || canRewrite === false" @click="emit('regenerate')" />
      </UTooltip>
    </template>
  </div>
</template>
