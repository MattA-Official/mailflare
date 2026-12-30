<script setup lang="ts">
// One sidebar row: an icon, a label and an unread count, collapsing to an icon with a tooltip in the
// icon rail. Rows with `onMessageDrop` accept messages dragged from a list (upstream components-nav).
import { getMessageDragData } from '#lib/messages/drag-utils'

const props = defineProps<{
  label: string
  icon: string
  to?: string
  count?: number
  iconColor?: string
  collapsed?: boolean
  /** Active when the route is this path or below it. Defaults to `to`. */
  activePath?: string
  /** Active only on that exact path, not below it. */
  exact?: boolean
  onMessageDrop?: (messageIds: string[]) => void
  onPrefetch?: () => void
  /** Shows an edit button on hover, beside the link (upstream 06ffa4a). */
  onEdit?: () => void
  editLabel?: string
}>()
const emit = defineEmits<{ click: [] }>()

const route = useRoute()
const dragOver = ref(false)
const active = computed(() => {
  const path = props.activePath ?? props.to
  return !!path && (route.path === path || (!props.exact && route.path.startsWith(`${path}/`)))
})
const countLabel = computed(() => (props.count && props.count > 0 ? (props.count > 99 ? '99+' : String(props.count)) : undefined))

function onDragOver(event: DragEvent) {
  if (!props.onMessageDrop) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dragOver.value = true
}

function onDrop(event: DragEvent) {
  dragOver.value = false
  if (!props.onMessageDrop || !event.dataTransfer) return
  const payload = getMessageDragData(event.dataTransfer)
  if (!payload) return
  event.preventDefault()
  props.onMessageDrop(payload.messageIds)
}
</script>

<template>
  <div :class="onEdit && !collapsed && 'group/nav relative'">
  <UTooltip :text="label" :disabled="!collapsed" :content="{ side: 'right' }">
    <UButton
      :to="to"
      color="neutral"
      :variant="active ? 'soft' : 'ghost'"
      :square="collapsed"
      block
      :aria-label="collapsed ? (countLabel ? `${label}, ${countLabel}` : label) : undefined"
      :aria-current="active ? 'page' : undefined"
      class="relative justify-start"
      :class="[active && 'text-primary font-semibold', dragOver && 'ring-1 ring-primary bg-primary/10', countLabel && 'font-semibold']"
      @click="emit('click')"
      @pointerenter="onPrefetch?.()"
      @focus="onPrefetch?.()"
      @dragover="onDragOver"
      @dragleave="dragOver = false"
      @drop="onDrop"
    >
      <UIcon :name="icon" class="size-5 shrink-0" :style="iconColor ? { color: iconColor } : undefined" />
      <span v-if="!collapsed" class="min-w-0 flex-1 truncate text-left">{{ label }}</span>
      <span v-if="!collapsed && countLabel" class="ms-auto text-xs font-semibold tabular-nums" :class="onEdit && 'group-hover/nav:invisible group-focus-within/nav:invisible'">{{ countLabel }}</span>
      <UChip v-if="collapsed && countLabel" :text="countLabel" size="3xl" standalone inset class="absolute -top-1 -right-1" />
    </UButton>
  </UTooltip>
  <!-- A link cannot hold a button, so the edit button sits over the row's end. -->
  <UButton
    v-if="onEdit && !collapsed"
    icon="i-lucide-pencil"
    color="neutral"
    variant="ghost"
    size="xs"
    :aria-label="editLabel"
    :title="editLabel"
    class="pointer-events-none absolute end-1.5 top-1/2 z-10 -translate-y-1/2 rounded-full opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover/nav:pointer-events-auto group-hover/nav:opacity-100 [@media(hover:none)]:hidden"
    @click="onEdit()"
  />
  </div>
</template>
