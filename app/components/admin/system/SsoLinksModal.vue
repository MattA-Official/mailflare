<script setup lang="ts">
// The setup links just created, for the admin to copy and pass on. Ported from upstream
// src/app/(admin)/accounts/sso-links-dialog.tsx.
import { linksAsText, type SetupLinkRow } from '~/utils/admin/system/sso-setup'

const props = defineProps<{ links: SetupLinkRow[], label: string }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useLanguage()
const toast = useToast()
const open = computed({ get: () => props.links.length > 0, set: (value) => { if (!value) emit('close') } })

async function copy(text: string) {
  const ok = await navigator.clipboard.writeText(text).then(() => true, () => false)
  toast.add({ color: ok ? 'success' : 'error', title: t(ok ? 'oidc.admin.copied' : 'oidc.admin.copyFailed') })
}
</script>

<template>
  <UModal v-model:open="open" :title="t('oidc.admin.linksTitle')" :description="t('oidc.admin.linksNote', { days: 7, label })">
    <template #body>
      <ul class="space-y-2">
        <li v-for="row in links" :key="row.userId" class="flex items-center gap-2 text-sm">
          <span class="min-w-0 flex-1 truncate">{{ row.email }}</span>
          <UButton size="sm" color="neutral" variant="ghost" :label="t('oidc.admin.copy')" @click="copy(row.link)" />
        </li>
      </ul>
    </template>
    <template #footer>
      <div class="flex w-full justify-end">
        <UButton color="neutral" variant="outline" :label="t('oidc.admin.copyAll')" @click="copy(linksAsText(links))" />
      </div>
    </template>
  </UModal>
</template>
