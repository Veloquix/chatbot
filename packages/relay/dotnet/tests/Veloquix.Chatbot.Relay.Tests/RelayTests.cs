using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Xunit;

namespace Veloquix.Chatbot.Relay.Tests;

public class RelayTests
{
    private const string Endpoint = "https://chat.example";
    private const string Authority = "https://auth.example";
    private const string Ticket = "{\"instanceId\":\"2b1e6c1a-9f4d-4c8e-8a21-3d5f7b9c0e11\",\"hubPath\":\"/v1/webchat/hub\"}";

    private static readonly JsonObject Spec = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "relay.json"))).AsObject();

    public static IEnumerable<object[]> RelayKeyCases() => Spec["relayKey"]["cases"].AsArray().Select(scenario => new object[] { scenario["name"].GetValue<string>() });

    public static IEnumerable<object[]> Cases() => Spec["cases"].AsArray().Select(scenario => new object[] { scenario["name"].GetValue<string>() });

    /// <summary>A stand-in for Veloquix: the token endpoint, and the chat endpoint answering as scripted.</summary>
    private class Veloquix : HttpMessageHandler
    {
        private readonly List<(int Status, string Body)> _script;

        public Veloquix(IEnumerable<(int Status, string Body)> script) => _script = script.ToList();

        public List<Dictionary<string, string>> Tokens { get; } = new List<Dictionary<string, string>>();

        public List<(string Url, string Authorization, string ContentType, string Body)> Sessions { get; } = new List<(string, string, string, string)>();

        public List<Dictionary<string, string>> Headers { get; } = new List<Dictionary<string, string>>();

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = await request.Content.ReadAsStringAsync(cancellationToken);
            if (request.RequestUri.ToString() == Authority + Spec["token"]["path"].GetValue<string>())
            {
                Tokens.Add(body.Split('&').Select(pair => pair.Split('=')).ToDictionary(pair => pair[0], pair => Uri.UnescapeDataString(pair[1])));
                var granted = Spec["token"]["response"].ToJsonString().Replace("{n}", Tokens.Count.ToString());
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(granted) };
            }
            Headers.Add(request.Headers.ToDictionary(header => header.Key, header => string.Join(",", header.Value), StringComparer.OrdinalIgnoreCase));
            Sessions.Add((request.RequestUri.ToString(), request.Headers.Authorization?.ToString(), request.Content.Headers.ContentType?.ToString(), body));
            var (status, text) = _script[Sessions.Count - 1];
            return new HttpResponseMessage((HttpStatusCode)status) { Content = new StringContent(text) };
        }
    }

    private static ChatRelay RelayFor(HttpMessageHandler veloquix) => new ChatRelay(
        new ChatRelayOptions
        {
            Endpoint = Endpoint + "/",
            ChannelId = Spec["options"]["channelId"].GetValue<string>(),
            ClientId = Spec["options"]["clientId"].GetValue<string>(),
            ClientSecret = Spec["options"]["clientSecret"].GetValue<string>(),
            Authority = Authority,
        },
        new HttpClient(veloquix));

    private static IEnumerable<(int, string)> Script(JsonNode upstream) => upstream.AsArray().Select(scripted =>
        (scripted["status"].GetValue<int>(), scripted["json"] != null ? scripted["json"].ToJsonString() : scripted["text"]?.GetValue<string>() ?? string.Empty));

    private static void AssertSameJson(string expected, string actual)
        => Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), JsonNode.Parse(actual)), $"expected {expected}, got {actual}");

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task DoesWhatTheSpecSays(string name)
    {
        var scenario = Spec["cases"].AsArray().Single(candidate => candidate["name"].GetValue<string>() == name).AsObject();
        var veloquix = new Veloquix(Script(scenario["upstream"]));
        var relay = RelayFor(veloquix);
        var user = JsonSerializer.Deserialize<ChatUser>(scenario["user"].ToJsonString(), new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        var instanceId = scenario["instanceId"]?.GetValue<string>();

        if (scenario["error"] != null)
        {
            var failure = await Assert.ThrowsAsync<ChatRelayException>(() => relay.OpenSessionAsync(instanceId, user));
            Assert.Contains(scenario["error"]["says"].GetValue<string>(), failure.Message);
            Assert.Equal(scenario["error"]["status"]?.GetValue<int>(), failure.Status);
        }
        else
        {
            var answer = await relay.OpenSessionAsync(instanceId, user);
            Assert.Equal(scenario["answer"]["status"].GetValue<int>(), answer.Status);
            Assert.Equal("application/json", answer.ContentType);
            AssertSameJson(scenario["answer"]["json"].ToJsonString().Replace("{endpoint}", Endpoint), answer.Body);
        }

        var upstream = scenario["upstream"].AsArray().Count;
        Assert.Equal(upstream, veloquix.Sessions.Count);
        Assert.Equal(scenario["tokens"]?.GetValue<int>() ?? (upstream > 0 ? 1 : 0), veloquix.Tokens.Count);
        foreach (var token in veloquix.Tokens)
        {
            var form = Spec["token"]["form"].AsObject().ToDictionary(pair => pair.Key, pair => pair.Value.GetValue<string>());
            Assert.Equal(form, token);
        }
        if (veloquix.Sessions.Count == 0) return;
        var last = veloquix.Sessions.Last();
        Assert.Equal(Endpoint + Spec["path"].GetValue<string>().Replace("{channelId}", Spec["options"]["channelId"].GetValue<string>()), last.Url);
        Assert.Equal("Bearer " + (scenario["bearer"]?.GetValue<string>() ?? "token-1"), last.Authorization);
        Assert.Equal("application/json", last.ContentType);
        if (scenario["request"] != null) AssertSameJson(scenario["request"].ToJsonString(), last.Body);
    }

    [Theory]
    [MemberData(nameof(RelayKeyCases))]
    public async Task DoesWhatTheSpecSaysWithARelayKey(string name)
    {
        var keyed = Spec["relayKey"];
        var scenario = keyed["cases"].AsArray().Single(candidate => candidate["name"].GetValue<string>() == name).AsObject();
        var veloquix = new Veloquix(Script(scenario["upstream"]));
        var relay = new ChatRelay(
            new ChatRelayOptions
            {
                Endpoint = Endpoint + "/",
                ChannelId = keyed["options"]["channelId"].GetValue<string>(),
                RelayKey = keyed["options"]["relayKey"].GetValue<string>(),
                Authority = Authority,
            },
            new HttpClient(veloquix));
        var user = JsonSerializer.Deserialize<ChatUser>(scenario["user"].ToJsonString(), new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        var instanceId = scenario["instanceId"]?.GetValue<string>();

        if (scenario["error"] != null)
        {
            var failure = await Assert.ThrowsAsync<ChatRelayException>(() => relay.OpenSessionAsync(instanceId, user));
            Assert.Contains(scenario["error"]["says"].GetValue<string>(), failure.Message);
            Assert.Equal(scenario["error"]["status"]?.GetValue<int>(), failure.Status);
        }
        else
        {
            var answer = await relay.OpenSessionAsync(instanceId, user);
            Assert.Equal(scenario["answer"]["status"].GetValue<int>(), answer.Status);
            AssertSameJson(scenario["answer"]["json"].ToJsonString().Replace("{endpoint}", Endpoint), answer.Body);
        }

        Assert.Empty(veloquix.Tokens);
        Assert.Equal(scenario["upstream"].AsArray().Count, veloquix.Sessions.Count);
        var last = veloquix.Sessions.Last();
        Assert.Equal(Endpoint + Spec["path"].GetValue<string>().Replace("{channelId}", keyed["options"]["channelId"].GetValue<string>()), last.Url);
        Assert.Equal(keyed["options"]["relayKey"].GetValue<string>(), veloquix.Headers.Last()[keyed["header"].GetValue<string>()]);
        Assert.Null(last.Authorization);
        if (scenario["request"] != null) AssertSameJson(scenario["request"].ToJsonString(), last.Body);
    }

    [Fact]
    public async Task UsesTheRelayKeyRatherThanTheApplicationWhenGivenBoth()
    {
        var key = Spec["relayKey"]["options"]["relayKey"].GetValue<string>();
        var veloquix = new Veloquix(new[] { (200, Ticket) });
        var relay = new ChatRelay(
            new ChatRelayOptions
            {
                Endpoint = Endpoint,
                ChannelId = Spec["options"]["channelId"].GetValue<string>(),
                RelayKey = key,
                ClientId = Spec["options"]["clientId"].GetValue<string>(),
                ClientSecret = Spec["options"]["clientSecret"].GetValue<string>(),
                Authority = Authority,
            },
            new HttpClient(veloquix));
        await relay.OpenSessionAsync(null, new ChatUser { Id = "u-1" });
        Assert.Empty(veloquix.Tokens);
        Assert.Equal(key, veloquix.Headers[0][Spec["relayKey"]["header"].GetValue<string>()]);
        Assert.Null(veloquix.Sessions[0].Authorization);
    }

    [Fact]
    public async Task AsksForATokenOnceAndKeepsIt()
    {
        var veloquix = new Veloquix(new[] { (200, Ticket), (200, Ticket), (200, Ticket) });
        var relay = RelayFor(veloquix);
        foreach (var id in new[] { "u-1", "u-2", "u-3" }) await relay.OpenSessionAsync(null, new ChatUser { Id = id });
        Assert.Single(veloquix.Tokens);
        Assert.Equal(3, veloquix.Sessions.Count);
    }

    [Fact]
    public async Task UsesYourOwnTokenWhenYouBringOne()
    {
        var veloquix = new Veloquix(new[] { (200, Ticket) });
        var relay = new ChatRelay(
            new ChatRelayOptions { Endpoint = Endpoint, ChannelId = Spec["options"]["channelId"].GetValue<string>(), TokenProvider = _ => Task.FromResult("my-own-token") },
            new HttpClient(veloquix));
        await relay.OpenSessionAsync(null, new ChatUser { Id = "u-1" });
        Assert.Empty(veloquix.Tokens);
        Assert.Equal("Bearer my-own-token", veloquix.Sessions[0].Authorization);
    }

    private class Answering : HttpMessageHandler
    {
        private readonly Func<HttpResponseMessage> _answer;

        public Answering(Func<HttpResponseMessage> answer) => _answer = answer;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) => Task.FromResult(_answer());
    }

    [Fact]
    public async Task SaysSoWhenNoTokenIsIssued()
    {
        var relay = RelayFor(new Answering(() => new HttpResponseMessage(HttpStatusCode.Unauthorized)
        {
            Content = new StringContent("{\"error\":\"invalid_client\",\"error_description\":\"The client credentials are invalid.\"}"),
        }));
        var failure = await Assert.ThrowsAsync<ChatRelayException>(() => relay.OpenSessionAsync(null, new ChatUser { Id = "u-1" }));
        Assert.Contains("would not issue a token", failure.Message);
        Assert.Contains("The client credentials are invalid.", failure.Message);
        Assert.Equal(401, failure.Status);
    }

    [Fact]
    public async Task SaysSoWhenVeloquixCannotBeReached()
    {
        var relay = RelayFor(new Answering(() => throw new HttpRequestException("connection refused")));
        var failure = await Assert.ThrowsAsync<ChatRelayException>(() => relay.OpenSessionAsync(null, new ChatUser { Id = "u-1" }));
        Assert.Contains("could not be reached at https://auth.example", failure.Message);
        Assert.Null(failure.Status);
        Assert.IsType<HttpRequestException>(failure.InnerException);
    }

    [Fact]
    public void WillNotBeBuiltWithoutWhatItNeeds()
    {
        var channel = Spec["options"]["channelId"].GetValue<string>();
        Assert.Contains("Endpoint is required", Assert.Throws<ChatRelayException>(() => new ChatRelay(new ChatRelayOptions { ChannelId = channel, ClientId = "a", ClientSecret = "b" })).Message);
        Assert.Contains("is not a channel id", Assert.Throws<ChatRelayException>(() => new ChatRelay(new ChatRelayOptions { Endpoint = Endpoint, ChannelId = "support", ClientId = "a", ClientSecret = "b" })).Message);
        var bare = Assert.Throws<ChatRelayException>(() => new ChatRelay(new ChatRelayOptions { Endpoint = Endpoint, ChannelId = channel })).Message;
        Assert.StartsWith("RelayKey is required", bare);
        Assert.Contains("ClientId and ClientSecret", bare);
        Assert.Contains("RelayKey is required", Assert.Throws<ChatRelayException>(() => new ChatRelay(new ChatRelayOptions { Endpoint = Endpoint, ChannelId = channel, ClientId = "only-half" })).Message);
    }
}
