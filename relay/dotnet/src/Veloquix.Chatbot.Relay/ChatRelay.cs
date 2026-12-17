using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace Veloquix.Chatbot.Relay;

/// <summary>How a <see cref="ChatRelay"/> reaches Veloquix.</summary>
public class ChatRelayOptions
{
    /// <summary>Where application tokens come from unless <see cref="Authority"/> says otherwise.</summary>
    public const string DefaultAuthority = "https://auth.veloquix.com";

    /// <summary>The Veloquix chat endpoint for your deployment.</summary>
    public string Endpoint { get; set; }

    /// <summary>The chat channel's id.</summary>
    public string ChannelId { get; set; }

    /// <summary>
    /// The channel's relay key (<c>wcb_…</c>). The portal shows it once, when the channel is created, and can
    /// rotate it. Keep it in your server's secret store.
    /// </summary>
    public string RelayKey { get; set; }

    /// <summary>Instead of <see cref="RelayKey"/>: your application's client id, from the portal.</summary>
    public string ClientId { get; set; }

    /// <summary>
    /// Instead of <see cref="RelayKey"/>: your application's client secret. Keep it in your server's secret store.
    /// </summary>
    public string ClientSecret { get; set; }

    /// <summary>Where application tokens come from. Not used with <see cref="RelayKey"/>.</summary>
    public string Authority { get; set; } = DefaultAuthority;

    /// <summary>Instead of <see cref="RelayKey"/>: your own way of getting an application token.</summary>
    public Func<CancellationToken, Task<string>> TokenProvider { get; set; }
}

/// <summary>Who the chat is for, as your server knows them. The bot and your agents see this as verified.</summary>
public class ChatUser
{
    /// <summary>A stable id for the person in your own system. Required; up to 200 characters.</summary>
    public string Id { get; set; }

    public string Name { get; set; }

    public string Email { get; set; }

    public string Phone { get; set; }

    /// <summary>BCP-47, for example <c>en-US</c>.</summary>
    public string Locale { get; set; }

    /// <summary>Anything else the bot or an agent should know. Up to 32 entries.</summary>
    public Dictionary<string, string> Attributes { get; set; }
}

/// <summary>What to send back to the widget: write all three to your response as they are.</summary>
public class RelayAnswer
{
    public RelayAnswer(int status, string body)
    {
        Status = status;
        Body = body;
    }

    public int Status { get; }

    /// <summary>JSON, already serialized.</summary>
    public string Body { get; }

    public string ContentType => "application/json";
}

/// <summary>
/// Something is wrong on your side of the relay (the configuration, the relay key, the channel) or Veloquix
/// could not be reached. Not for the visitor: let it become a 500, and read it in your logs.
/// </summary>
public class ChatRelayException : Exception
{
    public ChatRelayException(string message, int? status = null, Exception innerException = null)
        : base(message, innerException)
    {
        Status = status;
    }

    /// <summary>The HTTP status Veloquix answered with, when it answered.</summary>
    public int? Status { get; }
}

/// <summary>
/// The server side of a relayed Veloquix chat. The chat widget, given a <c>sessionUrl</c>, asks your server for a
/// session instead of asking Veloquix; your route works out who is signed in and hands that to
/// <see cref="OpenSessionAsync"/>, which opens the session with Veloquix in that person's name and gives you the
/// answer to send back. Make one and keep it: it is safe to share between requests, and holds the application's
/// token between calls when you use one.
/// </summary>
/// <example>
/// <code>
/// app.MapPost("/chat/sessions", async (SessionRequest asked, ClaimsPrincipal user, ChatRelay relay, CancellationToken stop) =>
/// {
///     var answer = await relay.OpenSessionAsync(asked.InstanceId, new ChatUser { Id = user.FindFirstValue("sub") }, stop);
///     return Results.Content(answer.Body, answer.ContentType, statusCode: answer.Status);
/// }).RequireAuthorization();
/// </code>
/// </example>
public class ChatRelay
{
    private const string DefaultHubPath = "/v1/webchat/hub";

    private static readonly Regex Guid = new Regex(
        "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    private readonly ChatRelayOptions _options;
    private readonly HttpClient _http;
    private readonly string _endpoint;
    private readonly string _authority;
    private readonly SemaphoreSlim _tokenLock = new SemaphoreSlim(1, 1);
    private string _token;
    private DateTimeOffset _tokenExpires;

    /// <param name="options">The endpoint, the channel and its relay key.</param>
    /// <param name="httpClient">Sends the requests. Default: a client that gives up after ten seconds.</param>
    public ChatRelay(ChatRelayOptions options, HttpClient httpClient = null)
    {
        if (options == null) throw new ArgumentNullException(nameof(options));
        if (string.IsNullOrEmpty(options.Endpoint))
            throw new ChatRelayException("Endpoint is required: the Veloquix chat endpoint for your deployment.");
        if (!Guid.IsMatch(options.ChannelId ?? string.Empty))
            throw new ChatRelayException($"ChannelId \"{options.ChannelId}\" is not a channel id.");
        if (string.IsNullOrEmpty(options.RelayKey) && options.TokenProvider == null && (string.IsNullOrEmpty(options.ClientId) || string.IsNullOrEmpty(options.ClientSecret)))
            throw new ChatRelayException("RelayKey is required: the channel's relay key, from the portal. (Or ClientId and ClientSecret, or TokenProvider, to use an application.)");

        _options = options;
        _http = httpClient ?? new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        _endpoint = options.Endpoint.TrimEnd('/');
        _authority = (string.IsNullOrEmpty(options.Authority) ? ChatRelayOptions.DefaultAuthority : options.Authority).TrimEnd('/');
    }

    /// <summary>
    /// Opens a chat for <paramref name="user"/>, or picks <paramref name="instanceId"/> back up (null or empty
    /// starts one), and returns the answer for the widget: 200 with the session, 400 when the chat has ended
    /// (with the reason), 404 when it is gone or was never this person's.
    /// </summary>
    /// <exception cref="ChatRelayException">The fault is on your side, or Veloquix is unreachable.</exception>
    public async Task<RelayAnswer> OpenSessionAsync(string instanceId, ChatUser user, CancellationToken cancellationToken = default)
    {
        if (user == null || string.IsNullOrWhiteSpace(user.Id))
            throw new ChatRelayException("user.id is required: who is this chat for?");
        var picksUp = !string.IsNullOrEmpty(instanceId);
        if (picksUp && !Guid.IsMatch(instanceId))
        {
            // Not something Veloquix ever issued: as good as gone, and not worth asking about.
            return new RelayAnswer(404, "{}");
        }

        var body = new JsonObject { ["instanceId"] = picksUp ? instanceId : null, ["user"] = Wire(user) }.ToJsonString();
        var url = $"{_endpoint}/v1/webchat/{_options.ChannelId}/vouched-sessions";
        var keyed = !string.IsNullOrEmpty(_options.RelayKey);
        var (status, text) = await Post(url, body, fresh: false, cancellationToken).ConfigureAwait(false);
        // A relay key is the whole credential: there is no token to renew when it is refused.
        if (status == 401 && !keyed)
        {
            // The token may have been revoked or outlived its welcome: once more with a new one.
            (status, text) = await Post(url, body, fresh: true, cancellationToken).ConfigureAwait(false);
        }

        switch (status)
        {
            case 200:
                var ticket = Parse(text);
                if (ticket == null || ticket["instanceId"]?.GetValueKind() != JsonValueKind.String)
                    throw new ChatRelayException("Veloquix answered without a session.", 200);
                if (ticket["hubUrl"]?.GetValueKind() != JsonValueKind.String)
                {
                    // So the widget needs nothing but your route to find its way.
                    var hubPath = ticket["hubPath"]?.GetValueKind() == JsonValueKind.String ? ticket["hubPath"].GetValue<string>() : DefaultHubPath;
                    ticket["hubUrl"] = _endpoint + "/" + hubPath.TrimStart('/');
                }
                return new RelayAnswer(200, ticket.ToJsonString());
            case 400:
                var reason = Parse(text)?["reason"];
                if (reason?.GetValueKind() == JsonValueKind.String)
                    return new RelayAnswer(400, new JsonObject { ["reason"] = reason.GetValue<string>() }.ToJsonString());
                throw new ChatRelayException($"Veloquix would not take the request (400): {Clip(text)}", 400);
            case 403:
            case 404:
                // Gone, or someone else's: either way this person has no such chat, and the widget starts another.
                if (picksUp) return new RelayAnswer(404, "{}");
                throw status == 404
                    ? new ChatRelayException("No Relay channel with this ID was found (404). Check ChannelId and Endpoint and confirm the channel uses Relay.", 404)
                    : new ChatRelayException($"Veloquix refused to open a chat on this channel (403): {Clip(text)}", 403);
            case 401:
                if (keyed)
                    throw new ChatRelayException("Veloquix refused the relay key (401). Check RelayKey, or rotate the key on the channel in the portal.", 401);
                throw new ChatRelayException("Veloquix refused the application's token (401). Check the client id and secret, and that the application belongs to the channel's account.", 401);
            default:
                throw new ChatRelayException($"The chat service failed ({status}): {Clip(text)}", status);
        }
    }

    private async Task<(int Status, string Text)> Post(string url, string body, bool fresh, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, url);
        if (!string.IsNullOrEmpty(_options.RelayKey))
            request.Headers.TryAddWithoutValidation("X-WebChat-Token", _options.RelayKey);
        else
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await Bearer(fresh, cancellationToken).ConfigureAwait(false));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        // Exactly "application/json", with no charset tacked on.
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        return await Send(request, cancellationToken).ConfigureAwait(false);
    }

    private async Task<string> Bearer(bool fresh, CancellationToken cancellationToken)
    {
        if (_options.TokenProvider != null)
            return await _options.TokenProvider(cancellationToken).ConfigureAwait(false);

        await _tokenLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            if (!fresh && _token != null && _tokenExpires > DateTimeOffset.UtcNow) return _token;
            _token = null;

            using var request = new HttpRequestMessage(HttpMethod.Post, _authority + "/connect/token");
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            request.Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "client_credentials",
                ["client_id"] = _options.ClientId,
                ["client_secret"] = _options.ClientSecret,
            });
            var (status, text) = await Send(request, cancellationToken).ConfigureAwait(false);

            var granted = Parse(text);
            var token = granted?["access_token"]?.GetValueKind() == JsonValueKind.String ? granted["access_token"].GetValue<string>() : null;
            if (status != 200 || string.IsNullOrEmpty(token))
            {
                var why = Words(granted?["error_description"]) ?? Words(granted?["error"]) ?? Clip(text);
                throw new ChatRelayException($"Veloquix would not issue a token for the application ({status}): {why}", status);
            }
            var seconds = granted["expires_in"]?.GetValueKind() == JsonValueKind.Number ? granted["expires_in"].GetValue<double>() : 300;
            // Renewed a minute early, so a token is never used in its last moments.
            _token = token;
            _tokenExpires = DateTimeOffset.UtcNow.AddSeconds(Math.Max(seconds - 60, 0));
            return token;
        }
        finally
        {
            _tokenLock.Release();
        }
    }

    private async Task<(int Status, string Text)> Send(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        try
        {
            using var response = await _http.SendAsync(request, cancellationToken).ConfigureAwait(false);
            var text = await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
            return ((int)response.StatusCode, text);
        }
        catch (Exception failure) when (failure is HttpRequestException || (failure is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            var origin = request.RequestUri.GetLeftPart(UriPartial.Authority);
            throw new ChatRelayException($"Veloquix could not be reached at {origin}: {failure.Message}", null, failure);
        }
    }

    /// <summary>The user as Veloquix takes it: the id, and whatever else was actually given.</summary>
    private static JsonObject Wire(ChatUser user)
    {
        var sent = new JsonObject { ["id"] = user.Id };
        if (!string.IsNullOrEmpty(user.Name)) sent["name"] = user.Name;
        if (!string.IsNullOrEmpty(user.Email)) sent["email"] = user.Email;
        if (!string.IsNullOrEmpty(user.Phone)) sent["phone"] = user.Phone;
        if (!string.IsNullOrEmpty(user.Locale)) sent["locale"] = user.Locale;
        if (user.Attributes != null && user.Attributes.Count > 0)
        {
            var attributes = new JsonObject();
            foreach (var pair in user.Attributes) attributes[pair.Key] = pair.Value;
            sent["attributes"] = attributes;
        }
        return sent;
    }

    private static JsonObject Parse(string text)
    {
        try
        {
            return string.IsNullOrWhiteSpace(text) ? null : JsonNode.Parse(text) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string Words(JsonNode node) => node?.GetValueKind() == JsonValueKind.String ? node.GetValue<string>() : null;

    private static string Clip(string text)
    {
        var trimmed = (text ?? string.Empty).Trim();
        return trimmed.Length > 300 ? trimmed.Substring(0, 300) : trimmed;
    }
}
