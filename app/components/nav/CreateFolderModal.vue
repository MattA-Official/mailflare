<script setup lang="ts">
// "Create folder" dialog from the mail sidebar (upstream dashboard-nav). Given a folder, it edits that folder's
// name and colour instead (upstream 06ffa4a).
import { folderColorKeys } from '#lib/folders/color-keys'
import { DEFAULT_FOLDER_COLOR, FOLDER_COLOR_OPTIONS } from '#lib/folders/colors'
import type { FolderColor } from '#lib/folders/types'
import { FOLDERS_CHANGED_EVENT, invalidateFolderCache } from '~/utils/folders/client'

type Folder = { id: string, name: string, color: FolderColor }
const props = defineProps<{ mailboxId: string, folder?: Folder | null }>()
const emit = defineEmits<{ saved: [folder: Folder] }>()
const open = defineModel<boolean>('open', { default: false })

const { t } = useLanguage()
const toast = useToast()
const name = ref('')
const color = ref<FolderColor>(DEFAULT_FOLDER_COLOR)
const saving = ref(false)

const editing = computed(() => Boolean(props.folder))

// The folder can arrive in the same tick as `open`, so both are watched, and a dialog mounted open fills at once.
watch([open, () => props.folder], ([value]) => {
  if (!value) return
  name.value = props.folder?.name ?? ''
  color.value = FOLDER_COLOR_OPTIONS.find(option => option.value === props.folder?.color)?.value ?? DEFAULT_FOLDER_COLOR
}, { immediate: true })

async function submit() {
  if (!name.value.trim()) return
  saving.value = true
  try {
    const folder = await api<Folder>('/api/folders', {
      method: props.folder ? 'PATCH' : 'POST',
      body: { id: props.folder?.id, mailboxId: props.mailboxId, name: name.value, color: color.value },
    })
    invalidateFolderCache()
    window.dispatchEvent(new Event(FOLDERS_CHANGED_EVENT))
    emit('saved', folder)
    open.value = false
  } catch (error) {
    const fallback = t(props.folder ? 'navigation.updateFolderFailed' : 'navigation.createFolderFailed')
    toast.add({ color: 'error', title: error instanceof Error && error.message ? error.message : fallback })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t(editing ? 'navigation.editFolder' : 'navigation.createFolder')" :description="t(editing ? 'navigation.editFolderDescription' : 'navigation.folderDescription')">
    <template #body>
      <form id="create-folder" class="space-y-4" @submit.prevent="submit">
        <UFormField :label="t('navigation.folderName')" name="name">
          <UInput v-model="name" :placeholder="t('navigation.folderExample')" autofocus />
        </UFormField>
        <UFormField :label="t('navigation.color')" name="color">
          <div class="flex flex-wrap gap-2" role="radiogroup" :aria-label="t('navigation.folderColor')">
            <button
              v-for="option in FOLDER_COLOR_OPTIONS"
              :key="option.value"
              type="button"
              role="radio"
              :aria-checked="color === option.value"
              :aria-label="t(folderColorKeys[option.value])"
              :title="t(folderColorKeys[option.value])"
              class="size-8 rounded-full border-2 transition-transform hover:scale-110"
              :class="color === option.value ? 'border-inverted ring-2 ring-accented ring-offset-2 ring-offset-default' : 'border-transparent'"
              :style="{ backgroundColor: option.value }"
              @click="color = option.value"
            />
          </div>
        </UFormField>
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="create-folder" :loading="saving" :disabled="!name.trim()" :label="editing ? t(saving ? 'common.saving' : 'common.save') : t(saving ? 'navigation.creating' : 'navigation.createFolder')" />
    </template>
  </UModal>
</template>
