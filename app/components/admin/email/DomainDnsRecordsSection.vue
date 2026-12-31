<script setup lang="ts">
// The domain's DNS records under a header that opens and closes them, shaped like the mail direction sections.
// Where Mailflare can write the records itself, the header offers Automatic (one Set up all button) or Custom
// (the table, to copy from). Ported from upstream's src/app/(admin)/domains/DnsRecordsSection.tsx.
import type { DropdownMenuItem } from '@nuxt/ui'
import type { DnsMode, DnsTableRecord } from '~/types/admin/email/domains'
import { readDnsMode, readSectionOpen, writeDnsMode, writeSectionOpen } from '~/utils/admin/email/dns-records'

const props = defineProps<{
  records: DnsTableRecord[]
  hostname: string
  storageKey: string
  /** Given when Mailflare can write this domain's records itself, which offers the Automatic mode. */
  automatic?: { missing: number, busy: boolean, run: () => void }
  recheck: { busy: boolean, run: () => void }
}>()
const { t } = useLanguage()

const ok = computed(() => props.records.every(record => record.status === 'verified'))
const chosenOpen = ref<boolean | null>(null)
const mode = ref<DnsMode>('automatic')
onMounted(() => {
  chosenOpen.value = readSectionOpen(props.storageKey)
  mode.value = readDnsMode(props.storageKey)
})
// Closed once everything is in place, until the user chooses otherwise.
const open = computed(() => chosenOpen.value ?? !ok.value)
const showTable = computed(() => !props.automatic || mode.value === 'custom')
const modes = computed(() => [
  { id: 'automatic' as const, title: t('domains.dnsAutomatic') },
  { id: 'custom' as const, title: t('domains.dnsCustom') },
])
const modeTitle = computed(() => modes.value.find(item => item.id === mode.value)?.title)
const items = computed<DropdownMenuItem[]>(() => modes.value.map(item => ({
  label: item.title,
  type: 'checkbox' as const,
  checked: item.id === mode.value,
  onUpdateChecked: (checked: boolean) => {
    if (checked) pick(item.id)
  },
})))

function pick(next: DnsMode) {
  writeDnsMode(props.storageKey, next)
  mode.value = next
  writeSectionOpen(props.storageKey, true)
  chosenOpen.value = true
}

function toggle() {
  writeSectionOpen(props.storageKey, !open.value)
  chosenOpen.value = !open.value
}
</script>

<template>
  <section class="flex flex-col gap-1 overflow-clip rounded-2xl">
    <div class="flex items-center justify-between gap-3 rounded-md bg-elevated/60 px-5 py-4 text-sm">
      <button type="button" :aria-expanded="open" class="flex min-w-0 flex-1 items-center gap-3 text-left" @click="toggle">
        <AdminEmailDomainStatusBadge :ok="ok" circle />
        <span class="min-w-0 flex-1 text-[15px] font-medium text-highlighted">{{ t('domains.dnsRecords') }}</span>
        <UIcon v-if="!automatic" name="i-lucide-chevron-down" class="size-4 shrink-0 transition-transform" :class="open && 'rotate-180'" />
      </button>
      <UDropdownMenu v-if="automatic" :items="items" :content="{ align: 'end' }">
        <UButton color="neutral" variant="link" trailing-icon="i-lucide-chevron-down" :label="modeTitle" :aria-label="`${t('domains.dnsRecords')}: ${modeTitle}`" class="shrink-0 p-0 font-medium text-highlighted" />
      </UDropdownMenu>
    </div>
    <div v-show="open" class="rounded-md bg-elevated/60 px-5 py-4 text-sm">
      <template v-if="showTable">
        <AdminEmailDomainDnsRecordTable :hostname="hostname" :records="records" />
        <div class="mt-3 flex justify-end">
          <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-refresh-cw" :loading="recheck.busy" :label="recheck.busy ? t('domains.checking') : t('domains.recheckDns')" @click="recheck.run" />
        </div>
      </template>
      <div v-else-if="automatic" class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-muted">
          {{ automatic.missing > 0 ? t('domains.recordsMissing', { count: automatic.missing }) : t(ok ? 'domains.dnsAllSet' : records.some(record => record.status === 'pending') ? 'domains.dnsWaiting' : 'domains.dnsNothingToSetUp') }}
        </p>
        <div class="ml-auto flex flex-wrap gap-2">
          <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-refresh-cw" :loading="recheck.busy" :label="recheck.busy ? t('domains.checking') : t('domains.recheckDns')" @click="recheck.run" />
          <UButton v-if="automatic.missing > 0" size="sm" :loading="automatic.busy" :label="automatic.busy ? t('domains.settingUp') : t('domains.dnsSetupAll')" @click="automatic.run" />
        </div>
      </div>
    </div>
  </section>
</template>
