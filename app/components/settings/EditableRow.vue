<script setup lang="ts">
// A text setting shown as its value with a pencil, as upstream's EditableRow
// (design-system/patterns/editable-row.tsx). Editing swaps the value for a field with Save and
// Cancel. `save` may throw; its message shows under the field and the row stays open.
const props = withDefaults(defineProps<{
  id: string
  title: string
  description?: string
  value: string
  placeholder?: string
  type?: 'text' | 'email'
  autocomplete?: string
  required?: boolean
  multiline?: boolean
  disabled?: boolean
  save: (value: string) => Promise<void> | void
}>(), { description: undefined, placeholder: undefined, type: 'text', autocomplete: undefined })

const { t } = useLanguage()
const draft = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)

function close() {
  draft.value = null
  error.value = null
}

async function submit() {
  if (draft.value === null) return
  if (draft.value === props.value) return close()
  saving.value = true
  error.value = null
  try {
    await props.save(draft.value)
    close()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <SettingsMailSettingRow :title="title" :description="description" wide>
    <template v-if="$slots.description" #description>
      <slot name="description" />
    </template>
    <div v-if="draft === null" class="flex min-w-0 items-center justify-end gap-3">
      <span class="line-clamp-4 min-w-0 whitespace-pre-wrap break-words text-right text-sm text-muted">{{ value || placeholder }}</span>
      <UButton
        v-if="!disabled"
        color="neutral"
        variant="ghost"
        size="sm"
        icon="i-lucide-pencil"
        :aria-label="`${t('common.edit')}: ${title}`"
        @click="draft = value"
      />
    </div>
    <form v-else class="w-full space-y-2" @submit.prevent="submit">
      <UTextarea v-if="multiline" :id="id" v-model="draft" :rows="6" :placeholder="placeholder" autofocus />
      <UInput v-else :id="id" v-model="draft" :type="type" :autocomplete="autocomplete" :required="required" :placeholder="placeholder" autofocus />
      <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <UButton type="button" color="neutral" variant="outline" size="sm" :disabled="saving" :label="t('common.cancel')" @click="close" />
        <UButton type="submit" size="sm" :loading="saving" :label="saving ? t('common.saving') : t('common.save')" />
      </div>
    </form>
  </SettingsMailSettingRow>
</template>
