<script setup lang="ts">
// Number box with its unit (MB, days) over the right edge and an optional warning icon beside the
// unit. Ported from legacy/src/app/(admin)/general/unit-input.tsx.
defineProps<{ id: string, unit: string, warning?: string, min?: string | number, max?: string | number, step?: string | number, disabled?: boolean }>()
const model = defineModel<string>({ required: true })
const emit = defineEmits<{ blur: [] }>()
</script>

<template>
  <UInput
    :id="id"
    v-model="model"
    type="number"
    inputmode="decimal"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    required
    class="w-36"
    :ui="{ base: '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none' }"
    @blur="emit('blur')"
  >
    <template #trailing>
      <span class="flex items-center gap-2">
        <UTooltip v-if="warning" :text="warning">
          <UIcon name="i-lucide-triangle-alert" class="size-4 text-warning" :aria-label="warning" />
        </UTooltip>
        <span class="text-sm text-muted">{{ unit }}</span>
      </span>
    </template>
  </UInput>
</template>
