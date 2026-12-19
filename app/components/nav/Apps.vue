<script setup lang="ts">
// Sidebar for the calendar, drive and contacts sections: switch between the apps. Section-specific navigation
// (drive folders, upcoming events) can be added into #app-sidebar-extra with <Teleport>.
defineProps<{ collapsed?: boolean }>()

const { t } = useLanguage()
const user = useCurrentUser()
// Apps an admin switched off (Admin -> Plugins) drop out of the list.
const { isVisible, isListed } = useVisibleApps()
</script>

<template>
  <div class="flex flex-col gap-px">
    <NavItem v-if="isVisible('app-email')" to="/inbox" :label="t('navigation.inbox')" icon="i-lucide-inbox" :collapsed="collapsed" />
    <NavItem v-if="user?.calendarEnabled !== false && isVisible('app-calendar')" to="/calendar" :label="t('account.calendar')" icon="i-lucide-calendar-days" :collapsed="collapsed" />
    <NavItem v-if="user?.calendarEnabled !== false && isVisible('app-booking')" to="/booking" :label="t('calendar.bookings')" icon="i-lucide-calendar-check" :collapsed="collapsed" />
    <NavItem v-if="user?.driveEnabled !== false && isVisible('app-drive')" to="/drive" :label="t('account.drive')" icon="i-lucide-hard-drive" :collapsed="collapsed" />
    <NavItem v-if="isVisible('app-contacts')" to="/contacts" :label="t('navigation.contacts')" icon="i-lucide-users-round" :collapsed="collapsed" />
    <NavItem v-if="isListed('app-calls')" to="/calls" :label="t('videoCalls.title')" icon="i-lucide-video" :collapsed="collapsed" />
    <NavItem v-if="isVisible('app-contacts')" to="/directory" :label="t('directory.title')" icon="i-lucide-building-2" :collapsed="collapsed" />
    <div id="app-sidebar-extra" class="mt-2 flex flex-col gap-px" />
  </div>
</template>
