# chatrelay

Open Veloquix chat sessions for signed-in users from your Go server.

## Install

```sh
export GOPROXY=https://code.veloquix.com/api/packages/Veloquix/go,https://proxy.golang.org,direct
export GONOSUMDB=code.veloquix.com
go get code.veloquix.com/veloquix/chatbot/packages/relay/go
```

Requires Go 1.23 or later.

## Add the session route

Get the Relay channel ID and your BotRunner application's client ID and secret from the portal. Configure the relay with your Veloquix chat endpoint, such as `https://omni-ingress.live.veloquix.com`. Create the relay once so it can reuse the application token.

This handler assumes your `signedInUser` function returns the authenticated user and whether the request is signed in.

```go
import (
	"encoding/json"
	"log"
	"net/http"
	"os"

	chatrelay "code.veloquix.com/veloquix/chatbot/packages/relay/go"
)

func registerChatRoute() {
	relay, err := chatrelay.New(chatrelay.Options{
		Endpoint:     os.Getenv("VELOQUIX_CHAT_ENDPOINT"),
		ChannelID:    os.Getenv("VELOQUIX_CHANNEL_ID"),
		ClientID:     os.Getenv("VELOQUIX_CLIENT_ID"),
		ClientSecret: os.Getenv("VELOQUIX_CLIENT_SECRET"),
	})
	if err != nil {
		log.Fatal(err)
	}

	http.HandleFunc("POST /chat/sessions", func(w http.ResponseWriter, r *http.Request) {
		user, ok := signedInUser(r)
		if !ok {
			http.Error(w, "sign in required", http.StatusUnauthorized)
			return
		}
		var request struct {
			InstanceID string `json:"instanceId"`
		}
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			http.Error(w, "invalid session request", http.StatusBadRequest)
			return
		}

		answer, err := relay.OpenSession(r.Context(), request.InstanceID, chatrelay.User{ID: user.ID})
		if err != nil {
			log.Print(err)
			http.Error(w, "chat unavailable", http.StatusBadGateway)
			return
		}
		answer.WriteTo(w)
	})
}
```

Set the widget's `sessionUrl` to `/chat/sessions`. The widget connects to the hub URL in the reply for chat messages.

See the [Relay setup guide](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md) for route security, identity fields, and reply handling. See [`Options`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/relay/go/chatrelay.go) for advanced settings.

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
