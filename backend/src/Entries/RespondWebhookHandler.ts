// New: built-in node entry RespondWebhook (answers the webhook call that started the process)
import {
    type ConfigFieldHint,
    ConfigWidget,
    type EntryHandler,
    ParamPath,
    type Params,
    type PortDefinition,
    Ports,
    type RunContext,
    Step,
    type StepResult,
    type TemplateScope,
    TextTemplate
} from '@stefanwerfling/flowtree';
import {type RespondWebhookConfig, SchemaRespondWebhookConfig, type WebhookResponseData} from 'flowtree-node-schemas';

/**
 * RespondWebhook - sets the answer of the webhook call that started the process (Webhook with response "respond",
 * like Respond to Webhook of n8n) and goes on: status, headers (placeholders), body = a text with placeholders, the
 * value of a param, or all params. The answer is kept in the process globals (`RespondWebhookHandler.GLOBAL`), the
 * node sends it; the first answer counts.
 */
export class RespondWebhookHandler implements EntryHandler<RespondWebhookConfig> {

    /**
     * Global key of the answer.
     */
    public static readonly GLOBAL = 'webhook.response';

    /**
     * Entry type.
     */
    public static readonly TYPE = 'RespondWebhook';

    public readonly type = RespondWebhookHandler.TYPE;
    public readonly version = 1;
    public readonly category = 'integration';
    public readonly configSchema = SchemaRespondWebhookConfig;
    public readonly configHints: readonly ConfigFieldHint[] = [
        {path: 'status', label: 'HTTP status'},
        {path: 'headers', label: 'Headers', widget: ConfigWidget.textMap},
        {path: 'bodyFrom', label: 'Body from', widget: ConfigWidget.path},
        {path: 'text', label: 'Text body', widget: ConfigWidget.templateText}
    ];
    public readonly docs = [
        'Answers the call of the Webhook that started the process (Webhook answer "by RespondWebhook") and goes on.',
        '',
        'The body is a text with placeholders, the value of *Body from*, or all values of the process as JSON.',
        'Only the first answer is sent.',
        '',
        '**Ports:** `action`.'
    ].join('\n');

    public outputs(): readonly PortDefinition[] {
        return [{name: Ports.ACTION}];
    }

    /**
     * Check status and body source.
     * @param {RespondWebhookConfig} config
     * @returns {RespondWebhookConfig}
     */
    public compile(config: RespondWebhookConfig): RespondWebhookConfig {
        const issues: string[] = [];

        if (config.status !== undefined && (!Number.isInteger(config.status) || config.status < 100 || config.status > 599)) {
            issues.push('status: 100-599');
        }

        if (config.bodyFrom !== undefined && config.text !== undefined) {
            issues.push('text: either a text body or "Body from"');
        }

        if (config.bodyFrom !== undefined) {
            try {
                ParamPath.parse(config.bodyFrom);
            } catch (e) {
                issues.push(`bodyFrom: ${e instanceof Error ? e.message : String(e)}`);
            }
        }

        if (issues.length > 0) {
            throw new Error(issues.join('; '));
        }

        return config;
    }

    /**
     * Answer of a config.
     * @param {RespondWebhookConfig} config
     * @param {TemplateScope} scope
     * @returns {WebhookResponseData}
     */
    public static response(config: RespondWebhookConfig, scope: TemplateScope): WebhookResponseData {
        const headers: Record<string, string> = {};

        for (const [name, value] of Object.entries(config.headers ?? {})) {
            headers[name] = TextTemplate.render(value, scope);
        }

        let body: unknown;

        if (config.text !== undefined) {
            body = TextTemplate.render(config.text, scope);
        } else if (config.bodyFrom === undefined) {
            body = scope.params;
        } else {
            body = ParamPath.get(scope.params, config.bodyFrom) ?? null;
        }

        return {status: config.status ?? 200, headers: headers, body: body};
    }

    public run(ctx: RunContext, params: Params, config: RespondWebhookConfig): StepResult {
        if (!ctx.global.has(RespondWebhookHandler.GLOBAL)) {
            ctx.global.set(RespondWebhookHandler.GLOBAL, RespondWebhookHandler.response(config, {
                params: params,
                meta: ctx.process.meta,
                process: {id: ctx.process.id, workflow: ctx.process.workflow, version: ctx.process.version, tenant: ctx.process.tenant}
            }));
        }

        return Step.next(Ports.ACTION, params);
    }

}