<script setup lang="ts">
// The latest report mails and what became of them; shared by the DMARC and TLS tabs.
import type { DmarcRecentReport } from '~/types/admin/email/deliverability'
import { reportStatusKey } from '~/utils/admin/email/deliverability-dmarc'
import { formatEventDate } from '~/utils/admin/email/deliverability'

defineProps<{ reports: DmarcRecentReport[] }>()
const { t } = useLanguage()
const columns = computed(() => [
  { key: 'received', label: t('dmarc.col.received'), cell: (row: DmarcRecentReport) => formatEventDate(row.receivedAt) },
  { key: 'reporter', label: t('dmarc.col.reporter'), cell: (row: DmarcRecentReport) => row.reporterOrg ?? '' },
  { key: 'messages', label: t('dmarc.col.messages'), right: true, cell: (row: DmarcRecentReport) => row.messageCount.toLocaleString() },
  { key: 'status', label: t('dmarc.col.status'), cell: (row: DmarcRecentReport) => t(`dmarc.status.${reportStatusKey(row.status, row.receivedAt)}`) },
])
</script>

<template>
  <AdminEmailDeliverabilityReportTable :title="t('dmarc.recent.title')" :rows="reports" :columns="columns" :empty="t('dmarc.recent.empty')" />
</template>
