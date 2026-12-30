<script setup lang="ts">
// One setting as two columns, as upstream's SettingRow (design-system/patterns/field.tsx): title and
// description on the left, the control on the right, both top-aligned. Stacks on small screens. Rows
// are split by dividers (main.css, [data-setting-row]); put `data-section-body` on the container
// that holds them so its first row has none. `wide` lets the
// control use the whole right column instead of at most 16rem.
defineProps<{ title: string, description?: string, error?: string | null, wide?: boolean }>()
</script>

<template>
  <div data-setting-block data-setting-row>
    <div class="grid items-start gap-x-8 gap-y-2 md:grid-cols-2">
      <div class="min-w-0 space-y-1">
        <p class="text-sm font-medium text-highlighted">{{ title }}</p>
        <p v-if="description" class="text-sm text-muted">{{ description }}</p>
        <slot name="description" />
      </div>
      <div class="flex min-w-0 md:justify-end" :class="wide ? 'setting-control-wide' : 'setting-control'">
        <slot />
      </div>
    </div>
    <slot name="after" />
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" class="mt-2" />
  </div>
</template>
