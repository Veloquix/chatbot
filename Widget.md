# Widget configuration

The same widget settings work as JavaScript options, React or Vue props, and script-tag attributes. For example, `colorScheme` is `data-color-scheme`. Pass objects such as `theme` and `text` as JSON in attributes. Individual attributes override values in `data-config`.

| I want to | Set |
| --- | --- |
| Connect a public channel | `channelId` and `endpoint` |
| Connect a Relay channel | `channelId` and `sessionUrl` (or a JavaScript `openSession` function) |
| Change the heading or first line | `title` or `greeting` |
| Offer an email link if chat is unavailable | `supportEmail` |
| Open the chat on page load | `open: true` |
| Hide the menu | `showMenu: false` |
| Start fresh after a reload | `persist: false` |
| Change the idle disconnect or warning | `idleTimeoutMinutes` or `idleWarningMinutes` (defaults are 15 and 2 minutes) |
| Pass context to the bot | `metadata` with string values |
| Change appearance or built-in text | [Styling](Styling.md) |

The widget normally saves the current conversation ID in local storage so it can reconnect after a reload. The menu lets the visitor start a new conversation. Set `idleTimeoutMinutes: 0` to disable the widget's idle disconnect.

For the complete option types, see [widget options](packages/core/src/widget/options.ts) and [connection options](packages/core/src/types.ts).

## Public channels and visitor checks

A public channel needs the channel ID, the chat endpoint, and your site's origin in the channel's allowed origins. `browserToken` is deprecated. Veloquix ignores it, and existing embeds that still set it keep working.

If you set both `endpoint` and `sessionUrl`, the widget uses Relay.

When **Check for visitors who misuse the chat** is on for the channel, Veloquix checks that a new visitor's browser is real before it opens a chat. The widget handles this. The first time someone opens the chat, it shows a short browser check in a frame in the corner of the page, then keeps the pass that check returns in the page's local storage for later chats. Safari before 26.2 and browsers on iPhone and iPad open the check in a tab, because they do not keep its cookie in a frame.

In JavaScript, set `requestPass` to show the check somewhere else, such as inside your own chat window, and `passStorage` to keep the pass elsewhere. Relay channels have no visitor check: your server opens sessions with the channel's relay key.

## Control the widget from JavaScript

Load the script without configuration attributes, then call `VeloquixChatbot.init` with your options.

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js"></script>
<script>
  VeloquixChatbot.init({ channelId: "CHANNEL-ID", sessionUrl: "/chat/sessions" });
  VeloquixChatbot.open();
</script>
```

If you load the script with `async`, wait for `veloquix-chatbot:ready` or check that `window.VeloquixChatbot` is already available. Use `open()`, `close()`, and `toggle()` to control the panel, `update({ title: "Support" })` to change options, and `destroy()` to remove the widget.

The script exposes the widget as `VeloquixChatbot.instance`. With npm, use [`createChatbot`](packages/core/README.md), a [React ref](packages/react/README.md), or a [Vue template ref](packages/vue/README.md).

## Build a custom chat interface

Use `ChatController` to receive messages and send replies from your own UI. Pass it the same connection settings as the widget.

```js
import { ChatController } from "@veloquix/chatbot";

const chat = new ChatController({ channelId: "CHANNEL-ID", sessionUrl: "/chat/sessions" });
const unsubscribe = chat.subscribe(({ messages, expected }) => {
  console.log(messages, expected);
});

chat.setActive(true);
```

Render the transcript from `messages` and use `expected.type` to choose an input. For `Boolean` or `Selection`, render `expected.options` and call `chat.send(option.value, option.label)` when the visitor chooses one. For typed replies, use `chat.send(text)`. Call `chat.setActive(false)` when hiding your chat, then `unsubscribe()` and `chat.destroy()` when removing it.

React and Vue expose the same conversation through `useChatbot()`. The [controller types](packages/core/src/controller.ts) and [message types](packages/core/src/types.ts) cover the full state and input shapes.

## Pin or self-host the script

Replace `latest` in the URL with a version published to the CDN, for example `2026.1209.7`. For Subresource Integrity, use the `sha384` values in `integrity.json` next to that version's script and link the stylesheet explicitly.

To self-host, unpack the `chatbot-cdn-*.tar.gz` or `.zip` from [Forgejo releases](https://code.veloquix.com/Veloquix/chatbot/releases) and serve `chatbot.js` and `chatbot.css` from the same directory. The script loads that stylesheet automatically. `simon.js`, the script Simon customers use, is `chatbot.js` with the Veloquix chat endpoint built in. It takes the same attributes and loads the same stylesheet.

## Content Security Policy

Allow the script and stylesheet origins in `script-src` and `style-src`. For a public channel, allow the HTTPS chat endpoint and its WebSocket origin in `connect-src`. For Relay, allow your session route and the WebSocket origin returned in `hubUrl`. Allow your custom launcher icon's origin in `img-src` if you use one.
