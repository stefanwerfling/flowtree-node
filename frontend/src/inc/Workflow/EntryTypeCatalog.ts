import type {EntryTypeInfo} from 'flowtree-node-schemas';
import type {WorkflowNodeType, WorkflowPortSpec} from 'jsngraph/workflow';
import {Workflow as WorkflowApi} from '../Api/Workflow';
import type {EntryNodeData, EntryPorts} from './EntryNodeMeta';
import {I18n} from '../I18n/I18n';

/**
 * Entry types of the node (workflow/entrytypes) and the jsNGraph node types built from them. Ports of an
 * entry depend on its config (e.g. Switch cases): portsFor asks workflow/ports and caches the answer.
 */
export class EntryTypeCatalog {

    /**
     * Separator of a per entry node type name (type + SEP + entry id).
     */
    public static readonly SEP = '#';

    /**
     * Entry types by name.
     * @protected
     */
    protected _types: Map<string, EntryTypeInfo> = new Map<string, EntryTypeInfo>();

    /**
     * Ports cache (type|version|config).
     * @protected
     */
    protected _portsCache: Map<string, EntryPorts> = new Map<string, EntryPorts>();

    /**
     * Group keys in display order.
     * @protected
     */
    protected _categories: string[] = [];

    /**
     * Load the entry types.
     * @returns {Promise<EntryTypeCatalog>}
     */
    public static async load(): Promise<EntryTypeCatalog> {
        const catalog = new EntryTypeCatalog();
        const response = await WorkflowApi.entryTypeList();

        for (const info of response.list) {
            catalog._types.set(info.type, info);
        }

        catalog._categories = (response.categories ?? []).map((c): string => c.key);

        return catalog;
    }

    /**
     * Sort groups: the order of the node (flowtree EntryCategories), then the others alphabetically.
     * @param {string} a
     * @param {string} b
     * @returns {number}
     */
    public compareCategories(a: string, b: string): number {
        const order = (key: string): number => {
            const at = this._categories.indexOf(key);

            return at === -1 ? this._categories.length : at;
        };

        return order(a) - order(b) || a.localeCompare(b);
    }

    /**
     * Group of an entry type in the palette: start entries under trigger.
     * @param {EntryTypeInfo} info
     * @returns {string}
     */
    public static groupOf(info: EntryTypeInfo): string {
        return info.start ? 'trigger' : info.category ?? 'other';
    }

    /**
     * All entry types.
     * @returns {EntryTypeInfo[]}
     */
    public list(): EntryTypeInfo[] {
        return [...this._types.values()];
    }

    /**
     * Entry type.
     * @param {string} type
     * @returns {EntryTypeInfo|undefined}
     */
    public get(type: string): EntryTypeInfo | undefined {
        return this._types.get(type);
    }

    /**
     * Start entry types (triggers).
     * @param {string} type
     * @returns {boolean}
     */
    public isStart(type: string): boolean {
        return this._types.get(type)?.start === true;
    }

    /**
     * Default ports of a type (empty config).
     * @param {string} type
     * @returns {EntryPorts}
     */
    public defaultPorts(type: string): EntryPorts {
        const info = this._types.get(type);

        if (info === undefined) {
            return {inputs: [], outputs: []};
        }

        return {inputs: info.inputs, outputs: info.outputs};
    }

    /**
     * Ports of an entry for its config (workflow/ports, cached). Errors of the config are returned too.
     * Falls back to the default ports when the call fails or the type is unknown here.
     * @param {EntryNodeData} entry
     * @returns {Promise<EntryPorts & {errors: string[]}>}
     */
    public async portsFor(entry: EntryNodeData): Promise<EntryPorts & {errors: string[];}> {
        if (!this._types.has(entry.type)) {
            return {inputs: [], outputs: [], errors: [I18n.t('entry type "%s" is not available on this node', entry.type)]};
        }

        const key = `${entry.type}|${entry.typeVersion}|${JSON.stringify(entry.config)}`;
        const cached = this._portsCache.get(key);

        if (cached !== undefined) {
            return {...cached, errors: []};
        }

        try {
            const response = await WorkflowApi.ports(entry.type, entry.typeVersion, entry.config);
            const ports: EntryPorts = {inputs: response.inputs, outputs: response.outputs};

            if (response.errors.length === 0) {
                this._portsCache.set(key, ports);
            }

            return {...ports, errors: response.errors.map((e): string => e.path === '' ? e.message : `${e.path}: ${e.message}`)};
        } catch (e) {
            console.error(e);

            return {...this.defaultPorts(entry.type), errors: []};
        }
    }

    /**
     * Same port names (case-insensitive, order kept).
     * @param {EntryPorts} a
     * @param {EntryPorts} b
     * @returns {boolean}
     */
    public static samePorts(a: EntryPorts, b: EntryPorts): boolean {
        const names = (list: {name: string;}[]): string => list.map((p): string => p.name.toLowerCase()).join('\n');

        return names(a.inputs) === names(b.inputs) && names(a.outputs) === names(b.outputs);
    }

    /**
     * Node type name of an entry: the entry type, or a per entry type when its ports differ from the default.
     * @param {string} type
     * @param {string} entryId
     * @param {boolean} own
     * @returns {string}
     */
    public static nodeTypeName(type: string, entryId: string, own: boolean): string {
        return own ? `${type}${EntryTypeCatalog.SEP}${entryId}` : type;
    }

    /**
     * jsNGraph node type of an entry type with the given ports.
     * @param {string} name node type name
     * @param {string} type entry type
     * @param {EntryPorts} ports
     * @returns {WorkflowNodeType}
     */
    public nodeType(name: string, type: string, ports: EntryPorts): WorkflowNodeType {
        const info = this._types.get(type);
        const category = info?.category ?? (info === undefined ? 'unknown' : 'other');
        const portSpec = (list: {name: string; label?: string;}[], defaultName: string): WorkflowPortSpec[] => list.map((p): WorkflowPortSpec => {
            const spec: WorkflowPortSpec = {id: p.name};
            const label = p.label ?? p.name;

            if (list.length > 1 || p.name !== defaultName || p.label !== undefined) {
                spec.label = label;
            }

            return spec;
        });

        return {
            type: name,
            label: info === undefined ? I18n.t('%s (not available)', type) : type,
            icon: (): HTMLElement => {
                const el = document.createElement('i');
                el.className = `fa-solid ${EntryTypeCatalog.iconOf(type, category, info?.start === true)}`;

                return el;
            },
            color: EntryTypeCatalog.colorOf(category, info === undefined),
            inputs: portSpec(ports.inputs, 'in'),
            outputs: portSpec(ports.outputs, 'out')
        };
    }

    /**
     * Default node types (one per entry type) for the palette.
     * @returns {WorkflowNodeType[]}
     */
    public nodeTypes(): WorkflowNodeType[] {
        return this.list().map((info: EntryTypeInfo): WorkflowNodeType => this.nodeType(info.type, info.type, {inputs: info.inputs, outputs: info.outputs}));
    }

    /**
     * Font awesome icon of an entry type.
     * @param {string} type
     * @param {string} category
     * @param {boolean} start
     * @returns {string}
     */
    public static iconOf(type: string, category: string, start: boolean): string {
        const byType: Record<string, string> = {
            Start: 'fa-play',
            End: 'fa-flag-checkered',
            Condition: 'fa-code-branch',
            Switch: 'fa-shuffle',
            Set: 'fa-pen',
            Split: 'fa-arrows-split-up-and-left',
            Join: 'fa-object-group',
            Aggregate: 'fa-layer-group',
            Wait: 'fa-hourglass-half',
            SubWorkflow: 'fa-sitemap',
            NoOp: 'fa-circle-dot',
            Equal: 'fa-equals',
            FieldTo: 'fa-right-left',
            UserTask: 'fa-user-check',
            Schedule: 'fa-clock',
            Webhook: 'fa-globe',
            ErrorTrigger: 'fa-triangle-exclamation',
            RespondWebhook: 'fa-reply',
            HttpRequest: 'fa-cloud-arrow-up',
            Filter: 'fa-filter',
            Sort: 'fa-arrow-down-wide-short',
            Limit: 'fa-scissors',
            Unique: 'fa-fingerprint',
            Fields: 'fa-table-columns',
            Json: 'fa-code',
            Text: 'fa-font',
            DateTime: 'fa-calendar-days',
            Calculate: 'fa-calculator',
            StopError: 'fa-circle-stop',
            Counter: 'fa-arrow-up-1-9',
            SharedCounter: 'fa-hashtag',
            Notify: 'fa-bell',
            SendEmail: 'fa-envelope',
            Sql: 'fa-database',
            Code: 'fa-code'
        };

        if (byType[type] !== undefined) {
            return byType[type];
        }

        if (start) {
            return 'fa-bolt';
        }

        switch (category) {
            case 'flow':
                return 'fa-diagram-project';

            case 'data':
                return 'fa-database';

            case 'unknown':
                return 'fa-question';
        }

        return 'fa-cube';
    }

    /**
     * Accent colour of a category.
     * @param {string} category
     * @param {boolean} unknown
     * @returns {string}
     */
    public static colorOf(category: string, unknown: boolean): string {
        if (unknown) {
            return '#888888';
        }

        const colors: Record<string, string> = {
            trigger: '#f39c12',
            flow: '#3c8dbc',
            data: '#00a65a',
            list: '#20a8a8',
            text: '#6c757d',
            date: '#d81b60',
            math: '#8a6d3b',
            human: '#1f4e9c',
            message: '#e67e22',
            integration: '#605ca8',
            code: '#343a40'
        };

        if (colors[category] !== undefined) {
            return colors[category];
        }

        let hash = 0;

        for (const ch of category) {
            hash = ((hash * 31) + ch.charCodeAt(0)) % 360;
        }

        return `hsl(${hash}, 55%, 45%)`;
    }

}