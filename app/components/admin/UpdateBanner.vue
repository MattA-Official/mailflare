<script setup lang="ts">
// Full-width notice on the admin overview that something waits to be updated; opens it on System. Ported from
// upstream's src/components/admin-update-banner.tsx. The fork deploys from git, so the only updates an admin
// applies here are database migrations, and they live on System as upstream's live on Updates.
import { getMigrationStatus } from '~/utils/admin/system/settings'

const { t } = useLanguage()
const { data } = useAsyncData('admin-migration-status', () => getMigrationStatus().catch(() => null))
const count = computed(() => data.value?.pending.length ?? 0)
</script>

<template>
  <NuxtLink v-if="count" to="/system#update" class="flex items-center gap-4 rounded-lg border border-default bg-default px-5 py-4 transition-colors hover:bg-primary/5 lg:col-span-2">
    <UIcon name="i-lucide-refresh-cw" class="size-5 shrink-0 text-primary" />
    <span class="min-w-0 flex-1">
      <UBadge color="warning" variant="subtle" :label="t('update.waiting', { count })" />
    </span>
    <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-muted" />
  </NuxtLink>
</template>
