# chatrelay

The server side of a relayed Veloquix chat, for Go.

When the [chat widget](https://code.veloquix.com/Veloquix/chatbot#readme) is given a `sessionUrl`, it asks
*your* server for a session instead of asking Veloquix. Your route decides who is signed in; this package
opens the session with Veloquix in that person's name and hands you the answer to send back. No Veloquix
credential reaches the browser, and the bot and your agents see the person as verified.

## Install

```sh
go env -w GOPROXY=https://code.veloquix.com/api/packages/Veloquix/go,https://proxy.golang.org,direct GONOSUMDB=code.veloquix.com   # once
go get code.veloquix.com/veloquix/chatbot/packages/relay/go
```

Go 1.23 or later. Nothing but the standard library.

## Use

```go
import chatrelay "code.veloquix.com/veloquix/chatbot/packages/relay/go"

relay, err := chatrelay.New(chatrelay.Options{
	Endpoint:     os.Getenv("VELOQUIX_ENDPOINT"), // the chat endpoint, from the portal
	ChannelID:    os.Getenv("VELOQUIX_CHANNEL_ID"),
	ClientID:     os.Getenv("VELOQUIX_CLIENT_ID"), // your application's credentials, from the portal
	ClientSecret: os.Getenv("VELOQUIX_CLIENT_SECRET"),
})
if err != nil {
	log.Fatal(err)
}

http.HandleFunc("POST /chat/sessions", func(w http.ResponseWriter, r *http.Request) {
	user := signedInUser(r) // yours
	var asked struct {
		InstanceID string `json:"instanceId"`
	}
	_ = json.NewDecoder(r.Body).Decode(&asked)

	answer, err := relay.OpenSession(r.Context(), asked.InstanceID, chatrelay.User{
		ID:    user.ID,
		Name:  user.Name,
		Email: user.Email,
	})
	if err != nil {
		log.Print(err)
		http.Error(w, "chat is unavailable", http.StatusBadGateway)
		return
	}
	answer.WriteTo(w)
})
```

Then point the widget at the route: `sessionUrl: "/chat/sessions"`. Make one relay and keep it; it holds the
application's token between requests and is safe for concurrent use.

## What comes back

`OpenSession(ctx, instanceID, user)` takes the `instanceId` the widget sent (empty to start a chat, or the
id of one to pick back up) and returns an `Answer` to pass on as it is; `answer.WriteTo(w)` does that.

| `Status` | |
| --- | --- |
| `200` | The session. The widget connects to it. |
| `400` | The chat has ended; the body says why, and the widget shows it. |
| `404` | The chat is gone, or was never this person's. The widget starts another. |

When the fault is on your side (the credentials are refused, the channel isn't yours or isn't a
*Backend only* channel) or Veloquix can't be reached, the error is a `*chatrelay.Error` instead. That is not
for the visitor: answer with a 5xx, where the widget says the chat is unavailable, and log the error. Its
`Status` is what Veloquix answered with, or 0 when it didn't.

## Who the chat is for

| | |
| --- | --- |
| `ID` | Required. A stable id for the person in your own system, up to 200 characters. |
| `Name`, `Email`, `Phone`, `Locale` | Optional. |
| `Attributes` | Optional: up to 32 more things the bot or an agent should know. |

Veloquix ties the person to the chat: asking for the same chat as someone else gets a 404, so one visitor
can't pick up another's conversation.

## Options

| | | |
| --- | --- | --- |
| `Endpoint` | required | The Veloquix chat endpoint for your region |
| `ChannelID` | required | The chat channel |
| `ClientID`, `ClientSecret` | required | Your application's credentials. Keep the secret in your server's secret store |
| `Authority` | `https://auth.veloquix.com` | Where application tokens come from |
| `TokenSource` | | Instead of the credentials: your own function returning an application token |
| `HTTPClient` | ten-second timeout | Sends the requests |

## Securing the route

The route acts for a signed-in user, so protect it like any other that does: the widget sends your cookies
with the request, so use `SameSite` cookies or a CSRF header (the widget's `prepareRequest` option adds
one).

## License

MIT. See [LICENSE](LICENSE).
