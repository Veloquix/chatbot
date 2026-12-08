# @veloquix/chatbot-vue

The Veloquix chat widget for Vue 3: a floating button that opens a conversation with your bot, and with your
team when the bot hands over.

The full guide (connecting, theming, every option) is the
[repository's README](https://code.veloquix.com/Veloquix/chatbot#readme). This page covers what is particular
to Vue.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-vue
```

Vue 3.3 or later.

## The plugin

```ts
// main.ts
import { createApp } from "vue";
import { VeloquixChatbot } from "@veloquix/chatbot-vue";
import "@veloquix/chatbot-vue/style.css";
import App from "./App.vue";

createApp(App)
  .use(VeloquixChatbot, {
    channelId: "CHANNEL-ID",
    browserToken: "wcp_…",                                // from the portal; safe to publish
    endpoint: "https://omni-ingress.live.veloquix.com",   // from the portal
  })
  .mount("#app");
```

```vue
<!-- App.vue, or anywhere else, once -->
<template>
  <VeloquixChatbot title="Support" greeting="Hi! How can we help?" :theme="{ accent: '#0f766e', radius: 16 }" />
</template>
```

The plugin registers `<VeloquixChatbot />` everywhere. The options given to `app.use` are optional: they are
the defaults for every `<VeloquixChatbot />` in the app, which keeps the channel in one place. Props win over
them.

Without the plugin, import the component:

```vue
<script setup lang="ts">
import { Chatbot } from "@veloquix/chatbot-vue";
</script>

<template>
  <Chatbot channel-id="CHANNEL-ID" browser-token="wcp_…" endpoint="https://omni-ingress.live.veloquix.com" />
</template>
```

The floating displays draw themselves at the end of the page's body and the component renders nothing where
it stands. Every [widget option](https://code.veloquix.com/Veloquix/chatbot#options) is a prop, and props are
reactive, deep into `theme` and `text`: the widget is updated in place, and only a different channel or way
in starts a new chat.

For people your site has signed in, give it `session-url` (your own server's session route) instead of
`browser-token`, and no Veloquix credential reaches the browser at all. The
[guide](https://code.veloquix.com/Veloquix/chatbot#relayed-your-signed-in-users) has the route to add.

### Opening it from your own UI

`v-model:open` follows the chat and drives it:

```vue
<script setup lang="ts">
import { ref } from "vue";
const open = ref(false);
</script>

<template>
  <button @click="open = true">Talk to us</button>
  <VeloquixChatbot v-model:open="open" :launcher="false" />
</template>
```

Leave it out and the chat keeps track of itself; `default-open` says how it starts. A template ref has
`open()`, `close()`, `toggle()` and `instance()`, the widget itself (`instance().controller` is the
conversation), and `@ready` is emitted with the widget once it is on the page.

### Inline

`display="inline"` renders an element where the component stands and fills it. `class` and `style` land on
that element; give it a height:

```vue
<VeloquixChatbot display="inline" style="height: 520px" :theme="{ height: '100%' }" />
```

### Nuxt and other server rendering

The component renders nothing on the server and creates the widget after mounting, so it needs no
`<ClientOnly>`. In Nuxt, install the plugin from a file in `plugins/`:

```ts
// plugins/chatbot.ts
import { VeloquixChatbot } from "@veloquix/chatbot-vue";
import "@veloquix/chatbot-vue/style.css";

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.use(VeloquixChatbot, { channelId: "CHANNEL-ID", browserToken: "wcp_…", endpoint: "https://…" });
});
```

## `useChatbot()`

The conversation without the widget, for an interface of your own:

```vue
<script setup lang="ts">
import { useChatbot } from "@veloquix/chatbot-vue";

const props = defineProps<{ visible: boolean }>();

const { state, send, startNewConversation } = useChatbot(() => ({
  channelId: "CHANNEL-ID",
  browserToken: "wcp_…",
  endpoint: "https://omni-ingress.live.veloquix.com",
  greeting: "Hi! How can we help?",
  active: props.visible,          // hold a connection only while the chat is on screen
}));
</script>

<template>
  <p v-for="message in state.messages" :key="message.id" :class="message.speaker">{{ message.text }}</p>
  <p v-if="state.busy">…</p>
  <button v-if="state.ended" @click="startNewConversation">Start again</button>
  <MyComposer v-else :expected="state.expected" @send="send" />
</template>
```

`state` is a ref to the conversation: `messages`, `expected`, `busy`, `handedOff`, `ended`, `endedReason`,
`failed`, `error`, `status`, `idleWarning`. Beside it come `send(text, displayText?)`, `connect()`,
`stillHere()`, `startNewConversation()` and the `controller` underneath. The options can be an object, a ref
or a getter; the channel and the way in are read once, so use a `:key` on the component for a different
chat. `expected` says what the bot is waiting for, and so which input or buttons to show; the
[guide](https://code.veloquix.com/Veloquix/chatbot#building-your-own-interface) lists the kinds.

Everything from [`@veloquix/chatbot`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/core)
is re-exported, types included, so this is the only package an app imports from.

## License

MIT. See [LICENSE](LICENSE).
