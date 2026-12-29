import {Badge2, BadgeType2, ButtonClass2, ButtonDefault2, Card2, CardBodyType2} from 'bambooo';
import {type PluginEntry, PluginStateName, Right} from 'flowtree-node-schemas';
import {Plugin as PluginApi} from '../Api/Plugin';
import {Confirm} from '../Dialogs/Confirm';
import {Session} from '../Session';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';

/**
 * Entry plugins of the node: found packages, their entries and state; enable / disable applies on the next start.
 */
export class Plugins extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'plugins';

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Plugins.NAME;

    /**
     * Card.
     * @protected
     */
    protected _card: Card2 | null = null;

    /**
     * Table.
     * @protected
     */
    protected _table: SimpleTable | null = null;

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle('Plugins');

        this._card = new Card2({title: 'Entry plugins', bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        this._table = new SimpleTable(['Plugin', 'Version', 'State', 'Entries', 'Next start', '']);
        this._card.getBodyElement().append(this._table.getResponsiveElement());

        await this._reload();
    }

    /**
     * Load the list.
     * @protected
     */
    protected async _reload(): Promise<void> {
        const table = this._table;

        if (table === null) {
            return;
        }

        this._card?.showLoading();

        try {
            const list = await PluginApi.list();
            table.clear();

            if (list.length === 0) {
                table.setEmpty('No plugins found. Install a package with a "flowtree" manifest next to the backend and restart the node.');
            }

            for (const plugin of list) {
                this._renderRow(table, plugin);
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }
    }

    /**
     * Badge of the state.
     * @param {PluginEntry} plugin
     * @returns {JQuery}
     * @protected
     */
    protected _stateBadge(plugin: PluginEntry): JQuery {
        switch (plugin.state) {
            case PluginStateName.loaded:
                return new Badge2({text: 'loaded', type: BadgeType2.success}).getElement();

            case PluginStateName.failed:
                return jQuery('<span/>').append(new Badge2({text: 'failed', type: BadgeType2.danger}).getElement(), ' ', Html.text(plugin.error ?? '', 'small', 'text-danger'));

            default:
                return new Badge2({text: 'disabled', type: BadgeType2.secondary}).getElement();
        }
    }

    /**
     * One row.
     * @param {SimpleTable} table
     * @param {PluginEntry} plugin
     * @protected
     */
    protected _renderRow(table: SimpleTable, plugin: PluginEntry): void {
        let action: JQuery | null = null;

        if (Session.hasRight(Right.plugin_admin)) {
            const enable = !plugin.enabledNext;
            const button = new ButtonDefault2({
                title: enable ? 'Enable' : 'Disable',
                icon: enable ? 'fa-solid fa-plug-circle-check' : 'fa-solid fa-plug-circle-xmark',
                btnClass: enable ? ButtonClass2.success : ButtonClass2.default
            });

            button.setOnClickFn((): void => {
                const text = enable ?
                    `Enable ${plugin.name}? Its code runs inside this node with the rights of the server (also credentials of its entries). Applies on the next start.` :
                    `Disable ${plugin.name}? Processes using its entries stop with "node-missing" after the next start unless a peer runs them.`;

                Confirm.ask(enable ? 'Enable plugin' : 'Disable plugin', text, enable ? 'Enable' : 'Disable', !enable).then(async(ok: boolean): Promise<void> => {
                    if (!ok) {
                        return;
                    }

                    try {
                        await PluginApi.save(plugin.name, enable);
                        Toast.success('Saved — restart the node to apply');
                    } catch (e) {
                        Toast.error(e);
                    }

                    await this._reload();
                });
            });

            action = button.getElement();
        }

        const next = plugin.enabledNext === plugin.enabled ?
            Html.muted(plugin.enabledNext ? 'enabled' : 'disabled') :
            Html.text(`${plugin.enabledNext ? 'enabled' : 'disabled'} (restart pending)`, 'span', 'text-warning');

        table.addRow([
            jQuery('<span/>').append(Html.code(plugin.name), jQuery('<br/>'), Html.text(plugin.description, 'small'), jQuery('<br/>'), Html.muted(plugin.author)),
            plugin.version,
            this._stateBadge(plugin),
            plugin.entries.length === 0 ? Html.muted('-') : Html.text(plugin.entries.map((e) => `${e.type} v${e.versions.join(', v')}`).join(', ')),
            next,
            action
        ]);
    }

}