import {
    DurationInput2,
    KeyValueInput2,
    type KeyValueControl2,
    LiteralInput2,
    PathListInput2,
    PathPicker2,
    type PathItem2,
    type PathTexts2,
    type SchemaDescription2,
    type SchemaField2,
    type SchemaFieldCustomFn2,
    TemplateInput2
} from 'bambooo';
import {type ConfigFieldHint, ConfigWidget, type ParamSpec} from '@stefanwerfling/flowtree/schemas';
import type {EntryParamFlow} from 'flowtree-node-schemas';
import {I18n} from '../I18n/I18n';
import {ParamList} from './ParamList';

/**
 * A widget that gets the known params later.
 */
type ItemsTarget = {setItems(items: PathItem2[]): void;};

/**
 * ParamWidgets - widgets for config fields that take params (U2 of flowtree docs/ui-roadmap.md): path pickers and
 * text fields with placeholder chips, fed with the params arriving at the entry (workflow/params, loaded async).
 * `fieldFactory` maps the config hints of an entry type to these widgets inside the generated config form.
 */
export class ParamWidgets {

    /**
     * Root of the placeholders of params (TextTemplate).
     */
    public static readonly ROOT = 'params.';

    /**
     * Config keys that name where a result goes: their path may be new (no "not known" warning).
     */
    public static readonly TARGETS: readonly string[] = ['target', 'removed'];

    /**
     * Known params (null: not loaded yet).
     * @protected
     */
    protected _items: PathItem2[] | null = null;

    /**
     * Widgets waiting for the params.
     * @protected
     */
    protected _targets: ItemsTarget[] = [];

    /**
     * Known params and the test run values once loaded.
     * @protected
     */
    protected _loaded: Promise<{items: PathItem2[]; samples: Record<string, unknown> | null;}> = Promise.resolve({items: [], samples: null});

    /**
     * Constructor.
     * @param {Promise<EntryParamFlow|null>|undefined} params
     * @param {(id: string) => string} [entryName]
     * @param {Promise<Record<string, unknown>|null>} [samples] values of a test run (shown beside the paths)
     */
    public constructor(params: Promise<EntryParamFlow | null> | undefined, protected readonly _entryName?: (id: string) => string, samples?: Promise<Record<string, unknown> | null>) {
        const safeSamples = (samples ?? Promise.resolve(null)).catch((): null => null);

        if (params === undefined) {
            return;
        }

        this._loaded = params.then(async(flow: EntryParamFlow | null): Promise<{items: PathItem2[]; samples: Record<string, unknown> | null;}> => {
            const values = await safeSamples;

            this._setItems(ParamWidgets.withSamples((flow?.input ?? []).map((s: ParamSpec): PathItem2 => this._item(s)), values, I18n.t('test run')));

            return {items: this._items ?? [], samples: values};
        });
        this._loaded.catch((e: unknown): void => {
            console.error(e);
        });
    }

    /**
     * Widgets for rules on the elements of a list (Filter): the params plus the element `as`, its index `asIndex`
     * and the fields of the first element of the test run.
     * @param {string} field path of the list
     * @param {string} as name of the element
     * @returns {ParamWidgets}
     */
    public element(field: string, as: string): ParamWidgets {
        const child = new ParamWidgets(undefined, this._entryName);

        child._loaded = this._loaded.then(({items, samples}): {items: PathItem2[]; samples: Record<string, unknown> | null;} => {
            const list = samples === null || field === '' ? undefined : ParamWidgets._at(samples, field);
            const first: unknown = Array.isArray(list) ? list[0] : undefined;
            const own = ParamWidgets.withSamples([
                {path: as, type: 'unknown', description: I18n.t('Element of %s', field)},
                {path: `${as}Index`, type: 'number', description: I18n.t('Position of the element, from 0')}
            ], first === undefined ? null : {[as]: first}, I18n.t('test run'));

            child._setItems([...own, ...items.filter((i: PathItem2): boolean => i.path !== as && i.path !== `${as}Index`)]);

            return {items: child._items ?? [], samples: samples};
        });
        child._loaded.catch((): void => undefined);

        return child;
    }

    /**
     * Value at a dotted path of the samples.
     * @param {Record<string, unknown>} values
     * @param {string} path
     * @returns {unknown}
     * @protected
     */
    protected static _at(values: Record<string, unknown>, path: string): unknown {
        let value: unknown = values;

        for (const key of path.split('.')) {
            if (value === null || typeof value !== 'object') {
                return undefined;
            }

            value = (value as Record<string, unknown>)[key];
        }

        return value;
    }

    /**
     * Set the known params and feed the waiting widgets.
     * @param {PathItem2[]} items
     * @protected
     */
    protected _setItems(items: PathItem2[]): void {
        this._items = items;

        for (const target of this._targets) {
            target.setItems(items);
        }
    }

    /**
     * Short text of a sample value.
     * @param {unknown} value
     * @returns {string}
     */
    public static sampleText(value: unknown): string {
        if (value === null || value === undefined) {
            return '–';
        }

        if (Array.isArray(value)) {
            return `[${value.length}]`;
        }

        if (typeof value === 'object') {
            return '{…}';
        }

        const text = typeof value === 'string' ? `"${value}"` : String(value);

        return text.length > 40 ? `${text.slice(0, 39)}…` : text;
    }

    /**
     * Add the values of a test run: as sample of the known paths, unknown paths (up to depth 3) as new items.
     * @param {PathItem2[]} items
     * @param {Record<string, unknown>|null} values
     * @param {string} source label of new items
     * @param {number} max new items at most
     * @returns {PathItem2[]}
     */
    public static withSamples(items: PathItem2[], values: Record<string, unknown> | null, source: string, max: number = 200): PathItem2[] {
        if (values === null) {
            return items;
        }

        const flat = new Map<string, unknown>();
        const walk = (value: unknown, prefix: string, depth: number): void => {
            if (prefix !== '') {
                flat.set(prefix, value);
            }

            if (depth < 3 && typeof value === 'object' && value !== null && !Array.isArray(value)) {
                for (const [key, child] of Object.entries(value)) {
                    walk(child, prefix === '' ? key : `${prefix}.${key}`, depth + 1);
                }
            }
        };

        walk(values, '', 0);

        const result = items.map((item: PathItem2): PathItem2 => flat.has(item.path) ? {...item, sample: ParamWidgets.sampleText(flat.get(item.path))} : item);
        const known = new Set(items.map((i: PathItem2): string => i.path));
        let added = 0;

        for (const [path, value] of flat) {
            if (known.has(path) || added >= max) {
                continue;
            }

            let type = 'unknown';

            if (Array.isArray(value)) {
                type = 'array';
            } else if (value !== null) {
                type = typeof value;
            }

            // children follow their parent: after the parent's last descendant
            const dot = path.lastIndexOf('.');
            const parent = dot === -1 ? null : path.slice(0, dot);
            let at = result.length;

            if (parent !== null) {
                const last = result.reduce((found: number, i: PathItem2, index: number): number => i.path === parent || i.path.startsWith(`${parent}.`) ? index : found, -1);

                if (last !== -1) {
                    at = last + 1;
                }
            }

            result.splice(at, 0, {path: path, type: type, source: source, sample: ParamWidgets.sampleText(value)});
            added++;
        }

        return result;
    }

    /**
     * Texts of the path widgets.
     * @returns {PathTexts2}
     */
    public static texts(): PathTexts2 {
        return {
            typeLabel: (type: string): string => ParamList.typeLabel(type),
            partial: I18n.t('not always set'),
            empty: I18n.t('No values known here.'),
            noMatch: I18n.t('No match.'),
            search: I18n.t('Search values')
        };
    }

    /**
     * Item path of a placeholder token (`params.a.b` -> `a.b`; other roots stay).
     * @param {string} token
     * @returns {string}
     */
    public static tokenPath(token: string): string {
        return token.startsWith(ParamWidgets.ROOT) ? token.slice(ParamWidgets.ROOT.length) : token;
    }

    /**
     * Type of a known param path (undefined: not known or not loaded yet).
     * @param {string} path
     * @returns {string|undefined}
     */
    public typeOf(path: string): string | undefined {
        return this._items?.find((i: PathItem2): boolean => i.path === path)?.type;
    }

    /**
     * Run once the params are loaded (at once when they are).
     * @param {() => void} fn
     */
    public whenLoaded(fn: () => void): void {
        this._loaded.then(fn).catch((): void => {
            // no params: nothing to do
        });
    }

    /**
     * Path picker (one param path).
     * @param {string} value
     * @param {boolean} readOnly
     * @param {string} [placeholder]
     * @param {boolean} [allowNew] a target that may be new (no warning for unknown paths)
     * @returns {PathPicker2}
     */
    public path(value: string, readOnly: boolean, placeholder?: string, allowNew: boolean = false): PathPicker2 {
        return this._register(new PathPicker2({
            value: value,
            readOnly: readOnly,
            allowNew: allowNew,
            placeholder: placeholder ?? I18n.t('e.g. order.total'),
            texts: {...ParamWidgets.texts(), unknown: I18n.t('Not known here - check the path.'), choose: I18n.t('Choose a value'), newValue: I18n.t('New value'), inside: I18n.t('Inside %s')}
        }));
    }

    /**
     * List of param paths.
     * @param {string[]} value
     * @param {boolean} readOnly
     * @returns {PathListInput2}
     */
    public paths(value: string[], readOnly: boolean): PathListInput2 {
        return this._register(new PathListInput2({
            value: value,
            readOnly: readOnly,
            texts: {...ParamWidgets.texts(), add: I18n.t('Add a value…'), remove: I18n.t('Remove')}
        }));
    }

    /**
     * Text with placeholder chips.
     * @param {string} value
     * @param {boolean} multiline
     * @param {boolean} readOnly
     * @param {string} [placeholder]
     * @returns {TemplateInput2}
     */
    public template(value: string, multiline: boolean, readOnly: boolean, placeholder?: string): TemplateInput2 {
        return this._register(new TemplateInput2({
            value: value,
            multiline: multiline,
            readOnly: readOnly,
            placeholder: placeholder ?? '',
            toToken: (item: PathItem2): string => `${ParamWidgets.ROOT}${item.path}`,
            tokenPath: ParamWidgets.tokenPath,
            texts: {...ParamWidgets.texts(), insert: I18n.t('Insert a value')}
        }));
    }

    /**
     * Duration with a unit.
     * @param {number|null} value seconds or milliseconds
     * @param {boolean} ms value in milliseconds
     * @param {boolean} readOnly
     * @returns {DurationInput2}
     */
    public duration(value: number | null, ms: boolean, readOnly: boolean): DurationInput2 {
        return new DurationInput2({value: value, base: ms ? 'ms' : 's', readOnly: readOnly});
    }

    /**
     * Date and time input (local time) for Unix ms.
     * @param {number|undefined} ms
     * @param {boolean} readOnly
     * @returns {JQuery}
     */
    public static dateTime(ms: number | undefined, readOnly: boolean): JQuery {
        const input = jQuery('<input type="datetime-local" class="form-control" step="1"/>').prop('readonly', readOnly);

        if (ms !== undefined && Number.isFinite(ms)) {
            const d = new Date(ms - (new Date(ms).getTimezoneOffset() * 60_000));

            input.val(d.toISOString().slice(0, 19));
        }

        return input;
    }

    /**
     * Unix ms of a date and time input (undefined: empty).
     * @param {JQuery} input
     * @returns {number|undefined}
     */
    public static readDateTime(input: JQuery): number | undefined {
        const text = `${input.val() ?? ''}`;

        if (text === '') {
            return undefined;
        }

        const ms = new Date(text).getTime();

        if (!Number.isFinite(ms)) {
            throw new Error(I18n.t('a date and time is expected'));
        }

        return ms;
    }

    /**
     * Plain object of a value (anything else: empty).
     * @param {unknown} value
     * @returns {Record<string, unknown>}
     */
    public static record(value: unknown): Record<string, unknown> {
        return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
    }

    /**
     * Table instead of a JSON record: valueMap target path <- fixed value, copyMap target path <- param,
     * renameMap param -> new name.
     * @param {ConfigWidget} kind
     * @param {Record<string, unknown>} value
     * @param {boolean} readOnly
     * @returns {KeyValueInput2}
     */
    public map(kind: ConfigWidget, value: Record<string, unknown>, readOnly: boolean): KeyValueInput2 {
        const picker = (v: unknown): KeyValueControl2 => {
            const p = this.path(typeof v === 'string' ? v : '', readOnly);

            return {getElement: (): JQuery => p.getElement(), getValue: (): unknown => p.getValue()};
        };
        const target = (v: unknown): KeyValueControl2 => {
            const p = this.path(typeof v === 'string' ? v : '', readOnly, I18n.t('new or existing path'), true);

            return {getElement: (): JQuery => p.getElement(), getValue: (): unknown => p.getValue()};
        };
        const literal = (v: unknown): KeyValueControl2 => {
            const l = new LiteralInput2({value: v, readOnly: readOnly});

            return {getElement: (): JQuery => l.getElement(), getValue: (): unknown => l.getValue()};
        };
        const name = (v: unknown): KeyValueControl2 => {
            const input = jQuery('<input type="text" class="form-control font-monospace"/>')
            .attr('placeholder', I18n.t('new name'))
            .val(typeof v === 'string' ? v : '')
            .prop('readonly', readOnly);

            return {getElement: (): JQuery => input, getValue: (): unknown => `${input.val() ?? ''}`.trim()};
        };

        switch (kind) {
            case ConfigWidget.copyMap:
                return new KeyValueInput2({
                    value: value, readOnly: readOnly, keyControl: target, valueControl: picker,
                    keyTitle: I18n.t('Target'), valueTitle: I18n.t('Copy from'), addText: I18n.t('Add a copy')
                });

            case ConfigWidget.renameMap:
                return new KeyValueInput2({
                    value: value, readOnly: readOnly, keyControl: picker, valueControl: name, separator: 'fa-arrow-right',
                    keyTitle: I18n.t('Value'), valueTitle: I18n.t('New name'), addText: I18n.t('Add a rename')
                });

            case ConfigWidget.textMap:
                return new KeyValueInput2({
                    value: value, readOnly: readOnly, separator: 'fa-equals',
                    keyTitle: I18n.t('Name'), valueTitle: I18n.t('Value'), addText: I18n.t('Add')
                });

            default:
                return new KeyValueInput2({
                    value: value, readOnly: readOnly, keyControl: target, valueControl: literal,
                    keyTitle: I18n.t('Target'), valueTitle: I18n.t('Fixed value'), addText: I18n.t('Add a value')
                });
        }
    }

    /**
     * Own fields of the generated config form for the hinted paths.
     * @param {readonly ConfigFieldHint[]} hints
     * @returns {SchemaFieldCustomFn2}
     */
    public fieldFactory(hints: readonly ConfigFieldHint[]): SchemaFieldCustomFn2 {
        const byPath = new Map<string, ConfigFieldHint>(hints.map((h: ConfigFieldHint): [string, ConfigFieldHint] => [h.path, h]));

        return (path: string, desc: SchemaDescription2, value: unknown, readOnly: boolean): SchemaField2 | null => {
            const hint = byPath.get(path);

            if (hint === undefined) {
                return null;
            }

            const optional = desc.optional === true;

            switch (hint.widget) {
                case ConfigWidget.path: {
                    const isTarget = ParamWidgets.TARGETS.includes(path.split('.').pop() ?? '');
                    const picker = this.path(typeof value === 'string' ? value : '', readOnly, isTarget ? I18n.t('new or existing path') : undefined, isTarget);

                    return {
                        getElement: (): JQuery => picker.getElement(),
                        getValue: (): unknown => picker.getValue() === '' && optional ? undefined : picker.getValue()
                    };
                }

                case ConfigWidget.paths: {
                    const list = this.paths(Array.isArray(value) ? value.map(String) : [], readOnly);

                    return {
                        getElement: (): JQuery => list.getElement(),
                        getValue: (): unknown => list.getValue().length === 0 && optional ? undefined : list.getValue()
                    };
                }

                case ConfigWidget.template:
                case ConfigWidget.templateText: {
                    const input = this.template(typeof value === 'string' ? value : '', hint.widget === ConfigWidget.templateText, readOnly);

                    return {
                        getElement: (): JQuery => input.getElement(),
                        getValue: (): unknown => input.getValue().trim() === '' && optional ? undefined : input.getValue()
                    };
                }

                case ConfigWidget.seconds:
                case ConfigWidget.milliseconds: {
                    const input = this.duration(typeof value === 'number' ? value : null, hint.widget === ConfigWidget.milliseconds, readOnly);

                    return {getElement: (): JQuery => input.getElement(), getValue: (): unknown => input.getValue()};
                }

                case ConfigWidget.timestampMs: {
                    const input = ParamWidgets.dateTime(typeof value === 'number' ? value : undefined, readOnly);

                    return {getElement: (): JQuery => input, getValue: (): unknown => ParamWidgets.readDateTime(input)};
                }

                case ConfigWidget.valueMap:
                case ConfigWidget.copyMap:
                case ConfigWidget.renameMap:
                case ConfigWidget.textMap: {
                    const map = this.map(hint.widget, ParamWidgets.record(value), readOnly);
                    const record = (): unknown => {
                        const r = map.getValue();

                        return Object.keys(r).length === 0 && optional ? undefined : r;
                    };

                    return {getElement: (): JQuery => map.getElement(), getValue: record};
                }
            }

            return null;
        };
    }

    /**
     * Feed a widget with the params (now or when loaded).
     * @param {T} widget
     * @returns {T}
     * @protected
     */
    protected _register<T extends ItemsTarget>(widget: T): T {
        if (this._items === null) {
            this._targets.push(widget);
        } else {
            widget.setItems(this._items);
        }

        return widget;
    }

    /**
     * Path item of a param.
     * @param {ParamSpec} spec
     * @returns {PathItem2}
     * @protected
     */
    protected _item(spec: ParamSpec): PathItem2 {
        const item: PathItem2 = {path: spec.path, type: spec.type};

        if (spec.label !== undefined) {
            item.label = spec.label;
        }

        if (spec.description !== undefined) {
            item.description = spec.description;
        }

        if (spec.source !== undefined) {
            item.source = this._entryName?.(spec.source) ?? spec.source;
        }

        if (spec.partial === true) {
            item.partial = true;
        }

        return item;
    }

}