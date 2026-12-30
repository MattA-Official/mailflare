<script setup lang="ts">
// Admin -> System: whether the system and every app is ready, what is missing, versions and whether they work
// together. Ported from upstream's src/app/(admin)/system/page.tsx (0.6.0) without "Check for updates" and
// release choices (the fork deploys what is committed); the database update card sits at the top instead. An app with a settings screen links to /system/<app>.
import type { SystemItem } from '~/utils/admin/system/plugins'
import { KIND_ORDER, STATUS_COLOR, fetchSystem } from '~/utils/admin/system/plugins'
import { useAppScreens } from '~/utils/app-screens'

definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
const screens = useAppScreens()
useHead({ title: () => t('system.title') })

const { data, status, error } = useAsyncData('admin-system', fetchSystem)

const groups = computed(() => KIND_ORDER
  .map(kind => ({ kind, items: data.value?.items.filter(item => item.kind === kind && item.inBuild) ?? [] }))
  .filter(group => group.items.length > 0))
const missing = computed(() => data.value?.items.filter(item => !item.inBuild) ?? [])
const sections = computed(() => data.value
  ? [
      { id: 'system', title: t('system.group.system'), items: [data.value.system] },
      ...groups.value.map(group => ({ id: group.kind, title: t(`system.group.${group.kind}`), items: group.items })),
      ...(missing.value.length ? [{ id: 'available', title: t('system.group.available'), items: missing.value }] : []),
    ]
  : [])

const problems = (item: SystemItem) => item.checks.filter(check => check.status !== 'ok')
/** The message and, when it says something more, the fix, as sentences. */
function checkText(check: SystemItem['checks'][number]) {
  const sentence = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`
  return [check.message, check.fix].filter((text, index, all): text is string => !!text && all.indexOf(text) === index).map(sentence).join(' ')
}
</script>

<template>
  <AdminSystemPage id="system" :title="t('system.title')" :description="t('system.description')">
    <!-- Fork: database updates, which upstream applies on its Updates page. -->
    <AdminSystemUpdateCard id="update" class="scroll-mt-24" />
    <UAlert v-if="error" color="error" variant="subtle" :description="t('system.loadFailed')" role="alert" />
    <div v-if="status === 'pending' && !data" class="space-y-2">
      <USkeleton v-for="index in 4" :key="index" class="h-16 w-full" />
    </div>

    <section v-for="section in sections" :key="section.id" class="space-y-2">
      <h2 class="font-semibold text-highlighted">
        {{ section.title }}
      </h2>
      <AppList>
        <AppListItem v-for="item in section.items" :key="item.id">
          <template #name>
            <span class="flex flex-wrap items-center gap-2">
              {{ item.name }}
              <UBadge v-if="item.inBuild" :color="STATUS_COLOR[item.status]" variant="subtle" :label="t(`system.status.${item.status}`)" />
              <UBadge v-if="!item.inBuild" color="neutral" variant="outline" :label="t('system.notInBuild')" />
              <UBadge v-else-if="!item.enabled" color="neutral" variant="outline" :label="t('system.off')" />
            </span>
          </template>
          <template #description>
            <span class="block space-y-1 whitespace-normal">
              <span v-for="check in problems(item)" :key="check.id" class="block">
                <span class="font-medium">{{ check.title }}.</span> {{ checkText(check) }}
              </span>
              <span v-for="problem in item.compatibility.problems" :key="problem" class="block">{{ problem }}</span>
            </span>
          </template>
          <span class="shrink-0 text-sm text-muted">{{ t('plugins.version', { version: item.version }) }}</span>
          <UButton
            v-if="item.kind === 'app' && item.inBuild && screens.has(item.id, 'settings')"
            :to="`/system/${item.id}`"
            color="neutral"
            variant="outline"
            size="sm"
            icon="i-lucide-settings"
            :label="t('system.app.settings')"
          />
        </AppListItem>
      </AppList>
    </section>
  </AdminSystemPage>
</template>
