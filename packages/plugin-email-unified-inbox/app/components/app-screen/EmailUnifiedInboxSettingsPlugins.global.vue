<script setup lang="ts">
// The unified inbox menu's page under Settings -> Plugins: which combined views it shows, and which inboxes it
// covers. Ported from upstream's plugin-email-unified-inbox src/components/unified-settings.tsx.
import { UNIFIED_VIEWS } from '../../utils/email-unified-inbox/views'
import { useUnifiedInboxStrings } from '../../utils/email-unified-inbox/strings'

const { t } = useLanguage()
const s = useUnifiedInboxStrings()
const { mailboxes } = useSelectedMailbox()
const { shown, sections, ready, save, failed } = useUnifiedInboxChoice(mailboxes)
const inboxes = computed(() => shown.value?.map(mailbox => mailbox.id) ?? [])
const views = computed(() => sections.value ?? UNIFIED_VIEWS.map(view => view.href))

function toggleView(href: string, next: boolean) {
  void save({ sections: next ? [...views.value, href] : views.value.filter(item => item !== href) })
}
function toggleInbox(id: string, next: boolean) {
  void save({ ids: next ? [...inboxes.value, id] : inboxes.value.filter(item => item !== id) })
}
</script>

<template>
  <div class="space-y-6">
    <UAlert v-if="failed" color="error" variant="subtle" icon="i-lucide-circle-alert" :description="s('settings.saveFailed')" role="alert" />
    <UCard>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ s('settings.sections') }}
        </h2>
      </template>
      <div class="space-y-3">
        <USwitch
          v-for="view in UNIFIED_VIEWS"
          :key="view.href"
          :label="t(view.labelKey)"
          :model-value="views.includes(view.href)"
          :disabled="!ready"
          @update:model-value="(next: boolean) => toggleView(view.href, next)"
        />
      </div>
    </UCard>
    <UCard>
      <template #header>
        <h2 class="font-semibold text-highlighted">
          {{ s('settings.inboxes') }}
        </h2>
      </template>
      <div class="space-y-3">
        <!-- At least one stays on. -->
        <USwitch
          v-for="mailbox in mailboxes"
          :key="mailbox.id"
          :label="mailbox.displayName ?? mailbox.localPart"
          :description="`${mailbox.localPart}@${mailbox.hostname}`"
          :model-value="inboxes.includes(mailbox.id)"
          :disabled="!shown || (inboxes.includes(mailbox.id) && inboxes.length === 1)"
          @update:model-value="(next: boolean) => toggleInbox(mailbox.id, next)"
        />
      </div>
    </UCard>
  </div>
</template>
