<script setup lang="ts">
// Settings, as a modal over whatever page is showing, opened by `?settings=<page>` (upstream's SettingsModal,
// src/components/settings/settings-modal.tsx). The menu is on the left; the page on the right reads where it is
// from the injected context, since the route is the page behind.
import { canonicalSettingsValue, parseSettingsParam, SETTINGS_PARAM } from '~/utils/settings/modal'

const { t } = useLanguage()
const route = useRoute()
const openSettings = useOpenSettings()

const value = computed(() => {
  const raw = route.query[SETTINGS_PARAM]
  return typeof raw === 'string' ? raw : null
})
const open = computed({
  get: () => value.value !== null,
  set: (next) => {
    if (next) return
    query.value = ''
    void openSettings(null, { replace: true })
  },
})
const parsed = computed(() => parseSettingsParam(value.value ?? ''))
const current = computed(() => {
  const { section, sub, id } = parsed.value
  return [section, sub ?? id].filter(Boolean).join('/')
})
const sub = computed(() => parsed.value.sub)
const id = computed(() => parsed.value.id)
const detail = computed(() => parsed.value.detail)
provide(settingsModalKey, { sub, id, detail })

// An old name in the address (`?settings=security`) moves to its new one.
watch(value, (next) => {
  if (next === null) return
  const canonical = canonicalSettingsValue(next)
  if (canonical !== next) void openSettings(canonical, { replace: true })
}, { immediate: true })

// The search filters the menu and the blocks of the page that is showing.
const query = ref('')
const content = ref<HTMLElement | null>(null)
const scroller = ref<HTMLElement | null>(null)
const pageTitle = computed(() => content.value?.querySelector('h1')?.textContent?.toLocaleLowerCase() ?? '')
const searchedPageName = computed(() => query.value.trim() !== '' && pageTitle.value.includes(query.value.trim().toLocaleLowerCase()))
const noMatch = useSettingsFilter(content, query, searchedPageName)
watch(current, () => scroller.value?.scrollTo({ top: 0 }))
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('account.settings')"
    :ui="{ content: 'flex h-5/6 w-11/12 max-w-5xl flex-col overflow-hidden max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:rounded-none' }"
  >
    <template #content>
      <div class="flex min-h-0 flex-1 flex-col md:flex-row">
        <SettingsModalNav v-model:query="query" :current="current" />
        <div ref="scroller" class="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 md:px-6">
          <div ref="content" class="mx-auto flex min-h-full w-full max-w-3xl flex-col">
            <LazySettingsSectionsAccount v-if="parsed.section === 'account'" />
            <LazySettingsSectionsCredentials v-else-if="parsed.section === 'credentials'" :sub="sub" />
            <LazySettingsSectionsNotifications v-else-if="parsed.section === 'notifications'" />
            <LazySettingsSectionsImportExport v-else-if="parsed.section === 'import-export'" />
            <LazySettingsSectionsInbox v-else-if="parsed.section === 'inbox'" :sub="sub" />
            <LazySettingsSectionsMailbox v-else-if="parsed.section === 'mailboxes' && id" :key="id" :mailbox-id="id" />
            <LazySettingsSectionsMailboxes v-else-if="parsed.section === 'mailboxes'" />
            <LazySettingsSectionsGroup v-else-if="parsed.section === 'groups' && id" :key="id" :group-id="id" />
            <LazySettingsSectionsGroups v-else-if="parsed.section === 'groups'" />
            <LazySettingsSectionsPlugin v-else-if="parsed.section === 'plugins' && id" :key="id" :plugin-id="id" />
            <LazySettingsSectionsAppearance v-else />
            <p v-if="noMatch" role="status" class="py-6 text-sm text-muted">{{ t('admin.searchNoMatch') }}</p>
          </div>
        </div>
      </div>
      <UButton color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('common.close')" class="absolute end-3 top-3 z-20" @click="open = false" />
    </template>
  </UModal>
</template>
