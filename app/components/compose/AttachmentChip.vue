<script setup lang="ts">
// One file in the composer: uploading (with progress), failed, sent as a download link, or attached.
// Ported from renderAttachmentChip in legacy/src/components/compose/compose-form.tsx.
import { formatAttachmentSize } from '~/utils/compose/compose-utils'

const props = defineProps<{
  item: { id: string, name: string, size: number, type: string, stored: boolean }
  linked?: boolean
  progress?: number
  error?: string
}>()
const emit = defineEmits<{ remove: [] }>()
const { t } = useLanguage()
const uploading = computed(() => props.progress !== undefined && !props.error)
const tooltip = computed(() => props.linked ? t('compose.sentAsLink') : undefined)
</script>

<template>
  <UTooltip :text="tooltip" :disabled="!tooltip">
    <div
      :title="item.stored && !linked ? t('compose.carriedOver') : undefined"
      class="relative flex max-w-full shrink-0 items-center gap-2 overflow-hidden rounded-lg px-2 py-1 text-xs"
      :class="error ? 'bg-default text-muted ring-1 ring-inset ring-default' : 'bg-elevated'"
    >
      <span v-if="uploading" aria-hidden="true" class="absolute inset-y-0 left-0 bg-primary/15 transition-[width] duration-300" :style="{ width: `${progress}%` }" />
      <UTooltip v-if="error" :text="error">
        <UIcon name="i-lucide-circle-alert" class="relative size-4 shrink-0 text-error" :aria-label="error" />
      </UTooltip>
      <UIcon v-else-if="uploading" name="i-lucide-loader-2" class="relative size-4 shrink-0 animate-spin text-muted" aria-hidden="true" />
      <UIcon v-else-if="linked" name="i-lucide-link-2" class="relative size-4 shrink-0 text-muted" aria-hidden="true" />
      <UIcon v-else name="i-lucide-file-text" class="relative size-4 shrink-0 text-muted" />
      <span class="relative max-w-48 truncate font-medium" :class="error && 'text-muted'">{{ item.name }}</span>
      <span class="relative text-muted">{{ linked && item.type ? `${item.type} - ${formatAttachmentSize(item.size)}` : formatAttachmentSize(item.size) }}</span>
      <button type="button" class="relative rounded-full p-1 text-muted hover:bg-accented hover:text-default" @click="emit('remove')">
        <UIcon name="i-lucide-x" class="size-3.5" />
        <span class="sr-only">{{ t('compose.removeAttachment') }}</span>
      </button>
    </div>
  </UTooltip>
</template>
