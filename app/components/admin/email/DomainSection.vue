<script setup lang="ts">
// One mail direction of a domain's setup: a status header with a service menu, then the chosen service's
// setup, which opens and closes. A service with a single status shows it beside the label instead (#inline).
// Ported from upstream's src/app/(admin)/domains/ProviderSection.tsx.
import type { DropdownMenuItem } from '@nuxt/ui'
import { readSectionOpen, writeSectionOpen } from '~/utils/admin/email/dns-records'

const props = defineProps<{
  title: string
  /** true = set up, false = needs setup, null = nothing chosen or not known. */
  ok: boolean | null
  value: string
  options: { id: string, title: string }[]
  disabled?: boolean
  cleanups?: { title: string, busy: boolean, disabled: boolean, run: () => void }[]
  error?: string | null
  storageKey: string
}>()
const emit = defineEmits<{ change: [string] }>()
const slots = defineSlots<{ inline?: () => unknown, default?: () => unknown }>()
const { t } = useLanguage()

const selected = computed(() => props.options.find(option => option.id === props.value))
const selectedTitle = computed(() => selected.value?.title ?? t('domains.notSelected'))
const chosenOpen = ref<boolean | null>(null)
onMounted(() => {
  chosenOpen.value = readSectionOpen(props.storageKey)
})
// Decided by the first known status and then kept, so finishing a setup does not close it mid-use.
const defaultOpen = ref<boolean | null>(null)
watch(() => props.ok, (ok) => {
  if (defaultOpen.value === null && ok !== null) defaultOpen.value = !ok
}, { immediate: true })
const open = computed(() => chosenOpen.value ?? defaultOpen.value ?? true)

function toggle() {
  writeSectionOpen(props.storageKey, !open.value)
  chosenOpen.value = !open.value
}

// A newly picked service starts from its own default, so its setup is not hidden by an old choice.
function pick(next: string) {
  writeSectionOpen(props.storageKey, null)
  chosenOpen.value = null
  defaultOpen.value = null
  emit('change', next)
}

const items = computed<DropdownMenuItem[]>(() => [...props.options, { id: 'none', title: t('domains.notSelected') }].map(choice => ({
  label: choice.title,
  type: 'checkbox' as const,
  checked: choice.id === (selected.value?.id ?? 'none'),
  onUpdateChecked: (checked: boolean) => {
    if (checked) pick(choice.id)
  },
})))
</script>

<template>
  <section class="flex flex-col gap-1 overflow-clip rounded-2xl">
    <div class="flex items-center justify-between gap-3 rounded-md bg-elevated/60 px-5 py-4 text-sm">
      <div v-if="slots.inline" class="flex min-w-0 flex-1 flex-wrap items-center gap-3">
        <UIcon v-if="ok === null" name="i-lucide-minus" class="size-5 shrink-0 text-dimmed" />
        <span v-else :title="t(ok ? 'domains.setUp' : 'domains.needsSetup')" class="flex shrink-0"><AdminEmailDomainStatusBadge :ok="ok" circle /></span>
        <span class="min-w-0 text-[15px] font-medium text-highlighted">{{ title }}</span>
        <div class="flex min-w-0 flex-wrap items-center gap-2 font-medium text-muted">
          <slot name="inline" />
        </div>
      </div>
      <button v-else type="button" :aria-expanded="open" class="flex min-w-0 flex-1 items-center gap-3 text-left" @click="toggle">
        <UIcon v-if="ok === null" name="i-lucide-minus" class="size-5 shrink-0 text-dimmed" />
        <span v-else :title="t(ok ? 'domains.setUp' : 'domains.needsSetup')" class="flex shrink-0"><AdminEmailDomainStatusBadge :ok="ok" circle /></span>
        <span class="min-w-0 text-[15px] font-medium text-highlighted">{{ title }}</span>
      </button>
      <UDropdownMenu :items="items" :content="{ align: 'end' }">
        <UButton color="neutral" variant="link" trailing-icon="i-lucide-chevron-down" :disabled="disabled" :label="selectedTitle" :aria-label="`${title}: ${selectedTitle}`" class="shrink-0 p-0 font-medium text-highlighted" />
      </UDropdownMenu>
    </div>
    <!-- Hidden rather than unmounted: the setup inside reports the status shown above. -->
    <div v-if="selected && !slots.inline && slots.default" v-show="open" class="rounded-md bg-elevated/60 px-5 py-4 text-sm">
      <slot />
    </div>
    <p v-if="error" role="alert" class="rounded-md bg-elevated/60 px-5 py-4 text-sm text-error">
      {{ error }}
    </p>
    <template v-if="open || slots.inline">
      <div v-for="cleanup in cleanups" :key="cleanup.title" class="flex flex-wrap items-center justify-between gap-2 rounded-md bg-elevated/60 px-5 py-4 text-sm text-muted">
        <span>{{ t('domains.stillSetUp', { title: cleanup.title }) }}</span>
        <UButton size="sm" color="neutral" variant="outline" :disabled="cleanup.busy || cleanup.disabled" :label="cleanup.busy ? t('domains.removing') : t('domains.cleanUp')" @click="cleanup.run" />
      </div>
    </template>
  </section>
</template>
