# flowtree-plugin-email

Entry plugin for FlowTree: `SendEmail` sends an e-mail over SMTP. Recipients (`to`, `cc`, `bcc`), sender, reply
address, subject, text and HTML are text templates (`{{params.customer.email}}`); in the HTML the values are escaped.
The result `{messageId, accepted, rejected}` goes to `email` (or `resultParam`). A failed send is an error: *On
error* and *Retry* of the entry apply (SMTP 4xx answers are temporary).

Credential slot `smtp` (type `smtp`, required), the value:

```json
{"host": "mail.example.com", "port": 587, "security": "starttls", "user": "shop", "password": "...", "from": "Shop <shop@example.com>"}
```

- `security`: `tls` (implicit TLS, default port 465), `starttls` (default, port 587; refused when the server offers
  no STARTTLS, no silent downgrade), `none` (plain, port 25)
- `user` / `password`: login with AUTH PLAIN or LOGIN (optional)
- `from`: default sender (else the entry's *Sender*, else `user`)
- `rejectUnauthorized: false` accepts self-signed certificates (test servers only)

The SMTP client is part of the plugin (Node built-ins only, no dependency).
