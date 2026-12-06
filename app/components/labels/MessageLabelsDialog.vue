<script setup lang="ts">
// Ticks the mailbox's labels on or off for the conversation of `messageId`. Nothing moves. A label
// created here is put on the conversation straight away. Ported from
// legacy/src/components/labels/message-labels-dialog.tsx.
import { folderColorKeys } from '#lib/folders/color-keys'
import { DEFAULT_FOLDER_COLOR, FOLDER_COLOR_OPTIONS } from '#lib/folders/colors'
import type { FolderColor } from '#lib/folders/types'
import { useMailboxFolders } from '~/composables/messages/useMailboxFolders'
import { FOLDERS_CHANGED_EVENT, invalidateFolderCache } from '~/utils/folders/client'
import { deleteLabel, setConversationLabel, useConversationLabels } from '~/utils/labels/client'

const props = defineProps<{ messageId: string, mailboxId: string }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useLanguage()
const mailboxLabels = useMailboxFolders(() => (open.value ? props.mailboxId : undefined))
const applied = useConversationLabels(() => props.messageId, open)
const appliedIds = computed(() => new Set(applied.value.map(label => label.id)))
const pending = ref<string | null>(null)
const error = ref<string | null>(null)
const name = ref('')
const color = ref<FolderColor>(DEFAULT_FOLDER_COLOR)
const creating = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) error.value = null
})

async function toggle(labelId: string, next: boolean) {
  pending.value = labelId
  error.value = null
  try {
    applied.value = await setConversationLabel(props.messageId, labelId, next)
  } catch (nextError) {
    error.value = nextError instanceof Error ? nextError.message : t('label.changeFailed')
  } finally {
    pending.value = null
  }
}

async function remove(labelId: string, labelName: string) {
  if (!await confirmDestructive(t('label.deleteConfirm', { name: labelName }))) return
  error.value = null
  try {
    await deleteLabel(labelId)
  } catch (nextError) {
    error.value = nextError instanceof Error ? nextError.message : t('label.changeFailed')
  }
}

async function create() {
  const trimmed = name.value.trim()
  if (!trimmed) return
  creating.value = true
  error.value = null
  try {
    const created = await api<{ id: string }>('/api/folders', {
      method: 'POST',
      body: { mailboxId: props.mailboxId, name: trimmed, color: color.value },
    })
    invalidateFolderCache()
    window.dispatchEvent(new Event(FOLDERS_CHANGED_EVENT))
    name.value = ''
    color.value = DEFAULT_FOLDER_COLOR
    applied.value = await setConversationLabel(props.messageId, created.id, true)
  } catch (nextError) {
    error.value = nextError instanceof Error ? nextError.message : t('navigation.createFolderFailed')
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t('navigation.folders')" :description="t('label.description')">
    <template #body>
      <ul v-if="mailboxLabels.length > 0" class="space-y-1">
        <li v-for="label in mailboxLabels" :key="label.id" class="group flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-elevated">
          <UCheckbox
            :id="`label-${messageId}-${label.id}`"
            :model-value="appliedIds.has(label.id)"
            :disabled="pending !== null"
            @update:model-value="(value) => void toggle(label.id, value === true)"
          />
          <label :for="`label-${messageId}-${label.id}`" class="min-w-0 flex-1 cursor-pointer">
            <LabelsLabelChips :labels="[label]" />
          </label>
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-trash-2"
            class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            :aria-label="`${t('label.delete')}: ${label.name}`"
            :title="t('label.delete')"
            @click="remove(label.id, label.name)"
          />
        </li>
      </ul>
      <p v-else class="text-sm text-muted">
        {{ t('navigation.noFolders') }}
      </p>
      <UAlert v-if="error" color="error" variant="subtle" :title="error" class="mt-3" />
      <form :id="`new-label-${messageId}`" class="mt-4 space-y-3 border-t border-default pt-4" @submit.prevent="create">
        <UFormField :label="t('navigation.folderName')" name="name">
          <UInput v-model="name" :placeholder="t('navigation.folderExample')" class="w-full" />
        </UFormField>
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
        <UButton type="submit" :loading="creating" :disabled="!name.trim()" :label="creating ? t('navigation.creating') : t('navigation.createFolder')" />
      </form>
    </template>
  </UModal>
</template>
