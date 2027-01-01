# flowtree-plugin-code

Entry plugin for FlowTree: `Code` runs JavaScript on the params. The plugin asks to be isolated by default
(`"flowtree-node": {"isolated": true}` in `package.json`).

```js
params.total = params.items.reduce((sum, i) => sum + i.price * i.count, 0);
console.log('items', params.items.length);
```

- The code is the body of `async (params, console) => { ... }`: change `params`, or `return {...}` new params; with
  `resultParam` any returned value (also a list) goes there. `await` works.
- `console.log / info / debug / warn / error` lines (at most 200 lines, 20 000 characters) go into the run trace
  of the step (shown in the run data).
- Syntax errors are reported when the workflow is saved (the code is only compiled there, never run in the node).

## Sandbox

Every run gets its own Node.js process (about 50 ms, at most 4 at the same time per node process / worker):

- Node permission model (`--permission`): no file system, no child processes, no worker threads, no addons;
- `--disallow-code-generation-from-strings`: no `eval` / `Function(...)` (also not the function constructor of
  another realm, the usual way out of a vm context);
- an empty environment (no secrets of the node), heap limit `memoryMb` (default 64, 16–512), killed after
  `timeoutMs` (default 5000, at most 60000);
- the code runs in a vm context that holds no object of the host: the params come in as JSON text, `console` is
  defined inside the context, the result leaves as JSON text. So there is no `require` / `import`, no `process`, no
  timers and no network API.

Node.js 24 does not restrict the network in the permission model yet; the code has no network API, but the process
could open sockets if the vm context were broken out of. Only users who may edit workflows write code.
