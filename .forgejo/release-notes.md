The Veloquix chatbot widget, build {version}: the widget, its React and Vue plugins, and the script-tag files. The relay for Node, .NET, Python, Go and Java is released apart, as the `relay-v…` releases.

Most people install from this site's npm registry, and the [README](https://code.veloquix.com/Veloquix/chatbot#releases) shows how. npm writes the version as `{npm}`.

The files attached here are the same packages, for downloading by hand:

| Files | What they are |
|---|---|
| `chatbot-cdn-{npm}.tar.gz`, or the same thing as a `.zip` | The script-tag build, to serve from your own site: `chatbot.js`, `simon.js` (for Simon customers), `chatbot.css`, the two `.js.map` files and `integrity.json` |
| `veloquix-chatbot-{npm}.tgz`, and `-react-`, `-vue-` | The npm packages, as `npm install ./file.tgz` takes them: the widget and its React and Vue plugins |

Each file has a detached GPG signature beside it (`.asc`), and `SHA256SUMS` lists them all. To check what you downloaded, import the [Veloquix release key](https://code.veloquix.com/Veloquix/keys), then run these in the folder with the files:

```sh
gpg --verify SHA256SUMS.asc SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```
