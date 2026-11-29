<script setup lang="ts">
// Admin API keys, ported from legacy/src/app/(admin)/api-keys/page.tsx.
import type { AdminApiKeyScope } from '~/utils/admin/system/settings'
import { needsStepUp, useSecurityStatus } from '~/utils/settings/account/security-status'
import { ADMIN_KEY_PERMISSIONS, createAdminApiKey, fetchAdminApiKeys, parseApiKeyScopes, revokeAdminApiKey } from '~/utils/admin/system/settings'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
// Creating a key asks the admin to confirm it is them first.
const confirming = ref(false)
const { status: security } = useSecurityStatus()
useHead({ title: () => t('admin.section.apiKeysTitle') })

const { data: apiKeys, status, refresh } = useAsyncData('admin-api-keys', fetchAdminApiKeys)

const createOpen = ref(false)
const name = ref('')
const scopes = ref<AdminApiKeyScope[]>(['domains'])
const mcpAllowed = ref(false)
const createdMcpAllowed = ref(false)
const newKey = ref<string | null>(null)
const { copy, copied } = useCopy()
const creating = ref(false)
const createError = ref<string | null>(null)
const revokeError = ref<string | null>(null)
const revoking = ref<string | null>(null)
const confirmRevoke = ref<{ id: string, name: string } | null>(null)

watch(createOpen, (open) => {
  if (!open) {
    newKey.value = null
    createError.value = null
  }
})

function toggleScope(scope: AdminApiKeyScope, checked: boolean) {
  scopes.value = checked ? [...scopes.value, scope] : scopes.value.filter(item => item !== scope)
}

async function create(stepUpToken: string) {
  creating.value = true
  createError.value = null
  try {
    newKey.value = await createAdminApiKey({ name: name.value.trim(), scopes: scopes.value, mcpAllowed: mcpAllowed.value }, stepUpToken)
    createdMcpAllowed.value = mcpAllowed.value
    name.value = ''
    scopes.value = ['domains']
    await refresh()
  } catch (error) {
    // A refused confirmation is the dialog's to explain.
    if (needsStepUp(error)) throw error
    createError.value = error instanceof Error ? error.message : t('apiKeys.createFailed')
  } finally {
    creating.value = false
  }
}

function copyKey() {
  if (newKey.value) void copy(newKey.value)
}

async function revoke() {
  const target = confirmRevoke.value
  if (!target) return
  confirmRevoke.value = null
  revoking.value = target.id
  revokeError.value = null
  try {
    await revokeAdminApiKey(target.id)
    await refresh()
  } catch {
    revokeError.value = t('adminKeys.revokeFailed')
  } finally {
    revoking.value = null
  }
}
</script>

<template>
  <AdminSystemPage id="api-keys" :title="t('admin.section.apiKeysTitle')">
    <template #actions>
      <UButton icon="i-lucide-plus" :label="t('apiKeys.new')" @click="createOpen = true" />
    </template>

    <UAlert v-if="revokeError" role="alert" color="error" variant="subtle" :title="revokeError" />
    <div v-if="status === 'pending' && !apiKeys" class="space-y-2">
      <USkeleton v-for="index in 3" :key="index" class="h-20 w-full rounded-lg" />
    </div>
    <UEmpty
      v-else-if="!apiKeys?.length"
      variant="outline"
      icon="i-lucide-key-round"
      :title="t('apiKeys.none')"
      :actions="[{ label: t('apiKeys.new'), icon: 'i-lucide-plus', color: 'neutral', variant: 'outline', onClick: () => { createOpen = true } }]"
    />
    <AppList v-else>
      <AppListItem v-for="key in apiKeys" :key="key.id" icon="i-lucide-key-round" >
        <template #name>
          {{ key.name }}
          <UBadge v-if="key.kind === 'mcp'" color="neutral" variant="outline" label="MCP" class="ms-2 align-middle" />
        </template>
        <template #description>
          {{ key.prefix }}...
          <span class="mt-1 flex flex-wrap gap-1">
            <UBadge v-for="scope in parseApiKeyScopes(key.scopes)" :key="scope" color="neutral" variant="outline" :label="scope" />
          </span>
        </template>
        <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-trash-2" :loading="revoking === key.id" :disabled="!!revoking" :label="t('common.revoke')" @click="confirmRevoke = { id: key.id, name: key.name }" />
      </AppListItem>
    </AppList>

    <UModal v-model:open="createOpen" :dismissible="!creating" :title="newKey ? t('apiKeys.createdTitle') : t('apiKeys.createTitle')" :description="newKey ? t('apiKeys.copyNow') : t('apiKeys.nameAndAccess')" scrollable>
      <template #body>
        <form v-if="!newKey" class="space-y-4" @submit.prevent="confirming = true">
          <UFormField :label="t('apiKeys.keyName')">
            <UInput v-model="name" :maxlength="100" :placeholder="t('adminKeys.namePlaceholder')" />
          </UFormField>
          <UCheckbox v-model="mcpAllowed" :label="t('apiKeys.allowMcp')" :description="t('adminKeys.allowMcpHint')" />
          <fieldset class="space-y-2">
            <legend class="mb-2 text-sm font-medium">
              {{ t('apiKeys.permissions') }}
            </legend>
            <UCheckbox
              v-for="scope in ADMIN_KEY_PERMISSIONS"
              :key="scope.value"
              :model-value="scopes.includes(scope.value)"
              :label="t(scope.labelKey)"
              :description="t(scope.descriptionKey)"
              @update:model-value="value => toggleScope(scope.value, value === true)"
            />
          </fieldset>
          <UAlert v-if="createError" role="alert" color="error" variant="subtle" :title="createError" />
          <UButton type="submit" :loading="creating" :disabled="!name.trim() || scopes.length === 0" :label="creating ? t('accounts.creating') : t('adminKeys.createKey')" />
        </form>
        <div v-else class="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
          <code class="block break-all rounded bg-default p-2 text-xs">{{ newKey }}</code>
          <AdminSystemMcpInstructions v-if="createdMcpAllowed" mode="admin" :api-key="newKey" />
          <div class="flex gap-2">
            <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-copy" :label="copied ? t('common.copied') : t('apiKeys.copyKey')" @click="copyKey" />
            <UButton size="sm" color="neutral" variant="ghost" :label="t('common.done')" @click="createOpen = false" />
          </div>
        </div>
      </template>
    </UModal>

    <UModal :open="!!confirmRevoke" :title="t('common.revoke')" :description="confirmRevoke ? t('apiKeys.revokeConfirm', { name: confirmRevoke.name }) : ''" @update:open="open => !open && (confirmRevoke = null)">
      <template #footer>
        <UButton color="neutral" variant="outline" :label="t('common.cancel')" @click="confirmRevoke = null" />
        <UButton color="error" :label="t('common.revoke')" @click="revoke" />
      </template>
    </UModal>
    <SettingsAccountStepUpDialog
      v-model:open="confirming"
      :has-password="security?.passwordSet ?? false"
      :has-passkey="(security?.passkeys.length ?? 0) > 0"
      :require-second-factor="security?.requireSecondFactor ?? false"
      :totp-enabled="security?.totpEnabled ?? false"
      action="api_key.create"
      :on-authorized="create"
    />
  </AdminSystemPage>
</template>
