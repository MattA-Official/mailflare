<script setup lang="ts">
// Theme colors' page under Settings -> Plugins: a ready-made theme or the user's own colors for light and dark,
// a background picture, and named themes. Ported from upstream's plugin-theme src/theme-settings.tsx (0.1.1).
import { COLOR_FIELDS, PRESETS, findTheme, isEdited, readImage, readStored, saveState, type ColorKey, type Mode, type Theme } from '../../utils/theme/theme-utils'
import { useTheme } from '../../utils/theme/use-theme'
import { useThemeStrings } from '../../utils/theme/strings'

const s = useThemeStrings()
const state = useTheme()
const mode = ref<Mode>(import.meta.client && document.documentElement.classList.contains('dark') ? 'dark' : 'light')
const name = ref('')
const colors = computed(() => state.value[mode.value])
const own = computed(() => state.value.themes.find(theme => theme.id === state.value.selected))
const edited = computed(() => isEdited(state.value))
const hasCustom = computed(() => Boolean(state.value.image) || [state.value.light, state.value.dark].some(set => Object.keys(set).length > 0))

async function pick(theme: Theme) {
  const known = findTheme(state.value, state.value.selected)
  if (known && edited.value && !(await confirmDialog(s('confirm.switch')))) return
  saveState({ ...state.value, selected: theme.id, light: theme.light, dark: theme.dark })
}

/** Back to Mailflare's own colors; saved themes stay. */
async function reset() {
  if (edited.value && !(await confirmDialog(s('confirm.reset')))) return
  saveState({ ...state.value, selected: 'default', light: {}, dark: {}, image: undefined })
}

async function pickImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // Picking the same file again must count as a change.
  input.value = ''
  if (!file) return
  const image = await readImage(file).catch(() => null)
  if (image) saveState({ ...state.value, image })
  // Storage may be full, in which case nothing was kept.
  if (!image || !readStored()?.includes(image)) await alertDialog(s('image.failed'))
}

function setColor(key: ColorKey, value: string | undefined) {
  const next = Object.fromEntries(Object.entries(colors.value).filter(([name]) => name !== key))
  if (value) next[key] = value
  saveState({ ...state.value, [mode.value]: next })
}

function saveAsNew() {
  if (!name.value.trim()) return
  const theme = { id: `own-${Date.now().toString(36)}`, name: name.value.trim(), light: state.value.light, dark: state.value.dark }
  saveState({ ...state.value, selected: theme.id, themes: [...state.value.themes, theme] })
  name.value = ''
}

function update(id: string) {
  saveState({ ...state.value, themes: state.value.themes.map(theme => (theme.id === id ? { ...theme, light: state.value.light, dark: state.value.dark } : theme)) })
}

async function remove(theme: Theme) {
  if (!(await confirmDestructive(s('confirm.delete', { name: theme.name })))) return
  // The colors stay on screen; only the saved copy goes.
  saveState({ ...state.value, selected: '', themes: state.value.themes.filter(item => item.id !== theme.id) })
}

const fieldColor = (key: ColorKey) => colors.value[key] ?? COLOR_FIELDS.find(field => field.key === key)![mode.value]
</script>

<template>
  <div class="space-y-6">
    <UCard>
      <UFormField :label="s('theme')" :description="s('theme.description')">
        <div role="group" :aria-label="s('theme')" class="mt-2 flex flex-col gap-2">
          <div v-for="(group, index) in [PRESETS, state.themes]" v-show="group.length" :key="index" class="flex flex-wrap gap-2" :class="index ? 'border-t border-default pt-2' : ''">
            <UTooltip v-for="theme in group" :key="theme.id" :text="theme.name">
              <UButton
                color="neutral"
                variant="ghost"
                :aria-label="theme.name"
                :aria-pressed="state.selected === theme.id"
                class="size-10 justify-center rounded-full border-2 p-0"
                :class="state.selected === theme.id ? 'border-inverted' : 'border-transparent'"
                @click="pick(theme)"
              >
                <!-- The swatch shows the theme's own color, which is data and not a design token. -->
                <span aria-hidden="true" class="size-7 rounded-full" :style="{ backgroundColor: theme[mode].accent ?? COLOR_FIELDS[0]![mode] }" />
              </UButton>
            </UTooltip>
          </div>
        </div>
      </UFormField>
    </UCard>

    <UCard>
      <template #header>
        <div class="flex items-center justify-between gap-2">
          <h2 class="font-semibold text-highlighted">
            {{ s('custom') }}
          </h2>
          <UButton color="primary" variant="link" :label="s('reset')" :disabled="!hasCustom" @click="reset" />
        </div>
      </template>
      <div class="divide-y divide-default">
        <div class="flex items-center justify-between gap-4 pb-4">
          <div>
            <p class="text-sm font-medium text-highlighted">
              {{ s('colorsFor') }}
            </p>
            <p class="text-xs text-muted">
              {{ s('colorsFor.description') }}
            </p>
          </div>
          <div role="group" :aria-label="s('colorsFor')" class="flex gap-2">
            <UButton
              v-for="item in (['light', 'dark'] as const)"
              :key="item"
              color="neutral"
              :variant="mode === item ? 'soft' : 'ghost'"
              :aria-pressed="mode === item"
              class="rounded-full"
              :label="s(item)"
              @click="mode = item"
            />
          </div>
        </div>
        <div v-for="field in COLOR_FIELDS" :key="field.key" class="flex items-center justify-between gap-4 py-3">
          <label :for="`theme-${field.key}`" class="text-sm text-default">{{ s(field.label) }}</label>
          <div class="flex items-center gap-2">
            <UButton v-if="colors[field.key]" color="neutral" variant="ghost" size="sm" :label="s('reset')" @click="setColor(field.key, undefined)" />
            <input
              :id="`theme-${field.key}`"
              type="color"
              :value="fieldColor(field.key)"
              class="h-10 w-16 shrink-0 cursor-pointer rounded-md border border-default bg-default p-1"
              @input="setColor(field.key, ($event.target as HTMLInputElement).value)"
            >
          </div>
        </div>
        <div class="flex items-center justify-between gap-4 py-3">
          <div>
            <label for="theme-image" class="text-sm font-medium text-highlighted">{{ s('image') }}</label>
            <p class="text-xs text-muted">
              {{ s('image.description') }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <UButton v-if="state.image" color="neutral" variant="ghost" size="sm" :label="s('remove')" @click="saveState({ ...state, image: undefined })" />
            <input id="theme-image" type="file" accept="image/*" class="max-w-56 text-sm text-muted file:mr-2 file:rounded-md file:border-0 file:bg-elevated file:px-3 file:py-1.5 file:text-default" @change="pickImage">
          </div>
        </div>
        <div class="space-y-3 pt-4">
          <UFormField :label="s('saveTheme')" :description="edited ? s('saveTheme.edited') : s('saveTheme.name')" name="theme-name">
            <form class="flex gap-2" @submit.prevent="saveAsNew">
              <UInput id="theme-name" v-model="name" :maxlength="40" :placeholder="s('themeName')" class="flex-1" />
              <UButton type="submit" :label="s('save')" :disabled="!name.trim()" />
            </form>
          </UFormField>
          <div v-if="own" class="flex justify-end gap-2">
            <UButton color="neutral" variant="ghost" :label="s('delete', { name: own.name })" @click="remove(own)" />
            <UButton color="neutral" variant="ghost" :label="s('update', { name: own.name })" :disabled="!edited" @click="update(own.id)" />
          </div>
        </div>
      </div>
    </UCard>
  </div>
</template>
