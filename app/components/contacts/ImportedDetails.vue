<script setup lang="ts">
// Phones, addresses and so on from a contact import, read only. Everything is shown as plain text.
// Ported from upstream's src/components/contacts/contact-imported-details.tsx.
import { formatBirthday } from '#lib/contacts/details-utils'
import type { ContactDetailsData } from '#lib/contacts/details-types'

const props = defineProps<{
  details?: ContactDetailsData
  /** The contact's own address, left out of "other addresses". */
  address: string
}>()

const { t, locale } = useLanguage()
const others = computed(() => (props.details?.emails ?? []).filter(email => email.toLowerCase() !== props.address.toLowerCase()))
const work = computed(() => [props.details?.organization, props.details?.title].filter(Boolean).join(' · '))
const phones = computed(() => props.details?.phones ?? [])
const addresses = computed(() => props.details?.addresses ?? [])
const shown = computed(() => !!(work.value || phones.value.length || addresses.value.length || props.details?.birthday || props.details?.note || others.value.length))
</script>

<template>
  <dl v-if="shown" class="grid gap-3 rounded-lg bg-muted p-3 text-sm sm:grid-cols-2">
    <div v-if="work" class="min-w-0">
      <dt class="text-xs font-medium uppercase text-muted">{{ t('contact.organization') }}</dt>
      <dd class="mt-1 space-y-1 break-words text-default"><p>{{ work }}</p></dd>
    </div>
    <div v-if="details?.birthday" class="min-w-0">
      <dt class="text-xs font-medium uppercase text-muted">{{ t('contact.birthday') }}</dt>
      <dd class="mt-1 space-y-1 break-words text-default"><p>{{ formatBirthday(details.birthday, locale) }}</p></dd>
    </div>
    <div v-if="phones.length" class="min-w-0">
      <dt class="text-xs font-medium uppercase text-muted">{{ t('contact.phones') }}</dt>
      <dd class="mt-1 space-y-1 break-words text-default">
        <p v-for="phone in phones" :key="`${phone.type}:${phone.value}`">{{ phone.value }}<span v-if="phone.type" class="ms-2 text-xs text-muted">{{ phone.type }}</span></p>
      </dd>
    </div>
    <div v-if="others.length" class="min-w-0">
      <dt class="text-xs font-medium uppercase text-muted">{{ t('contact.otherEmails') }}</dt>
      <dd class="mt-1 space-y-1 break-words text-default"><p v-for="email in others" :key="email">{{ email }}</p></dd>
    </div>
    <div v-if="addresses.length" class="min-w-0">
      <dt class="text-xs font-medium uppercase text-muted">{{ t('contact.addresses') }}</dt>
      <dd class="mt-1 space-y-1 break-words text-default">
        <p v-for="item in addresses" :key="`${item.type}:${item.formatted}`">{{ item.formatted }}<span v-if="item.type" class="ms-2 text-xs text-muted">{{ item.type }}</span></p>
      </dd>
    </div>
    <div v-if="details?.note" class="min-w-0 sm:col-span-2">
      <dt class="text-xs font-medium uppercase text-muted">{{ t('contact.note') }}</dt>
      <dd class="mt-1 space-y-1 break-words text-default"><p class="whitespace-pre-wrap">{{ details.note }}</p></dd>
    </div>
  </dl>
</template>
