import {Badge2, BadgeType2, ButtonClass2, ButtonDefault2, Card2, CardBodyType2} from 'bambooo';
import {type PluginEntry, PluginStateName, Right} from 'flowtree-node-schemas';
import {Plugin as PluginApi} from '../Api/Plugin';
import {Confirm} from '../Dialogs/Confirm';
import {Session} from '../Session';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';
import {I18n} from '../I18n/I18n';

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
        this._setTitle(I18n.t('Plugins'));

        this._card = new Card2({title: I18n.t('Entry plugins'), bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        this._table = new SimpleTable([I18n.t('Plugin'), I18n.t('Version'), I18n.t('State'), I18n.t('Entries'), I18n.t('Runs in'), I18n.t('Next start'), '']);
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
                table.setEmpty(I18n.t('No plugins found. Install a package with a "flowtree" manifest next to the backend and restart the node.'));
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
                return new Badge2({text: I18n.t('loaded'), type: BadgeType2.success}).getElement();

            case PluginStateName.failed:
                return jQuery('<span/>').append(new Badge2({text: I18n.t('failed'), type: BadgeType2.danger}).getElement(), ' ', Html.text(plugin.error ?? '', 'small', 'text-danger'));

            default:
                return new Badge2({text: I18n.t('disabled'), type: BadgeType2.secondary}).getElement();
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
            action = jQuery('<div class="d-flex flex-column gap-1"/>').append(this._enableButton(plugin), this._isolateButton(plugin));
        }

        const mode = (isolated: boolean): string => isolated ? I18n.t('worker threads') : I18n.t('node thread');
        const pending = plugin.enabledNext !== plugin.enabled || plugin.isolatedNext !== plugin.isolated;
        const next = jQuery('<span/>').append(
            Html.text(plugin.enabledNext ? I18n.t('enabled') : I18n.t('disabled'), 'span', pending ? 'text-warning' : 'text-muted'),
            jQuery('<br/>'),
            Html.text(mode(plugin.isolatedNext), 'span', pending ? 'text-warning' : 'text-muted'),
            pending ? jQuery('<br/>').add(Html.text(I18n.t('restart pending'), 'small', 'text-warning')) : ''
        );
        let runsIn: JQuery = Html.muted('-');

        if (plugin.state === PluginStateName.loaded) {
            runsIn = plugin.isolated ?
                new Badge2({text: I18n.t('worker threads'), type: BadgeType2.info}).getElement() :
                new Badge2({text: I18n.t('node thread'), type: BadgeType2.secondary}).getElement();
        }

        table.addRow([
            jQuery('<div style="max-width: 24rem; white-space: normal"/>').append(Html.code(plugin.name), jQuery('<br/>'), Html.text(plugin.description, 'small'), jQuery('<br/>'), Html.muted(plugin.author)),
            plugin.version,
            this._stateBadge(plugin),
            plugin.entries.length === 0 ? Html.muted('-') : Html.text(plugin.entries.map((e) => `${e.type} v${e.versions.join(', v')}`).join(', ')),
            runsIn,
            next,
            action
        ]);
    }

    /**
     * Save a decision, toast, reload.
     * @param {PluginEntry} plugin
     * @param {boolean} enabled
     * @param {boolean} isolated
     * @protected
     */
    protected async _save(plugin: PluginEntry, enabled: boolean, isolated?: boolean): Promise<void> {
        try {
            await PluginApi.save(plugin.name, enabled, isolated);
            Toast.success(I18n.t('Saved — restart the node to apply'));
        } catch (e) {
            Toast.error(e);
        }

        await this._reload();
    }

    /**
     * Toggle: steps in worker threads or in the node thread.
     * @param {PluginEntry} plugin
     * @returns {JQuery}
     * @protected
     */
    protected _isolateButton(plugin: PluginEntry): JQuery {
        const isolate = !plugin.isolatedNext;
        const button = new ButtonDefault2({
            title: isolate ? I18n.t('Isolate') : I18n.t('Node thread'),
            icon: isolate ? 'fa-solid fa-shield-halved' : 'fa-solid fa-microchip',
            btnClass: ButtonClass2.default
        });

        button.setOnClickFn((): void => {
            const text = isolate ?
                I18n.t('Run the steps of %s in own worker threads (heap limit, a blocking or crashing step does not stop the node)? Not a security sandbox. Its configs and params must be plain data. Applies on the next start.', plugin.name) :
                I18n.t('Run the steps of %s in the node thread again? Applies on the next start.', plugin.name);

            Confirm.ask(isolate ? I18n.t('Isolate plugin') : I18n.t('Node thread'), text, isolate ? I18n.t('Isolate') : I18n.t('Node thread'), false).then(async(ok: boolean): Promise<void> => {
                if (ok) {
                    await this._save(plugin, plugin.enabledNext, isolate);
                }
            });
        });

        return button.getElement();
    }

    /**
     * Toggle: enabled / disabled.
     * @param {PluginEntry} plugin
     * @returns {JQuery}
     * @protected
     */
    protected _enableButton(plugin: PluginEntry): JQuery {
        const enable = !plugin.enabledNext;
        const button = new ButtonDefault2({
            title: enable ? I18n.t('Enable') : I18n.t('Disable'),
            icon: enable ? 'fa-solid fa-plug-circle-check' : 'fa-solid fa-plug-circle-xmark',
            btnClass: enable ? ButtonClass2.success : ButtonClass2.default
        });

        button.setOnClickFn((): void => {
            const text = enable ?
                I18n.t('Enable %s? Its code runs inside this node with the rights of the server (also credentials of its entries). Applies on the next start.', plugin.name) :
                I18n.t('Disable %s? Processes using its entries stop with "node-missing" after the next start unless a peer runs them.', plugin.name);

            Confirm.ask(enable ? I18n.t('Enable plugin') : I18n.t('Disable plugin'), text, enable ? I18n.t('Enable') : I18n.t('Disable'), !enable).then(async(ok: boolean): Promise<void> => {
                if (ok) {
                    await this._save(plugin, enable);
                }
            });
        });

        return button.getElement();
    }

}