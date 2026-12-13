# @veloquix/chatbot-vue

Add the Veloquix chat widget to a Vue 3.3+ app.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-vue
```

## Add the widget

Create a Browser embed channel in the Veloquix portal. Use its channel ID and browser token with your Veloquix chat endpoint. See [visitor check compatibility](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Widget.md#browser-embed-and-visitor-checks).

```vue
<script setup>
import { Chatbot } from "@veloquix/chatbot-vue";
import "@veloquix/chatbot-vue/style.css";
</script>

<template>
  <Chatbot
    channel-id="YOUR_CHANNEL_ID"
    browser-token="YOUR_BROWSER_TOKEN"
    endpoint="https://omni-ingress.live.veloquix.com"
  />
</template>
```

For a [Relay channel](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md), render `<Chatbot channel-id="YOUR_CHANNEL_ID" session-url="/chat/sessions" />`.

## Set application-wide defaults

Register the plugin with your channel settings to use the same defaults wherever you render `<VeloquixChatbot />`. In Nuxt, call `nuxtApp.vueApp.use` from a plugin.

```js
import { VeloquixChatbot } from "@veloquix/chatbot-vue";

app.use(VeloquixChatbot, {
  channelId: "YOUR_CHANNEL_ID",
  browserToken: "YOUR_BROWSER_TOKEN",
  endpoint: "https://omni-ingress.live.veloquix.com",
});
```

## Customize

- Use `v-model:open` to control the widget from your own button.
- Use `display="inline"` to place the chat in the template and give it a height with `style`. See [Styling](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Styling.md).
- Use `useChatbot(connection)` in setup to render your own interface. It exposes a `state` ref and actions such as `send()`. See the [conversation API](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Widget.md).

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
