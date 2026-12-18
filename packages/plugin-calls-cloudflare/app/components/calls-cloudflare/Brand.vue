<script setup lang="ts">
// The installation's icon and name, for the top left of the call screens.
// Ported from upstream's packages/plugin-calls-cloudflare/src/call/brand.tsx (0.6.0).
const { appName } = useBranding()
</script>

<template>
  <div class="flex min-w-0 items-center gap-2">
    <AppLogo />
    <span class="truncate text-base font-semibold text-highlighted">{{ appName }}</span>
  </div>
</template>
