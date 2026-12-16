# Veloquix.Chatbot.Relay

Open Veloquix chat sessions for signed-in users from your .NET server.

## Install

```sh
dotnet nuget add source https://code.veloquix.com/api/packages/Veloquix/nuget/index.json --name veloquix
dotnet add package Veloquix.Chatbot.Relay
```

Requires .NET 10 or later.

## Add the session route

Get the Relay channel ID and relay key from the portal. The portal shows the relay key once, when the channel is created. Store it in user secrets or your server's secret store. Configure the relay with your Veloquix chat endpoint, such as `https://omni-ingress.live.veloquix.com`.

This ASP.NET Core example assumes your app has configured authentication. The user ID claim must contain a stable ID for the signed-in user.

```csharp
using System.Security.Claims;
using System.Threading;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Veloquix.Chatbot.Relay;

var builder = WebApplication.CreateBuilder(args);
// Configure your app's authentication and authorization here.
builder.Services.AddSingleton(new ChatRelay(new ChatRelayOptions
{
    Endpoint = builder.Configuration["Veloquix:Endpoint"],
    ChannelId = builder.Configuration["Veloquix:ChannelId"],
    RelayKey = builder.Configuration["Veloquix:RelayKey"],
}));

var app = builder.Build();

app.MapPost("/chat/sessions", async (
    SessionRequest request, ClaimsPrincipal user, ChatRelay relay, CancellationToken stop) =>
{
    var answer = await relay.OpenSessionAsync(request.InstanceId, new ChatUser
    {
        Id = user.FindFirstValue(ClaimTypes.NameIdentifier),
    }, stop);
    return Results.Content(answer.Body, answer.ContentType, statusCode: answer.Status);
}).RequireAuthorization();

app.Run();

record SessionRequest(string InstanceId);
```

Set the widget's `sessionUrl` to `/chat/sessions`. The widget connects to the hub URL in the reply for chat messages.

To use a BotRunner application instead, set `ClientId` and `ClientSecret` in place of `RelayKey`.

See the [Relay setup guide](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md) for route security, identity fields, and reply handling. See [`ChatRelayOptions`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/relay/dotnet/src/Veloquix.Chatbot.Relay/ChatRelay.cs) for advanced settings.

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
