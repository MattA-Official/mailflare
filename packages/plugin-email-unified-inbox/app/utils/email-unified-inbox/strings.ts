// The plugin's own strings (src/strings.json), by the current language with English as the fallback. Upstream
// writes them inline in its components; the menu's view names are core keys (navigation.*).
import strings from '../../../src/strings.json'

type Catalogue = Record<string, Record<string, string>>

export function useUnifiedInboxStrings() {
  const { locale } = useLanguage()
  return (key: string): string => (strings as Catalogue)[locale.value]?.[key] ?? (strings as Catalogue).en?.[key] ?? key
}
