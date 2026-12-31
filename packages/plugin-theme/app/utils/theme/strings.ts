// The plugin's own strings (src/strings.json), by the current language with English as the fallback. Upstream
// writes them inline in its components.
import strings from '../../../src/strings.json'

type Catalogue = Record<string, Record<string, string>>

export function useThemeStrings() {
  const { locale } = useLanguage()
  return (key: string, values: Record<string, string> = {}): string => {
    const text = (strings as Catalogue)[locale.value]?.[key] ?? (strings as Catalogue).en?.[key] ?? key
    return text.replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? `{${name}}`)
  }
}
