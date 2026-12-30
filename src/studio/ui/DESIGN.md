# Gestaltung unter `/admin`

Gilt für Studio und Webseiten-Admin, nicht für die öffentliche Seite.
Ausnahme: das Einwilligungsformular (Druckansicht).

## Werte

| Was | Werte |
|---|---|
| Farben | `studio-*` (Variablen unter `.studio` in `src/index.css`), keine Hex-Werte in Komponenten; hell und dunkel (`.studio[data-theme='dark']`), neue Variable immer in beiden |
| Pastell | `studio-tint-{blue,green,pink,yellow,red}` mit `-ink` für die Schrift darauf |
| Rundung | `rounded-control` 10 px, `rounded-surface` 16 px, `rounded-full` für Pillen. Einzige Abweichung: Einträge in `Tabs` |
| Schrift | `text-title` Seitentitel, `text-lg font-semibold` Abschnitt, `text-sm` Text, `text-xs` Nebenangaben |
| Schatten | `shadow-raised` leicht angehoben, `shadow-overlay` Menü, Toast, Dialog |
| Höhe | Bedienelemente am Handy 44 px, am Desktop 40 px (klein 32 px) |

## Bausteine (`index.tsx`)

- **Rahmen:** `Page`, `PageHeader`, `Section`
- **Knöpfe:** `Button` mit `variant` `primary` (eine je Bereich), `secondary`,
  `quiet`, `danger` und `size` `md` oder `sm`. Für `<a>`, `<Link>` und eigene
  `<button>`: `buttonClass()`, `iconButtonClass()` (immer mit `aria-label`), `linkClass`
- **Formulare:** `Field` (`hint`, `error`), `Input`, `Select`, `Textarea`,
  `Checkbox`. In engen Zeilen `compactFieldClass`; Fehler mit `aria-invalid`
- **Anzeige:** `Tabs`, `Stepper`, `StatCard`, `Badge`, `Notice` (bleibt stehen),
  `EmptyState`, `Loading`, `Disclosure`, `MoreMenu`
- **Rückmeldung:** `toast()` für kurzlebige Meldungen, `confirmDialog()` vor
  Löschen und Ersetzen
