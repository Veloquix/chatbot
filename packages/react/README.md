# @veloquix/chatbot-react

Add the Veloquix chat widget to a React 18+ app.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-react
```

## Add the widget

Create a Browser embed channel in the Veloquix portal. Use its channel ID and browser token with your Veloquix chat endpoint. See [visitor check compatibility](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Widget.md#browser-embed-and-visitor-checks).

```tsx
import { Chatbot } from "@veloquix/chatbot-react";
import "@veloquix/chatbot-react/style.css";

export function SupportChat() {
  return (
    <Chatbot
      channelId="YOUR_CHANNEL_ID"
      browserToken="YOUR_BROWSER_TOKEN"
      endpoint="https://omni-ingress.live.veloquix.com"
    />
  );
}
```

For a [Relay channel](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md), render `<Chatbot channelId="YOUR_CHANNEL_ID" sessionUrl="/chat/sessions" />`.

## Use your own button or interface

Pass `open` and `onOpenChange` to control the widget from React state. This example assumes `connection` contains your channel settings.

```tsx
const [open, setOpen] = useState(false);

return (
  <>
    <button onClick={() => setOpen(true)}>Chat with us</button>
    <Chatbot {...connection} launcher={false} open={open} onOpenChange={setOpen} />
  </>
);
```

- Use `display="inline"` to place the chat in the component tree and give it a height with `style`. See [Styling](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Styling.md).
- Use `useChatbot(connection)` to render your own chat interface. It exposes the messages and actions such as `send()`. See the [conversation API](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Widget.md).
- In Next.js, pass callbacks such as `onOpenChange` from a client component. The widget mounts in the browser.

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
