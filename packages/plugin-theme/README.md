# Theme plugin for Mailflare

![](/screenshots/panel.png)

Each user picks the colors of the app under Settings -> Plugins -> Theme colors: a ready-made theme, or their own colors for light and for dark (main color, buttons, page background, panels, text, faded text, borders, delete, warning and success), plus a background image. Colors can be saved as named themes. Everything is kept in the browser, so it does not follow the user to another device.

List it in Mailflare's `mailflare.config.json`; the build downloads it:

```json
{ "plugins": { "theme": "0.1.0" } }
```

It needs a Mailflare with the `app.root` slot (plugin SDK 1.5.0).
