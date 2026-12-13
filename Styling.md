# Styling the chatbot

## Theme

Set the keys you want to change. A number used for a size means pixels. Strings can use CSS units such as `24rem`.

```js
const theme = {
  accent: "#0f766e",
  headerBackground: "#134e4a",
  radius: 16,
};
```

Pass the object as `theme` in JavaScript, React, or Vue. On a script tag, set `data-theme='{"accent":"#0f766e","radius":16}'` or use `data-accent="#0f766e"` for just the accent.

Set `colorScheme` to `"dark"` for dark mode or `"auto"` to follow the visitor's system setting. Put dark-only overrides under `theme.dark`.

```js
const appearance = {
  colorScheme: "auto",
  theme: { accent: "#0f766e", dark: { botBubble: "#12332f" } },
};
```

## CSS custom properties

Every theme key also works as a CSS custom property. Convert it to kebab case and add the prefix `--vq-chatbot-`. Set properties on `:root` for the whole page, or on `.vq-chatbot` to scope them to the widget. Values passed in `theme` take precedence over stylesheet values.

```css
.vq-chatbot {
  --vq-chatbot-accent: #0f766e;
  --vq-chatbot-header-background: #134e4a;
  --vq-chatbot-radius: 16px;
}
```

| Use | Theme keys |
| --- | --- |
| Main colours | `accent`, `accentText`, `background`, `text`, `muted`, `border` |
| Header and launcher | `headerBackground`, `headerText`, `launcherBackground`, `launcherText` |
| Message bubbles | `botBubble`, `botBubbleText`, `agentBubble`, `agentBubbleText`, `userBubble`, `userBubbleText` |
| Input and errors | `inputBackground`, `inputBorder`, `inputText`, `errorBackground`, `errorText` |
| Typography | `fontFamily`, `fontSize` |
| Dimensions | `width`, `height`, `radius`, `bubbleRadius`, `buttonRadius`, `launcherSize` |
| Placement | `offsetX`, `offsetY`, `zIndex` |

The [widget stylesheet](packages/core/src/chatbot.css) defines the defaults and available selectors. Use scoped selectors such as `.vq-chatbot .vq-chatbot__header` for additional overrides. To use your own stylesheet, set `data-css="/chat.css"` or set `data-css="false"` and load it yourself.

## Layout and launcher

| `display` | Where chat opens |
| --- | --- |
| `"popup"` | Above the floating button. This is the default. |
| `"drawer"` | Along the side of the window. |
| `"modal"` | In a dialog over the page. |
| `"inline"` | Inside the element named by `target`, without a launcher. |

Use `position: "bottom-left"` to move a floating chat to the left. Set `launcher: { text: "Chat with us" }` to label the floating button, or use `launcher: false` and `trigger: "#open-chat"` to use your own button. The script-tag equivalents for a custom button are `data-launcher="false"` and `data-trigger="#open-chat"`.

To translate the widget's built-in labels, pass `text: { send: "Envoyer" }` or `data-text='{"send":"Envoyer"}'`. The [text defaults](packages/core/src/text.ts) list the available keys.
