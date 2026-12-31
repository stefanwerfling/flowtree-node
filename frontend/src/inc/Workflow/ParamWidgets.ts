import {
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
     * Constructor.
     * @param {Promise<EntryParamFlow|null>|undefined} params
     * @param {(id: string) => string} [entryName]
     */
    public constructor(params: Promise<EntryParamFlow | null> | undefined, protected readonly _entryName?: (id: string) => string) {
        params?.then((flow: EntryParamFlow | null): void => {
            this._items = (flow?.input ?? []).map((s: ParamSpec): PathItem2 => this._item(s));

            for (const target of this._targets) {
                target.setItems(this._items);
            }
        }).catch((e: unknown): void => {
            console.error(e);
        });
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
     * Path picker (one param path).
     * @param {string} value
     * @param {boolean} readOnly
     * @param {string} [placeholder]
     * @returns {PathPicker2}
     */
    public path(value: string, readOnly: boolean, placeholder?: string): PathPicker2 {
        return this._register(new PathPicker2({
            value: value,
            readOnly: readOnly,
            placeholder: placeholder ?? I18n.t('e.g. order.total'),
            texts: {...ParamWidgets.texts(), unknown: I18n.t('Not known here - check the path.'), choose: I18n.t('Choose a value')}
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
                    const picker = this.path(typeof value === 'string' ? value : '', readOnly);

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