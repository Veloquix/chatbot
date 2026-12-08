# @veloquix/chatbot-react

The Veloquix chat widget for React: a floating button that opens a conversation with your bot, and with your
team when the bot hands over.

The full guide (connecting, theming, every option) is the
[repository's README](https://code.veloquix.com/Veloquix/chatbot#readme). This page covers what is particular
to React.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-react
```

React 18 or later.

## `<Chatbot />`

```tsx
import { Chatbot } from "@veloquix/chatbot-react";
import "@veloquix/chatbot-react/style.css";

export function App() {
  return (
    <>
      {/* …your app… */}
      <Chatbot
        channelId="CHANNEL-ID"
        browserToken="wcp_…"                                // from the portal; safe to publish
        endpoint="https://omni-ingress.live.veloquix.com"   // from the portal
        title="Support"
        greeting="Hi! How can we help?"
        theme={{ accent: "#0f766e", radius: 16 }}
      />
    </>
  );
}
```

Put it anywhere in your tree, once. The floating displays draw themselves at the end of the page's body and
the component renders nothing where it stands. Every [widget option](https://code.veloquix.com/Veloquix/chatbot#options)
is a prop, and props can change freely: the widget is updated in place, and only a different channel or way
in starts a new chat. Object and function props don't need memoising.

For people your site has signed in, give it `sessionUrl` (your own server's session route) instead of
`browserToken`, and no Veloquix credential reaches the browser at all. The
[guide](https://code.veloquix.com/Veloquix/chatbot#relayed-your-signed-in-users) has the route to add.

### Opening it from your own UI

Leave `open` out and the chat keeps track of itself; `defaultOpen` says how it starts. Or drive it from your
own state:

```tsx
const [open, setOpen] = useState(false);

<button onClick={() => setOpen(true)}>Talk to us</button>
<Chatbot {...connection} launcher={false} open={open} onOpenChange={setOpen} />
```

A ref works too, when state would be overkill:

```tsx
const chatbot = useRef<ChatbotHandle>(null);

<button onClick={() => chatbot.current?.toggle()}>Talk to us</button>
<Chatbot ref={chatbot} {...connection} launcher={false} />
```

The ref has `open()`, `close()`, `toggle()` and `instance`, the widget itself (`instance.controller` is the
conversation). `onReady` is called with the widget once it is on the page.

### Inline

`display="inline"` renders an element where the component stands and fills it. Give it a height, with
`style` or through the theme:

```tsx
<Chatbot {...connection} display="inline" style={{ height: 520 }} theme={{ height: "100%" }} />
```

### Next.js and other server rendering

The component and the hook are marked `"use client"`, render nothing on the server, and create the widget
after mounting. In the App Router, render `<Chatbot />` from a client component or straight from a layout;
function props (`onOpenChange`, `prepareRequest`) need a client component, as always.

## `useChatbot()`

The conversation without the widget, for an interface of your own:

```tsx
import { useChatbot } from "@veloquix/chatbot-react";

function SupportChat({ visible }: { visible: boolean }) {
  const chat = useChatbot({
    channelId: "CHANNEL-ID",
    browserToken: "wcp_…",
    endpoint: "https://omni-ingress.live.veloquix.com",
    greeting: "Hi! How can we help?",
    active: visible,              // hold a connection only while the chat is on screen
  });

  return (
    <>
      {chat.messages.map((message) => (
        <p key={message.id} className={message.speaker}>{message.text}</p>
      ))}
      {chat.busy && <p>…</p>}
      {chat.ended
        ? <button onClick={chat.startNewConversation}>Start again</button>
        : <Composer expected={chat.expected} onSend={chat.send} />}
    </>
  );
}
```

It returns the conversation's state (`messages`, `expected`, `busy`, `handedOff`, `ended`, `endedReason`,
`failed`, `error`, `status`, `idleWarning`) and `send(text, displayText?)`, `connect()`, `stillHere()`,
`startNewConversation()` and the `controller` underneath. `expected` says what the bot is waiting for, and so
which input or buttons to show; the
[guide](https://code.veloquix.com/Veloquix/chatbot#building-your-own-interface) lists the kinds.

Everything from [`@veloquix/chatbot`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/core)
is re-exported, types included, so this is the only package an app imports from.

## License

MIT. See [LICENSE](LICENSE).
