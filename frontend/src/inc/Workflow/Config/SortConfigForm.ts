// New: form of the Sort entry (list, sort keys, target)
import {SortDirection, SortKind} from '@stefanwerfling/flowtree/schemas';
import {I18n} from '../../I18n/I18n';
import {EnumLabels} from '../EnumLabels';
import {ParamWidgets} from '../ParamWidgets';

/**
 * Editor of one key.
 */
type KeyEditor = {
    element: JQuery;
    read(): Record<string, unknown>;
};

/**
 * SortConfigForm - the list, the sort keys in order (field of the element, ascending / descending, compare as) and
 * where the sorted list goes.
 */
export class SortConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Sort';

    /**
     * Root element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Read the config.
     * @protected
     */
    protected _read: () => Record<string, unknown>;

    /**
     * Constructor.
     * @param {Record<string, unknown>} config
     * @param {boolean} _readOnly
     * @param {ParamWidgets} _widgets
     */
    public constructor(config: Record<string, unknown>, protected readonly _readOnly: boolean, protected readonly _widgets: ParamWidgets = new ParamWidgets(undefined)) {
        const ro = _readOnly;
        const text = (value: unknown): string => typeof value === 'string' ? value : '';

        this._element = jQuery('<div class="ft-sort-form"/>');

        const fieldBox = jQuery('<div class="mb-3"/>').appendTo(this._element);
        const field = _widgets.path(text(config.field), ro);

        jQuery('<label class="form-label"/>').text(I18n.t('List')).appendTo(fieldBox);
        fieldBox.append(field.getElement());

        jQuery('<label class="form-label"/>').text(I18n.t('Sort by')).appendTo(this._element);
        jQuery('<div class="form-text mt-0 mb-2"/>').text(I18n.t('The first key decides, the next ones only for equal values. Without keys the elements themselves are compared.')).appendTo(this._element);

        const list = jQuery('<div/>').appendTo(this._element);
        const element = _widgets.element(text(config.field), 'item');
        let editors: KeyEditor[] = [];
        const add = (key: Record<string, unknown>): void => {
            const editor = this._key(key, element);

            editors.push(editor);
            list.append(editor.element);
            editor.element.find('.ft-key-remove').on('click', (): void => {
                editor.element.remove();
                editors = editors.filter((e: KeyEditor): boolean => e !== editor);
            });
        };

        for (const key of Array.isArray(config.keys) ? config.keys : []) {
            add(ParamWidgets.record(key));
        }

        if (!ro) {
            jQuery('<button type="button" class="btn btn-sm btn-outline-primary mb-3"/>')
            .append(jQuery('<i class="fa-solid fa-plus me-1" aria-hidden="true"/>'), document.createTextNode(I18n.t('Add sort key')))
            .on('click', (): void => add({}))
            .appendTo(this._element);
        }

        const targetBox = jQuery('<div class="mb-2"/>').appendTo(this._element);
        const target = _widgets.path(text(config.target), ro, I18n.t('default: the list'), true);

        jQuery('<label class="form-label"/>').text(I18n.t('Sorted list to')).appendTo(targetBox);
        targetBox.append(target.getElement());

        this._read = (): Record<string, unknown> => {
            const result: Record<string, unknown> = {field: field.getValue().trim()};
            const keys = editors.map((e: KeyEditor): Record<string, unknown> => e.read());
            const to = target.getValue().trim();

            if (keys.length > 0) {
                result.keys = keys;
            }

            if (to !== '') {
                result.target = to;
            }

            return result;
        };
    }

    /**
     * Root element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Config.
     * @returns {Record<string, unknown>}
     */
    public getValue(): Record<string, unknown> {
        return this._read();
    }

    /**
     * Editor of one key: path in the element (picked from item.*), direction, kind.
     * @param {Record<string, unknown>} key
     * @param {ParamWidgets} element widgets with the element as item
     * @returns {KeyEditor}
     * @protected
     */
    protected _key(key: Record<string, unknown>, element: ParamWidgets): KeyEditor {
        const ro = this._readOnly;
        const row = jQuery('<div class="border rounded p-2 mb-2 ft-sort-key"/>');
        const options = jQuery('<div class="d-flex gap-2 align-items-center mt-2"/>');
        const path = element.path(typeof key.path === 'string' && key.path !== '' ? `item.${key.path}` : 'item', ro, 'item.total');
        const select = (values: string[], value: unknown): JQuery => {
            const s = jQuery('<select class="form-select form-select-sm w-auto"/>').prop('disabled', ro);

            for (const v of values) {
                s.append(jQuery('<option/>').attr('value', v).text(EnumLabels.label(v, values) ?? v));
            }

            s.val(typeof value === 'string' ? value : values[0]);

            return s;
        };
        const direction = select(Object.values(SortDirection) as string[], key.direction);
        const kind = select(Object.values(SortKind) as string[], key.kind);

        options.append(direction, kind);
        row.append(path.getElement(), options);

        if (!ro) {
            options.append(jQuery('<button type="button" class="btn btn-sm btn-outline-danger ms-auto ft-key-remove"/>')
            .attr('title', I18n.t('Remove'))
            .append(jQuery('<i class="fa-solid fa-trash" aria-hidden="true"/>')));
        }

        return {
            element: row,
            read: (): Record<string, unknown> => {
                // the picker shows item.<path>: stored is the path in the element
                const picked = path.getValue().trim();
                const inElement = picked === 'item' || picked === '' ? '' : picked.replace(/^item\./u, '');
                const result: Record<string, unknown> = {};

                if (inElement !== '') {
                    result.path = inElement;
                }

                if (direction.val() !== SortDirection.asc) {
                    result.direction = direction.val();
                }

                if (kind.val() !== SortKind.auto) {
                    result.kind = kind.val();
                }

                return result;
            }
        };
    }

}