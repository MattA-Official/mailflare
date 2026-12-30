<script setup lang="ts">
// Settings -> Access -> MCP credentials: the outside MCP servers this account's assistant may use.
// Ported from upstream's src/components/settings/mcp-credentials-settings.tsx.
import type { TableColumn } from '@nuxt/ui'
import type { McpAuth, McpCredentialList, McpCredentialSummary } from '#lib/agent/mcp/types'
import { confirmDestructive } from '~/utils/confirm-dialog'
import { loadMcpCredentials, mcpCredentialRequest, readAlwaysSaveMcp, saveMcpServer, testMcpServer, writeAlwaysSaveMcp } from '~/utils/settings/mcp-credentials'

const emptyForm = () => ({ name: '', url: '', auth: 'bearer' as McpAuth, headerName: 'X-API-Key', secret: '' })

const { t } = useLanguage()
const list = ref<McpCredentialList | null>(null)
const form = reactive(emptyForm())
const editing = ref<McpCredentialSummary | null>(null)
const formOpen = ref(false)
const alwaysSave = ref(readAlwaysSaveMcp())
const busy = ref(false)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)

const authItems = computed(() => [
  { value: 'bearer', label: t('mcp.settings.authBearer') },
  { value: 'header', label: t('mcp.settings.authHeader') },
  { value: 'none', label: t('mcp.settings.authNone') },
])

function refresh() {
  loadMcpCredentials().then((next) => {
    list.value = next
  }).catch(() => {
    error.value = t('mcp.settings.loadFailed')
  })
}
onMounted(refresh)
watch(alwaysSave, value => writeAlwaysSaveMcp(value))

async function run(action: () => Promise<void>) {
  busy.value = true
  error.value = null
  notice.value = null
  try {
    await action()
  }
  catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('mcp.settings.requestFailed')
  }
  finally {
    busy.value = false
  }
}

const details = () => ({ ...form, url: form.url.includes('://') ? form.url.trim() : `https://${form.url.trim()}` })
// The stored token is only kept for the address it was saved with.
const keepsSecret = computed(() => !!editing.value?.hasSecret && details().url === editing.value.url)

function openForm(server: McpCredentialSummary | null) {
  error.value = null
  notice.value = null
  editing.value = server
  Object.assign(form, server ? { name: server.name, url: server.url, auth: server.auth, headerName: server.headerName ?? 'X-API-Key', secret: '' } : emptyForm())
  formOpen.value = true
}

function reset() {
  editing.value = null
  Object.assign(form, emptyForm())
  formOpen.value = false
  error.value = null
  notice.value = null
}

const save = () => run(async () => {
  if (!await saveMcpServer(details(), t, editing.value?.id)) return
  reset()
  refresh()
})

const test = () => run(async () => {
  const tools = await testMcpServer(details(), t('mcp.settings.requestFailed'), editing.value?.id)
  notice.value = t('mcp.settings.testResult', { tools: tools.join(', ') || t('mcp.settings.noTools') })
})

const forget = (server: McpCredentialSummary) => run(async () => {
  await mcpCredentialRequest(server.id, 'PATCH', t('mcp.settings.requestFailed'))
  refresh()
})

async function remove(server: McpCredentialSummary) {
  if (!await confirmDestructive(t('mcp.settings.removeConfirm', { name: server.name }))) return
  await run(async () => {
    await mcpCredentialRequest(server.id, 'DELETE', t('mcp.settings.requestFailed'))
    if (editing.value?.id === server.id) reset()
    refresh()
  })
}

const crumbs = computed(() => [
  { label: t('settings.nav.credentials'), onClick: formOpen.value ? reset : undefined },
  { label: t('settings.nav.mcpCredentials'), onClick: formOpen.value ? reset : undefined },
  ...(formOpen.value ? [{ label: editing.value ? t('mcp.settings.editTitle', { name: editing.value.name }) : t('mcp.settings.add') }] : []),
])

const columns = computed<TableColumn<McpCredentialSummary>[]>(() => [
  { id: 'name', header: t('mcp.settings.name') },
  { id: 'access', header: t('appPasswords.colAccess') },
  { id: 'actions', header: () => h('span', { class: 'sr-only' }, t('common.actions')), meta: { class: { td: 'text-end whitespace-nowrap' } } },
])
</script>

<template>
  <AppPage id="settings-mcp-credentials" :title="t('mcp.settings.title')" :description="t('mcp.settings.description')" :crumbs="crumbs">
    <template v-if="!formOpen" #actions>
      <UButton icon="i-lucide-plus" :label="t('mcp.settings.add')" @click="openForm(null)" />
    </template>

    <UCard v-if="formOpen">
      <form class="space-y-4" @submit.prevent="save">
        <UFormField :label="t('mcp.settings.name')" name="mcp-name" required>
          <UInput id="mcp-name" v-model="form.name" required :maxlength="80" />
        </UFormField>
        <UFormField :label="t('mcp.settings.url')" name="mcp-url" required>
          <UInput id="mcp-url" v-model="form.url" required :maxlength="2000" placeholder="https://mcp.example.com/mcp" />
        </UFormField>
        <UFormField :label="t('mcp.settings.auth')" name="mcp-auth">
          <USelect id="mcp-auth" v-model="form.auth" :items="authItems" />
        </UFormField>
        <UFormField v-if="form.auth === 'header'" :label="t('mcp.settings.headerName')" name="mcp-header" required>
          <UInput id="mcp-header" v-model="form.headerName" required :maxlength="100" />
        </UFormField>
        <UFormField v-if="form.auth !== 'none'" :label="t('mcp.settings.secret')" :hint="keepsSecret ? t('mcp.settings.keepSecret') : undefined" name="mcp-secret" :required="!keepsSecret">
          <UInput id="mcp-secret" v-model="form.secret" type="password" :required="!keepsSecret" autocomplete="off" :maxlength="4000" />
        </UFormField>
        <UAlert v-if="error" color="error" variant="subtle" role="alert" :title="error" />
        <UAlert v-if="notice" color="success" variant="subtle" role="status" :title="notice" />
        <div class="flex flex-wrap justify-end gap-2">
          <UButton color="neutral" variant="ghost" :disabled="busy" :label="t('common.cancel')" @click="reset" />
          <UButton color="neutral" variant="outline" :disabled="busy || !form.url.trim() || !form.name.trim()" :label="t('mcp.settings.test')" @click="test" />
          <UButton type="submit" :loading="busy" :label="editing ? t('mcp.settings.saveChanges') : t('mcp.settings.add')" />
        </div>
      </form>
    </UCard>

    <div v-else data-section-body class="space-y-6">
      <UAlert v-if="list && !list.encryptionAvailable" color="warning" variant="subtle" :title="t('mcp.settings.unencrypted')" />
      <SettingsMailSettingRow :title="t('mcp.settings.alwaysSave')" :description="t('mcp.settings.alwaysSaveHint')">
        <USwitch v-model="alwaysSave" :aria-label="t('mcp.settings.alwaysSave')" />
      </SettingsMailSettingRow>
      <section class="space-y-3" data-setting-block>
        <h2 class="text-sm font-semibold text-highlighted">{{ t('mcp.settings.servers') }}</h2>
        <UAlert v-if="error" color="error" variant="subtle" role="alert" :title="error" />
        <USkeleton v-if="!list && !error" class="h-12 w-full" />
        <UEmpty v-else-if="list && list.servers.length === 0" icon="i-lucide-plug" :title="t('mcp.settings.empty')" />
        <UTable v-else-if="list" :data="list.servers" :columns="columns" :ui="{ td: 'align-top text-default' }">
          <template #name-cell="{ row }">
            <span class="block font-semibold text-highlighted">{{ row.original.name }}</span>
            <span class="block break-all text-muted">{{ row.original.url }}</span>
          </template>
          <template #access-cell="{ row }">
            <div class="space-y-1">
              <UBadge v-if="row.original.hasSecret" :color="row.original.encrypted ? 'success' : 'warning'" variant="soft" :label="t(row.original.encrypted ? 'mcp.settings.encrypted' : 'mcp.settings.plaintext')" />
              <span v-if="row.original.allowedTools.length" class="block break-words text-muted">{{ t('mcp.settings.allowed', { tools: row.original.allowedTools.join(', ') }) }}</span>
            </div>
          </template>
          <template #actions-cell="{ row }">
            <UTooltip :text="t('mcp.settings.edit')">
              <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" size="sm" :disabled="busy" :aria-label="`${t('mcp.settings.edit')} ${row.original.name}`" @click="openForm(row.original)" />
            </UTooltip>
            <UTooltip v-if="row.original.allowedTools.length" :text="t('mcp.settings.forget')">
              <UButton icon="i-lucide-rotate-ccw" color="neutral" variant="ghost" size="sm" :disabled="busy" :aria-label="`${t('mcp.settings.forget')} ${row.original.name}`" @click="forget(row.original)" />
            </UTooltip>
            <UTooltip :text="t('mcp.settings.remove')">
              <UButton icon="i-lucide-trash-2" color="error" variant="ghost" size="sm" :disabled="busy" :aria-label="`${t('mcp.settings.remove')} ${row.original.name}`" @click="remove(row.original)" />
            </UTooltip>
          </template>
        </UTable>
      </section>
    </div>
  </AppPage>
</template>
