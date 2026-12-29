<script setup lang="ts">
// Webhooks admin: the activity graph, the webhooks as a table (a row opens its events) and the add dialog.
// Ported from upstream app-email's src/pages/(admin)/webhooks/page.tsx.
import type { TableColumn, TableRow } from '@nuxt/ui'
import type { Webhook, WebhookEvent } from '~/types/admin/email/webhooks'
import { errorMessage } from '~/utils/admin/email/domains'
import { confirmDestructive } from '~/utils/confirm-dialog'
import { useAdminConfirm } from '~/utils/admin/email/confirm'
import { needsStepUp, useSecurityStatus } from '~/utils/settings/account/security-status'
import { WEBHOOK_EVENTS, createWebhook, deleteWebhook, fetchWebhooks, testWebhook, updateWebhook } from '~/utils/admin/email/webhooks'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })
const { t } = useLanguage()
const toast = useToast()
const { confirm } = useAdminConfirm()

const { data: webhooks, status, refresh } = useAsyncData('admin-webhooks', fetchWebhooks)

const dialogOpen = ref(false)
const url = ref('')
const description = ref('')
const maxAttempts = ref(5)
const events = ref<WebhookEvent[]>(WEBHOOK_EVENTS.map(event => event.value))
const secret = ref<string | null>(null)
const error = ref<string | null>(null)
const testResult = ref<Record<string, string>>({})
const creating = ref(false)
const busy = ref<string | null>(null)
const confirming = ref(false)
const { status: securityStatus } = useSecurityStatus()

// A row opens its events.
const eventsLink = (id: string) => ({ path: '/webhooks/events', query: { webhook: id } })
const router = useRouter()
function openEvents(id: string) {
  void router.push(eventsLink(id))
}
const columns = computed<TableColumn<Webhook>[]>(() => [
  { id: 'url', header: t('webhooks.endpointUrl') },
  { id: 'events', header: t('webhooks.events') },
  { id: 'deliveries', header: t('webhooks.stat.deliveries') },
  { id: 'actions', header: () => h('span', { class: 'sr-only' }, t('common.actions')) },
  { id: 'enabled', header: t('webhooks.col.status'), meta: { class: { th: 'text-right' } } },
])

const secretHint = computed(() => t('webhooks.secretHint', { header: '\u0001' }).split('\u0001'))

function openDialog() {
  error.value = null
  dialogOpen.value = true
}

const eventItems = computed(() => WEBHOOK_EVENTS.map(event => ({ value: event.value, label: t(event.labelKey), description: t(event.hintKey) })))

async function create(stepUpToken?: string) {
  creating.value = true
  error.value = null
  try {
    const result = await createWebhook({ url: url.value, description: description.value || undefined, events: events.value, maxAttempts: maxAttempts.value, ...(stepUpToken ? { stepUpToken } : {}) })
    confirming.value = false
    secret.value = result.secret
    url.value = ''
    description.value = ''
    dialogOpen.value = false
    await refresh()
  } catch (err) {
    // Sending message content to an outside URL asks the user to confirm it is them, then retries.
    if (needsStepUp(err)) confirming.value = true
    else error.value = errorMessage(err, t('domains.requestFailed'))
  } finally {
    creating.value = false
  }
}

// Switching a disabled webhook back on needs the same proof as creating one.
const enabling = ref<Webhook | null>(null)
const enablingOpen = computed({
  get: () => !!enabling.value,
  set: (open: boolean) => {
    if (!open) enabling.value = null
  },
})
async function toggle(hook: Webhook, stepUpToken?: string) {
  try {
    await updateWebhook(hook.id, { enabled: !hook.enabled, ...(stepUpToken ? { stepUpToken } : {}) })
    enabling.value = null
  } catch (err) {
    if (needsStepUp(err)) enabling.value = hook
    else toast.add({ title: errorMessage(err, t('domains.requestFailed')), color: 'error' })
  }
  await refresh()
}

async function rotate(id: string) {
  if (!(await confirm({ title: t('webhooks.rotate'), description: t('webhooks.rotateConfirm'), color: 'warning', confirmLabel: t('webhooks.rotate') }))) return
  busy.value = `rotate:${id}`
  try {
    secret.value = (await updateWebhook(id, { rotateSecret: true })).secret ?? null
    error.value = null
  } catch (err) {
    error.value = errorMessage(err, t('domains.requestFailed'))
  } finally {
    busy.value = null
  }
}

async function remove(id: string) {
  if (!(await confirmDestructive(t('webhooks.deleteConfirm')))) return
  try {
    await deleteWebhook(id)
  } catch (err) {
    toast.add({ title: errorMessage(err, t('domains.requestFailed')), color: 'error' })
  }
  await refresh()
}

async function runTest(id: string) {
  busy.value = `test:${id}`
  try {
    testResult.value = { ...testResult.value, [id]: (await testWebhook(id)).status }
    await refresh()
  } catch (err) {
    testResult.value = { ...testResult.value, [id]: errorMessage(err, t('domains.requestFailed')) }
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <AppPage id="webhooks" :title="t('webhooks.title')" :description="t('webhooks.description')" wide>
    <template #actions>
      <UButton icon="i-lucide-plus" :label="t('webhooks.add')" @click="openDialog" />
    </template>

    <UCard v-if="secret">
      <p class="text-sm font-medium">
        {{ t('webhooks.secretTitle') }}
      </p>
      <p class="mt-1 text-sm text-muted">
        {{ secretHint[0] }}<code>X-Email-Platform-Signature</code>{{ secretHint[1] }}
      </p>
      <code class="mt-2 block break-all rounded-md bg-elevated p-2 text-xs">{{ secret }}</code>
      <UButton color="neutral" variant="outline" size="sm" class="mt-3" :label="t('webhooks.dismiss')" @click="secret = null" />
    </UCard>
    <UAlert v-if="error && !dialogOpen" role="alert" color="error" variant="subtle" :title="error" />

    <AdminEmailWebhookActivity />

    <div v-if="status === 'pending' && !webhooks" class="space-y-2">
      <USkeleton v-for="n in 2" :key="n" class="h-40 w-full rounded-lg" />
    </div>
    <UCard v-else-if="!webhooks?.length" :ui="{ body: 'text-sm text-muted' }">
      {{ t('webhooks.none') }}
    </UCard>
    <UTable
      v-else
      :data="webhooks"
      :columns="columns"
      :caption="t('webhooks.title')"
      :ui="{ tr: 'group cursor-pointer hover:bg-elevated/50', td: 'align-top text-default' }"
      @select="(_event: Event, row: TableRow<Webhook>) => openEvents(row.original.id)"
    >
      <template #url-cell="{ row }">
        <div class="max-w-xs">
          <NuxtLink :to="eventsLink(row.original.id)" class="block truncate font-medium text-highlighted" :title="row.original.url" @click.stop>
            {{ row.original.url }}
          </NuxtLink>
          <span v-if="row.original.description" class="block truncate text-xs text-muted">{{ row.original.description }}</span>
          <span v-if="testResult[row.original.id]" class="block text-xs text-toned">{{ t('webhooks.testDelivery', { result: testResult[row.original.id]! }) }}</span>
        </div>
      </template>
      <template #events-cell="{ row }">
        <div class="flex flex-wrap gap-1.5">
          <UBadge v-for="event in row.original.events" :key="event" color="neutral" variant="soft" :label="event" />
        </div>
      </template>
      <template #deliveries-cell="{ row }">
        <span class="block font-medium text-highlighted">{{ row.original.stats.total }}</span>
        <span class="block whitespace-nowrap text-xs text-muted">
          <span :class="{ 'text-success': row.original.stats.delivered }">{{ row.original.stats.delivered }} {{ t('webhooks.stat.delivered') }}</span>
          <span v-if="row.original.stats.pending > 0" class="text-warning"> · {{ row.original.stats.pending }} {{ t('webhooks.stat.inFlight') }}</span>
          <span v-if="row.original.stats.failing > 0" class="text-error"> · {{ row.original.stats.failing }} {{ t('webhooks.stat.failed') }}</span>
        </span>
      </template>
      <template #actions-cell="{ row }">
        <div class="flex justify-end gap-1 pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100" @click.stop>
          <UTooltip :text="t('webhooks.test')">
            <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-send" :disabled="busy === `test:${row.original.id}`" :aria-label="`${t('webhooks.test')} ${row.original.url}`" @click="runTest(row.original.id)" />
          </UTooltip>
          <UTooltip :text="t('webhooks.rotate')">
            <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-refresh-cw" :disabled="busy === `rotate:${row.original.id}`" :aria-label="`${t('webhooks.rotate')} ${row.original.url}`" @click="rotate(row.original.id)" />
          </UTooltip>
          <UTooltip :text="t('common.delete')">
            <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-trash-2" :aria-label="t('webhooks.deleteLabel', { url: row.original.url })" @click="remove(row.original.id)" />
          </UTooltip>
        </div>
      </template>
      <template #enabled-cell="{ row }">
        <div class="flex items-center justify-end gap-2" @click.stop>
          <span class="text-xs text-muted">{{ row.original.enabled ? t('webhooks.enabled') : t('webhooks.disabled') }}</span>
          <USwitch :model-value="row.original.enabled" :aria-label="t(row.original.enabled ? 'webhooks.toggleLabel.disable' : 'webhooks.toggleLabel.enable', { url: row.original.url })" @update:model-value="toggle(row.original)" />
        </div>
      </template>
    </UTable>

    <UModal v-model:open="dialogOpen" :title="t('webhooks.add')" :description="t('webhooks.addDescription')">
      <template #body>
        <form class="space-y-4" @submit.prevent="create()">
          <UFormField :label="t('webhooks.endpointUrl')" required>
            <UInput v-model="url" type="url" required />
          </UFormField>
          <UFormField :label="t('webhooks.descriptionLabel')">
            <UInput v-model="description" :placeholder="t('webhooks.optional')" />
          </UFormField>
          <UFormField :label="t('webhooks.events')">
            <UCheckboxGroup v-model="events" :items="eventItems" variant="card" indicator="end" />
          </UFormField>
          <UFormField :label="t('webhooks.stat.maxAttempts')">
            <UInputNumber v-model="maxAttempts" :min="1" :max="10" />
          </UFormField>
          <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" />
          <div class="flex justify-end gap-2">
            <UButton color="neutral" variant="outline" :label="t('common.cancel')" @click="dialogOpen = false" />
            <UButton type="submit" :loading="creating" :disabled="creating || events.length === 0" :label="t('webhooks.create')" />
          </div>
        </form>
      </template>
    </UModal>
    <SettingsAccountStepUpDialog
      v-model:open="confirming"
      :has-password="securityStatus?.passwordSet ?? true"
      :has-passkey="(securityStatus?.passkeys.length ?? 0) > 0"
      :require-second-factor="securityStatus?.requireSecondFactor ?? false"
      :totp-enabled="securityStatus?.totpEnabled ?? false"
      action="webhook.change"
      :on-authorized="create"
    />
    <SettingsAccountStepUpDialog
      v-model:open="enablingOpen"
      :has-password="securityStatus?.passwordSet ?? true"
      :has-passkey="(securityStatus?.passkeys.length ?? 0) > 0"
      :require-second-factor="securityStatus?.requireSecondFactor ?? false"
      :totp-enabled="securityStatus?.totpEnabled ?? false"
      action="webhook.change"
      :on-authorized="token => enabling && toggle(enabling, token)"
    />
  </AppPage>
</template>
