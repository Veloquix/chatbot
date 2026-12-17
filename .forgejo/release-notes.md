The Veloquix chatbot, build {version}: the widget, its React and Vue plugins, the script-tag files, and the relay for Node, .NET, Python, Go and Java.

Most people install from this site's registries, and the [README](https://code.veloquix.com/Veloquix/chatbot#releases) shows how. Each ecosystem writes the version in its own form: `{npm}` on npm, `{go}` for Go, `{version}` everywhere else.

The files attached here are the same packages, for downloading by hand:

| Files | What they are |
|---|---|
| `chatbot-cdn-{npm}.tar.gz`, or the same thing as a `.zip` | The script-tag build, to serve from your own site: `chatbot.js`, `simon.js` (for Simon customers), `chatbot.css`, the two `.js.map` files and `integrity.json` |
| `veloquix-chatbot-{npm}.tgz`, and `-react-`, `-vue-`, `-relay-` | The npm packages, as `npm install ./file.tgz` takes them: the widget, its React and Vue plugins, and the relay for Node |
| `Veloquix.Chatbot.Relay.{version}.nupkg` | The relay for .NET |
| `veloquix_chatbot_relay-{version}`, as `.whl` and `.tar.gz` | The relay for Python |
| `chatbot-relay-go-{go}.zip` | The relay for Go, as a module zip |
| `chatbot-relay-{version}.jar`, with `-sources.jar`, `-javadoc.jar` and `.pom` | The relay for Java |

Each file has a detached GPG signature beside it (`.asc`), and `SHA256SUMS` lists them all. To check what you downloaded, import the [Veloquix release key](https://code.veloquix.com/Veloquix/keys), then run these in the folder with the files:

```sh
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```
