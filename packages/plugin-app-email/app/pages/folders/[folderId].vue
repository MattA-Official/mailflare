<script setup lang="ts">
// Folders were renamed to labels. Old links land on the same list (upstream's folders layout).
definePageMeta({
  middleware: [to => navigateTo(to.fullPath.replace(/^\/folders(?=\/)/, '/labels'), { replace: true })],
})
</script>

<template>
  <span hidden />
</template>
