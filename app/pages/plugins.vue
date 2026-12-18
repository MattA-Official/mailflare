<script setup lang="ts">
// Admin -> Plugins. Ported from upstream's src/app/(admin)/plugins/page.tsx (0.6.0). Differences:
// - Install and Remove record the choice; nothing commits mailflare.config.json here (Workers Builds builds what
//   is in the repository), so the page shows the file to commit while the build differs from the choices.
// - Removing an app with data offers keep or remove; "download its data first" comes with per-app backup.
import { apiErrorMessage } from '~/utils/auth-client'
import { changePlugin, downloadPluginData, fetchPluginData, fetchPlugins, removePluginData, type PluginOverview, type PluginRow } from '~/utils/admin/system/plugins'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
useHead({ title: () => t('plugins.title') })

const { data, status, error: loadError } = useAsyncData('admin-plugins', fetchPlugins)
const { copy, copiedValue } = useCopy()

const busy = ref(false)
const actionError = ref<string | null>(null)
// Removing an app that still has data asks first.
const asking = ref<{ plugin: PluginRow, rows: number } | null>(null)
const decision = ref<'download-remove' | 'keep-data' | 'remove-data'>('download-remove')

async function run(action: () => Promise<PluginOverview | undefined>) {
  busy.value = true
  actionError.value = null
  try {
    const next = await action()
    if (next) data.value = next
    // The apps menu reads its own answer.
    resetVisibleApps()
    resetEnabledPlugins()
  } catch (cause) {
    actionError.value = apiErrorMessage(cause, t('plugins.loadFailed'))
  } finally {
    busy.value = false
  }
}

function toggle(plugin: PluginRow, enabled: boolean) {
  return run(() => changePlugin({ id: plugin.id, action: enabled ? 'enable' : 'disable' }))
}

async function remove(plugin: PluginRow) {
  actionError.value = null
  let rows = 0
  if (plugin.ownsData) rows = await fetchPluginData(plugin.id).then(summary => summary.tables.reduce((total, table) => total + (table.exists ? table.rows : 0), 0), () => 0)
  if (!rows) return run(() => changePlugin({ id: plugin.id, action: 'remove' }))
  decision.value = 'download-remove'
  asking.value = { plugin, rows }
}

async function removeData(plugin: PluginRow) {
  if (!(await confirmDestructive({ title: t('plugins.removeDataTitle', { name: plugin.name }), message: t('plugins.removeDataMessage', { name: plugin.name }), confirmLabel: t('plugins.removeData'), requireText: plugin.name }))) return false
  await run(() => removePluginData(plugin.id))
  return true
}

async function decide() {
  const current = asking.value
  if (!current) return
  const { plugin } = current
  if (decision.value === 'keep-data') {
    asking.value = null
    return run(() => changePlugin({ id: plugin.id, action: 'remove', keepData: true }))
  }
  // Downloading the data first is the backup: the admin keeps a file to restore from Admin -> Backups.
  const downloaded = decision.value === 'download-remove'
  if (!downloaded && !(await confirmDestructive({ title: t('plugins.removeDataTitle', { name: plugin.name }), message: t('plugins.removeDataMessage', { name: plugin.name }), confirmLabel: t('plugins.removeData'), requireText: plugin.name }))) return
  asking.value = null
  await run(async () => {
    if (downloaded) await downloadPluginData(plugin.id)
    if (plugin.enabled) await changePlugin({ id: plugin.id, action: 'disable' })
    await removePluginData(plugin.id)
    return changePlugin({ id: plugin.id, action: 'remove' })
  })
}

const decisionItems = computed(() => [
  { value: 'download-remove', label: `${t('plugins.conflict.downloadRemove')} ${t('conflicts.recommended')}` },
  { value: 'keep-data', label: t('plugins.conflict.keepData') },
  { value: 'remove-data', label: t('plugins.conflict.removeData') },
])

const wanted = (plugin: PluginRow) => plugin.choice === 'install' || (plugin.inBuild && plugin.choice !== 'remove')
const error = computed(() => actionError.value ?? (loadError.value ? t('plugins.loadFailed') : null))
</script>

<template>
  <AdminSystemPage id="plugins" :title="t('plugins.title')" :description="t('plugins.description')">
    <UAlert v-if="error" color="error" variant="subtle" :description="error" role="alert" />

    <UAlert v-if="data?.listFile" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :title="t('plugins.redeployManual')" :description="t('plugins.listFile')" role="status">
      <template #actions>
        <UButton size="sm" color="warning" variant="outline" :icon="copiedValue === data.listFile ? 'i-lucide-check' : 'i-lucide-copy'" :label="t('plugins.copyListFile')" @click="copy(data.listFile)" />
      </template>
    </UAlert>
    <pre v-if="data?.listFile" class="overflow-x-auto rounded-md bg-elevated p-3 font-mono text-xs">{{ data.listFile }}</pre>

    <div v-if="status === 'pending' && !data" class="space-y-2">
      <USkeleton v-for="index in 4" :key="index" class="h-16 w-full" />
    </div>
    <UEmpty v-else-if="data && !data.plugins.length" icon="i-lucide-puzzle" :title="t('plugins.empty')" />

    <AppList v-if="data?.plugins.length">
      <AppListItem v-for="plugin in data.plugins" :key="plugin.id" :icon="plugin.kind === 'app' ? 'i-lucide-layout-grid' : 'i-lucide-puzzle'">
        <template #name>
          <span class="flex flex-wrap items-center gap-2">
            {{ plugin.name }}
            <UBadge v-if="plugin.inBuild" color="neutral" variant="subtle" :label="t('plugins.inBuild')" />
            <UBadge v-if="plugin.needsRedeploy" color="warning" variant="subtle" :label="t('plugins.needsRedeploy')" />
          </span>
        </template>
        <template #description>
          <span class="block whitespace-normal">
            {{ [plugin.description, t('plugins.version', { version: plugin.version }), plugin.requires.length ? `${t('plugins.requires')} ${plugin.requires.join(', ')}` : null].filter(Boolean).join(' · ') }}
          </span>
          <UAlert v-if="plugin.missing?.length" color="warning" variant="subtle" class="mt-2" :title="t('plugins.missing')">
            <template #description>
              <span v-for="message in plugin.missing" :key="message" class="block">{{ message }}</span>
            </template>
          </UAlert>
        </template>
        <div class="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <UButton
            v-if="wanted(plugin)"
            color="neutral"
            variant="outline"
            size="sm"
            :label="t('plugins.remove')"
            :disabled="busy || !!plugin.removalBlockedBy"
            :title="plugin.removalBlockedBy ?? undefined"
            @click="remove(plugin)"
          />
          <UButton v-else size="sm" :label="t('plugins.install')" :disabled="busy" @click="run(() => changePlugin({ id: plugin.id, action: 'install' }))" />
          <UButton
            v-if="plugin.ownsData"
            color="error"
            variant="outline"
            size="sm"
            :label="t('plugins.removeData')"
            :disabled="busy || !!plugin.dataCleanupBlockedBy"
            :title="plugin.dataCleanupBlockedBy ?? undefined"
            @click="removeData(plugin)"
          />
          <USwitch
            v-if="plugin.inBuild && (plugin.kind === 'feature' || plugin.kind === 'app')"
            :model-value="plugin.enabled"
            :disabled="busy || plugin.required"
            :aria-label="t('plugins.toggle', { name: plugin.name })"
            @update:model-value="enabled => toggle(plugin, enabled)"
          />
        </div>
      </AppListItem>
    </AppList>

    <UModal
      :open="!!asking"
      :title="asking ? t('plugins.conflict.removeTitle', { name: asking.plugin.name }) : ''"
      :description="t('plugins.conflict.description')"
      @update:open="open => !open && !busy && (asking = null)"
    >
      <template #body>
        <p v-if="asking" class="mb-4 text-sm text-default">
          {{ t('plugins.conflict.remove', { name: asking.plugin.name, rows: asking.rows }) }}
        </p>
        <URadioGroup v-model="decision" :items="decisionItems" />
      </template>
      <template #footer>
        <UButton color="neutral" variant="ghost" :label="t('conflicts.cancel')" :disabled="busy" @click="asking = null" />
        <UButton :color="decision === 'remove-data' ? 'error' : 'primary'" :label="t('plugins.conflict.go')" :loading="busy" @click="decide" />
      </template>
    </UModal>
  </AdminSystemPage>
</template>
