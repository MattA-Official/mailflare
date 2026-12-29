<script setup lang="ts" generic="Row">
// A titled report table with a menu to show or hide columns, the fork's take on upstream's ColumnTable.
import type { DropdownMenuItem, TableColumn } from '@nuxt/ui'

export type ReportColumn<R> = { key: string, label: string, right?: boolean, hidden?: boolean, mono?: boolean, cell: (row: R) => string | number }

const props = defineProps<{ title: string, rows: Row[], columns: ReportColumn<Row>[], empty: string }>()
const { t } = useLanguage()

const visibility = ref<Record<string, boolean>>(Object.fromEntries(props.columns.map(column => [column.key, !column.hidden])))
const tableColumns = computed<TableColumn<Row>[]>(() => props.columns.map(column => ({
  id: column.key,
  header: column.label,
  cell: ({ row }) => String(column.cell(row.original)),
  meta: { class: { th: column.right ? 'text-right' : undefined, td: [column.right ? 'text-right tabular-nums' : '', column.mono ? 'font-mono text-xs' : ''].join(' ') } },
})))
const menu = computed<DropdownMenuItem[]>(() => props.columns.map(column => ({
  type: 'checkbox' as const,
  label: column.label,
  checked: visibility.value[column.key] !== false,
  onUpdateChecked: (checked: boolean) => {
    visibility.value = { ...visibility.value, [column.key]: checked }
  },
  onSelect: (event: Event) => event.preventDefault(),
})))
const canHide = computed(() => props.columns.some(column => column.hidden))
</script>

<template>
  <section class="space-y-3">
    <div class="flex items-center justify-between gap-3">
      <h3 class="text-base font-semibold text-highlighted">
        {{ title }}
      </h3>
      <UDropdownMenu v-if="canHide" :items="menu" :content="{ align: 'end' }">
        <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-columns-3" :aria-label="t('deliverability.simple.reports.columns')" />
      </UDropdownMenu>
    </div>
    <UTable v-model:column-visibility="visibility" :data="rows" :columns="tableColumns" :caption="title" :empty="empty" />
  </section>
</template>
