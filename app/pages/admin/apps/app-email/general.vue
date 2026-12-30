<script setup lang="ts">
// Email's own General screen: attachments and the installation's brands. Ported from upstream app-email
// src/pages/(admin)/general/page.tsx, at upstream's address. Send as is not ported (see PORTING.md). A number
// box saves when it loses focus, and only the fields that changed are sent, so nothing another screen owns
// is written back from here.
import { DEFAULT_SHARED_LINK_DAYS } from '#lib/email/shared-file-notice'
import type { GeneralSettings } from '~/types/admin/system/misc'
import { loadGeneralSettings, saveGeneralSettings } from '~/utils/admin/system/settings'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

/** Many mail servers refuse messages above this size, so a higher direct-attach limit gets a warning. */
const SAFE_DIRECT_ATTACH_MB = 20

const { t } = useLanguage()
const toast = useToast()
useHead({ title: () => t('apps.email') })

const maxText = ref('100')
const ceilingMb = ref(100)
const directText = ref('20')
const linkDaysText = ref(String(DEFAULT_SHARED_LINK_DAYS))
const neverExpire = ref(false)

type Saved = Pick<GeneralSettings, 'outboundAttachmentMaxMb' | 'outboundDirectAttachMb' | 'sharedFilesLinkDays'>
let saved: Saved | null = null
let saveChain: Promise<void> = Promise.resolve()

// Shares its key with core General, which loads the same settings.
const { data: settings, error: loadError } = useAsyncData('admin-general-settings', loadGeneralSettings)
const loaded = computed(() => Boolean(settings.value))
watch(settings, (value) => {
  if (!value) return
  saved = {
    outboundAttachmentMaxMb: value.outboundAttachmentMaxMb,
    outboundDirectAttachMb: value.outboundDirectAttachMb,
    sharedFilesLinkDays: value.sharedFilesLinkDays,
  }
  maxText.value = String(value.outboundAttachmentMaxMb)
  ceilingMb.value = value.outboundAttachmentCeilingMb ?? 100
  directText.value = String(value.outboundDirectAttachMb ?? 20)
  neverExpire.value = value.sharedFilesLinkDays === 0
  linkDaysText.value = String(value.sharedFilesLinkDays || DEFAULT_SHARED_LINK_DAYS)
}, { immediate: true })
watch(loadError, (error) => {
  if (error) toast.add({ title: error.message || t('general.loadFailed'), color: 'error' })
})

const toNumber = (text: string) => (String(text).trim() === '' ? Number.NaN : Number(text))
const directMb = computed(() => toNumber(directText.value))

/** A box left empty becomes 0 when it loses focus, never while typing; returns the value to save. */
const boxes = { maxText, directText, linkDaysText }
function fillEmpty(box: keyof typeof boxes) {
  const text = boxes[box]
  if (String(text.value).trim() === '') text.value = '0'
  return Number(text.value)
}

function persist(overrides: Partial<Saved> = {}) {
  if (!saved) return
  const next: Saved = {
    outboundAttachmentMaxMb: toNumber(maxText.value),
    outboundDirectAttachMb: toNumber(directText.value),
    sharedFilesLinkDays: neverExpire.value ? 0 : toNumber(linkDaysText.value),
    ...overrides,
  }
  const base = saved
  const changes = Object.fromEntries(Object.entries(next).filter(([name, value]) => value !== base[name as keyof Saved])) as Partial<Saved>
  if (Object.keys(changes).length === 0) return
  const valid = (changes.outboundAttachmentMaxMb === undefined || (Number.isInteger(next.outboundAttachmentMaxMb) && next.outboundAttachmentMaxMb >= 1 && next.outboundAttachmentMaxMb <= ceilingMb.value))
    && (changes.outboundDirectAttachMb === undefined || (Number.isInteger(next.outboundDirectAttachMb) && next.outboundDirectAttachMb >= 1 && next.outboundDirectAttachMb <= 25))
    && (changes.sharedFilesLinkDays === undefined || (Number.isInteger(next.sharedFilesLinkDays) && next.sharedFilesLinkDays >= 0 && next.sharedFilesLinkDays <= 365))
  if (!valid) return
  // `saved` is what the server will hold once every queued save lands, so flipping back at once still saves.
  saved = next
  // Saves run one after another so an older response can never overwrite a newer change.
  saveChain = saveChain.then(() => saveGeneralSettings(changes)).then(() => {
    toast.add({ id: 'general-settings', title: t('general.saved'), color: 'success' })
  }).catch((error) => {
    if (saved === next) saved = base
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
</script>

<template>
  <AdminSystemPage id="email-general" :title="t('apps.email')">
    <UCard data-setting-section>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.attachments') }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          {{ t('general.attachmentsDescribe') }}
        </p>
      </template>
      <div data-section-body>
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
    <AdminEmailBrandsSection />
    <AdminActivitySwitches app="app-email" />
  </AdminSystemPage>
</template>
