<script setup lang="ts">
// Back to the list, shown when the reader has the whole width to itself.
// Ported from message-reading-header-button.tsx.
import { useMessageListVisibility } from '~/composables/messages/useMessageListContext'

const { t } = useLanguage()
const visibility = useMessageListVisibility()
const label = computed(() => t('message.nav.backTo', { folder: visibility.value.backLabel }))
</script>

<template>
  <UTooltip v-if="visibility.singleColumn" :text="label">
    <UButton
      color="neutral"
      variant="ghost"
      size="sm"
      class="relative z-10 shrink-0 rounded-full"
      icon="i-lucide-arrow-left"
      :aria-label="label"
      @click="navigateTo(visibility.backHref)"
    />
  </UTooltip>
</template>
