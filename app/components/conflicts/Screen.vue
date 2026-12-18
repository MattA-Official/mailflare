<script setup lang="ts">
// One screen for every conflict: the problem, the options with the recommended one marked, and nothing happens
// until each conflict has an answer. Ported from upstream's src/components/conflicts/conflict-screen.tsx (0.6.0).
import type { PreviewConflict, PreviewOptionId } from '#lib/backups/preview'

const props = withDefaults(defineProps<{
  conflicts: Pick<PreviewConflict, 'id' | 'message' | 'options'>[]
  confirmLabel: string
  busy?: boolean
  /** Option ids that end the flow without changing anything. */
  stops?: string[]
}>(), { busy: false, stops: () => ['cancel', 'fix-first'] })
const emit = defineEmits<{ confirm: [decisions: Record<string, PreviewOptionId>], cancel: [] }>()

const { t } = useLanguage()
const decisions = ref<Record<string, PreviewOptionId>>({})
const stopping = computed(() => props.conflicts.some(conflict => props.stops.includes(decisions.value[conflict.id] ?? '')))
const answered = computed(() => props.conflicts.every(conflict => decisions.value[conflict.id]))
const itemsOf = (conflict: Pick<PreviewConflict, 'options'>) => conflict.options.map(option => ({
  value: option.id,
  label: option.recommended ? `${option.label} ${t('conflicts.recommended')}` : option.label,
}))

function choose(id: string, value: unknown) {
  decisions.value = { ...decisions.value, [id]: value as PreviewOptionId }
}
</script>

<template>
  <div class="space-y-4">
    <UFormField v-for="conflict in conflicts" :key="conflict.id" :label="conflict.message" class="rounded-lg border border-default p-3">
      <URadioGroup :model-value="decisions[conflict.id]" :items="itemsOf(conflict)" class="mt-2" @update:model-value="value => choose(conflict.id, value)" />
    </UFormField>
    <UAlert v-if="stopping" color="warning" variant="subtle" :description="t('conflicts.nothingChanges')" />
    <div class="flex justify-end gap-2">
      <UButton color="neutral" variant="outline" :label="t('conflicts.cancel')" :disabled="busy" @click="emit('cancel')" />
      <UButton :label="stopping ? t('conflicts.close') : confirmLabel" :loading="busy" :disabled="busy || !answered" @click="stopping ? emit('cancel') : emit('confirm', decisions)" />
    </div>
  </div>
</template>
