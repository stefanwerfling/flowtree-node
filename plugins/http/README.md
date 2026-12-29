# flowtree-plugin-http

Entry plugin for FlowTree: `HttpRequest` calls an HTTP API and stores `{status, headers, body}` in the params
(`response`, or `responseParam`). JSON answers are parsed. Status >= 400 is an error (retry / error port) unless
`failOnStatus: false`. Loopback and private networks are refused unless `allowPrivateNetwork: true`.

Credential slot `auth` (type `http-header`): a vault value `{"name": "Authorization", "value": "Bearer ..."}` adds the
header on the node that runs the step.

## As a template for own plugins

- `package.json`: a `"flowtree"` manifest (`name`, `description`, `version`, `author`, `url`, `main`), FlowTree as
  peer dependency.
- `main` exports a default class extending `EntryPluginBase` and registers its handlers in `registerEntries()`.
- Use unique type names; a type + version that already exists on the node fails the plugin.
- Install the package next to the flowtree-node backend, restart, enable it on the "Plugins" page, restart again.
