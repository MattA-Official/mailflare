<script setup lang="ts">
// Which activities are written to Admin -> Activity. With `app`, only that app's switches, as a section of
// its settings screen; nothing when it has none. Only the primary administrator sees it. Ported from
// upstream's src/components/activity/activity-switches.tsx: each row is clickable as a whole.
import type { TranslationKey } from '#lib/i18n/types'
import { type ActivitySwitchChange, type ActivitySwitchItem, activityGroupName, fetchActivitySwitches, groupActivitySwitches, saveActivitySwitch } from '~/utils/admin/system/activity-switches'

const props = defineProps<{ app?: string }>()
const { t } = useLanguage()
const toast = useToast()
const user = useCurrentUser()
const allowed = computed(() => Boolean(user.value?.isPrimaryAdmin))

const { data, status, error } = useAsyncData('activity-settings', () => (allowed.value ? fetchActivitySwitches() : Promise.resolve([] as ActivitySwitchItem[])), { watch: [allowed] })
const items = computed(() => (data.value ?? []).filter(item => !props.app || item.app === props.app))
const groups = computed(() => groupActivitySwitches(items.value))

function setOn(change: ActivitySwitchChange) {
  data.value = data.value?.map(item => (item.type === change.type ? { ...item, on: change.on } : item))
}

// One after another, so quick clicks end on the last one.
let chain: Promise<void> = Promise.resolve()
function flip(item: ActivitySwitchItem, on = !item.on) {
  const change = { type: item.type, on }
  setOn(change)
  chain = chain.then(() => saveActivitySwitch(change)).then(() => {
    toast.add({ id: `activity-${change.type}`, title: t(on ? 'activity.switches.turnedOn' : 'activity.switches.turnedOff', { label: t(item.label as TranslationKey) }), color: 'success' })
    refreshNuxtData('admin-activity')
  }).catch((cause) => {
    setOn({ type: change.type, on: !on })
    toast.add({ title: cause instanceof Error ? cause.message : t('activity.switches.saveFailed'), color: 'error' })
  })
}

function onRowClick(event: MouseEvent, item: ActivitySwitchItem) {
  // The switch and the info icon handle their own clicks.
  if ((event.target as Element).closest('button, label')) return
  flip(item)
}
</script>

<template>
  <template v-if="allowed">
    <template v-if="error">
      <p v-if="!app" role="alert" class="text-sm text-muted">
        {{ t('activity.switches.loadFailed') }}
      </p>
    </template>
    <template v-else-if="status === 'pending' && !data">
      <USkeleton v-if="!app" class="h-24 w-full" />
    </template>
    <div v-else-if="items.length" class="space-y-4" data-setting-section>
      <h2 v-if="app" class="font-semibold text-highlighted">
        {{ t('activity.switches.title') }}
      </h2>
      <UCard v-for="[group, list] in groups" :key="group">
        <template v-if="!app || groups.length > 1" #header>
          <h3 class="font-semibold text-highlighted">
            {{ activityGroupName(group, t) }}
          </h3>
        </template>
        <div class="divide-y divide-default">
          <div
            v-for="item in list"
            :key="item.type"
            data-setting-block
            class="flex cursor-pointer items-center justify-between gap-4 py-3 transition-opacity first:pt-0 last:pb-0 hover:opacity-60"
            @click="onRowClick($event, item)"
          >
            <div class="flex min-w-0 items-center gap-1">
              <label :for="`activity-${item.type}`" class="cursor-pointer text-sm text-default">{{ t(item.label as TranslationKey) }}</label>
              <UTooltip v-if="item.description" :text="t(item.description as TranslationKey)">
                <UButton color="neutral" variant="link" size="xs" icon="i-lucide-info" :aria-label="t(item.description as TranslationKey)" class="p-0.5 text-muted" />
              </UTooltip>
            </div>
            <USwitch :id="`activity-${item.type}`" size="sm" :model-value="item.on" @update:model-value="flip(item, $event)" />
          </div>
        </div>
      </UCard>
      <p class="text-sm text-muted">
        {{ t('activity.switches.hint') }}
      </p>
    </div>
  </template>
</template>
