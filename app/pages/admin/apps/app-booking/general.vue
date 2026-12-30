<script setup lang="ts">
// Booking's own General screen, at upstream's address: its activity switches. Ported from upstream
// app-booking src/pages/(admin)/general/page.tsx.
definePageMeta({ layout: 'dashboard', nav: 'admin', auth: { role: 'admin', primary: true, requireMailbox: true } })

const { t } = useLanguage()
useHead({ title: () => t('calendar.bookings') })
</script>

<template>
  <AdminSystemPage id="app-booking-general" :title="t('calendar.bookings')">
    <AdminActivitySwitches app="app-booking" />
  </AdminSystemPage>
</template>
