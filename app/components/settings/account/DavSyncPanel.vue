<script setup lang="ts">
// Calendar and contacts sync on the App passwords page: explains an off switch, shows the addresses to
// paste into a phone or computer, and how to set up the common apps. It shows addresses only; the password
// itself appears once, when it is created. Ported from upstream's src/components/settings/dav-sync-panel.tsx.
import type { TranslationKey } from '#lib/i18n/types'
import type { DavStatus } from '~/types/settings/app-passwords'
import { davConnectionUrls } from '~/utils/settings/account/app-passwords'

const props = defineProps<{ dav: DavStatus, origin: string, copied: string | null }>()
const emit = defineEmits<{ copy: [id: string, value: string] }>()
const { t } = useLanguage()

const CLIENTS = ['ios', 'davx5', 'thunderbird'] as const

const urls = computed(() => (props.origin ? davConnectionUrls(props.origin, props.dav.userId) : null))
// iOS and macOS only take these accounts over TLS; this machine is the one exception.
const insecure = computed(() => {
  if (!urls.value) return false
  const url = new URL(props.origin)
  return url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)
})
const fields = computed(() => urls.value
  ? [
      { id: 'dav-base', label: t('appPasswords.dav.baseUrl'), value: urls.value.base },
      { id: 'dav-username', label: t('emailClients.username'), value: props.dav.email },
      ...(props.dav.calendarSync ? [{ id: 'dav-caldav', label: t('appPasswords.dav.caldavUrl'), value: urls.value.caldav }] : []),
      ...(props.dav.contactsSync ? [{ id: 'dav-carddav', label: t('appPasswords.dav.carddavUrl'), value: urls.value.carddav }] : []),
    ]
  : [])
const clients = computed(() => CLIENTS.map(client => ({
  label: t(`appPasswords.dav.${client}.title` as TranslationKey),
  value: client,
  steps: [t(`appPasswords.dav.${client}.step1` as TranslationKey), t(`appPasswords.dav.${client}.step2` as TranslationKey)],
})))
</script>

<template>
  <UCollapsible class="rounded-lg bg-elevated/50 p-4" :ui="{ content: 'pt-3 space-y-3' }">
    <UButton
      :label="t('appPasswords.dav.title')"
      color="neutral"
      variant="link"
      trailing-icon="i-lucide-chevron-down"
      block
      class="justify-between p-0 text-sm font-semibold text-highlighted"
      :ui="{ trailingIcon: 'group-data-[state=open]:rotate-180 transition-transform' }"
    />
    <template #content>
      <div v-if="!dav.enabled" class="space-y-2 text-sm text-muted">
        <p>{{ t('appPasswords.dav.off') }}</p>
        <p v-if="dav.isAdmin">
          {{ t('appPasswords.dav.offAdmin') }}
          <ULink to="/general" class="font-medium text-primary underline underline-offset-2">
            {{ t('appPasswords.dav.openAdmin') }}
          </ULink>
        </p>
      </div>
      <template v-else>
        <p class="text-sm text-muted">
          {{ t('appPasswords.dav.intro') }}
        </p>
        <p v-if="dav.calendarSync && !dav.calendarEnabled" class="text-sm text-warning">
          {{ t('appPasswords.dav.noCalendar') }}
        </p>
        <p v-if="insecure" class="text-sm text-warning">
          {{ t('appPasswords.dav.needsHttps') }}
        </p>
        <div v-if="fields.length" class="space-y-2">
          <SettingsAccountCopyField
            v-for="field in fields"
            :key="field.id"
            :label="field.label"
            :value="field.value"
            :copied="copied === field.id"
            @copy="emit('copy', field.id, field.value)"
          />
        </div>
        <UAccordion :items="clients" type="multiple" :ui="{ trigger: 'text-sm' }">
          <template #body="{ item }">
            <ol class="list-decimal space-y-1 ps-5 text-sm text-muted">
              <li v-for="(step, index) in item.steps" :key="index">
                {{ step }}
              </li>
            </ol>
          </template>
        </UAccordion>
      </template>
    </template>
  </UCollapsible>
</template>
