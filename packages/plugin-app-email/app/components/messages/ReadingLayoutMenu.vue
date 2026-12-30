<script setup lang="ts">
// The quick settings at the end of the list's or the reader's header: the reading layout and preview
// mode. Ported from reading-layout-menu.tsx.
import { usePreviewMode } from '~/composables/messages/usePreviewMode'
import { type ReadingLayout, useReadingLayout } from '~/composables/messages/useReadingLayout'

const { t } = useLanguage()
const [readingLayout, setReadingLayout] = useReadingLayout()
const [previewMode, setPreviewMode] = usePreviewMode()
const layouts: ReadingLayout[] = ['rows', 'columns', 'split']
</script>

<template>
  <UPopover :content="{ align: 'end' }">
    <UTooltip :text="t('common.quickSettings')">
      <UButton icon="i-lucide-ellipsis-vertical" color="neutral" variant="ghost" size="sm" class="rounded-full" :aria-label="t('common.quickSettings')" />
    </UTooltip>
    <template #content>
      <div class="w-64 p-2">
        <p class="px-1.5 pb-1.5 text-xs font-semibold text-muted">{{ t('settings.reading.title') }}</p>
        <div class="flex gap-1" role="group" :aria-label="t('settings.reading.title')">
          <UTooltip v-for="layout in layouts" :key="layout" :text="t(`settings.reading.${layout}`)">
            <button
              type="button"
              class="cursor-pointer rounded-lg p-1 hover:bg-elevated"
              :aria-label="t(`settings.reading.${layout}`)"
              :aria-pressed="readingLayout === layout"
              @click="setReadingLayout(layout)"
            >
              <MessagesReadingLayoutPreview :layout="layout" :current="readingLayout === layout" />
            </button>
          </UTooltip>
        </div>
        <USeparator class="my-2" />
        <div class="flex items-center gap-2 px-1.5 py-1">
          <USwitch :model-value="previewMode" size="sm" :label="t('list.previewMode')" :ui="{ root: 'flex-1 flex-row-reverse justify-between gap-2', label: 'font-normal' }" @update:model-value="setPreviewMode($event)" />
          <UTooltip :text="t('list.previewModeHint')">
            <UIcon name="i-lucide-info" class="size-4 shrink-0 text-muted" :aria-label="t('list.previewModeHint')" />
          </UTooltip>
        </div>
      </div>
    </template>
  </UPopover>
</template>
