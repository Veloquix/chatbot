// Package chatrelay is the server side of a relayed Veloquix chat.
//
// The chat widget, given a sessionUrl, asks your server for a session instead of asking Veloquix.
// Your route works out who is signed in and hands that to [Relay.OpenSession], which opens the
// session with Veloquix in that person's name and gives you the answer to send back.
//
//	relay, err := chatrelay.New(chatrelay.Options{
//		Endpoint:  os.Getenv("VELOQUIX_CHAT_ENDPOINT"),
//		ChannelID: os.Getenv("VELOQUIX_CHANNEL_ID"),
//		RelayKey:  os.Getenv("VELOQUIX_RELAY_KEY"),
//	})
//
//	http.HandleFunc("POST /chat/sessions", func(w http.ResponseWriter, r *http.Request) {
//		user := signedInUser(r) // yours
//		var asked struct{ InstanceID string `json:"instanceId"` }
//		_ = json.NewDecoder(r.Body).Decode(&asked)
//
//		answer, err := relay.OpenSession(r.Context(), asked.InstanceID, chatrelay.User{ID: user.ID, Name: user.Name})
//		if err != nil {
//			http.Error(w, "chat is unavailable", http.StatusBadGateway)
//			return
//		}
//		answer.WriteTo(w)
//	})
//
// It needs nothing but the standard library.
package chatrelay

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

// DefaultAuthority is where application tokens come from unless Options says otherwise.
const DefaultAuthority = "https://auth.veloquix.com"

const defaultHubPath = "/v1/webchat/hub"

var guid = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// Options configures a [Relay].
type Options struct {
	// Endpoint is the Veloquix chat endpoint for your deployment.
	Endpoint string
	// ChannelID is the chat channel's id.
	ChannelID string
	// RelayKey is the channel's relay key (wcb_…). The portal shows it once, when the channel is
	// created, and can rotate it. Keep it in your server's secret store.
	RelayKey string
	// ClientID, instead of RelayKey, is your application's client id, from the portal.
	ClientID string
	// ClientSecret, instead of RelayKey, is your application's client secret. Keep it in your
	// server's secret store.
	ClientSecret string
	// Authority is where application tokens come from. Default [DefaultAuthority]. Not used with
	// RelayKey.
	Authority string
	// TokenSource, instead of RelayKey, is your own way of getting an application token.
	TokenSource func(ctx context.Context) (string, error)
	// HTTPClient sends the requests. Default: a client that gives up after ten seconds.
	HTTPClient *http.Client
}

// User is who the chat is for, as your server knows them. The bot and your agents see this as
// verified.
type User struct {
	// ID is a stable id for the person in your own system. Required; up to 200 characters.
	ID    string `json:"id"`
	Name  string `json:"name,omitempty"`
	Email string `json:"email,omitempty"`
	Phone string `json:"phone,omitempty"`
	// Locale is BCP-47, for example en-US.
	Locale string `json:"locale,omitempty"`
	// Attributes is anything else the bot or an agent should know. Up to 32 entries.
	Attributes map[string]string `json:"attributes,omitempty"`
}

// Answer is what to send back to the widget.
type Answer struct {
	Status int
	// Body is JSON, already serialized.
	Body        []byte
	ContentType string
}

// WriteTo writes the answer to a response as it is: content type, status, then body.
func (a Answer) WriteTo(w http.ResponseWriter) {
	w.Header().Set("Content-Type", a.ContentType)
	w.WriteHeader(a.Status)
	_, _ = w.Write(a.Body)
}

// Error says something is wrong on your side of the relay (the configuration, the relay key,
// the channel) or that Veloquix could not be reached. It is not for the visitor: answer with a
// 5xx, and log it.
type Error struct {
	// Status is the HTTP status Veloquix answered with, or 0 when it did not answer.
	Status  int
	Message string
	cause   error
}

func (e *Error) Error() string { return e.Message }

// Unwrap returns what stopped the request from being answered, when something did.
func (e *Error) Unwrap() error { return e.cause }

// Relay opens chat sessions with Veloquix for the people your server has signed in. Make one and
// keep it: it is safe for concurrent use, and holds the application's token between calls when you
// use one.
type Relay struct {
	options   Options
	endpoint  string
	authority string
	client    *http.Client

	mu      sync.Mutex
	token   string
	expires time.Time
}

// New returns a relay, or an [*Error] saying what the options are missing.
func New(options Options) (*Relay, error) {
	if options.Endpoint == "" {
		return nil, &Error{Message: "Endpoint is required: the Veloquix chat endpoint for your deployment."}
	}
	if !guid.MatchString(options.ChannelID) {
		return nil, &Error{Message: fmt.Sprintf("ChannelID %q is not a channel id.", options.ChannelID)}
	}
	if options.RelayKey == "" && options.TokenSource == nil && (options.ClientID == "" || options.ClientSecret == "") {
		return nil, &Error{Message: "RelayKey is required: the channel's relay key, from the portal. (Or ClientID and ClientSecret, or TokenSource, to use an application.)"}
	}
	authority := options.Authority
	if authority == "" {
		authority = DefaultAuthority
	}
	client := options.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	return &Relay{
		options:   options,
		endpoint:  strings.TrimRight(options.Endpoint, "/"),
		authority: strings.TrimRight(authority, "/"),
		client:    client,
	}, nil
}

// OpenSession opens a chat for user, or picks instanceID back up (leave it empty to start one), and
// returns the answer for the widget: 200 with the session, 400 when the chat has ended (with the
// reason), 404 when it is gone or was never this person's. The error is an [*Error] when the fault
// is on your side or Veloquix is unreachable.
func (r *Relay) OpenSession(ctx context.Context, instanceID string, user User) (Answer, error) {
	if strings.TrimSpace(user.ID) == "" {
		return Answer{}, &Error{Message: "user.id is required: who is this chat for?"}
	}
	picksUp := instanceID != ""
	if picksUp && !guid.MatchString(instanceID) {
		// Not something Veloquix ever issued: as good as gone, and not worth asking about.
		return answer(http.StatusNotFound, map[string]any{}), nil
	}

	asked := struct {
		InstanceID *string `json:"instanceId"`
		User       User    `json:"user"`
	}{User: user}
	if picksUp {
		asked.InstanceID = &instanceID
	}
	body, err := json.Marshal(asked)
	if err != nil {
		return Answer{}, &Error{Message: "The user could not be written as JSON: " + err.Error(), cause: err}
	}

	target := r.endpoint + "/v1/webchat/" + r.options.ChannelID + "/vouched-sessions"
	status, text, err := r.post(ctx, target, body, false)
	// A relay key is the whole credential: there is no token to renew when it is refused.
	if err == nil && status == http.StatusUnauthorized && r.options.RelayKey == "" {
		// The token may have been revoked or outlived its welcome: once more with a new one.
		status, text, err = r.post(ctx, target, body, true)
	}
	if err != nil {
		return Answer{}, err
	}

	switch status {
	case http.StatusOK:
		ticket := object(text)
		if _, ok := ticket["instanceId"].(string); !ok {
			return Answer{}, &Error{Status: status, Message: "Veloquix answered without a session."}
		}
		if _, ok := ticket["hubUrl"].(string); !ok {
			// So the widget needs nothing but your route to find its way.
			hubPath, _ := ticket["hubPath"].(string)
			if hubPath == "" {
				hubPath = defaultHubPath
			}
			ticket["hubUrl"] = r.endpoint + "/" + strings.TrimLeft(hubPath, "/")
		}
		return answer(status, ticket), nil
	case http.StatusBadRequest:
		if reason, ok := object(text)["reason"].(string); ok {
			return answer(status, map[string]any{"reason": reason}), nil
		}
		return Answer{}, &Error{Status: status, Message: "Veloquix would not take the request (400): " + clip(text)}
	case http.StatusForbidden, http.StatusNotFound:
		if picksUp {
			// Gone, or someone else's: either way this person has no such chat, and the widget
			// starts another.
			return answer(http.StatusNotFound, map[string]any{}), nil
		}
		if status == http.StatusNotFound {
			return Answer{}, &Error{Status: status, Message: "No Relay channel with this ID was found (404). Check ChannelID and Endpoint and confirm the channel uses Relay."}
		}
		return Answer{}, &Error{Status: status, Message: "Veloquix refused to open a chat on this channel (403): " + clip(text)}
	case http.StatusUnauthorized:
		if r.options.RelayKey != "" {
			return Answer{}, &Error{Status: status, Message: "Veloquix refused the relay key (401). Check RelayKey, or rotate the key on the channel in the portal."}
		}
		return Answer{}, &Error{Status: status, Message: "Veloquix refused the application's token (401). Check the client id and secret, and that the application belongs to the channel's account."}
	default:
		return Answer{}, &Error{Status: status, Message: fmt.Sprintf("The chat service failed (%d): %s", status, clip(text))}
	}
}

func (r *Relay) post(ctx context.Context, target string, body []byte, fresh bool) (int, string, error) {
	token := ""
	if r.options.RelayKey == "" {
		var err error
		if token, err = r.bearer(ctx, fresh); err != nil {
			return 0, "", err
		}
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, target, bytes.NewReader(body))
	if err != nil {
		return 0, "", &Error{Message: "The request could not be built: " + err.Error(), cause: err}
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json")
	if r.options.RelayKey != "" {
		request.Header.Set("X-WebChat-Token", r.options.RelayKey)
	} else {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	return r.send(request)
}

func (r *Relay) bearer(ctx context.Context, fresh bool) (string, error) {
	if r.options.TokenSource != nil {
		token, err := r.options.TokenSource(ctx)
		if err != nil {
			var already *Error
			if errors.As(err, &already) {
				return "", err
			}
			return "", &Error{Message: "The token source failed: " + err.Error(), cause: err}
		}
		return token, nil
	}

	r.mu.Lock()
	defer r.mu.Unlock()
	if !fresh && r.token != "" && time.Now().Before(r.expires) {
		return r.token, nil
	}
	r.token = ""

	form := url.Values{
		"grant_type":    {"client_credentials"},
		"client_id":     {r.options.ClientID},
		"client_secret": {r.options.ClientSecret},
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, r.authority+"/connect/token", strings.NewReader(form.Encode()))
	if err != nil {
		return "", &Error{Message: "The token request could not be built: " + err.Error(), cause: err}
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	request.Header.Set("Accept", "application/json")
	status, text, err := r.send(request)
	if err != nil {
		return "", err
	}

	granted := object(text)
	token, _ := granted["access_token"].(string)
	if status != http.StatusOK || token == "" {
		why, _ := granted["error_description"].(string)
		if why == "" {
			why, _ = granted["error"].(string)
		}
		if why == "" {
			why = clip(text)
		}
		return "", &Error{Status: status, Message: fmt.Sprintf("Veloquix would not issue a token for the application (%d): %s", status, why)}
	}
	seconds, ok := granted["expires_in"].(float64)
	if !ok {
		seconds = 300
	}
	// Renewed a minute early, so a token is never used in its last moments.
	r.token, r.expires = token, time.Now().Add(time.Duration(max(seconds-60, 0))*time.Second)
	return token, nil
}

func (r *Relay) send(request *http.Request) (int, string, error) {
	response, err := r.client.Do(request)
	if err != nil {
		origin := request.URL.Scheme + "://" + request.URL.Host
		return 0, "", &Error{Message: "Veloquix could not be reached at " + origin + ": " + err.Error(), cause: err}
	}
	defer response.Body.Close()
	text, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return 0, "", &Error{Status: response.StatusCode, Message: "The answer from Veloquix could not be read: " + err.Error(), cause: err}
	}
	return response.StatusCode, string(text), nil
}

func answer(status int, payload map[string]any) Answer {
	body, _ := json.Marshal(payload)
	return Answer{Status: status, Body: body, ContentType: "application/json"}
}

// object reads text as a JSON object. Anything else comes back empty, never nil.
func object(text string) map[string]any {
	parsed := map[string]any{}
	if err := json.Unmarshal([]byte(text), &parsed); err != nil || parsed == nil {
		return map[string]any{}
	}
	return parsed
}

func clip(text string) string {
	text = strings.TrimSpace(text)
	if len(text) > 300 {
		return text[:300]
	}
	return text
}
