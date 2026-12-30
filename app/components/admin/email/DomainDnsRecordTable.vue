<script setup lang="ts">
// A domain's DNS records, each name and value copied with a click; MX records get a table of their own, with
// their priority. Ported from upstream's src/app/(admin)/domains/DnsRecordTable.tsx.
import type { TableColumn } from '@nuxt/ui'
import type { DnsTableRecord } from '~/types/admin/email/domains'
import { relativeRecordName, sortDnsRecords } from '~/utils/admin/email/dns-records'

const props = defineProps<{ records: DnsTableRecord[], hostname: string }>()
const { t } = useLanguage()
const { copy } = useCopy()

const groups = computed(() => {
  const sorted = sortDnsRecords(props.records, props.hostname)
  return [
    { mx: false, rows: sorted.filter(record => record.type !== 'MX') },
    { mx: true, rows: sorted.filter(record => record.type === 'MX') },
  ].filter(group => group.rows.length > 0)
})

function columns(mx: boolean, rows: DnsTableRecord[]): TableColumn<DnsTableRecord>[] {
  return [
    { id: 'status', header: '', meta: { class: { th: 'w-10', td: 'w-10' } } },
    { accessorKey: 'type', header: t('mailboxes.type'), meta: { class: { th: 'w-20', td: 'font-medium text-highlighted' } } },
    { id: 'name', header: t('common.name'), meta: { class: { th: 'w-1/4' } } },
    { id: 'value', header: t('rules.valueLabel') },
    ...(mx ? [{ id: 'priority', header: t('routing.priority'), meta: { class: { th: 'w-24' } } }] : []),
    // The button column only takes room when a record still needs setting up.
    ...(rows.some(record => record.setup) ? [{ id: 'setup', header: '', meta: { class: { th: 'w-28', td: 'text-right' } } }] : []),
  ]
}

function statusLabel(status: string) {
  const text = status.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
</script>

<template>
  <div class="space-y-6">
    <UTable
      v-for="group in groups"
      :key="group.mx ? 'mx' : 'other'"
      :data="group.rows"
      :columns="columns(group.mx, group.rows)"
      class="table-fixed"
      :ui="{ base: 'table-fixed', td: 'text-xs text-muted whitespace-normal', th: 'text-xs' }"
    >
      <template #status-cell="{ row }">
        <UTooltip v-if="row.original.status" :text="statusLabel(row.original.status)">
          <span role="img" :aria-label="statusLabel(row.original.status)" tabindex="0" class="flex">
            <UIcon v-if="row.original.status === 'verified'" name="i-lucide-check" class="size-3.5 text-success" />
            <UIcon v-else-if="row.original.status === 'pending'" name="i-lucide-clock" class="size-3.5 text-warning" />
            <UIcon v-else name="i-lucide-triangle-alert" class="size-3.5 text-error" />
          </span>
        </UTooltip>
      </template>
      <template #name-cell="{ row }">
        <UTooltip :text="t('common.clickToCopy')">
          <button type="button" class="break-all text-left" @click="copy(relativeRecordName(row.original.name, hostname), t('common.copied'))">
            {{ relativeRecordName(row.original.name, hostname) }}
          </button>
        </UTooltip>
      </template>
      <template #value-cell="{ row }">
        <UTooltip v-if="row.original.value" :text="t('common.clickToCopy')">
          <button type="button" class="break-all text-left" @click="copy(row.original.value, t('common.copied'))">
            {{ row.original.value }}
          </button>
        </UTooltip>
        <span v-else>—</span>
      </template>
      <template #priority-cell="{ row }">
        {{ row.original.priority ?? '—' }}
      </template>
      <template #setup-cell="{ row }">
        <UButton v-if="row.original.setup" size="sm" color="neutral" variant="outline" :loading="row.original.setup.busy" :title="row.original.setup.title" :label="row.original.setup.label" @click="row.original.setup.run" />
      </template>
    </UTable>
  </div>
</template>
