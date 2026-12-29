<script setup lang="ts">
// One domain in the list: status badges and the DNS audit summary. The whole row opens the domain's
// own page (/domains/<hostname>), where the setup lives; set primary and remove sit on the right.
// Ported from upstream's src/app/(admin)/domains/DomainItemCard.tsx.
import type { DnsStatusSummary, Domain } from '~/types/admin/email/domains'
import { dnsAuthRecords, getDnsAuthStatusLabel } from '~/utils/admin/email/domains'

const props = defineProps<{ item: Domain, dns?: DnsStatusSummary, removing?: boolean, canSetPrimary?: boolean, settingPrimary?: boolean }>()
const emit = defineEmits<{ remove: [], keep: [], setPrimary: [] }>()
const { t } = useLanguage()
const faviconFailed = ref(false)

const statusLabel = computed(() => props.item.status === 'active' ? t('dns.status.active') : props.item.status === 'pending' ? t('dns.status.pending') : props.item.status)
</script>

<template>
  <li class="group relative flex items-start gap-4 px-4 py-4 hover:bg-elevated/50 sm:px-5">
    <!-- Covers the row, so a click anywhere opens the domain; the buttons sit above it. -->
    <NuxtLink :to="`/domains/${encodeURIComponent(item.hostname)}`" :aria-label="item.hostname" class="absolute inset-0 focus-visible:outline-2 focus-visible:outline-primary" />
    <span class="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-elevated text-muted">
      <UIcon name="i-lucide-globe" class="size-5" />
      <img v-if="!faviconFailed" :src="`https://${item.hostname}/favicon.ico`" alt="" class="absolute inset-0 size-full bg-elevated object-contain p-1" @error="faviconFailed = true">
    </span>

    <div class="flex min-w-0 flex-1 flex-col gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <span class="min-w-0 truncate text-sm font-semibold text-highlighted">{{ item.hostname }}</span>
        <UBadge v-if="item.isPrimary" color="neutral" variant="outline" size="sm" class="shrink-0" :label="t('domains.badge.primary')" />
      </div>

      <div v-if="item.pendingDeletion" class="flex flex-wrap items-center gap-2">
        <UBadge color="warning" variant="subtle" :label="t('domains.badge.pendingDelete')" />
        <span class="text-xs text-muted">
          {{ item.pendingDeletion.started ? t('domains.removalRunning') : t('domains.removalDate', { date: new Date(item.pendingDeletion.deleteAfter).toLocaleDateString() }) }}
        </span>
        <UButton
          v-if="!item.pendingDeletion.started || item.pendingDeletion.error"
          color="neutral"
          variant="outline"
          size="sm"
          class="relative z-10"
          :disabled="removing"
          :label="t('domains.keepDomain')"
          @click="emit('keep')"
        />
        <p v-if="item.pendingDeletion.error" role="alert" class="w-full text-xs text-error">
          {{ item.pendingDeletion.error }}
        </p>
      </div>

      <div class="flex flex-wrap gap-2">
        <UBadge :color="item.status === 'active' ? 'success' : 'warning'" variant="subtle" :icon="item.status === 'active' ? 'i-lucide-check' : 'i-lucide-triangle-alert'" :label="statusLabel" />
        <UBadge
          v-if="item.receivingProvider === 'cloudflare'"
          :color="item.routingEnabled ? 'success' : 'warning'"
          variant="subtle"
          :icon="item.routingEnabled ? 'i-lucide-check' : 'i-lucide-triangle-alert'"
          :label="t('domains.badge.routing')"
        />
        <UBadge v-else color="neutral" variant="soft" class="opacity-50" :label="t('domains.badge.sendingOnly')" />
        <UBadge v-if="item.sendingProvider === 'none'" color="neutral" variant="soft" class="opacity-50" :label="t('domains.badge.receivingOnly')" />
        <UBadge
          v-else
          :color="item.sendingEnabled ? 'success' : 'warning'"
          variant="subtle"
          :icon="item.sendingEnabled ? 'i-lucide-check' : 'i-lucide-triangle-alert'"
          :label="t('domains.badge.sending')"
        />
      </div>

      <div v-if="dns?.auth" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <template v-for="(record, index) in dnsAuthRecords" :key="record">
          <span v-if="index > 0" class="text-dimmed">|</span>
          <span class="flex items-center gap-1 text-muted" :title="`${record.toUpperCase()} · ${getDnsAuthStatusLabel(dns.auth[record], t)}`">
            <span class="uppercase">{{ record }}</span>
            <UIcon :name="dns.auth[record] === 'ok' ? 'i-lucide-check' : 'i-lucide-triangle-alert'" class="size-3.5" :class="dns.auth[record] === 'ok' ? 'text-success' : 'text-warning'" />
          </span>
        </template>
      </div>
    </div>

    <div class="flex shrink-0 items-center gap-1 self-center">
      <div v-if="!item.pendingDeletion" class="relative z-10 flex items-center gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
        <UTooltip v-if="canSetPrimary" :text="t('domains.setPrimary')">
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-star"
            :disabled="item.isPrimary || settingPrimary"
            :aria-label="`${t('domains.setPrimary')} ${item.hostname}`"
            @click="emit('setPrimary')"
          />
        </UTooltip>
        <UTooltip :text="t('domains.removeDomain')">
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-trash-2"
            :disabled="removing"
            :aria-label="`${t('domains.removeDomain')} ${item.hostname}`"
            @click="emit('remove')"
          />
        </UTooltip>
      </div>
      <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" aria-hidden="true" />
    </div>
  </li>
</template>
