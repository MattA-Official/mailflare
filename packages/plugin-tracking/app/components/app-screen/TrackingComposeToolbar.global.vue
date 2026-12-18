<script setup lang="ts">
// Whether this message carries a read-receipt pixel: the read-receipt plugin's `compose.toolbar` slot (upstream's
// packages/plugin-tracking/src/components/track-toggle.tsx, 0.6.0). Starts from the account default (Settings →
// Inbox → Compose); toggling it only affects this message.
import { getCachedComposePreferences, loadComposePreferences } from '~/utils/compose/compose-preferences'

const props = defineProps<{ options: Record<string, unknown>, disabled?: boolean, buttonClass?: string }>()
const emit = defineEmits<{ setOption: [key: string, value: unknown] }>()
const { t } = useLanguage()

const accountDefault = ref<boolean | null>(getCachedComposePreferences()?.trackOpensDefault ?? null)
const choice = computed(() => (typeof props.options.trackOpens === 'boolean' ? props.options.trackOpens : null))
const enabled = computed(() => choice.value ?? accountDefault.value ?? false)

onMounted(() => {
  void loadComposePreferences().then((preferences) => { accountDefault.value = preferences.trackOpensDefault }).catch(() => undefined)
})
// The default has to travel with the message too.
watch([choice, accountDefault], ([picked, fallback]) => {
  if (picked === null && fallback !== null) emit('setOption', 'trackOpens', fallback)
}, { immediate: true })
</script>

<template>
  <UTooltip :text="enabled ? t('compose.trackOpensOn') : t('compose.trackOpensOff')">
    <button
      type="button"
      :aria-label="t('compose.trackOpens')"
      :aria-pressed="enabled"
      :disabled="disabled"
      :class="[buttonClass, enabled ? 'text-primary' : 'text-muted hover:text-highlighted']"
      @click="emit('setOption', 'trackOpens', !enabled)"
    >
      <UIcon :name="enabled ? 'i-lucide-eye' : 'i-lucide-eye-off'" class="size-4" />
    </button>
  </UTooltip>
</template>
