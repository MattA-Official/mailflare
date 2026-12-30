<script setup lang="ts">
// Settings > App passwords: create (after confirming identity), list and revoke the passwords that let
// a mail, calendar or contacts app sign in without the account password. The password is shown once,
// right after creation. Ported from upstream's src/components/settings/app-passwords-settings.tsx.
import QRCode from 'qrcode'
import { ClientRequestError } from '#lib/http/client-error'
import { APPLE_PROFILE_FILE_NAME, buildAppleProfile } from '#lib/dav/apple-profile-utils'
import type { TranslationKey } from '#lib/i18n/types'
import { formatTableDate } from '#lib/time/utils'
import type { TableColumn } from '@nuxt/ui'
import type { AppPasswordList, AppPasswordSummary, CreatedAppPassword } from '~/types/settings/app-passwords'
import { confirmDestructive } from '~/utils/confirm-dialog'
import { appPasswordProtocolName, createAppPassword, groupAppPassword, loadAppPasswords, revokeAppPassword } from '~/utils/settings/account/app-passwords'
import { useSecurityStatus } from '~/utils/settings/account/security-status'
import { buildSignInQrPayload } from '~/utils/settings/account/sign-in-qr'

/** Upper bound `POST /api/app-passwords` places on `mailboxIds`. */
const MAX_KEY_MAILBOXES = 30

/** Protocols that read mail are limited to the mailboxes picked below; `dav` is user-level. */
const needsMailboxes = (protocols: string[]) => protocols.some(protocol => protocol !== 'dav')

type Created = CreatedAppPassword & { username: string }

const { t } = useLanguage()
const { mailboxes, selectedMailbox, isLoading } = useSelectedMailbox()
const { status } = useSecurityStatus()
const list = ref<AppPasswordList | null>(null)
const loadFailed = ref(false)
const name = ref('')
// `null` until the user changes the selection, which means every protocol this server offers.
const chosenProtocols = ref<string[] | null>(null)
// `null` until the user changes the selection, which means every accessible mailbox. The API accepts at
// most 30 per key, so past that the default is just the current mailbox.
const chosenMailboxIds = ref<string[] | null>(null)
const confirming = ref(false)
const created = ref<Created | null>(null)
const error = ref<string | null>(null)
const { copy: copyText, copiedValue } = useCopy()
const copiedLabel = ref<string | null>(null)
const copied = computed(() => (copiedValue.value === null ? null : copiedLabel.value))
const qr = ref<string | null>(null)
const server = window.location.origin

// The address calendar and contacts apps use: APP_URL when set, else this page's origin.
const davOrigin = computed(() => list.value?.dav?.origin ?? server)
const jmapSessionUrl = computed(() => list.value?.jmapSessionUrl ?? `${server}/jmap/session`)
const protocols = computed(() => chosenProtocols.value ?? list.value?.availableProtocols ?? [])
const mailboxIds = computed(() => chosenMailboxIds.value ?? (mailboxes.value.length <= MAX_KEY_MAILBOXES
  ? mailboxes.value.map(mailbox => mailbox.id)
  : [selectedMailbox.value?.id ?? mailboxes.value[0]?.id].filter((id): id is string => !!id)))
const mailboxScoped = computed(() => needsMailboxes(protocols.value))
const canSubmit = computed(() => !!list.value && !isLoading.value && protocols.value.length > 0
  && (!mailboxScoped.value || (mailboxIds.value.length > 0 && mailboxIds.value.length <= MAX_KEY_MAILBOXES)))

function refresh() {
  loadAppPasswords().then((next) => {
    list.value = next
    loadFailed.value = false
  }).catch(() => {
    loadFailed.value = true
  })
}
onMounted(refresh)

// The mobile app scans this to fill in its sign-in form; it carries the password, so it is rendered in the
// browser and never leaves the page. Only JMAP is what the app speaks.
watch(created, async (value) => {
  qr.value = null
  if (!value?.protocols.includes('jmap')) return
  try {
    qr.value = await QRCode.toDataURL(buildSignInQrPayload({ server, email: value.username, key: value.key }), { margin: 1, width: 240, errorCorrectionLevel: 'M' })
  } catch {
    qr.value = null
  }
})

async function authorized(stepUpToken: string) {
  try {
    const made = await createAppPassword({ name: name.value.trim() || t('emailClients.defaultName'), protocols: protocols.value, mailboxIds: mailboxScoped.value ? mailboxIds.value : [] }, stepUpToken)
    // The server ignores the username, but mail apps want an email address there.
    const first = mailboxes.value.find(mailbox => mailbox.id === made.mailboxIds[0])
    created.value = { ...made, username: first ? `${first.localPart}@${first.hostname}` : '' }
    name.value = ''
    error.value = null
    refresh()
  } catch (err) {
    // A refused confirmation is the dialog's to explain; anything else belongs on the form.
    if (err instanceof ClientRequestError && err.code) throw err
    error.value = err instanceof Error ? err.message : t('emailClients.createFailed')
  }
}

async function revoke(item: AppPasswordSummary) {
  if (!await confirmDestructive(t('apiKeys.revokeConfirm', { name: item.name }))) return
  try {
    await revokeAppPassword(item.id)
    if (list.value) list.value = { ...list.value, appPasswords: list.value.appPasswords.filter(entry => entry.id !== item.id) }
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('apiKeys.revokeFailed')
  }
}

// Built here from the one-time reveal and never sent anywhere.
function downloadProfile() {
  const dav = list.value?.dav
  if (!created.value || !dav) return
  const xml = buildAppleProfile({ origin: davOrigin.value, userId: dav.userId, username: dav.email, password: created.value.key, calendar: dav.calendarEnabled && dav.calendarSync, contacts: dav.contactsSync, uuid: () => crypto.randomUUID() })
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/x-apple-aspen-config' }))
  const link = document.createElement('a')
  link.href = url
  link.download = APPLE_PROFILE_FILE_NAME
  // Some browsers (Firefox, Safari) ignore a click on a link that is not in the page.
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function copy(label: string, value: string) {
  copiedLabel.value = label
  void copyText(value)
}

function toggle(current: string[], value: string, on: boolean) {
  return on ? [...current.filter(item => item !== value), value] : current.filter(item => item !== value)
}

const columns = computed<TableColumn<AppPasswordSummary>[]>(() => [
  { id: 'name', header: t('common.name') },
  { id: 'access', header: t('appPasswords.colAccess'), meta: { class: { td: 'text-muted' } } },
  { id: 'created', header: t('appPasswords.colCreated'), meta: { class: { th: 'whitespace-nowrap', td: 'whitespace-nowrap text-muted' } } },
  { id: 'lastUsed', header: t('appPasswords.colLastUsed'), meta: { class: { th: 'whitespace-nowrap', td: 'text-muted' } } },
  { id: 'actions', header: () => h('span', { class: 'sr-only' }, t('common.actions')), meta: { class: { td: 'text-end whitespace-nowrap' } } },
])

function protocolLabel(protocol: string) {
  return t(`appPasswords.protocol.${protocol}` as TranslationKey)
}
</script>

<template>
  <div class="space-y-6">
    <p class="text-sm text-muted">
      {{ t('appPasswords.description') }}
    </p>
    <div v-if="created" class="space-y-3 rounded-lg bg-elevated/50 p-4">
      <h2 class="text-sm font-semibold text-highlighted">
        {{ t('appPasswords.createdTitle') }}
      </h2>
      <SettingsAccountCopyField :label="t('emailClients.server')" :value="server" :copied="copied === 'server'" @copy="copy('server', server)" />
      <SettingsAccountCopyField v-if="created.protocols.includes('jmap')" :label="t('appPasswords.jmapSessionUrl')" :value="jmapSessionUrl" :copied="copied === 'jmap'" @copy="copy('jmap', jmapSessionUrl)" />
      <SettingsAccountCopyField :label="t('emailClients.username')" :value="created.username || t('emailClients.anyValue')" :copied="copied === 'username'" @copy="copy('username', created.username || t('emailClients.anyValue'))" />
      <SettingsAccountCopyField :label="t('emailClients.passwordApiKey')" :value="groupAppPassword(created.key)" :copied="copied === 'key'" mono @copy="copy('key', created.key)" />
      <div v-if="qr" class="flex flex-col items-center gap-2 rounded-lg bg-white p-4">
        <img :src="qr" :alt="t('emailClients.qrAlt')" width="240" height="240">
        <p class="text-center text-xs text-neutral-500">
          {{ t('emailClients.qrHint') }}
        </p>
      </div>
      <div v-if="created.protocols.includes('dav') && list?.dav && davOrigin.startsWith('https:')" class="space-y-1">
        <UButton color="neutral" variant="outline" icon="i-lucide-download" :label="t('appPasswords.dav.profileDownload')" @click="downloadProfile" />
        <p class="text-xs text-muted">
          {{ t('appPasswords.dav.profileHint') }}
        </p>
      </div>
      <p class="text-xs text-muted">
        {{ t('appPasswords.shownOnce') }}
      </p>
      <p v-if="created.protocols.includes('jmap')" class="text-xs text-muted">
        {{ t('appPasswords.jmapDiscovery', { url: `${server}/.well-known/jmap` }) }}
      </p>
      <UButton color="neutral" variant="outline" :label="t('common.done')" @click="created = null" />
    </div>
    <form v-else class="space-y-4" @submit.prevent="confirming = true">
      <div class="flex flex-wrap items-end gap-3">
        <UFormField :label="t('emailClients.deviceName')" name="app-password-name" class="min-w-56 flex-1">
          <UInput id="app-password-name" v-model="name" :maxlength="100" :placeholder="t('emailClients.devicePlaceholder')" class="w-full" />
        </UFormField>
        <UButton type="submit" icon="i-lucide-key-round" :disabled="!canSubmit" :label="t('emailClients.create')" />
      </div>
      <fieldset v-if="list" class="space-y-2">
        <legend class="mb-2 text-sm font-medium">
          {{ t('appPasswords.protocolsLegend') }}
        </legend>
        <UCheckbox
          v-for="protocol in list.availableProtocols"
          :key="protocol"
          :model-value="protocols.includes(protocol)"
          :label="protocolLabel(protocol)"
          @update:model-value="(on) => chosenProtocols = toggle(protocols, protocol, !!on)"
        />
        <p v-if="protocols.length === 0" role="alert" class="text-sm text-error">
          {{ t('appPasswords.chooseProtocol') }}
        </p>
      </fieldset>
      <fieldset v-if="mailboxScoped" class="space-y-2">
        <legend class="mb-2 text-sm font-medium">
          {{ t('emailClients.mailboxesLegend') }}
        </legend>
        <p v-if="isLoading" class="text-sm text-muted">
          {{ t('emailClients.loadingMailboxes') }}
        </p>
        <p v-else-if="mailboxes.length === 0" class="text-sm text-muted">
          {{ t('apiKeys.noMailboxes') }}
        </p>
        <template v-else>
          <UCheckbox
            v-for="mailbox in mailboxes"
            :key="mailbox.id"
            :model-value="mailboxIds.includes(mailbox.id)"
            :label="`${mailbox.localPart}@${mailbox.hostname}`"
            @update:model-value="(on) => chosenMailboxIds = toggle(mailboxIds, mailbox.id, !!on)"
          />
        </template>
        <p class="text-xs text-muted">
          {{ t('emailClients.aliasLimit', { max: MAX_KEY_MAILBOXES }) }}
        </p>
      </fieldset>
    </form>
    <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />

    <SettingsAccountDavSyncPanel v-if="list?.dav" :dav="list.dav" :origin="davOrigin" :copied="copied" @copy="copy" />

    <section aria-labelledby="app-passwords-list-title" class="space-y-3">
      <h2 id="app-passwords-list-title" class="text-sm font-semibold text-highlighted">
        {{ t('appPasswords.listTitle') }}
      </h2>
      <p v-if="loadFailed" role="alert" class="text-sm text-error">
        {{ t('appPasswords.loadFailed') }}
      </p>
      <p v-else-if="!list" class="text-sm text-muted">
        {{ t('common.loading') }}
      </p>
      <p v-else-if="list.appPasswords.length === 0" class="text-sm text-muted">
        {{ t('appPasswords.empty') }}
      </p>
      <UTable v-else :data="list.appPasswords" :columns="columns" :ui="{ td: 'text-default' }">
        <template #name-cell="{ row }">
          <span class="font-semibold text-highlighted">{{ row.original.name }}</span>
        </template>
        <template #access-cell="{ row }">
          {{ row.original.legacy ? t('appPasswords.legacyJmap') : row.original.protocols.map(protocolLabel).join(', ') }}
        </template>
        <template #created-cell="{ row }">
          {{ formatTableDate(row.original.createdAt) }}
        </template>
        <template #lastUsed-cell="{ row }">
          <span class="block">{{ row.original.lastUsedAt ? formatTableDate(row.original.lastUsedAt) : t('apiKeys.neverUsed') }}</span>
          <span v-if="row.original.lastUsedAt && row.original.lastUsedProtocol" class="block text-xs">
            {{ t('appPasswords.usedVia', { protocol: appPasswordProtocolName(row.original.lastUsedProtocol), ip: row.original.lastUsedIp ?? t('appPasswords.unknownIp') }) }}
          </span>
        </template>
        <template #actions-cell="{ row }">
          <UTooltip :text="t('common.revoke')">
            <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-trash-2" :aria-label="`${t('common.revoke')}: ${row.original.name}`" @click="revoke(row.original)" />
          </UTooltip>
        </template>
      </UTable>
    </section>

    <SettingsAccountStepUpDialog
      v-model:open="confirming"
      :has-password="status?.passwordSet ?? false"
      :has-passkey="(status?.passkeys.length ?? 0) > 0"
      :require-second-factor="status?.requireSecondFactor ?? false"
      :totp-enabled="status?.totpEnabled ?? false"
      action="app_password.create"
      :title="t('appPasswords.stepUpTitle')"
      :description="t('appPasswords.stepUpDescription')"
      :on-authorized="authorized"
    />
  </div>
</template>
