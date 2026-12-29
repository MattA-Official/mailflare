<script setup lang="ts">
// Ported from legacy/src/app/(admin)/general/page.tsx. A switch saves as soon as it changes; a number
// box saves when it loses focus.
import { DEFAULT_SHARED_LINK_DAYS } from '#lib/email/shared-file-notice'
import type { GeneralSettings } from '~/types/admin/system/misc'
import { loadGeneralSettings, saveGeneralSettings } from '~/utils/admin/system/settings'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

/** Many mail servers refuse messages above this size, so a higher direct-attach limit gets a warning. */
const SAFE_DIRECT_ATTACH_MB = 20

const { t } = useLanguage()
const toast = useToast()
useHead({ title: () => t('general.title') })

const maxText = ref('100')
const ceilingMb = ref(100)
const directText = ref('20')
const linkDaysText = ref(String(DEFAULT_SHARED_LINK_DAYS))
const neverExpire = ref(false)
const unlimited = ref(true)
const limitText = ref('10')
const davEnabled = ref(false)
const davContactsEnabled = ref(false)

type Saved = Pick<GeneralSettings, 'outboundAttachmentMaxMb' | 'outboundDirectAttachMb' | 'sharedFilesLinkDays' | 'driveStorageLimitGb' | 'davEnabled' | 'davContactsEnabled'>
let savedKey = ''
let saveChain: Promise<void> = Promise.resolve()

const { data: settings, error: loadError } = useAsyncData('admin-general-settings', loadGeneralSettings)
const loaded = computed(() => Boolean(settings.value))
watch(settings, (value) => {
  if (!value) return
  savedKey = JSON.stringify({
    outboundAttachmentMaxMb: value.outboundAttachmentMaxMb,
    outboundDirectAttachMb: value.outboundDirectAttachMb,
    sharedFilesLinkDays: value.sharedFilesLinkDays,
    driveStorageLimitGb: value.driveStorageLimitGb,
    davEnabled: value.davEnabled,
    davContactsEnabled: value.davContactsEnabled,
  } satisfies Saved)
  maxText.value = String(value.outboundAttachmentMaxMb)
  ceilingMb.value = value.outboundAttachmentCeilingMb ?? 100
  directText.value = String(value.outboundDirectAttachMb ?? 20)
  neverExpire.value = value.sharedFilesLinkDays === 0
  linkDaysText.value = String(value.sharedFilesLinkDays || DEFAULT_SHARED_LINK_DAYS)
  unlimited.value = value.driveStorageLimitGb === null
  if (value.driveStorageLimitGb !== null) limitText.value = String(value.driveStorageLimitGb)
  davEnabled.value = value.davEnabled === true
  davContactsEnabled.value = value.davContactsEnabled === true
}, { immediate: true })
watch(loadError, (error) => {
  if (error) toast.add({ title: error.message || t('general.loadFailed'), color: 'error' })
})

const toNumber = (text: string) => (String(text).trim() === '' ? Number.NaN : Number(text))
const directMb = computed(() => toNumber(directText.value))

/** A box left empty becomes 0 when it loses focus, never while typing; returns the value to save. */
const boxes = { maxText, directText, linkDaysText, limitText }
function fillEmpty(box: keyof typeof boxes) {
  const text = boxes[box]
  if (String(text.value).trim() === '') text.value = '0'
  return Number(text.value)
}

function current(): Saved {
  return {
    outboundAttachmentMaxMb: toNumber(maxText.value),
    outboundDirectAttachMb: toNumber(directText.value),
    sharedFilesLinkDays: neverExpire.value ? 0 : toNumber(linkDaysText.value),
    driveStorageLimitGb: unlimited.value ? null : toNumber(limitText.value),
    davEnabled: davEnabled.value,
    davContactsEnabled: davContactsEnabled.value,
  }
}

function persist(overrides: Partial<Saved> = {}) {
  const next = { ...current(), ...overrides }
  const valid = Number.isInteger(next.outboundAttachmentMaxMb) && next.outboundAttachmentMaxMb >= 1 && next.outboundAttachmentMaxMb <= ceilingMb.value
    && Number.isInteger(next.outboundDirectAttachMb) && next.outboundDirectAttachMb >= 1 && next.outboundDirectAttachMb <= 25
    && Number.isInteger(next.sharedFilesLinkDays) && next.sharedFilesLinkDays >= 0 && next.sharedFilesLinkDays <= 365
    && (next.driveStorageLimitGb === null || next.driveStorageLimitGb > 0)
  const key = JSON.stringify(next)
  if (!loaded.value || !valid || key === savedKey) return
  // `savedKey` is what the server will hold once every queued save lands, so flipping back at once still saves.
  const previous = savedKey
  savedKey = key
  // Saves run one after another so an older response can never overwrite a newer change.
  saveChain = saveChain.then(() => saveGeneralSettings(next)).then(() => {
    toast.add({ id: 'general-settings', title: t('general.saved'), color: 'success' })
  }).catch((error) => {
    if (savedKey === key) savedKey = previous
    toast.add({ id: 'general-settings', title: error instanceof Error ? error.message : t('general.saveFailed'), color: 'error' })
  })
}

function setLinksExpire() {
  neverExpire.value = false
  linkDaysText.value = String(DEFAULT_SHARED_LINK_DAYS)
  persist({ sharedFilesLinkDays: DEFAULT_SHARED_LINK_DAYS })
}
function onLinkDaysBlur() {
  const days = fillEmpty('linkDaysText')
  if (days === 0) neverExpire.value = true
  persist({ sharedFilesLinkDays: days })
}
function onUnlimited(checked: boolean) {
  unlimited.value = checked
  persist({ driveStorageLimitGb: checked ? null : toNumber(limitText.value) })
}
function onDav(checked: boolean) {
  davEnabled.value = checked
  persist({ davEnabled: checked })
}
function onDavContacts(checked: boolean) {
  davContactsEnabled.value = checked
  persist({ davContactsEnabled: checked })
}
</script>

<template>
  <AdminSystemPage id="general" :title="t('general.title')" :description="t('general.description')">
    <UCard data-setting-section>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.attachments') }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ t('general.attachmentsDescribe') }}
        </p>
      </template>
      <div class="space-y-3">
        <SettingsMailSettingRow :title="t('general.maxAttachments')" :description="t('general.appliesToMax')">
          <AdminSystemUnitInput id="attachment-limit" v-model="maxText" :unit="t('general.unitMb')" min="1" :max="ceilingMb" step="1" :disabled="!loaded" @blur="persist({ outboundAttachmentMaxMb: fillEmpty('maxText') })" />
        </SettingsMailSettingRow>
        <SettingsMailSettingRow :title="t('general.directAttach')" :description="t('general.directAttachHint')">
          <AdminSystemUnitInput
            id="direct-attach-limit"
            v-model="directText"
            :unit="t('general.unitMb')"
            :warning="directMb > SAFE_DIRECT_ATTACH_MB ? t('general.directAttachWarning') : undefined"
            min="1"
            max="25"
            step="1"
            :disabled="!loaded"
            @blur="persist({ outboundDirectAttachMb: fillEmpty('directText') })"
          />
        </SettingsMailSettingRow>
        <SettingsMailSettingRow :title="t('general.linksExpire')" :description="t('general.linksExpireHint')">
          <USwitch v-if="neverExpire" :model-value="false" :aria-label="t('general.linksExpire')" :disabled="!loaded" @update:model-value="setLinksExpire" />
          <AdminSystemUnitInput v-else id="shared-link-days" v-model="linkDaysText" :unit="t('general.unitDays')" min="0" max="365" step="1" :disabled="!loaded" @blur="onLinkDaysBlur" />
        </SettingsMailSettingRow>
      </div>
    </UCard>
    <UCard data-setting-section>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.drive') }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ t('general.driveHint') }}
        </p>
      </template>
      <div class="space-y-3">
        <SettingsMailSettingRow :title="t('general.driveUnlimited')">
          <USwitch :model-value="unlimited" :aria-label="t('general.driveUnlimited')" :disabled="!loaded" @update:model-value="onUnlimited" />
        </SettingsMailSettingRow>
        <SettingsMailSettingRow v-if="!unlimited" :title="t('general.driveLimit')">
          <AdminSystemUnitInput id="drive-limit" v-model="limitText" :unit="t('general.unitGb')" min="0.01" max="1000000" step="any" :disabled="!loaded" @blur="persist({ driveStorageLimitGb: fillEmpty('limitText') })" />
        </SettingsMailSettingRow>
      </div>
    </UCard>
    <UCard data-setting-section>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.dav') }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ t('general.davHint') }}
        </p>
      </template>
      <div class="space-y-3">
        <SettingsMailSettingRow :title="t('general.davEnabled')">
          <USwitch :model-value="davEnabled" :aria-label="t('general.davEnabled')" :disabled="!loaded" @update:model-value="onDav" />
        </SettingsMailSettingRow>
        <SettingsMailSettingRow :title="t('general.davContactsEnabled')">
          <USwitch :model-value="davContactsEnabled" :aria-label="t('general.davContactsEnabled')" :disabled="!loaded" @update:model-value="onDavContacts" />
        </SettingsMailSettingRow>
      </div>
    </UCard>
  </AdminSystemPage>
</template>
