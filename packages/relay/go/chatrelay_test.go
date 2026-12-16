package chatrelay_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"testing"

	chatrelay "code.veloquix.com/veloquix/chatbot/packages/relay/go"
)

type upstream struct {
	Status int             `json:"status"`
	JSON   json.RawMessage `json:"json"`
	Text   string          `json:"text"`
}

type scenario struct {
	Name       string          `json:"name"`
	InstanceID *string         `json:"instanceId"`
	User       chatrelay.User  `json:"user"`
	Upstream   []upstream      `json:"upstream"`
	Tokens     *int            `json:"tokens"`
	Bearer     string          `json:"bearer"`
	Request    json.RawMessage `json:"request"`
	Answer     *struct {
		Status int             `json:"status"`
		JSON   json.RawMessage `json:"json"`
	} `json:"answer"`
	Error *struct {
		Status int    `json:"status"`
		Says   string `json:"says"`
	} `json:"error"`
}

type specification struct {
	Options struct {
		ChannelID    string `json:"channelId"`
		ClientID     string `json:"clientId"`
		ClientSecret string `json:"clientSecret"`
	} `json:"options"`
	Token struct {
		Path     string            `json:"path"`
		Form     map[string]string `json:"form"`
		Response json.RawMessage   `json:"response"`
	} `json:"token"`
	RelayKey struct {
		Options struct {
			ChannelID string `json:"channelId"`
			RelayKey  string `json:"relayKey"`
		} `json:"options"`
		Header string     `json:"header"`
		Cases  []scenario `json:"cases"`
	} `json:"relayKey"`
	Path  string     `json:"path"`
	Cases []scenario `json:"cases"`
}

func loadSpec(t *testing.T) specification {
	t.Helper()
	raw, err := os.ReadFile("../../../spec/relay.json")
	if err != nil {
		t.Fatal(err)
	}
	var spec specification
	if err := json.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	return spec
}

type sessionRequest struct {
	path          string
	authorization string
	contentType   string
	body          []byte
	header        http.Header
}

// veloquix is a stand-in for Veloquix: the token endpoint, and the chat endpoint answering as scripted.
type veloquix struct {
	*httptest.Server
	mu       sync.Mutex
	tokens   []map[string]string
	sessions []sessionRequest
}

func newVeloquix(t *testing.T, spec specification, script []upstream) *veloquix {
	t.Helper()
	fake := &veloquix{}
	fake.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fake.mu.Lock()
		defer fake.mu.Unlock()
		body, _ := io.ReadAll(r.Body)
		if r.URL.Path == spec.Token.Path {
			fake.tokens = append(fake.tokens, parseForm(string(body)))
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(strings.ReplaceAll(string(spec.Token.Response), "{n}", strconv.Itoa(len(fake.tokens)))))
			return
		}
		fake.sessions = append(fake.sessions, sessionRequest{r.URL.Path, r.Header.Get("Authorization"), r.Header.Get("Content-Type"), body, r.Header.Clone()})
		if len(fake.sessions) > len(script) {
			t.Errorf("unexpected request to %s", r.URL.Path)
			w.WriteHeader(http.StatusTeapot)
			return
		}
		next := script[len(fake.sessions)-1]
		w.WriteHeader(next.Status)
		if next.JSON != nil {
			_, _ = w.Write(next.JSON)
		} else {
			_, _ = w.Write([]byte(next.Text))
		}
	}))
	t.Cleanup(fake.Close)
	return fake
}

func parseForm(body string) map[string]string {
	form := map[string]string{}
	values, _ := url.ParseQuery(body)
	for name := range values {
		form[name] = values.Get(name)
	}
	return form
}

func sameJSON(t *testing.T, got []byte, want []byte) bool {
	t.Helper()
	var a, b any
	if err := json.Unmarshal(got, &a); err != nil {
		t.Fatalf("not JSON: %s", got)
	}
	if err := json.Unmarshal(want, &b); err != nil {
		t.Fatalf("not JSON: %s", want)
	}
	return reflect.DeepEqual(a, b)
}

func relayFor(t *testing.T, spec specification, fake *veloquix) *chatrelay.Relay {
	t.Helper()
	relay, err := chatrelay.New(chatrelay.Options{
		Endpoint:     fake.URL + "/",
		ChannelID:    spec.Options.ChannelID,
		ClientID:     spec.Options.ClientID,
		ClientSecret: spec.Options.ClientSecret,
		Authority:    fake.URL,
	})
	if err != nil {
		t.Fatal(err)
	}
	return relay
}

func TestSpec(t *testing.T) {
	spec := loadSpec(t)
	for _, c := range spec.Cases {
		t.Run(c.Name, func(t *testing.T) {
			fake := newVeloquix(t, spec, c.Upstream)
			relay := relayFor(t, spec, fake)
			instanceID := ""
			if c.InstanceID != nil {
				instanceID = *c.InstanceID
			}

			answer, err := relay.OpenSession(context.Background(), instanceID, c.User)

			if c.Error != nil {
				var failure *chatrelay.Error
				if !errors.As(err, &failure) {
					t.Fatalf("want a *chatrelay.Error, got %v (answer %d %s)", err, answer.Status, answer.Body)
				}
				if !strings.Contains(failure.Error(), c.Error.Says) {
					t.Errorf("error %q does not say %q", failure.Error(), c.Error.Says)
				}
				if failure.Status != c.Error.Status {
					t.Errorf("error status = %d, want %d", failure.Status, c.Error.Status)
				}
			} else {
				if err != nil {
					t.Fatal(err)
				}
				want := []byte(strings.ReplaceAll(string(c.Answer.JSON), "{endpoint}", fake.URL))
				if answer.Status != c.Answer.Status || answer.ContentType != "application/json" || !sameJSON(t, answer.Body, want) {
					t.Errorf("answer = %d %s %s, want %d %s", answer.Status, answer.ContentType, answer.Body, c.Answer.Status, want)
				}
			}

			wantTokens := 0
			if len(c.Upstream) > 0 {
				wantTokens = 1
			}
			if c.Tokens != nil {
				wantTokens = *c.Tokens
			}
			if len(fake.tokens) != wantTokens {
				t.Errorf("asked for %d tokens, want %d", len(fake.tokens), wantTokens)
			}
			for _, token := range fake.tokens {
				if !reflect.DeepEqual(token, spec.Token.Form) {
					t.Errorf("token request = %v, want %v", token, spec.Token.Form)
				}
			}
			if len(fake.sessions) != len(c.Upstream) {
				t.Fatalf("made %d session requests, want %d", len(fake.sessions), len(c.Upstream))
			}
			if len(fake.sessions) == 0 {
				return
			}
			last := fake.sessions[len(fake.sessions)-1]
			bearer := c.Bearer
			if bearer == "" {
				bearer = "token-1"
			}
			if want := strings.ReplaceAll(spec.Path, "{channelId}", spec.Options.ChannelID); last.path != want {
				t.Errorf("posted to %s, want %s", last.path, want)
			}
			if last.authorization != "Bearer "+bearer || last.contentType != "application/json" {
				t.Errorf("headers = %q %q", last.authorization, last.contentType)
			}
			if c.Request != nil && !sameJSON(t, last.body, c.Request) {
				t.Errorf("sent %s, want %s", last.body, c.Request)
			}
		})
	}
}

func TestSpecWithARelayKey(t *testing.T) {
	spec := loadSpec(t)
	keyed := spec.RelayKey
	if len(keyed.Cases) == 0 {
		t.Fatal("spec/relay.json has no relay key cases")
	}
	for _, c := range keyed.Cases {
		t.Run(c.Name, func(t *testing.T) {
			fake := newVeloquix(t, spec, c.Upstream)
			relay, err := chatrelay.New(chatrelay.Options{
				Endpoint:  fake.URL + "/",
				ChannelID: keyed.Options.ChannelID,
				RelayKey:  keyed.Options.RelayKey,
				Authority: fake.URL,
			})
			if err != nil {
				t.Fatal(err)
			}
			instanceID := ""
			if c.InstanceID != nil {
				instanceID = *c.InstanceID
			}

			answer, err := relay.OpenSession(context.Background(), instanceID, c.User)

			if c.Error != nil {
				var failure *chatrelay.Error
				if !errors.As(err, &failure) {
					t.Fatalf("want a *chatrelay.Error, got %v (answer %d %s)", err, answer.Status, answer.Body)
				}
				if !strings.Contains(failure.Error(), c.Error.Says) {
					t.Errorf("error %q does not say %q", failure.Error(), c.Error.Says)
				}
				if failure.Status != c.Error.Status {
					t.Errorf("error status = %d, want %d", failure.Status, c.Error.Status)
				}
			} else {
				if err != nil {
					t.Fatal(err)
				}
				want := []byte(strings.ReplaceAll(string(c.Answer.JSON), "{endpoint}", fake.URL))
				if answer.Status != c.Answer.Status || !sameJSON(t, answer.Body, want) {
					t.Errorf("answer = %d %s, want %d %s", answer.Status, answer.Body, c.Answer.Status, want)
				}
			}

			if len(fake.tokens) != 0 {
				t.Errorf("asked for %d tokens, want none", len(fake.tokens))
			}
			if len(fake.sessions) != len(c.Upstream) {
				t.Fatalf("made %d session requests, want %d", len(fake.sessions), len(c.Upstream))
			}
			last := fake.sessions[len(fake.sessions)-1]
			if want := strings.ReplaceAll(spec.Path, "{channelId}", keyed.Options.ChannelID); last.path != want {
				t.Errorf("posted to %s, want %s", last.path, want)
			}
			if got := last.header.Get(keyed.Header); got != keyed.Options.RelayKey {
				t.Errorf("%s = %q, want the relay key", keyed.Header, got)
			}
			if last.authorization != "" {
				t.Errorf("sent Authorization %q with a relay key", last.authorization)
			}
			if c.Request != nil && !sameJSON(t, last.body, c.Request) {
				t.Errorf("sent %s, want %s", last.body, c.Request)
			}
		})
	}
}

func TestUsesTheRelayKeyRatherThanTheApplicationWhenGivenBoth(t *testing.T) {
	spec := loadSpec(t)
	fake := newVeloquix(t, spec, []upstream{ticket})
	relay, err := chatrelay.New(chatrelay.Options{
		Endpoint:     fake.URL,
		ChannelID:    spec.Options.ChannelID,
		RelayKey:     spec.RelayKey.Options.RelayKey,
		ClientID:     spec.Options.ClientID,
		ClientSecret: spec.Options.ClientSecret,
		Authority:    fake.URL,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := relay.OpenSession(context.Background(), "", chatrelay.User{ID: "u-1"}); err != nil {
		t.Fatal(err)
	}
	if len(fake.tokens) != 0 || fake.sessions[0].authorization != "" || fake.sessions[0].header.Get(spec.RelayKey.Header) != spec.RelayKey.Options.RelayKey {
		t.Errorf("tokens = %d, headers = %v", len(fake.tokens), fake.sessions[0].header)
	}
}

var ticket = upstream{Status: 200, JSON: json.RawMessage(`{"instanceId":"2b1e6c1a-9f4d-4c8e-8a21-3d5f7b9c0e11","hubPath":"/v1/webchat/hub"}`)}

func TestAsksForATokenOnceAndKeepsIt(t *testing.T) {
	spec := loadSpec(t)
	fake := newVeloquix(t, spec, []upstream{ticket, ticket, ticket})
	relay := relayFor(t, spec, fake)
	for _, id := range []string{"u-1", "u-2", "u-3"} {
		if _, err := relay.OpenSession(context.Background(), "", chatrelay.User{ID: id}); err != nil {
			t.Fatal(err)
		}
	}
	if len(fake.tokens) != 1 || len(fake.sessions) != 3 {
		t.Errorf("tokens = %d, sessions = %d", len(fake.tokens), len(fake.sessions))
	}
}

func TestUsesYourOwnTokenWhenYouBringOne(t *testing.T) {
	spec := loadSpec(t)
	fake := newVeloquix(t, spec, []upstream{ticket})
	relay, err := chatrelay.New(chatrelay.Options{
		Endpoint:    fake.URL,
		ChannelID:   spec.Options.ChannelID,
		TokenSource: func(context.Context) (string, error) { return "my-own-token", nil },
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := relay.OpenSession(context.Background(), "", chatrelay.User{ID: "u-1"}); err != nil {
		t.Fatal(err)
	}
	if len(fake.tokens) != 0 || fake.sessions[0].authorization != "Bearer my-own-token" {
		t.Errorf("tokens = %d, authorization = %q", len(fake.tokens), fake.sessions[0].authorization)
	}
}

func TestSaysSoWhenNoTokenIsIssued(t *testing.T) {
	spec := loadSpec(t)
	refusing := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"invalid_client","error_description":"The client credentials are invalid."}`))
	}))
	defer refusing.Close()
	relay, _ := chatrelay.New(chatrelay.Options{Endpoint: refusing.URL, Authority: refusing.URL, ChannelID: spec.Options.ChannelID, ClientID: "a", ClientSecret: "b"})
	_, err := relay.OpenSession(context.Background(), "", chatrelay.User{ID: "u-1"})
	var failure *chatrelay.Error
	if !errors.As(err, &failure) || failure.Status != 401 || !strings.Contains(failure.Error(), "The client credentials are invalid.") {
		t.Errorf("got %v", err)
	}
}

func TestSaysSoWhenVeloquixCannotBeReached(t *testing.T) {
	spec := loadSpec(t)
	gone := httptest.NewServer(http.NotFoundHandler())
	gone.Close()
	relay, _ := chatrelay.New(chatrelay.Options{Endpoint: gone.URL, Authority: gone.URL, ChannelID: spec.Options.ChannelID, ClientID: "a", ClientSecret: "b"})
	_, err := relay.OpenSession(context.Background(), "", chatrelay.User{ID: "u-1"})
	var failure *chatrelay.Error
	if !errors.As(err, &failure) || !strings.Contains(failure.Error(), "could not be reached at "+gone.URL) || errors.Unwrap(failure) == nil {
		t.Errorf("got %v", err)
	}
}

func TestWillNotBeBuiltWithoutWhatItNeeds(t *testing.T) {
	channel := loadSpec(t).Options.ChannelID
	for says, options := range map[string]chatrelay.Options{
		"Endpoint is required":      {ChannelID: channel, ClientID: "a", ClientSecret: "b"},
		"is not a channel id":       {Endpoint: "https://chat.example", ChannelID: "support", ClientID: "a", ClientSecret: "b"},
		"RelayKey is required":      {Endpoint: "https://chat.example", ChannelID: channel},
		"ClientID and ClientSecret": {Endpoint: "https://chat.example", ChannelID: channel, ClientID: "only-half"},
	} {
		if _, err := chatrelay.New(options); err == nil || !strings.Contains(err.Error(), says) {
			t.Errorf("want an error saying %q, got %v", says, err)
		}
	}
}

func TestWritesItselfToAResponse(t *testing.T) {
	recorder := httptest.NewRecorder()
	chatrelay.Answer{Status: 404, Body: []byte(`{}`), ContentType: "application/json"}.WriteTo(recorder)
	if recorder.Code != 404 || recorder.Header().Get("Content-Type") != "application/json" || recorder.Body.String() != "{}" {
		t.Errorf("wrote %d %q %q", recorder.Code, recorder.Header().Get("Content-Type"), recorder.Body.String())
	}
}
