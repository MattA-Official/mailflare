<script setup lang="ts">
// Ported from inbox-reading-layout-settings.tsx. The layout itself moved to the menu at the end of the
// list's and the reader's header (MessagesReadingLayoutMenu), as upstream has it.
import { AUTO_ADVANCE, useStoredToggle } from '~/utils/settings/mail/preferences'

const { t } = useLanguage()
const autoAdvance = useStoredToggle(AUTO_ADVANCE)
</script>

<template>
  <div class="space-y-3">
    <SettingsMailSettingRow :title="t('settings.reading.autoAdvanceTitle')" :description="t('settings.reading.autoAdvanceDescription')">
      <USwitch v-model="autoAdvance" :aria-label="t('settings.reading.autoAdvanceTitle')" />
    </SettingsMailSettingRow>
  </div>
</template>
