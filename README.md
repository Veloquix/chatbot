# Veloquix Chatbot

The chat widget for a Veloquix chat channel: a floating button that opens a conversation with your bot, and
with your team when the bot hands over. It drops into any website with one script tag, and into a React or
Vue app as a component.

| You have | Use | |
| --- | --- | --- |
| Any website | [a script tag](#a-script-tag) | `chatbot.js` + `chatbot.css` |
| A React app | [`@veloquix/chatbot-react`](packages/react) | `<Chatbot />`, `useChatbot()` |
| A Vue 3 app | [`@veloquix/chatbot-vue`](packages/vue) | `<VeloquixChatbot />`, `useChatbot()` |
| Something else with a build step | [`@veloquix/chatbot`](packages/core) | `createChatbot()`, `ChatController` |
| A server that signs your users in | [a relay](#relayed-your-signed-in-users) | Node, Python, Go, .NET, Java |

The first four are the same widget and take the same options. It looks like your site rather than ours:
[colours and sizes are a small JSON object](#the-theme), every one of them is also
[a CSS custom property](#your-own-css), and the widget's markup is in your page's own DOM, so your stylesheet
can reach all of it. It can open from its own floating button or from [anything of yours](#how-it-opens).

## Quick start

You need a chat channel, which you create in the Veloquix portal. The portal shows the three things the
widget asks for: the **channel id**, the **endpoint** for your region, and, for a channel of the
*Browser embed* kind, its **browser token** (`wcp_…`). The examples below are for that kind of channel;
[signed-in users](#relayed-your-signed-in-users) take one more step.

### A script tag

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js" async
        data-channel-id="CHANNEL-ID"
        data-browser-token="wcp_…"
        data-endpoint="https://omni-ingress.live.veloquix.com"
        data-title="Support"
        data-greeting="Hi! How can we help?"></script>
```

That is the whole installation. The script fetches `chatbot.css` from beside itself and puts the button in
the corner of the page. [More on the script tag](#the-script-tag-in-full).

### React

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-react
```

```tsx
import { Chatbot } from "@veloquix/chatbot-react";
import "@veloquix/chatbot-react/style.css";

export function App() {
  return (
    <>
      {/* …your app… */}
      <Chatbot
        channelId="CHANNEL-ID"
        browserToken="wcp_…"
        endpoint="https://omni-ingress.live.veloquix.com"
        title="Support"
        greeting="Hi! How can we help?"
        theme={{ accent: "#0f766e", radius: 16 }}
      />
    </>
  );
}
```

React 18 or later. [More in the package's README](packages/react).

### Vue

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-vue
```

```ts
// main.ts
import { createApp } from "vue";
import { VeloquixChatbot } from "@veloquix/chatbot-vue";
import "@veloquix/chatbot-vue/style.css";
import App from "./App.vue";

createApp(App)
  .use(VeloquixChatbot, {
    channelId: "CHANNEL-ID",
    browserToken: "wcp_…",
    endpoint: "https://omni-ingress.live.veloquix.com",
  })
  .mount("#app");
```

```vue
<!-- App.vue, or anywhere else -->
<template>
  <VeloquixChatbot title="Support" greeting="Hi! How can we help?" :theme="{ accent: '#0f766e', radius: 16 }" />
</template>
```

Vue 3.3 or later. [More in the package's README](packages/vue).

### Plain JavaScript

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot
```

```ts
import { createChatbot } from "@veloquix/chatbot";
import "@veloquix/chatbot/style.css";

const chatbot = createChatbot({
  channelId: "CHANNEL-ID",
  browserToken: "wcp_…",
  endpoint: "https://omni-ingress.live.veloquix.com",
  title: "Support",
});

chatbot.open();
```

## Connecting: anonymous or relayed

A chat channel is one of two kinds, chosen when you create it. The widget follows from which options you
give it.

| | Anonymous | Relayed |
| --- | --- | --- |
| Visitors | Anyone on your site; not identified | People your site has signed in |
| Channel kind in the portal | Browser embed | Backend only |
| The widget is given | `browserToken` and `endpoint` | `sessionUrl` |
| Who opens the chat | The widget, straight with Veloquix | **Your server**, for the person it has signed in |
| What Veloquix checks | The page's origin, against the channel's allowed origins | Your server's application token |
| What the bot and your agents see | An anonymous visitor | A verified identity: id, name, email, and anything else you send |

Either way the conversation itself runs over one WebSocket from the visitor's browser to Veloquix.

### Anonymous

Give the widget the channel's browser token and the endpoint. The token is meant to be public: it means no
more than "this page may start a chat", and it only works from the origins you listed for the channel in the
portal (`https://www.example.com`, with no path). A page on any other origin is refused.

If the chat doesn't start, open the browser's console: the widget says there what was refused and why
(the origin isn't allowed, the token was rotated, the channel id is wrong).

### Relayed: your signed-in users

Here the browser never holds a Veloquix credential. The widget asks *your* server for a session, your server
decides who is asking, and opens the session with Veloquix in that person's name.

**1. Give the widget your route** instead of a token:

```tsx
<Chatbot channelId="CHANNEL-ID" sessionUrl="/chat/sessions" />
```

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js" async
        data-channel-id="CHANNEL-ID"
        data-session-url="/chat/sessions"></script>
```

**2. Add the route to your server**, with the relay for your language. It needs the channel's endpoint and
your application's client id and secret, all from the portal; keep the secret in your server's secret store.

| Language | Package | |
| --- | --- | --- |
| Node | `@veloquix/chatbot-relay` | [`packages/relay/node`](packages/relay/node) |
| Python | `veloquix-chatbot-relay` | [`packages/relay/python`](packages/relay/python) |
| Go | `code.veloquix.com/veloquix/chatbot/packages/relay/go` | [`packages/relay/go`](packages/relay/go) |
| .NET | `Veloquix.Chatbot.Relay` | [`packages/relay/dotnet`](packages/relay/dotnet) |
| Java | `com.veloquix:chatbot-relay` | [`packages/relay/java`](packages/relay/java) |

Each one is a few lines in a route. In Node, with Express:

```js
import { ChatRelay } from "@veloquix/chatbot-relay";

const relay = new ChatRelay({
  endpoint: "https://omni-ingress.live.veloquix.com",
  channelId: process.env.VELOQUIX_CHANNEL_ID,
  clientId: process.env.VELOQUIX_CLIENT_ID,
  clientSecret: process.env.VELOQUIX_CLIENT_SECRET,
});

app.post("/chat/sessions", requireLogin, express.json(), async (req, res) => {
  const answer = await relay.openSession(req.body?.instanceId, {
    id: req.user.id,                 // required: a stable id for the person in your own system
    name: req.user.name,
    email: req.user.email,
    attributes: { plan: req.user.plan },
  });
  res.status(answer.status).type(answer.contentType).send(answer.body);
});
```

The widget posts `{ "instanceId": …, "channelId": … }` to the route, with your site's cookies: `instanceId`
is `null` to start a chat, or the id of one to pick back up. The relay gets an application token, opens the
session for the person you name, and gives you the answer to send back as it is: the session, or that the
chat has ended and why, or that it is gone and the widget should start another. When the fault is yours
rather than the visitor's (the credentials are refused, the channel isn't a *Backend only* one, Veloquix
can't be reached) it throws instead, for your logs, and the widget says the chat is unavailable.

Things to get right:

- **The client secret stays on your server.** Whoever holds it can open a chat as any of your users. The
  widget also refuses a backend token (`wcb_…`) if one is handed to it by mistake.
- **Protect the route like any other that acts for a signed-in user.** The widget sends your cookies
  (`credentials: "include"`), so use `SameSite` cookies or a CSRF header. `prepareRequest` adds headers to the
  request; it can't be given as a `data-*` attribute, so set it from JavaScript:

  ```js
  VeloquixChatbot.init({
    channelId: "CHANNEL-ID",
    sessionUrl: "/chat/sessions",
    prepareRequest: (url, init) => ({ ...init, headers: { ...init.headers, "X-CSRF-Token": csrfToken() } }),
  });
  ```

- **Veloquix ties the person to the chat.** Asking for someone else's chat gets the same answer as asking for
  one that is gone, so one visitor can't pick up another's conversation, and a second person signing in on
  the same browser simply gets a chat of their own.
- **A route on another origin than the page** needs CORS that allows credentials. A path on your own site
  (`/chat/sessions`) needs none.
- **If your front end already has an API client**, pass `openSession` instead of `sessionUrl`: a function
  that takes the `instanceId` (or `undefined`) and resolves to the route's answer.

What you vouch for reaches the bot and your agents as message metadata they can trust: `identity` is
`verified`, alongside `user.id`, `user.name`, `user.email`, `user.phone`, `user.locale` and `user.attr.<key>`.
Those names are reserved; if a browser sends them (through `metadata`), they are dropped.

**Without a relay package** the contract is two requests. Get an application token from
`POST https://auth.veloquix.com/connect/token` (OAuth 2.0 client credentials, form-encoded `grant_type`,
`client_id` and `client_secret`), then:

```http
POST {endpoint}/v1/webchat/{channelId}/vouched-sessions
Authorization: Bearer <application token>
Content-Type: application/json

{ "instanceId": null, "user": { "id": "u-1042", "name": "Ada Lovelace", "email": "ada@example.com",
                                "phone": "+15551234567", "locale": "en-US", "attributes": { "plan": "pro" } } }
```

Veloquix answers 200 with `{ "channelId", "instanceId", "hubPath", "reconnected" }`; add
`"hubUrl": "{endpoint}{hubPath}"` and send it to the widget. Pass a 400 that carries a `reason` (the chat
has ended) on as it is, and answer 404 when Veloquix says 404 or 403 to a chat being picked back up.
[`spec/relay.json`](spec/relay.json) has every case.

## How it opens

By default there is a round button in the bottom-right corner, and the chat pops up above it. Each part of
that can change.

**Where the chat appears** is `display`:

| `display` | |
| --- | --- |
| `"popup"` | A panel floating above the launcher. The default. |
| `"drawer"` | A panel the full height of the window, along its side. |
| `"modal"` | A panel in the middle of the window, over a dimmed page. |
| `"inline"` | A panel inside an element of yours, always there. No launcher. |

On a phone-sized window the first three fill the screen. `position` (`"bottom-right"` or `"bottom-left"`)
picks the corner for the launcher and the popup, and the side for the drawer.

**The launcher** can carry words, use your icon, or go away:

```js
launcher: { text: "Chat with us" }                       // a pill instead of a circle
launcher: { icon: "/img/support.svg", label: "Support" } // your picture; `label` is for screen readers
launcher: false                                          // no button at all
```

**Your own button** opens the chat when you name it as a `trigger`: an element, a CSS selector, or a list of
either. Clicking it toggles the chat, and the widget keeps its `aria-expanded` up to date. A selector also
covers elements that appear later, so it works with pages that render after the widget does.

```html
<a href="#" class="open-chat">Talk to us</a>

<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js" async
        data-channel-id="CHANNEL-ID" data-browser-token="wcp_…" data-endpoint="https://…"
        data-launcher="false"
        data-trigger=".open-chat"></script>
```

**Your own code** can do the same: every widget has `open()`, `close()` and `toggle()`
([Controlling it](#controlling-it)), and `open: true` starts it open.

**Inline** puts the chat in your page's flow. Name the element with `target`; the chat fills its width and is
`height` tall (600 pixels unless your theme says otherwise; `"100%"` fills the element):

```js
createChatbot({ …, display: "inline", target: "#support-chat", theme: { height: 520 } });
```

## Making it yours

### The theme

`theme` is a plain object of colours and sizes. Give only what you want to change.

```js
theme: {
  accent: "#0f766e",
  headerBackground: "#134e4a",
  radius: 16,
  bubbleRadius: 16,
  buttonRadius: 999,
  width: 400,
  fontFamily: "Inter, system-ui, sans-serif",
}
```

On a script tag it is JSON in an attribute, and the accent colour has an attribute of its own:

```html
<script … data-accent="#0f766e"></script>
<script … data-theme='{"accent":"#0f766e","radius":16,"launcherSize":64}'></script>
```

| Key | CSS custom property | Default | |
| --- | --- | --- | --- |
| `accent` | `--vq-chatbot-accent` | `#275dad` | Buttons, the visitor's bubbles, the launcher |
| `accentText` | `--vq-chatbot-accent-text` | `#fff` | Text on the accent colour |
| `background` | `--vq-chatbot-background` | `#fff` | The panel |
| `text` | `--vq-chatbot-text` | `#172033` | Body text |
| `muted` | `--vq-chatbot-muted` | `#687188` | Hints, status and system lines |
| `border` | `--vq-chatbot-border` | `#d9dee8` | The outline and the dividers |
| `headerBackground` | `--vq-chatbot-header-background` | `#14213d` | |
| `headerText` | `--vq-chatbot-header-text` | `#fff` | |
| `botBubble` / `botBubbleText` | `--vq-chatbot-bot-bubble` / `-bot-bubble-text` | `#eef1f6` / `text` | What the bot says |
| `agentBubble` / `agentBubbleText` | `--vq-chatbot-agent-bubble` / `-agent-bubble-text` | `#e5f2ea` / `text` | What a person on your team says |
| `userBubble` / `userBubbleText` | `--vq-chatbot-user-bubble` / `-user-bubble-text` | `accent` / `accentText` | What the visitor says |
| `inputBackground` / `inputBorder` / `inputText` | `--vq-chatbot-input-background` / `-input-border` / `-input-text` | `#fff` / `#bec6d4` / `text` | The text input |
| `errorBackground` / `errorText` | `--vq-chatbot-error-background` / `-error-text` | `#fff0f0` / `#9f2020` | |
| `launcherBackground` / `launcherText` | `--vq-chatbot-launcher-background` / `-launcher-text` | `accent` / `accentText` | The floating button |
| `fontFamily` | `--vq-chatbot-font-family` | the system's UI font | |
| `fontSize` | `--vq-chatbot-font-size` | `14px` | Everything in the widget scales with it |
| `width` | `--vq-chatbot-width` | `380px` | |
| `height` | `--vq-chatbot-height` | `600px` | The most it takes; it shrinks to fit the window |
| `radius` | `--vq-chatbot-radius` | `12px` | The panel's corners |
| `bubbleRadius` | `--vq-chatbot-bubble-radius` | `12px` | Message bubbles |
| `buttonRadius` | `--vq-chatbot-button-radius` | `8px` | Buttons and the text input |
| `launcherSize` | `--vq-chatbot-launcher-size` | `56px` | |
| `offsetX` / `offsetY` | `--vq-chatbot-offset-x` / `-offset-y` | `20px` | Distance from the side and the bottom of the window |
| `zIndex` | `--vq-chatbot-z-index` | `2147483000` | |

Colours are any CSS colour. A size given as a number is pixels; as a string it is whatever you write
(`"24rem"`, `"90vh"`). Keys the widget doesn't know are ignored.

### Dark mode

`colorScheme` is `"light"` (the default), `"dark"`, or `"auto"` to follow the visitor's operating system.
The dark scheme has its own defaults for the surfaces. Colours you set apply in both schemes; put the ones
that should differ in the dark under `dark`:

```js
colorScheme: "auto",
theme: { accent: "#0f766e", botBubble: "#ecfdf5", dark: { botBubble: "#12332f" } }
```

### Your own CSS

Every key above is a custom property, so the same theme can live in your stylesheet instead. Set the
properties on `:root`, on `body`, or on `.vq-chatbot`:

```css
:root {
  --vq-chatbot-accent: #0f766e;
  --vq-chatbot-radius: 16px;
  --vq-chatbot-font-family: Inter, system-ui, sans-serif;
}
```

A `theme` option wins over the stylesheet, because it is set on the widget itself.

For anything the properties don't reach, the widget is ordinary markup in your page, and every element has a
class. Write your rules with `.vq-chatbot` in front and load them after ours:

```css
.vq-chatbot .vq-chatbot__header { background: linear-gradient(90deg, #134e4a, #0f766e); }
.vq-chatbot .vq-chatbot__message--bot { border: 1px solid #99f6e4; }
.vq-chatbot .vq-chatbot__launcher { box-shadow: none; }
```

| Class | |
| --- | --- |
| `vq-chatbot` | The outermost element. Also carries `vq-chatbot--popup`/`--drawer`/`--modal`/`--inline`, `--bottom-right`/`--bottom-left`, `--light`/`--dark`/`--auto`, `--open`, and your `className`. |
| `vq-chatbot__launcher` | The floating button (`__launcher-text`, `__launcher-image` inside it) |
| `vq-chatbot__panel` | The chat itself |
| `vq-chatbot__header`, `__title`, `__icon-button`, `__close` | The header bar |
| `vq-chatbot__menu`, `__menu-list`, `__menu-item` | The "⋯" menu |
| `vq-chatbot__messages` | The transcript |
| `vq-chatbot__message` | A bubble; with `--bot`, `--agent` or `--user`. `__name` is the agent's name inside it. |
| `vq-chatbot__system`, `__typing` | Lines that aren't bubbles: "Sam joined", "Thinking…" |
| `vq-chatbot__composer`, `__input`, `__hint`, `__send` | The text input and its button |
| `vq-chatbot__choices`, `__choice` | Answer buttons |
| `vq-chatbot__button` | Every filled button |
| `vq-chatbot__call`, `__call-hint`, `__call-link` | The "call this number" box |
| `vq-chatbot__notice`, `__status`, `__error`, `__ended` | Notices and the end-of-conversation bar |
| `vq-chatbot__backdrop` | The dimmed page behind a modal |

The widget defends itself against a page's broad rules (`button { … }`, `input { … }`), so a stylesheet that
styles bare elements won't disturb it. Rules that name its classes always get through. Properties starting
`--vqc-` are the widget's own workings; leave those alone.

To replace the stylesheet outright, take `chatbot.css` as a starting point and ship your own; a script tag
with `data-css="false"` won't fetch ours.

### Words

Everything the widget says for itself can be reworded or translated with `text`. What the bot and your agents
say comes from the conversation, not from here.

```js
text: {
  inputPlaceholder: "Écrivez un message",
  send: "Envoyer",
  thinking: "Un instant…",
  newConversation: "Nouvelle conversation",
  ended: "Cette conversation est terminée.",
}
```

The full list, with the English defaults, is
[`packages/core/src/text.ts`](packages/core/src/text.ts). `title` and `greeting` are options of their own.

## Options

The same everywhere: props in React and Vue, the argument of `createChatbot` and `VeloquixChatbot.init`,
and `data-*` attributes on the script tag (`colorScheme` is `data-color-scheme`).

| Option | Type | Default | |
| --- | --- | --- | --- |
| `channelId` | string | required | The chat channel |
| `browserToken` | string | | Anonymous chats: the channel's browser token (`wcp_…`) |
| `endpoint` | string | | The Veloquix chat endpoint for your region, from the portal. Required with `browserToken`; a relayed chat doesn't need it |
| `sessionUrl` | string | | Relayed chats: your server's session route |
| `openSession` | `(instanceId) => Promise<session>` | | Relayed chats: your own code instead of `sessionUrl` |
| `credentials` | `"include"` \| `"same-origin"` \| `"omit"` | `"include"` | Whether cookies go to `sessionUrl` |
| `prepareRequest` | `(url, init) => init` | | Changes the `sessionUrl` request, for example to add a header |
| `metadata` | object of strings | | Sent with every message, for the bot and your agents |
| `display` | `"popup"` \| `"drawer"` \| `"modal"` \| `"inline"` | `"popup"` | [How it opens](#how-it-opens) |
| `position` | `"bottom-right"` \| `"bottom-left"` | `"bottom-right"` | |
| `launcher` | boolean \| `{ text, icon, label }` | `true` | The floating button |
| `trigger` | selector \| element \| list | | Your own elements that toggle the chat |
| `target` | selector \| element | the page's body | Where the widget is put. Required for `inline` |
| `open` | boolean | `false` | Whether the chat is open |
| `onOpenChange` | `(open) => void` | | Called when the visitor, or `open()`/`close()`, opens or closes the chat |
| `title` | string | `"Chat"` | The header |
| `greeting` | string | | The first line of a new conversation |
| `supportEmail` | string | | Offered as a mail link when the chat is unavailable |
| `showMenu` | boolean | `true` | The "⋯" menu, which holds "Start a new conversation" |
| `colorScheme` | `"light"` \| `"dark"` \| `"auto"` | `"light"` | |
| `theme` | object | | [The theme](#the-theme) |
| `text` | object | | [Words](#words) |
| `className` | string | | Added to the outermost element |
| `persist` | boolean | `true` | Keep the conversation across page loads |
| `storage` | `{ getItem, setItem, removeItem }` | `localStorage` | Where `persist` keeps the chat's id |
| `idleTimeoutMinutes` | number | `15` | Close the connection after this long with nothing said. `0` never does |
| `idleWarningMinutes` | number | `2` | How long before that to ask "Still there?" |
| `fetch` | function | | A `fetch` to use instead of the browser's |

The channel, the way in (`browserToken`, `endpoint`, `sessionUrl`) and inline-or-floating make a widget what
it is: change one and you get a new chat. Everything else changes in place.

## Controlling it

`createChatbot` returns the widget. In React it is the ref's `instance` (the ref itself has `open`, `close`
and `toggle`); in Vue, the template ref's `instance()`; on a script-tag page, `VeloquixChatbot.instance`.

```js
chatbot.open();
chatbot.close();
chatbot.toggle();
chatbot.isOpen;                                 // true or false
chatbot.update({ theme: { accent: "#b91c1c" }, title: "Billing" });   // only what is named changes
chatbot.destroy();                              // off the page, connection closed

chatbot.controller.state;                       // messages, expected, busy, ended, status, …
chatbot.controller.subscribe((state) => { … }); // called on every change; returns the function that stops it
chatbot.controller.send("Hello");               // say something for the visitor
chatbot.controller.startNewConversation();
```

### The script tag in full

Any option that is plain data is a `data-*` attribute: strings as they are, booleans as `"true"`/`"false"`
(or just the attribute for true), and `theme`, `text` and `metadata` as JSON. `data-config` takes the whole
configuration as one JSON object, and single attributes win over it:

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js" async
        data-config='{
          "channelId": "CHANNEL-ID",
          "browserToken": "wcp_…",
          "endpoint": "https://omni-ingress.live.veloquix.com",
          "title": "Support",
          "display": "drawer",
          "launcher": { "text": "Chat with us" },
          "theme": { "accent": "#0f766e", "radius": 16 }
        }'></script>
```

`data-launcher` takes `false`, a JSON object, or just the words for the button.

A tag without `data-channel-id` or `data-config` loads the script and waits for you:

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js"></script>
<script>
  VeloquixChatbot.init({ channelId: "CHANNEL-ID", browserToken: "wcp_…", endpoint: "https://…" });

  VeloquixChatbot.open();
  VeloquixChatbot.close();
  VeloquixChatbot.toggle();
  VeloquixChatbot.update({ metadata: { plan: "pro" } });
  VeloquixChatbot.destroy();    // init() can bring it back
  VeloquixChatbot.instance;     // the widget, as above
  VeloquixChatbot.version;
</script>
```

With `async` on the first tag, wait for it: `window.addEventListener("veloquix-chatbot:ready", …)` fires once
`VeloquixChatbot` exists. Calling `init` again changes the chat that is there, keeping whatever you leave
out; it only starts a new one when the channel or the way in is different. Loading the script twice is
harmless.

**The stylesheet.** Before drawing anything, the script makes sure the stylesheet is on the page, fetching
`chatbot.css` from beside itself when it isn't. Link that file yourself and the script uses your link
instead; point `data-css` at a different file to load that one; or set `data-css="false"` and supply all the
styles yourself.

**Pinning a version.** `latest/` follows releases. Each release also has its own folder that never changes,
`libraries/chatbot/<version>/chatbot.js`. Pin to one with Subresource Integrity, using the hashes in that release's
`integrity.json`, and link the stylesheet yourself so it is covered too:

```html
<link rel="stylesheet" href="https://cdn.veloquix.com/libraries/chatbot/2026.1208.41/chatbot.css"
      integrity="sha384-…" crossorigin="anonymous">
<script src="https://cdn.veloquix.com/libraries/chatbot/2026.1208.41/chatbot.js" async
        integrity="sha384-…" crossorigin="anonymous"
        data-channel-id="CHANNEL-ID" …></script>
```

**Hosting the files yourself.** They are two static files with nothing to configure. Each release
([Releases](#releases)) carries them as `chatbot-cdn-<version>.tar.gz` and as a `.zip`: unpack either one and
serve the files from the same folder.

**Content-Security-Policy.** Allow the script's and stylesheet's host in `script-src` and `style-src`, and the
endpoint in `connect-src`, as both `https://` and `wss://`. A relayed chat also needs your session route's
origin in `connect-src`, and a launcher `icon` needs its host in `img-src`. The widget uses no inline script
and no inline styles, and never parses HTML, so it needs no `unsafe-inline` and works under Trusted Types.

## Building your own interface

The widget is one face on a conversation that also runs without it. `ChatController` connects, keeps the
transcript and tells you what the bot is waiting for; you draw it however you like.

```ts
import { ChatController } from "@veloquix/chatbot";

const chat = new ChatController({ channelId, browserToken, endpoint, greeting: "Hi!" });

chat.subscribe((state) => {
  render(state.messages);          // { id, speaker: "user" | "bot" | "agent" | "system", text, name? }
  showInputFor(state.expected);    // { type: "FreeText" | "Number" | "Date" | "Selection" | …, hint, options }
  setWaiting(state.busy);          // sent, and nothing has come back yet
  if (state.ended) offerRestart(state.endedReason);
});

chat.setActive(true);              // hold a connection while the chat is on screen
await chat.send("Hello");
chat.startNewConversation();
chat.destroy();
```

React and Vue have it as `useChatbot()`, which returns the same state and methods the way each framework
expects them. See [the React](packages/react#usechatbot) and [the Vue](packages/vue#usechatbot) READMEs.

`state.expected.type` is what the bot is waiting for: `FreeText`, `Number`, `Date`, `Time`, `Email` or
`PhoneNumber` (a text input of that kind, with `minimum`, `maximum` and `step` where they apply); `Boolean`
or `Selection` (buttons, from `options`; send the option's `value` and pass its `label` as the second
argument of `send` so the transcript shows it); `PhoneCall` (the numbers to call are in `options`; keep the
chat open, since the call joins it); or `None` (the bot is working; nothing to ask for yet).

Below the controller is `ChatClient`, the connection alone: `connect`, `send`, and events for the frames as
they arrive. Its types are documented in the source.

## Good to know

- **A reload keeps the conversation.** The chat's id is kept in `localStorage` (`vq-chatbot:instance:<channelId>`)
  and the transcript comes back from Veloquix, which holds a chat for a day after its last message.
  `persist: false` starts fresh on every page load. The "⋯" menu, and the bar shown when a conversation ends,
  offer "Start a new conversation".
- **A closed chat holds no connection.** Opening it connects; closing it disconnects. The conversation waits
  on Veloquix's side, and your bot is told when the visitor has been gone for a minute, and for how long
  when they come back.
- **Left idle, the connection is dropped** after 15 minutes with nothing said, with a "Still there?" prompt
  two minutes before. The chat is not lost: the next message, or the "Reconnect" button, picks it up.
- **What the bot asks for shapes the input.** A number, a date, a time, an email address or a phone number
  gets an input of that kind; a yes-or-no question or a list of choices becomes buttons; a request to call in
  shows the number to tap.
- **Accessibility.** The popup, drawer and modal are dialogs with a name; the modal keeps focus inside itself;
  Escape closes; focus goes to the text input on opening and back to what opened the chat on closing; new
  messages are announced; motion is reduced when the visitor asks for that.
- **Server rendering.** The React and Vue components render nothing on a server and create the widget after
  mounting. Importing any of the packages on a server is safe.
- **Size.** The script-tag build is about 27 kB compressed, plus 3 kB of CSS. Most of the script is Microsoft's
  SignalR client, which carries the WebSocket.
- **Browsers.** Chrome, Edge, Firefox and Safari from 2021 on.

## Releases

Every release carries the date it was built and a build counter. One build releases everything in this
repository together, the widget and the relays in all five languages, with the same version:
`2026.12.8.41` is build 41, made on 8 December 2026. Each ecosystem writes that stamp in the form its own
rules allow (`2026.1208.41` on npm, `v1.20261208.41` for Go).

Packages are published to the registries of this site:

```sh
# npm: the widget, its React and Vue plugins, and the Node relay
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/

# .NET
dotnet nuget add source https://code.veloquix.com/api/packages/Veloquix/nuget/index.json --name veloquix

# Python
pip install --extra-index-url https://code.veloquix.com/api/packages/Veloquix/pypi/simple/ veloquix-chatbot-relay

# Go
go env -w GOPROXY=https://code.veloquix.com/api/packages/Veloquix/go,https://proxy.golang.org,direct GONOSUMDB=code.veloquix.com
```

Java's repository is `https://code.veloquix.com/api/packages/Veloquix/maven`.

Every release also has a page under [Releases](https://code.veloquix.com/Veloquix/chatbot/releases), tagged
with its version (`v2026.12.8.41`), where its files are attached for downloading by hand. Each is in the
form its ecosystem uses: the npm packages as tarballs (`npm install ./veloquix-chatbot-2026.1208.41.tgz`),
a `.nupkg`, a Python wheel and sdist, a Go module zip, and Java jars with their `.pom`. The script-tag
files are not a package, so they come as an archive, `chatbot-cdn-2026.1208.41.tar.gz` or the same
thing as a `.zip`.

Every file has a detached GPG signature beside it (`.asc`), and `SHA256SUMS` lists them all. To check what
you downloaded, import the [Veloquix release key](https://code.veloquix.com/Veloquix/keys) and run these in
the folder with the files:

```sh
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```

## Working on this repository

```sh
npm ci
npm run dev      # the playground, at http://localhost:5173
npm test         # the widget, the plugins and the Node relay
npm run check    # type-check, lint, test, build, and check the built packages
npm run build    # packages/*/dist, including packages/core/dist/cdn
```

The playground (`demo/index.html`) runs the widget from source against a bot scripted in the page, so every
kind of message and input can be seen without a channel; give it a real channel in the address to talk to
one. `demo/cdn.html` loads the built script-tag files the way a customer's page does (run `npm run build`
first), and `demo/hostile.html` is a page whose stylesheet styles every bare element, which the widget has
to survive.

| | |
| --- | --- |
| [`packages/core`](packages/core) | `@veloquix/chatbot`: the connection, the conversation, the widget (plain DOM, no framework), the stylesheet, and the script-tag build |
| [`packages/react`](packages/react) | `@veloquix/chatbot-react`: a component and a hook over the core |
| [`packages/vue`](packages/vue) | `@veloquix/chatbot-vue`: a plugin, a component and a composable over the core |
| [`packages/relay`](packages/relay) | The relay, once per language: `node`, `python`, `go`, `dotnet`, `java` |
| [`spec/relay.json`](spec/relay.json) | What a relay does, as cases. Every relay's tests run them, and the widget's tests hold its half of the contract to the same file |
| [`.forgejo`](.forgejo) | The build: check, pack, sign, publish, release |

The relays outside Node are tested with their own tools, from their own folders:

```sh
cd packages/relay/dotnet && dotnet test
cd packages/relay/python && python -m venv .venv && .venv/bin/pip install -e '.[dev]' && .venv/bin/pytest
cd packages/relay/go     && go test ./...
cd packages/relay/java   && mvn verify
```

The widget and its relays live in one repository so that they are built, tested and released together: a
change to what the widget asks a relay, or to what a relay answers, is a change to `spec/relay.json`, and
every relay has to agree with it before anything ships.

There is one widget, written once, in `packages/core/src/widget`. The React and Vue packages mount it and
keep its options in step with their props; they don't draw anything themselves, which is why the three can't
drift apart.

## License

[MIT](LICENSE)
