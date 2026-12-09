# @veloquix/chatbot

The Veloquix chat widget for any website: a floating button that opens a conversation with your bot, and
with your team when the bot hands over. No framework required. For React and Vue there are
[`@veloquix/chatbot-react`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/react) and
[`@veloquix/chatbot-vue`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/vue), which
wrap this package.

The full guide (connecting, theming, every option) is the
[repository's README](https://code.veloquix.com/Veloquix/chatbot#readme). This page is the short version.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot
```

## The widget

```ts
import { createChatbot } from "@veloquix/chatbot";
import "@veloquix/chatbot/style.css";

const chatbot = createChatbot({
  channelId: "CHANNEL-ID",
  browserToken: "wcp_…",                                // from the portal; safe to publish
  endpoint: "https://omni-ingress.live.veloquix.com",   // from the portal
  title: "Support",
  greeting: "Hi! How can we help?",
  theme: { accent: "#0f766e", radius: 16 },
});

chatbot.open();
chatbot.update({ theme: { accent: "#b91c1c" } });
chatbot.destroy();
```

`createChatbot` needs a page: call it in the browser, once the body exists. It throws, with the reason, when
the options can't work.

For people your site has signed in, give it `sessionUrl` (your own server's session route) instead of
`browserToken`, and no Veloquix credential reaches the browser at all. The
[guide](https://code.veloquix.com/Veloquix/chatbot#relayed-your-signed-in-users) has the route to add.

**How it opens.** `display` is `"popup"` (the default), `"drawer"`, `"modal"` or `"inline"` (inside an element
of yours, named by `target`). `launcher: false` removes the floating button; `trigger: "#my-button"` makes an
element of yours open the chat instead.

**How it looks.** `theme` takes colours and sizes; each key is also a CSS custom property
(`headerBackground` is `--vq-chatbot-header-background`), so the same theme can live in your stylesheet. The
widget's markup is in your page's own DOM, and every element has a `vq-chatbot__*` class to write rules
against. `text` rewords or translates what the widget says for itself.

## Without a build step

The package carries the script-tag build, which is also what Veloquix's CDN serves:

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js" async
        data-channel-id="CHANNEL-ID"
        data-browser-token="wcp_…"
        data-endpoint="https://omni-ingress.live.veloquix.com"></script>
```

The two files are `@veloquix/chatbot/cdn/chatbot.js` and `@veloquix/chatbot/cdn/chatbot.css`
(`dist/cdn/` in the package), should you want to serve them yourself. The script fetches the stylesheet from
beside itself.

## The conversation without the widget

```ts
import { ChatController } from "@veloquix/chatbot";

const chat = new ChatController({ channelId, browserToken, endpoint });
chat.subscribe((state) => render(state.messages, state.expected, state.busy));
chat.setActive(true);          // hold a connection while the chat is on screen
await chat.send("Hello");
```

`state` is a new object on every change: `messages`, `expected` (what the bot is waiting for, which decides
the input to show), `busy`, `handedOff`, `ended`, `endedReason`, `failed`, `error`, `status`, `idleWarning`.
The methods are `setActive`, `connect`, `send(text, displayText?)`, `stillHere`, `startNewConversation`,
`update` and `destroy`.

`ChatClient` is the connection alone, for when you want to keep the conversation's state yourself.

## What is in the package

| Import | |
| --- | --- |
| `@veloquix/chatbot` | ES modules with type declarations. `@microsoft/signalr` is its one dependency. |
| `@veloquix/chatbot/style.css` | The stylesheet |
| `@veloquix/chatbot/cdn/chatbot.js`, `…/cdn/chatbot.css` | The script-tag build, minified, with everything bundled in |

Importing the package on a server is safe; nothing touches the browser until `createChatbot` is called or a
controller connects.

## License

MIT. See [LICENSE](LICENSE).
