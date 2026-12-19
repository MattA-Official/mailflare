<script setup lang="ts">
// The Launcher: every app in the menu that this account can open, as a grid of icons with each app's number.
// Ported from upstream's packages/plugin-app-launcher/src/pages/launcher/page.tsx and layout.tsx (0.6.0). The
// fork keeps its standard signed-in shell (sidebar, header with the assistant and apps menu) instead of upstream's
// own header, so the assistant opens from the header rather than from a message box under the grid.
import { useEventListener } from '@vueuse/core'
import type { TranslationKey } from '#lib/i18n/types'
import { BADGE_MIN_AGE_MS, badgeLabel, fetchBadges } from '../utils/launcher/badges'

definePageMeta({ layout: 'dashboard', nav: 'apps', auth: { app: 'app-launcher' } })

const { t } = useLanguage()
const { apps } = useVisibleApps()
const menuApps = computed(() => apps.value?.filter(app => app.menu) ?? null)

// Empty until known, or if it cannot be read. One app failing leaves only its own badge out (the server's job).
const badges = ref<Record<string, number>>({})
let loadedAt = 0
async function loadBadges() {
  if (document.hidden || Date.now() - loadedAt < BADGE_MIN_AGE_MS) return
  loadedAt = Date.now()
  badges.value = await fetchBadges().catch(() => badges.value)
}
onMounted(loadBadges)
useEventListener(window, 'focus', loadBadges)
</script>

<template>
  <AppPage id="launcher" :title="t('launcher.title')">
    <ul v-if="menuApps" class="launcher-grid grid grid-cols-3 gap-4 md:grid-cols-4">
      <li v-for="app in menuApps" :key="app.id">
        <NuxtLink :to="app.href" class="group flex flex-col items-center gap-1 rounded-2xl p-2 text-center text-sm font-medium text-default focus-visible:outline-2 focus-visible:outline-primary">
          <span class="relative transition-transform duration-200 group-hover:scale-110 group-focus-visible:scale-110 motion-reduce:transition-none">
            <img :src="app.icon" alt="" class="size-16 object-contain md:size-20">
            <UBadge
              v-if="badgeLabel(badges[app.id])"
              :label="badgeLabel(badges[app.id])!"
              color="error"
              size="sm"
              class="absolute -end-1 -top-1 rounded-full"
            />
          </span>
          {{ t(app.labelKey as TranslationKey) }}
        </NuxtLink>
      </li>
    </ul>
    <div v-else class="grid grid-cols-3 gap-4 md:grid-cols-4" aria-hidden="true">
      <div v-for="index in 6" :key="index" class="flex flex-col items-center gap-2 p-2">
        <USkeleton class="size-16 rounded-2xl md:size-20" />
        <USkeleton class="h-4 w-16" />
      </div>
    </div>
  </AppPage>
</template>

<style scoped>
/* The grid grows into place as one piece (upstream's globals.css). */
@keyframes launcher-grid-enter {
  from { opacity: 0; transform: scale(0.92); }
}
.launcher-grid { animation: launcher-grid-enter 320ms ease-out 100ms backwards; }
@media (prefers-reduced-motion: reduce) {
  .launcher-grid { animation: none; }
}
</style>
