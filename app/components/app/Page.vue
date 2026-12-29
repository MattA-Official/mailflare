<script setup lang="ts">
// The standard signed-in page, in upstream's layout (Matt, 2026-12-29): the top bar holds the sidebar
// toggle, the admin search on admin pages and the app buttons; the page opens with a large title (`h1`),
// an optional description and the page's own actions at its right. Once the title scrolls away a small
// copy sticks to the top. Phones name the page in the top bar instead. Ported from upstream's admin
// layout, PageHeader and StickyPageTitle.
//
// Inside the settings modal the same page draws upstream's SettingsPage frame instead: a header that stays on
// top with the title (or a breadcrumb, `crumbs`) and the actions, then the content; the modal keeps the search.
export type PageCrumb = { label: string, onClick?: () => void }
const props = defineProps<{ id: string, title: string, description?: string, wide?: boolean, crumbs?: PageCrumb[] }>()
const inModal = useSettingsModal() !== null
if (!inModal) useHead({ title: () => props.title })
const { t } = useLanguage()
const trail = computed<PageCrumb[]>(() => props.crumbs ?? [{ label: props.title }])
const route = useRoute()

const adminSearch = useAdminSearch()
const isAdmin = computed(() => route.meta.nav === 'admin')
const query = computed(() => (isAdmin.value ? adminSearch.value : ''))
// Searching for the page's own name keeps the whole page.
const searchedPageName = computed(() => query.value.trim() !== '' && props.title.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase()))
const content = ref<HTMLElement | null>(null)
const noMatch = useSettingsFilter(content, query, searchedPageName)

// The small sticky title shows once the page's own title has scrolled out of view.
const heading = ref<HTMLElement | null>(null)
const headingHidden = ref(false)
let observer: IntersectionObserver | undefined
onMounted(() => {
  if (!heading.value) return
  observer = new IntersectionObserver(([entry]) => {
    headingHidden.value = !!entry && !entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0) + 1
  })
  observer.observe(heading.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div v-if="inModal" :id="id" class="flex flex-col pb-4">
    <header class="z-10 flex items-center gap-4 bg-linear-to-b from-(--ui-bg) from-75% to-transparent py-4 pe-10 md:sticky md:top-0">
      <nav :aria-label="t('common.breadcrumb')" class="me-auto flex min-w-0 items-center gap-2">
        <template v-for="(crumb, index) in trail" :key="`${index}:${crumb.label}`">
          <UIcon v-if="index > 0" name="i-lucide-chevron-right" class="size-4 shrink-0 text-muted" />
          <h1 v-if="index === trail.length - 1" class="truncate text-highlighted" :class="index === 0 ? 'text-xl font-semibold' : 'text-sm font-medium'">
            {{ crumb.label }}
          </h1>
          <UButton v-else color="neutral" variant="link" class="shrink-0 p-0 text-sm font-medium text-muted hover:text-highlighted" :disabled="!crumb.onClick" :label="crumb.label" @click="crumb.onClick?.()" />
        </template>
      </nav>
      <div v-if="$slots.actions" class="flex shrink-0 flex-wrap items-center justify-end gap-2">
        <slot name="actions" />
      </div>
    </header>
    <p v-if="description" class="-mt-2 mb-4 text-sm text-muted">
      {{ description }}
    </p>
    <div class="space-y-6">
      <slot />
    </div>
  </div>
  <UDashboardPanel v-else :id="id">
    <template #header>
      <AppNavbar :title="title" mobile-title>
        <UInput
          v-if="isAdmin"
          v-model="adminSearch"
          icon="i-lucide-search"
          :placeholder="t('admin.search')"
          :aria-label="t('admin.search')"
          variant="soft"
          class="w-full max-w-xl max-md:hidden"
        >
          <template v-if="adminSearch" #trailing>
            <UButton color="neutral" variant="link" size="sm" icon="i-lucide-x" :aria-label="t('search.clear')" @click="adminSearch = ''" />
          </template>
        </UInput>
      </AppNavbar>
      <UDashboardToolbar v-if="$slots.toolbar">
        <slot name="toolbar" />
      </UDashboardToolbar>
    </template>
    <template #body>
      <div aria-hidden="true" class="sticky -top-4 z-20 -mt-4 h-0 max-md:hidden sm:-top-6 sm:-mt-6">
        <div v-if="headingHidden" class="relative mx-auto w-full" :class="wide ? 'max-w-5xl' : 'max-w-3xl'">
          <div class="relative z-10 -mx-3 flex items-center gap-3 bg-default px-3 pb-3 pt-4 sm:pt-5">
            <p class="min-w-0 flex-1 truncate text-base font-medium text-highlighted">
              {{ title }}
            </p>
          </div>
          <div class="pointer-events-none absolute inset-x-0 top-full h-4 bg-linear-to-b from-(--ui-bg) to-transparent" />
        </div>
      </div>
      <div ref="content" class="mx-auto w-full space-y-6" :class="wide ? 'max-w-5xl' : 'max-w-3xl'">
        <div class="relative flex flex-wrap items-start justify-between gap-4 pt-2 max-md:pt-0">
          <div class="min-w-0">
            <h1 ref="heading" class="text-2xl font-medium text-highlighted max-md:sr-only md:text-3xl">
              {{ title }}
            </h1>
            <p v-if="description" class="mt-1 text-sm text-muted">
              {{ description }}
            </p>
          </div>
          <div v-if="$slots.actions" class="ms-auto flex shrink-0 flex-wrap items-center justify-end gap-2 self-end">
            <slot name="actions" />
          </div>
        </div>
        <slot />
        <p v-if="noMatch" role="status" class="py-6 text-sm text-muted">
          {{ t('admin.searchNoMatch') }}
        </p>
      </div>
    </template>
  </UDashboardPanel>
</template>
