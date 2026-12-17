# Veloquix Chatbot

Add a chat widget to your website so visitors can talk to your Veloquix bot and reach your team when the bot hands them over.

Create a chat channel in the [Veloquix portal](https://portal.live.veloquix.com/), then choose **Public** for anonymous visitors or **Relay** to identify users signed in to your site.

## Public

A public channel needs three things: the channel ID, the Veloquix chat endpoint, and your site's origin in the channel's allowed origins. Add your site's origin, such as `https://www.example.com`, to the allowed origins in the portal. Paste the script tag into your page and fill in the channel ID and endpoint.

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js" async
        data-channel-id="CHANNEL-ID"
        data-endpoint="https://omni-ingress.live.veloquix.com"></script>
```

The script loads its stylesheet and adds a chat button. The browser connects directly to Veloquix, which checks the page's origin against the allowed origins. There is no token to add. When the channel checks its visitors, a new visitor sees a short browser check the first time they open the chat. See [widget configuration](Widget.md#public-channels-and-visitor-checks).

## Simon

Simon customers turn web chat on in the Simon app, under **Webchat**, and paste the tag it shows. The Simon script already knows the Veloquix chat endpoint, so the tag needs only the channel ID.

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/simon.js" async
        data-channel-id="CHANNEL-ID"></script>
```

Every other attribute in the [widget guide](Widget.md) works the same way.

## Relay

Create a Relay channel. The portal shows the channel's relay key once, when the channel is created. Keep it in your server's secret store. Add a route to your server that authenticates the visitor and opens a Veloquix chat session for them. Give the widget your route and the channel ID.

```html
<script src="https://cdn.veloquix.com/libraries/chatbot/latest/chatbot.js" async
        data-channel-id="CHANNEL-ID"
        data-session-url="/chat/sessions"></script>
```

Configure the Veloquix endpoint and the relay key on your server. Its session response tells the browser where to open the WebSocket. Chat messages then travel directly between the browser and Veloquix, and your bot receives the verified identity your server supplies.

Follow the [Relay setup guide](Relay.md) or see [BotRunner examples](https://code.veloquix.com/Veloquix/botrunner-examples).

## React, Vue, or JavaScript

| Use | Package |
| --- | --- |
| React | [`@veloquix/chatbot-react`](packages/react/README.md) |
| Vue | [`@veloquix/chatbot-vue`](packages/vue/README.md) |
| JavaScript or a custom chat interface | [`@veloquix/chatbot`](packages/core/README.md) |

## Styling

Set `data-accent="#0f766e"` on the script tag or `theme: { accent: "#0f766e" }` in JavaScript. See [Styling](Styling.md) for layout, dark mode, and CSS custom properties.

## Releases

[Download releases](https://code.veloquix.com/Veloquix/chatbot/releases) or follow the install steps in each package's README. The widget (`packages/`) and the relay (`relay/`) are built and released separately: widget releases are tagged `v…`, relay releases `relay-v…`. The [widget guide](Widget.md) covers version pinning, self-hosting, and script options.

To run the local playground, use `npm ci` and `npm run dev`. Run `npm run check` to test and build the JavaScript packages.

[MIT license](LICENSE)
