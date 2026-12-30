<script setup lang="ts">
// A group of settings with an optional heading, on one card, as upstream's SettingsSection. The first
// section on a page shows no heading, since the page title already names it (unless `keepTitle`).
defineProps<{ title?: string, description?: string, keepTitle?: boolean }>()
</script>

<template>
  <section data-setting-section class="group/section space-y-4">
    <div v-if="title" :class="!keepTitle && 'group-first/section:hidden'">
      <h2 class="text-xl font-semibold text-highlighted">{{ title }}</h2>
      <p v-if="description" class="mt-1 text-sm text-muted">{{ description }}</p>
    </div>
    <UCard :ui="{ body: 'p-6 sm:p-6' }">
      <div data-section-body class="divide-y divide-default">
        <slot />
      </div>
    </UCard>
  </section>
</template>
