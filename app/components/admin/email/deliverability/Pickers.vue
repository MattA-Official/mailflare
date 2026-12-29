<script setup lang="ts">
// The domain and period pickers in the Deliverability pages' top bar.
import type { DmarcRange, DomainOption } from '~/types/admin/email/deliverability'

defineProps<{ domains: DomainOption[] }>()
const domainId = defineModel<string>('domainId', { required: true })
const days = defineModel<DmarcRange>('days', { required: true })
const { t } = useLanguage()
const dayItems = computed(() => ([7, 30, 90] as const).map(value => ({ value, label: t('dmarc.range.option', { days: value }) })))
</script>

<template>
  <USelect v-model="domainId" :items="domains" value-key="id" label-key="hostname" :aria-label="t('deliverability.domain')" class="w-auto min-w-36" />
  <USelect v-model="days" :items="dayItems" :aria-label="t('dmarc.range.label')" class="w-auto" />
</template>
