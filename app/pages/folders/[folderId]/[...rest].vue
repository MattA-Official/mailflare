<script setup lang="ts">
// Old message links under a folder open the same message under its label.
definePageMeta({
  middleware: [to => navigateTo(to.fullPath.replace(/^\/folders(?=\/)/, '/labels'), { replace: true })],
})
</script>

<template>
  <span hidden />
</template>
