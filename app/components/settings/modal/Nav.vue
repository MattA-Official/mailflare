<script setup lang="ts">
// The settings modal's menu: search, General pages, then each app's settings under Extensions, and the inbox the
// settings are about. Ported from upstream's src/components/settings/settings-nav.tsx.
import { isSettingsValueAt, settingsNavFor, type SettingsNavEntry } from '~/utils/settings/modal-nav'

const props = defineProps<{ current: string }>()
const query = defineModel<string>('query', { required: true })

const { t } = useLanguage()
const { isVisible } = useVisibleApps()
const user = useCurrentUser()
const plugins = usePluginSettingsPages()
const settingsLink = useSettingsLink()
const groups = computed(() => settingsNavFor({ t, query: query.value, isAppVisible: isVisible, canManageMailboxes: user.value?.canManageMailboxes === true, plugins: plugins.value }))

/** The longest value that holds the current page: Password is its own entry, so Credentials does not light up with it. */
const activeValue = computed(() => {
  const values = groups.value.flatMap(group => group.entries.flatMap(entry => [entry.value, ...entry.children.map(child => child.value)]))
  return values.filter(value => isSettingsValueAt(props.current, value)).sort((a, b) => b.length - a.length)[0]
})
const holds = (entry: SettingsNavEntry) => entry.children.some(child => child.value === activeValue.value)
// Menus opened or closed by hand; the others follow the page being shown.
const toggled = ref<Record<string, boolean>>({})
const expanded = (entry: SettingsNavEntry) => (query.value.trim() ? true : toggled.value[entry.label] ?? holds(entry))
function open(entry: SettingsNavEntry) {
  if (entry.children.length) toggled.value = { ...toggled.value, [entry.label]: true }
}
</script>

<template>
  <div class="flex min-h-0 shrink-0 flex-col border-default max-md:border-b md:w-62 md:border-e md:pt-4">
    <div class="ps-4 pe-14 pt-3 md:px-4 md:pt-0">
      <UInput v-model="query" type="search" icon="i-lucide-search" :placeholder="t('common.search')" :aria-label="t('admin.search')" />
    </div>
    <div class="flex min-h-0 min-w-0 flex-1 gap-4 overflow-x-auto px-4 py-3 md:flex-col md:gap-6 md:overflow-y-auto md:pb-6 md:pt-5">
      <div v-for="group in groups" :key="group.label" class="shrink-0 md:space-y-2">
        <h2 class="hidden px-3 text-xs font-semibold text-muted md:block">{{ group.label }}</h2>
        <nav :aria-label="group.label" class="flex gap-px md:flex-col">
          <div v-for="entry in group.entries" :key="entry.label" class="flex gap-px md:flex-col">
            <div class="relative flex items-center">
              <NuxtLink
                :to="settingsLink(entry.children[0]?.value ?? entry.value)"
                replace
                :aria-current="entry.value === activeValue && !entry.children.length ? 'page' : undefined"
                class="flex flex-1 items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors"
                :class="[entry.value === activeValue && !entry.children.length ? 'bg-elevated font-semibold text-primary' : 'text-toned hover:bg-elevated/60', entry.children.length && 'md:pe-9', holds(entry) && 'font-semibold']"
                @click="open(entry)"
              >
                <img v-if="entry.image" :src="entry.image" alt="" class="size-4 shrink-0 rounded">
                <UIcon v-else :name="entry.icon ?? 'i-lucide-puzzle'" class="size-4 shrink-0" />
                {{ entry.label }}
              </NuxtLink>
              <UButton
                v-if="entry.children.length"
                color="neutral"
                variant="ghost"
                size="xs"
                :icon="expanded(entry) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                :aria-label="entry.label"
                :aria-expanded="expanded(entry)"
                class="absolute end-1 hidden md:inline-flex"
                @click="toggled = { ...toggled, [entry.label]: !expanded(entry) }"
              />
            </div>
            <template v-if="expanded(entry)">
              <div v-for="(child, index) in entry.children" :key="child.value" class="relative flex">
                <NuxtLink
                  :to="settingsLink(child.value)"
                  replace
                  :aria-current="child.value === activeValue ? 'page' : undefined"
                  class="flex flex-1 items-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors md:ps-9"
                  :class="child.value === activeValue ? 'bg-elevated font-semibold text-primary' : 'text-toned hover:bg-elevated/60'"
                >
                  {{ child.label }}
                </NuxtLink>
                <!-- The tree line runs from the first dot to the last, under the middle of the entry's icon. -->
                <span v-if="entry.children.length > 1" aria-hidden="true" class="pointer-events-none absolute start-5 hidden w-px -translate-x-1/2 bg-accented md:block" :class="[index === 0 ? 'top-1/2' : 'top-0', index === entry.children.length - 1 ? 'bottom-1/2' : 'bottom-0']" />
                <span aria-hidden="true" class="pointer-events-none absolute start-5 top-1/2 hidden size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full md:block" :class="child.value === activeValue ? 'bg-primary' : 'bg-accented'" />
              </div>
            </template>
          </div>
        </nav>
      </div>
    </div>
    <div v-if="isVisible('app-email')" class="hidden shrink-0 px-4 pb-4 pt-2 md:block">
      <SettingsAccountInboxSwitcher />
    </div>
  </div>
</template>
