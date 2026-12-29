// Ported from upstream's src/components/use-settings-filter.ts.
// A section is hidden like a single setting, so no heading is left standing over nothing.
const SEARCHABLE = 'section, [data-setting-section], [data-setting-block]'

/**
 * Hides the sections and settings under `root` that do not mention the query, and reports whether all of them are
 * hidden. One whose title matches keeps everything inside it. Pages without any, such as plain lists, are left alone.
 */
export function useSettingsFilter(root: Ref<HTMLElement | null | undefined>, query: Ref<string>, showAll: Ref<boolean>) {
  const noMatch = ref(false)

  watchEffect((onCleanup) => {
    const element = root.value
    const needle = showAll.value ? '' : query.value.trim().toLocaleLowerCase()
    if (!element) return
    const includes = (node: Element | null) => node?.textContent?.toLocaleLowerCase().includes(needle) ?? false
    const titleMatches = (block: Element) => includes(block.querySelector('h2, h3, h4, label'))

    function apply() {
      const blocks = Array.from(element!.querySelectorAll(SEARCHABLE))
      let shown = 0
      for (const block of blocks) {
        let visible = !needle || includes(block)
        for (let parent = block.parentElement?.closest(SEARCHABLE); !visible && parent && element!.contains(parent); parent = parent.parentElement?.closest(SEARCHABLE)) {
          visible = titleMatches(parent)
        }
        block.toggleAttribute('data-search-hidden', !visible)
        if (visible) shown += 1
      }
      noMatch.value = blocks.length > 0 && shown === 0
    }

    apply()
    if (!needle) return
    // Pages load their settings after the first render. Attribute changes are not observed, so hiding does not loop.
    const observer = new MutationObserver(apply)
    observer.observe(element, { childList: true, subtree: true, characterData: true })
    onCleanup(() => observer.disconnect())
  })

  return noMatch
}
