<script setup lang="ts">
// Ported from legacy/src/app/(admin)/general/page.tsx.
import { loadGeneralSettings, saveGeneralSettings } from '~/utils/admin/system/settings'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
const toast = useToast()
useHead({ title: () => t('general.title') })

const maxMb = ref(25)
const ceilingMb = ref(25)
const unlimited = ref(true)
const limitGb = ref(10)
const saving = ref(false)
const status = ref('')
const driveSaving = ref(false)
const driveStatus = ref('')
const davEnabled = ref(false)
const davSaving = ref(false)
const davStatus = ref('')

const { data: settings, error: loadError } = useAsyncData('admin-general-settings', loadGeneralSettings)
const loaded = computed(() => Boolean(settings.value))
watch(settings, (value) => {
  if (!value) return
  maxMb.value = value.outboundAttachmentMaxMb
  ceilingMb.value = value.outboundAttachmentCeilingMb ?? 25
  davEnabled.value = value.davEnabled === true
  unlimited.value = value.driveStorageLimitGb === null
  if (value.driveStorageLimitGb !== null) limitGb.value = value.driveStorageLimitGb
}, { immediate: true })
watch(loadError, (error) => {
  if (error) status.value = error.message || t('general.loadFailed')
})

const maxMbValid = computed(() => Number.isInteger(maxMb.value) && maxMb.value >= 1 && maxMb.value <= ceilingMb.value)

async function save() {
  saving.value = true
  status.value = ''
  try {
    const settings = await saveGeneralSettings({ outboundAttachmentMaxMb: maxMb.value })
    maxMb.value = settings.outboundAttachmentMaxMb
    toast.add({ title: t('general.saved'), color: 'success' })
  } catch (error) {
    status.value = error instanceof Error ? error.message : t('general.saveFailed')
  } finally {
    saving.value = false
  }
}

async function saveDav() {
  davSaving.value = true
  davStatus.value = ''
  try {
    const settings = await saveGeneralSettings({ davEnabled: davEnabled.value })
    davEnabled.value = settings.davEnabled === true
    toast.add({ title: t('general.davSaved'), color: 'success' })
  } catch (error) {
    davStatus.value = error instanceof Error ? error.message : t('general.saveFailed')
  } finally {
    davSaving.value = false
  }
}

async function saveDrive() {
  driveSaving.value = true
  driveStatus.value = ''
  try {
    const settings = await saveGeneralSettings({ driveStorageLimitGb: unlimited.value ? null : limitGb.value })
    unlimited.value = settings.driveStorageLimitGb === null
    if (settings.driveStorageLimitGb !== null) limitGb.value = settings.driveStorageLimitGb
    toast.add({ title: t('general.driveSaved'), color: 'success' })
  } catch (error) {
    driveStatus.value = error instanceof Error ? error.message : t('general.saveFailed')
  } finally {
    driveSaving.value = false
  }
}
</script>

<template>
  <AdminSystemPage id="general" :title="t('general.title')" :description="t('general.description')">
    <UCard>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.attachments') }}
        </h2>
      </template>
      <form class="space-y-4" @submit.prevent="save">
        <UFormField :label="t('general.maxAttachments')" :help="t('general.appliesToMax', { max: ceilingMb })">
          <UInputNumber v-model="maxMb" :min="1" :max="ceilingMb" :step="1" :disabled="!loaded || saving" class="max-w-40" />
        </UFormField>
        <div class="space-y-2 rounded-lg bg-elevated/50 p-4 text-sm text-toned">
          <p>{{ t('general.cloudflareLimit') }}</p>
          <p>{{ t('general.largeFiles') }}</p>
        </div>
        <UAlert v-if="status" role="alert" color="error" variant="subtle" :title="status" />
        <UButton type="submit" :loading="saving" :disabled="!loaded || !maxMbValid" :label="saving ? t('common.saving') : t('general.save')" />
      </form>
    </UCard>
    <UCard>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.drive') }}
        </h2>
      </template>
      <form class="space-y-4" @submit.prevent="saveDrive">
        <USwitch v-model="unlimited" :label="t('general.driveUnlimited')" :disabled="!loaded || driveSaving" />
        <UFormField v-if="!unlimited" :label="t('general.driveLimit')">
          <UInputNumber v-model="limitGb" :min="0.01" :max="1000000" :step="0.01" :disabled="!loaded || driveSaving" class="max-w-40" />
        </UFormField>
        <p class="text-sm text-muted">
          {{ t('general.driveHint') }}
        </p>
        <UAlert v-if="driveStatus" role="alert" color="error" variant="subtle" :title="driveStatus" />
        <UButton type="submit" :loading="driveSaving" :disabled="!loaded || (!unlimited && !(limitGb > 0))" :label="driveSaving ? t('common.saving') : t('general.save')" />
      </form>
    </UCard>
    <UCard>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ t('general.dav') }}
        </h2>
      </template>
      <form class="space-y-4" @submit.prevent="saveDav">
        <USwitch v-model="davEnabled" :label="t('general.davEnabled')" :disabled="!loaded || davSaving" />
        <p class="text-sm text-muted">
          {{ t('general.davHint') }}
        </p>
        <UAlert v-if="davStatus" role="alert" color="error" variant="subtle" :title="davStatus" />
        <UButton type="submit" :loading="davSaving" :disabled="!loaded" :label="davSaving ? t('common.saving') : t('general.save')" />
      </form>
    </UCard>
  </AdminSystemPage>
</template>
