<script setup lang="ts">
// Workspace activity, ported from upstream's src/app/(admin)/activity/page.tsx: the switches that choose what
// is recorded open in a dialog from the header.
import type { TableColumn } from '@nuxt/ui'
import { fetchActivity, getActivityLabel, getActivityLocation, getActivityMetadata } from '~/utils/admin/system/settings'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
useHead({ title: () => t('activity.title') })
const settingsOpen = ref(false)

const DEVICE_ICONS: Record<string, string> = { Desktop: 'i-lucide-monitor', Tablet: 'i-lucide-tablet', Mobile: 'i-lucide-smartphone' }

const { data, status, error } = useAsyncData('admin-activity', fetchActivity)
const rows = computed(() => (data.value ?? []).map(log => ({ log, metadata: getActivityMetadata(log) })))
type Row = (typeof rows.value)[number]
const columns = computed<TableColumn<Row>[]>(() => [
  { id: 'activity', header: t('activity.col.activity') },
  { id: 'user', header: t('activity.col.user'), cell: ({ row }) => row.original.log.actorEmail ?? t('activity.unknownEmail') },
  { id: 'location', header: t('activity.col.location'), cell: ({ row }) => getActivityLocation(row.original.metadata), meta: { class: { td: 'text-muted' } } },
  { id: 'device', header: t('activity.col.device') },
  { id: 'time', header: t('activity.col.time'), meta: { class: { td: 'whitespace-nowrap text-muted' } } },
])

function activityIcon(log: Row['log']) {
  if (log.action === 'auth.logout') return 'i-lucide-log-out'
  return log.group === 'signins' || log.action === 'auth.login' ? 'i-lucide-log-in' : 'i-lucide-activity'
}
</script>

<template>
  <AdminSystemPage id="activity" :title="t('activity.title')" :description="t('activity.description')" wide>
    <template #actions>
      <UButton color="neutral" variant="outline" icon="i-lucide-settings" :label="t('activity.settings')" @click="settingsOpen = true" />
    </template>
    <UModal v-model:open="settingsOpen" :title="t('activity.settings')">
      <template #body>
        <AdminActivitySwitches />
      </template>
    </UModal>

    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error.message" />
    <UTable
      :data="rows"
      :columns="columns"
      :loading="status === 'pending' && !data"
      :empty="t('activity.none')"
      :caption="t('activity.title')"
      :ui="{ base: 'w-full min-w-[760px]', td: 'align-top text-default' }"
    >
      <template #activity-cell="{ row }">
        <UBadge color="neutral" variant="outline" :icon="activityIcon(row.original.log)" :label="getActivityLabel(row.original.log, t)" />
        <p v-if="row.original.log.detail" class="mt-1 max-w-72 truncate text-xs text-muted" :title="row.original.log.detail">
          {{ row.original.log.detail }}
        </p>
      </template>
      <template #device-cell="{ row }">
        <span v-if="row.original.metadata.device" class="flex items-center gap-2 whitespace-nowrap text-muted">
          <UTooltip :text="row.original.metadata.device">
            <UIcon :name="DEVICE_ICONS[row.original.metadata.device] ?? 'i-lucide-circle-help'" class="size-4" role="img" :aria-label="row.original.metadata.device" />
          </UTooltip>
          {{ row.original.metadata.platform && row.original.metadata.platform !== 'Unknown' ? row.original.metadata.platform : '-' }}
        </span>
        <span v-else class="text-muted">-</span>
      </template>
      <template #time-cell="{ row }">
        <AppTableDate :value="row.original.log.createdAt" />
      </template>
    </UTable>
  </AdminSystemPage>
</template>
