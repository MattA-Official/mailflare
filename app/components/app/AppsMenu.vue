<script setup lang="ts">
// The apps menu in the page header: Inbox, Calendar, Bookings, Drive, Contacts and Calls, then the Launcher.
// Ported from legacy/src/components/apps-menu.tsx.
const { t } = useLanguage()
const user = useCurrentUser()
// Apps an admin switched off (Admin -> Plugins) drop out of the menu.
const { isVisible, isListed } = useVisibleApps()

const items = computed(() => [[
  ...(isVisible('app-email') ? [{ label: t('navigation.inbox'), icon: 'i-lucide-inbox', to: '/inbox' }] : []),
  ...(user.value?.calendarEnabled !== false && isVisible('app-calendar') ? [{ label: t('account.calendar'), icon: 'i-lucide-calendar-days', to: '/calendar' }] : []),
  ...(user.value?.calendarEnabled !== false && isVisible('app-booking') ? [{ label: t('calendar.bookings'), icon: 'i-lucide-calendar-clock', to: '/booking' }] : []),
  ...(user.value?.driveEnabled !== false && isVisible('app-drive') ? [{ label: t('account.drive'), icon: 'i-lucide-hard-drive', to: '/drive' }] : []),
  ...(isVisible('app-contacts')
    ? [
        { label: t('navigation.contacts'), icon: 'i-lucide-users-round', to: '/contacts' },
        { label: t('directory.title'), icon: 'i-lucide-building-2', to: '/directory' },
      ]
    : []),
  ...(isListed('app-calls') ? [{ label: t('videoCalls.title'), icon: 'i-lucide-video', to: '/calls' }] : []),
], ...(isListed('app-launcher') ? [[{ label: t('launcher.title'), icon: 'i-lucide-layout-grid', to: '/launch' }]] : [])])
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'end' }" :ui="{ content: 'w-56' }">
    <UButton icon="i-lucide-grip" color="neutral" variant="ghost" :aria-label="t('account.openApps')" />
  </UDropdownMenu>
</template>
