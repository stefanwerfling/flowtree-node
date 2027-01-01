// New: built-in node entry Notify (message in the bell of users, E3 of flowtree docs/entries-roadmap.md)
import {
    type ConfigFieldHint,
    ConfigWidget,
    type EntryHandler,
    type Params,
    type PortDefinition,
    Ports,
    type RunContext,
    Step,
    type StepResult,
    type TemplateScope,
    TextTemplate
} from '@stefanwerfling/flowtree';
import {type NotifyConfig, NotifyLevel, SchemaNotifyConfig} from 'flowtree-node-schemas';
import type {Notifier} from '../Services/NotificationService.js';

/**
 * Notify - a message in the bell of users, groups or roles of this node (like the notification entry of format 1),
 * e.g. "Order 4711 is waiting for approval". Title and text are text templates; the message can open the process.
 * The process goes on at once (no waiting, unlike a UserTask). Needs the user store, so it is built into the node.
 */
export class NotifyHandler implements EntryHandler<NotifyConfig> {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Notify';

    public readonly type = NotifyHandler.TYPE;
    public readonly version = 1;
    public readonly category = 'human';
    public readonly configSchema = SchemaNotifyConfig;
    public readonly configHints: readonly ConfigFieldHint[] = [
        {path: 'title', label: 'Title', widget: ConfigWidget.template},
        {path: 'text', label: 'Text', widget: ConfigWidget.templateText},
        {path: 'level', label: 'Look'},
        {path: 'users', label: 'Users'},
        {path: 'groups', label: 'Groups'},
        {path: 'roles', label: 'Roles'},
        {path: 'expression', label: 'Users from params', widget: ConfigWidget.template},
        {path: 'linkProcess', label: 'Link to the process'}
    ];
    public readonly docs = [
        'Puts a message into the bell of users, groups or roles, e.g. *Order {{params.order}} is waiting*.',
        '',
        'The process goes on at once; to wait for an answer use a *UserTask*. Disabled users get nothing.',
        '',
        '**Ports:** `action`.'
    ].join('\n');

    /**
     * Constructor.
     * @param {Notifier} _notifier
     */
    public constructor(protected readonly _notifier: Notifier) {
    }

    public outputs(): readonly PortDefinition[] {
        return [{name: Ports.ACTION}];
    }

    public compile(config: NotifyConfig): NotifyConfig {
        const issues: string[] = [];

        if (config.title.trim() === '') {
            issues.push('title: enter a title');
        }

        if ((config.users ?? []).length === 0 && (config.groups ?? []).length === 0 && (config.roles ?? []).length === 0 && (config.expression ?? '').trim() === '') {
            issues.push('name users, groups, roles or users from params');
        }

        if (issues.length > 0) {
            throw new Error(issues.join('; '));
        }

        return config;
    }

    public async run(ctx: RunContext, params: Params, config: NotifyConfig): Promise<StepResult> {
        const scope: TemplateScope = {
            params: params,
            meta: ctx.process.meta,
            process: {id: ctx.process.id, workflow: ctx.process.workflow, version: ctx.process.version, tenant: ctx.process.tenant}
        };
        const users = new Set<string>(config.users ?? []);

        if (config.expression !== undefined) {
            for (const user of TextTemplate.render(config.expression, scope).split(/[\s,;]+/u)) {
                if (user !== '') {
                    users.add(user);
                }
            }
        }

        const text = config.text === undefined ? '' : TextTemplate.render(config.text, scope).trim();
        const link = config.linkProcess !== false;

        await this._notifier.notify({
            title: TextTemplate.render(config.title, scope).trim() || config.title,
            text: text === '' ? null : text,
            level: config.level ?? NotifyLevel.info,
            process: link ? ctx.process.id : null,
            workflow: link ? ctx.process.workflow : null
        }, {users: [...users], groups: config.groups ?? [], roles: config.roles ?? []});

        return Step.next(Ports.ACTION, params);
    }

}