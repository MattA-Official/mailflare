<script setup lang="ts">
// The panel every mail settings page renders inside the dashboard layout: the standard page (AppPage)
// with more room between its sections.
import type { PageCrumb } from '~/components/app/Page.vue'

defineProps<{ id: string, title: string, description?: string, crumbs?: PageCrumb[] }>()
</script>

<template>
  <AppPage :id="id" :title="title" :description="description" :crumbs="crumbs">
    <template v-if="$slots.actions" #actions>
      <slot name="actions" />
    </template>
    <div class="space-y-8">
      <slot />
    </div>
  </AppPage>
</template>
