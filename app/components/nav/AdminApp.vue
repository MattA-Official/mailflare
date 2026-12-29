<script setup lang="ts">
// An app in the admin menu: its logo and name, opening its only settings screen or unfolding the list of
// them. Ported from upstream's src/components/admin-app-nav.tsx; in the icon rail the logo opens the list
// as a menu.
const props = defineProps<{ id: string, label: string, image: string, links: { href: string, label: string }[], single?: boolean, collapsed?: boolean, searching?: boolean }>()

const route = useRoute()
const storageKey = computed(() => `mailflare:nav:admin-section-open:${props.id}`)
const open = ref(false)
onMounted(() => {
  try {
    open.value = localStorage.getItem(storageKey.value) === 'true'
  } catch {
    // Keep it closed.
  }
})
function toggle() {
  open.value = !open.value
  try {
    localStorage.setItem(storageKey.value, JSON.stringify(open.value))
  } catch {
    // Storage can be unavailable in private windows.
  }
}

const isActive = (href: string) => route.path === href || route.path.startsWith(`${href}/`)
const containsActive = computed(() => props.links.some(link => isActive(link.href)))
// The app holding the open page shows its list, as does a search.
const expanded = computed(() => props.searching || open.value || containsActive.value)
const menuItems = computed(() => [
  [{ label: props.label, type: 'label' as const }],
  props.links.map(link => ({ label: link.label, to: link.href, class: isActive(link.href) ? 'font-semibold' : undefined })),
])
</script>

<template>
  <UDropdownMenu v-if="collapsed && !single" :items="menuItems" :content="{ side: 'right', align: 'start' }">
    <UTooltip :text="label" :content="{ side: 'right' }">
      <UButton color="neutral" :variant="containsActive ? 'soft' : 'ghost'" square block :aria-label="label" class="justify-start">
        <img :src="image" alt="" class="size-5 shrink-0 rounded">
      </UButton>
    </UTooltip>
  </UDropdownMenu>
  <UTooltip v-else-if="single" :text="label" :disabled="!collapsed" :content="{ side: 'right' }">
    <UButton
      :to="links[0]!.href"
      color="neutral"
      :variant="containsActive ? 'soft' : 'ghost'"
      :square="collapsed"
      block
      :aria-label="collapsed ? label : undefined"
      :aria-current="containsActive ? 'page' : undefined"
      class="justify-start"
      :class="containsActive && 'text-primary font-semibold'"
    >
      <img :src="image" alt="" class="size-5 shrink-0 rounded">
      <span v-if="!collapsed" class="min-w-0 flex-1 truncate text-left">{{ label }}</span>
    </UButton>
  </UTooltip>
  <div v-else>
    <UButton
      color="neutral"
      variant="ghost"
      block
      :aria-expanded="expanded"
      class="justify-start"
      :class="containsActive && 'font-semibold'"
      @click="toggle"
    >
      <img :src="image" alt="" class="size-5 shrink-0 rounded">
      <span class="min-w-0 flex-1 truncate text-left">{{ label }}</span>
      <UIcon name="i-lucide-chevron-down" class="size-3.5 shrink-0 text-muted transition-transform" :class="expanded && 'rotate-180'" />
    </UButton>
    <ul v-if="expanded">
      <li v-for="(link, index) in links" :key="link.href" class="relative">
        <NuxtLink
          :to="link.href"
          :aria-current="isActive(link.href) ? 'page' : undefined"
          class="flex h-8 items-center rounded-md ps-10 pe-3 text-sm transition-colors"
          :class="isActive(link.href) ? 'bg-elevated font-semibold text-primary' : 'text-toned hover:bg-elevated/60'"
        >
          <span class="truncate">{{ link.label }}</span>
        </NuxtLink>
        <!-- The line runs from the first dot to the last, under the middle of the logo. -->
        <span v-if="links.length > 1" aria-hidden="true" class="pointer-events-none absolute start-[1.3rem] w-px -translate-x-1/2 bg-accented" :class="[index === 0 ? 'top-1/2' : 'top-0', index === links.length - 1 ? 'bottom-1/2' : 'bottom-0']" />
        <span aria-hidden="true" class="pointer-events-none absolute start-[1.3rem] top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" :class="isActive(link.href) ? 'bg-primary' : 'bg-accented'" />
      </li>
    </ul>
  </div>
</template>
