// New: entry SendEmail of the plugin flowtree-plugin-email (E3 of flowtree docs/entries-roadmap.md)
import {
    type ConfigFieldHint,
    ConfigWidget,
    type EntryHandler,
    ParamPath,
    type Params,
    type ParamSpec,
    ParamSpecs,
    ParamType,
    type PortDefinition,
    Ports,
    type RunContext,
    Step,
    type StepResult,
    type TemplateScope,
    TextTemplate
} from '@stefanwerfling/flowtree';
import {type ExtractSchemaResultType, Vts} from 'vts';
import {type Address, MailAddress} from './MailAddress.js';
import {MailMessage} from './MailMessage.js';
import {SmtpClient, type SmtpOptions, SmtpSecurity} from './SmtpClient.js';

export const SchemaSendEmailConfig = Vts.object({
    to: Vts.string({description: 'Recipients, comma separated, placeholders like {{params.customer.email}}'}),
    cc: Vts.optional(Vts.string({description: 'Copy to, comma separated'})),
    bcc: Vts.optional(Vts.string({description: 'Blind copy to, comma separated (not in the message)'})),
    from: Vts.optional(Vts.string({description: 'Sender, e.g. Shop <shop@example.com> (default: "from" of the credential)'})),
    replyTo: Vts.optional(Vts.string({description: 'Answers go to'})),
    subject: Vts.string({description: 'Subject, placeholders'}),
    text: Vts.optional(Vts.string({description: 'Text, placeholders'})),
    html: Vts.optional(Vts.string({description: 'HTML, placeholders (values are HTML escaped)'})),
    resultParam: Vts.optional(Vts.string({description: 'Param path for {messageId, accepted, rejected}, default email'})),
    timeoutMs: Vts.optional(Vts.number({description: 'Timeout, default 30000'}))
}, {description: 'SendEmail config'});

export type SendEmailConfig = ExtractSchemaResultType<typeof SchemaSendEmailConfig>;

/**
 * Value of the credential slot "smtp" (type smtp).
 */
type SmtpCredential = SmtpOptions & {from?: string;};

/**
 * SendEmail - sends an e-mail over the SMTP server of the credential "smtp" (host, port, security, user, password,
 * from): recipients, subject, text and HTML are text templates. The result {messageId, accepted, rejected} goes into
 * the params. A refused connection or a 4xx answer is an error (Retry applies), like a message nobody accepted.
 */
export class SendEmailHandler implements EntryHandler<SendEmailConfig> {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'SendEmail';

    /**
     * Max. size of a message (bytes).
     */
    public static readonly MAX_SIZE = 10_485_760;

    public readonly type = SendEmailHandler.TYPE;
    public readonly version = 1;
    public readonly category = 'integration';
    public readonly description = 'Send an e-mail over SMTP';
    public readonly configSchema = SchemaSendEmailConfig;
    public readonly configHints: readonly ConfigFieldHint[] = [
        {path: 'to', label: 'To', widget: ConfigWidget.template},
        {path: 'cc', label: 'Cc', widget: ConfigWidget.template},
        {path: 'bcc', label: 'Bcc', widget: ConfigWidget.template},
        {path: 'from', label: 'Sender', widget: ConfigWidget.template},
        {path: 'replyTo', label: 'Reply to', widget: ConfigWidget.template},
        {path: 'subject', label: 'Subject', widget: ConfigWidget.template},
        {path: 'text', label: 'Text', widget: ConfigWidget.templateText},
        {path: 'html', label: 'HTML', widget: ConfigWidget.templateText},
        {path: 'resultParam', label: 'Result to', widget: ConfigWidget.path},
        {path: 'timeoutMs', label: 'Timeout', widget: ConfigWidget.milliseconds}
    ];
    public readonly docs = [
        'Sends an e-mail over SMTP. The server comes from the credential *smtp* (type `smtp`), e.g.',
        '`{"host": "mail.example.com", "port": 587, "security": "starttls", "user": "shop", "password": "...", "from": "Shop <shop@example.com>"}`',
        '(*security*: `tls` port 465, `starttls` port 587 (default), `none` port 25).',
        '',
        'Recipients, subject, text and HTML may contain placeholders; in the HTML the values are escaped.',
        'The result (*Result to*, default `email`) holds `messageId`, `accepted` and `rejected`.',
        '',
        '**Ports:** `action`; a failed send is an error (*On error* and *Retry* apply).'
    ].join('\n');
    public readonly credentials = [{name: 'smtp', type: 'smtp', required: true}];

    public outputs(): readonly PortDefinition[] {
        return [{name: Ports.ACTION}];
    }

    public params(config: SendEmailConfig, input: readonly ParamSpec[], port: string): ParamSpec[] {
        if (port !== Ports.ACTION) {
            return [...input];
        }

        const key = config.resultParam ?? 'email';

        return ParamSpecs.set(input,
            {path: key, type: ParamType.object, description: 'Sent e-mail'},
            {path: `${key}.messageId`, type: ParamType.string, description: 'Message-ID'},
            {path: `${key}.accepted`, type: ParamType.array, description: 'Recipients the server accepted'},
            {path: `${key}.rejected`, type: ParamType.array, description: 'Recipients the server refused'});
    }

    public compile(config: SendEmailConfig): SendEmailConfig {
        const issues: string[] = [];

        if (config.to.trim() === '') {
            issues.push('to: enter a recipient');
        }

        if (config.subject.trim() === '') {
            issues.push('subject: enter a subject');
        }

        if ((config.text ?? '').trim() === '' && (config.html ?? '').trim() === '') {
            issues.push('enter a text or HTML');
        }

        // fixed addresses are checked now, those with placeholders at run time
        for (const [key, value] of [['to', config.to], ['cc', config.cc], ['bcc', config.bcc], ['from', config.from], ['replyTo', config.replyTo]] as const) {
            if (value !== undefined && !TextTemplate.has(value)) {
                try {
                    MailAddress.list(value);
                } catch (e) {
                    issues.push(`${key}: ${e instanceof Error ? e.message : String(e)}`);
                }
            }
        }

        try {
            ParamPath.parse(config.resultParam ?? 'email');
        } catch (e) {
            issues.push(`resultParam: ${e instanceof Error ? e.message : String(e)}`);
        }

        if (issues.length > 0) {
            throw new Error(issues.join('; '));
        }

        return config;
    }

    public async run(ctx: RunContext, params: Params, config: SendEmailConfig): Promise<StepResult> {
        const scope: TemplateScope = {
            params: params,
            meta: ctx.process.meta,
            process: {id: ctx.process.id, workflow: ctx.process.workflow, version: ctx.process.version, tenant: ctx.process.tenant}
        };
        const render = (value: string | undefined): string | undefined => value === undefined ? undefined : TextTemplate.render(value, scope);
        const smtp = (await ctx.credentials.get('smtp')).reveal<SmtpCredential>();

        if (typeof smtp.host !== 'string' || smtp.host === '') {
            throw new Error('SendEmail: the credential smtp has no host');
        }

        if (smtp.security !== undefined && !Object.values(SmtpSecurity).includes(smtp.security)) {
            throw new Error(`SendEmail: security of the credential smtp is tls, starttls or none, not "${String(smtp.security)}"`);
        }

        const fromList = MailAddress.list(render(config.from) ?? smtp.from ?? smtp.user);
        const to = MailAddress.list(render(config.to));
        const cc = MailAddress.list(render(config.cc));
        const bcc = MailAddress.list(render(config.bcc));

        if (fromList.length !== 1) {
            throw new Error('SendEmail: one sender needed (Sender or "from" of the credential)');
        }

        if (to.length === 0) {
            throw new Error('SendEmail: no recipient (To is empty)');
        }

        const message = MailMessage.build({
            from: fromList[0],
            to: to,
            cc: cc,
            replyTo: MailAddress.list(render(config.replyTo)),
            subject: (render(config.subject) ?? '').replace(/[\r\n]+/gu, ' ').trim(),
            text: render(config.text),
            html: config.html === undefined ? undefined : SendEmailHandler.renderHtml(config.html, scope),
            date: new Date(ctx.now())
        });

        if (Buffer.byteLength(message.data, 'utf8') > SendEmailHandler.MAX_SIZE) {
            throw new Error(`SendEmail: the message is larger than ${SendEmailHandler.MAX_SIZE} bytes`);
        }

        const recipients = [...new Set([...to, ...cc, ...bcc].map((a: Address): string => a.email))];
        const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(config.timeoutMs ?? 30_000)]);
        const result = await SmtpClient.send(smtp, fromList[0].email, recipients, message.data, signal);

        return Step.next(Ports.ACTION, ParamPath.set(params, config.resultParam ?? 'email', {
            messageId: message.id,
            accepted: result.accepted,
            rejected: result.rejected
        }));
    }

    /**
     * Render an HTML template: the values are escaped, the template itself is not.
     * @param {string} template
     * @param {TemplateScope} scope
     * @returns {string}
     */
    public static renderHtml(template: string, scope: TemplateScope): string {
        return template.replace(new RegExp(TextTemplate.PATTERN.source, 'gu'), (_match: string, path: string): string => SendEmailHandler.escape(TextTemplate.text(TextTemplate.lookup(path, scope))));
    }

    /**
     * Escape text for HTML.
     * @param {string} text
     * @returns {string}
     */
    public static escape(text: string): string {
        return text.replace(/[&<>"']/gu, (ch: string): string => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;'})[ch] ?? ch);
    }

}