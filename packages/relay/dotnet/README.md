# Veloquix.Chatbot.Relay

The server side of a relayed Veloquix chat, for .NET.

When the [chat widget](https://code.veloquix.com/Veloquix/chatbot#readme) is given a `sessionUrl`, it asks
*your* server for a session instead of asking Veloquix. Your route decides who is signed in; this package
opens the session with Veloquix in that person's name and hands you the answer to send back. No Veloquix
credential reaches the browser, and the bot and your agents see the person as verified.

## Install

```sh
dotnet nuget add source https://code.veloquix.com/api/packages/Veloquix/nuget/index.json --name veloquix   # once
dotnet add package Veloquix.Chatbot.Relay
```

.NET 10 or later. No dependencies.

## Use

With ASP.NET Core:

```csharp
using System.Security.Claims;
using Veloquix.Chatbot.Relay;

var builder = WebApplication.CreateBuilder(args);
// …your authentication and authorization…
builder.Services.AddSingleton(new ChatRelay(new ChatRelayOptions
{
    Endpoint = builder.Configuration["Veloquix:Endpoint"],          // the chat endpoint, from the portal
    ChannelId = builder.Configuration["Veloquix:ChannelId"],
    ClientId = builder.Configuration["Veloquix:ClientId"],          // your application's credentials, from the portal
    ClientSecret = builder.Configuration["Veloquix:ClientSecret"],
}));

var app = builder.Build();

app.MapPost("/chat/sessions", async (SessionRequest asked, ClaimsPrincipal user, ChatRelay relay, CancellationToken stop) =>
{
    var answer = await relay.OpenSessionAsync(asked.InstanceId, new ChatUser
    {
        Id = user.FindFirstValue(ClaimTypes.NameIdentifier),
        Name = user.Identity?.Name,
        Email = user.FindFirstValue(ClaimTypes.Email),
    }, stop);
    return Results.Content(answer.Body, answer.ContentType, statusCode: answer.Status);
}).RequireAuthorization();

app.Run();

record SessionRequest(string InstanceId);
```

Then point the widget at the route: `sessionUrl: "/chat/sessions"`. Register one relay as a singleton; it
holds the application's token between requests. Keep the client secret in user secrets or your secret
store, not in `appsettings.json`. Pass your own `HttpClient` as the second constructor argument to use one
from `IHttpClientFactory`.

## What comes back

`OpenSessionAsync(instanceId, user)` takes the `instanceId` the widget sent (`null` to start a chat, or the
id of one to pick back up) and returns a `RelayAnswer` to pass on as it is:

| `Status` | |
| --- | --- |
| `200` | The session. The widget connects to it. |
| `400` | The chat has ended; the body says why, and the widget shows it. |
| `404` | The chat is gone, or was never this person's. The widget starts another. |

When the fault is on your side (the credentials are refused, the channel isn't yours or isn't a
*Backend only* channel) or Veloquix can't be reached, it throws `ChatRelayException` instead. That is not
for the visitor: let it become a 500, where the widget says the chat is unavailable, and read the message
in your logs. `Status` on the exception is what Veloquix answered with, when it answered.

## Who the chat is for

| | |
| --- | --- |
| `Id` | Required. A stable id for the person in your own system, up to 200 characters. |
| `Name`, `Email`, `Phone`, `Locale` | Optional. |
| `Attributes` | Optional: up to 32 more things the bot or an agent should know. |

Veloquix ties the person to the chat: asking for the same chat as someone else gets a 404, so one visitor
can't pick up another's conversation.

## Options

| | | |
| --- | --- | --- |
| `Endpoint` | required | The Veloquix chat endpoint for your region |
| `ChannelId` | required | The chat channel |
| `ClientId`, `ClientSecret` | required | Your application's credentials |
| `Authority` | `https://auth.veloquix.com` | Where application tokens come from |
| `TokenProvider` | | Instead of the credentials: your own function returning an application token |

## Securing the route

The route acts for a signed-in user, so protect it like any other that does: the widget sends your cookies
with the request, so use `SameSite` cookies or antiforgery (the widget's `prepareRequest` option adds the
header).

## License

MIT.
