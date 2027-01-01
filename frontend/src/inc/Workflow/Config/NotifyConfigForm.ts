// New: form of the built-in node entry Notify (message, look, recipients)
import {NotifyLevel, Role} from 'flowtree-node-schemas';
import {I18n} from '../../I18n/I18n';
import {EnumLabels} from '../EnumLabels';
import {ParamWidgets} from '../ParamWidgets';

/**
 * NotifyConfigForm - title and text (templates), look, then the recipients like the assignees of a UserTask: user
 * and group names comma separated, roles as checkboxes, users from the params; and whether the message opens the
 * process.
 */
export class NotifyConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Notify';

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
     * @param {boolean} readOnly
     * @param {ParamWidgets} widgets
     */
    public constructor(config: Record<string, unknown>, readOnly: boolean, widgets: ParamWidgets = new ParamWidgets(undefined)) {
        const ro = readOnly;
        const str = (value: unknown): string => typeof value === 'string' ? value : '';
        const list = (value: unknown): string[] => Array.isArray(value) ? value.map(String) : [];
        const row = (label: string, control: JQuery, help?: string): void => {
            const box = jQuery('<div class="mb-3"/>').appendTo(this._element);

            jQuery('<label class="form-label"/>').text(label).appendTo(box);
            box.append(control);

            if (help !== undefined) {
                jQuery('<div class="form-text"/>').text(help).appendTo(box);
            }
        };
        const input = (value: string, placeholder: string): JQuery => jQuery('<input type="text" class="form-control"/>')
        .val(value)
        .attr('placeholder', placeholder)
        .prop('readonly', ro);

        this._element = jQuery('<div class="ft-notify-form"/>');

        // message ----------------------------------------------------------------------------------------------------
        const title = widgets.template(str(config.title), false, ro);
        const text = widgets.template(str(config.text), true, ro);
        const levels = Object.values(NotifyLevel) as string[];
        const level = jQuery('<select class="form-select"/>').prop('disabled', ro);

        for (const value of levels) {
            level.append(jQuery('<option/>').attr('value', value).text(EnumLabels.label(value, levels) ?? value));
        }

        level.val(str(config.level) === '' ? NotifyLevel.info : str(config.level));

        row(I18n.t('Title'), title.getElement());
        row(I18n.t('Text'), text.getElement());
        row(I18n.t('Look'), level);

        // recipients -------------------------------------------------------------------------------------------------
        jQuery('<h6 class="mt-3"/>').text(I18n.t('Recipients')).appendTo(this._element);
        jQuery('<p class="text-body-secondary small mb-2"/>').text(I18n.t('Every enabled user named here gets the message once.')).appendTo(this._element);

        const users = input(list(config.users).join(', '), I18n.t('user names, comma separated'));
        const groups = input(list(config.groups).join(', '), I18n.t('group names, comma separated'));
        const expression = widgets.template(str(config.expression), false, ro);
        const roles = jQuery('<div class="d-flex flex-wrap gap-3"/>');
        const chosen = new Set(list(config.roles));

        for (const role of Object.values(Role)) {
            const id = `ft-notify-role-${role}`;

            jQuery('<div class="form-check"/>').append(
                jQuery('<input type="checkbox" class="form-check-input"/>').attr('id', id).val(role).prop('checked', chosen.has(role)).prop('disabled', ro),
                jQuery('<label class="form-check-label"/>').attr('for', id).text(role)
            ).appendTo(roles);
        }

        row(I18n.t('Users'), users);
        row(I18n.t('Groups'), groups);
        row(I18n.t('Roles'), roles);
        row(I18n.t('Users from params'), expression.getElement(), I18n.t('Text template giving user names (comma separated).'));

        // link -------------------------------------------------------------------------------------------------------
        const link = jQuery('<input type="checkbox" class="form-check-input" id="ft-notify-link"/>').prop('checked', config.linkProcess !== false).prop('disabled', ro);

        jQuery('<div class="form-check form-switch mb-2"/>').append(link, jQuery('<label class="form-check-label" for="ft-notify-link"/>').text(I18n.t('A click on the message opens the process'))).appendTo(this._element);

        this._read = (): Record<string, unknown> => {
            const split = (value: unknown): string[] => `${value ?? ''}`.split(/[\s,;]+/u).filter((s: string): boolean => s !== '');
            const result: Record<string, unknown> = {title: title.getValue()};
            const put = (key: string, value: string | string[]): void => {
                if (value.length > 0) {
                    result[key] = value;
                }
            };

            put('text', text.getValue());

            if (`${level.val() ?? ''}` !== NotifyLevel.info) {
                result.level = `${level.val() ?? ''}`;
            }

            put('users', split(users.val()));
            put('groups', split(groups.val()));
            put('roles', roles.find('input:checked').map((_i: number, el: HTMLElement): string => `${jQuery(el).val() ?? ''}`).get());
            put('expression', expression.getValue());

            if (!(link.prop('checked') as boolean)) {
                result.linkProcess = false;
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

}