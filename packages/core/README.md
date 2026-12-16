# @veloquix/chatbot

Add the Veloquix chat widget to a site without a framework.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot
```

## Add the widget

Create a Public channel in the Veloquix portal and add your site's origin to its allowed origins. Use its channel ID with your Veloquix chat endpoint. See [how the visitor check works](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Widget.md#public-channels-and-visitor-checks).

```js
import { createChatbot } from "@veloquix/chatbot";
import "@veloquix/chatbot/style.css";

const chatbot = createChatbot({
  channelId: "YOUR_CHANNEL_ID",
  endpoint: "https://omni-ingress.live.veloquix.com",
});
```

Call `createChatbot()` in the browser after the page body exists. The widget adds a floating button. Call `chatbot.open()` to open it from your code and `chatbot.destroy()` when removing it.

For a Relay channel, pass `{ channelId, sessionUrl: "/chat/sessions" }`. Follow the [Relay setup guide](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md) to add the server route.

## Customize

- Set `theme: { accent: "#0f766e" }` to change the accent color. See [Styling](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Styling.md).
- Use `ChatController` when building your own UI. See [widget options and the conversation API](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Widget.md).
- For the script tag, see [Public](https://code.veloquix.com/Veloquix/chatbot#public).

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
