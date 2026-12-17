The Veloquix chatbot relay, build {version}: the server side of a relayed chat, for Node, .NET, Python, Go and Java. The widget it stands behind is released apart, as the `v…` releases.

Most people install from this site's registries, and the [Relay guide](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md) shows how. Each ecosystem writes the version in its own form: `{npm}` on npm, `{go}` for Go, `{version}` everywhere else.

The files attached here are the same packages, for downloading by hand:

| Files | What they are |
|---|---|
| `veloquix-chatbot-relay-{npm}.tgz` | The relay for Node, as `npm install ./file.tgz` takes it |
| `Veloquix.Chatbot.Relay.{version}.nupkg` | The relay for .NET |
| `veloquix_chatbot_relay-{version}`, as `.whl` and `.tar.gz` | The relay for Python |
| `chatbot-relay-go-{go}.zip` | The relay for Go, as a module zip |
| `chatbot-relay-{version}.jar`, with `-sources.jar`, `-javadoc.jar` and `.pom` | The relay for Java |

Each file has a detached GPG signature beside it (`.asc`), and `SHA256SUMS` lists them all. To check what you downloaded, import the [Veloquix release key](https://code.veloquix.com/Veloquix/keys), then run these in the folder with the files:

```sh
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```
