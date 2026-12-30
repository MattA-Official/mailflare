<script setup lang="ts">
// The mail search box for a list panel's navbar (upstream mail-search-input + header-search). On phones
// it is an icon until tapped, then covers the navbar. "/" focuses it through data-mail-search-input.
// The open folder shows as an `in:` at the start of the box (e745634); only the typed words are searched,
// since the page already limits the list.
import { useEventListener } from '@vueuse/core'
import { labelIdFromPath, searchScope, stripScope, withScope } from '../../../packages/plugin-app-email/src/system/components/mail-search/mail-search-utils'
import { FOLDERS_CHANGED_EVENT, getMailboxFolders } from '~/utils/folders/client'

const { t } = useLanguage()
const route = useRoute()
const { input } = useMailSearch()
const { selectedMailbox, mailboxes } = useSelectedMailbox()
const { shortcutsActive, openCommandPalette } = useShortcuts()
const expanded = ref(false)
const field = useTemplateRef<{ inputRef?: HTMLInputElement }>('field')

const labelId = computed(() => labelIdFromPath(route.path))
const label = shallowRef<{ id: string, name: string }>()
const scope = computed(() => searchScope(route.path, label.value && label.value.id === labelId.value ? label.value.name : undefined))
const text = ref(withScope(scope.value, input.value))
const words = computed(() => stripScope(text.value))
watch(words, (value) => {
  input.value = value
})
// Another page: swap the `in:` and keep the typed words. A search cleared elsewhere clears them too.
watch(scope, (next) => {
  text.value = withScope(next, words.value)
})
watch(input, (value) => {
  if (value !== words.value) text.value = withScope(scope.value, value)
})

function loadLabel() {
  const id = labelId.value
  if (!id) return
  const ids = (selectedMailbox.value ? [selectedMailbox.value] : mailboxes.value).map(mailbox => mailbox.id)
  for (const mailboxId of ids) {
    getMailboxFolders<{ folders?: { id: string, name: string }[] }>(mailboxId)
      .then((data) => {
        const found = data.folders?.find(folder => folder.id === id)
        if (found && labelId.value === id) label.value = { id: found.id, name: found.name }
      })
      .catch(() => undefined)
  }
}
watch(() => [labelId.value, selectedMailbox.value?.id, mailboxes.value.length], loadLabel, { immediate: true })
if (import.meta.client) useEventListener(window, FOLDERS_CHANGED_EVENT, loadLabel)

// A click lands before the space after the `in:`, so typing would join the scope; start at the end.
function caretToEnd(event: FocusEvent) {
  const element = event.target as HTMLInputElement
  requestAnimationFrame(() => {
    if (document.activeElement === element && element.selectionStart === element.selectionEnd) element.setSelectionRange(element.value.length, element.value.length)
  })
}

function clear() {
  text.value = withScope(scope.value, '')
}

async function expand() {
  expanded.value = true
  await nextTick()
  field.value?.inputRef?.focus()
}
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center max-lg:justify-end">
    <UButton
      icon="i-lucide-search"
      color="neutral"
      :variant="words ? 'soft' : 'ghost'"
      class="lg:hidden"
      :class="expanded && 'hidden'"
      :aria-label="t('search.mail')"
      @click="expand"
    />
    <form
      role="search"
      class="min-w-0 flex-1 lg:block"
      :class="expanded ? 'max-lg:absolute max-lg:inset-x-2 max-lg:top-1/2 max-lg:z-10 max-lg:-translate-y-1/2' : 'max-lg:hidden'"
      @submit.prevent
    >
      <UInput
        ref="field"
        v-model="text"
        icon="i-lucide-search"
        variant="soft"
        size="lg"
        class="max-w-2xl lg:min-w-96"
        :ui="{ base: 'rounded-full' }"
        data-mail-search-input
        :aria-label="t('search.mail')"
        :placeholder="shortcutsActive ? t('search.mailHint') : t('search.mail')"
        @focus="caretToEnd"
        @blur="expanded = false"
      >
        <template #trailing>
          <UButton
            v-if="words"
            icon="i-lucide-x"
            color="neutral"
            variant="link"
            size="sm"
            :aria-label="t('search.clear')"
            @mousedown.prevent
            @click="clear"
          />
          <UButton v-else-if="shortcutsActive" color="neutral" variant="link" size="sm" class="max-sm:hidden" :title="t('search.openPalette')" @click="openCommandPalette">
            <UKbd value="meta" /><UKbd value="K" />
          </UButton>
        </template>
      </UInput>
    </form>
  </div>
</template>
