import {ButtonClass2, ButtonDefault2, ButtonMenu2, ButtonMenuPosition2, Card2, CardBodyType2} from 'bambooo';
import {type CredentialEntry, Right} from 'flowtree-node-schemas';
import {Credential as CredentialApi} from '../Api/Credential';
import {CredentialDialog} from '../Admin/CredentialDialog';
import {Confirm} from '../Dialogs/Confirm';
import {Session} from '../Session';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';
import {I18n} from '../I18n/I18n';

/**
 * Credential vault: list (values never leave the server), create / edit, delete.
 */
export class Credentials extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'credentials';

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Credentials.NAME;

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
        this._setTitle(I18n.t('Credentials'));

        this._card = new Card2({title: I18n.t('Credentials'), bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        if (Session.hasRight(Right.credential_write)) {
            const add = new ButtonDefault2({title: I18n.t('New credential'), icon: 'fa-plus', btnClass: ButtonClass2.primary});
            add.setOnClickFn((): void => {
                CredentialDialog.open(null, (): void => {
                    this._reload().then();
                });
            });
            add.appendTo(this._card.getToolsElement());
        }

        this._table = new SimpleTable([I18n.t('Id'), I18n.t('Type'), I18n.t('Name'), I18n.t('Tenants'), I18n.t('Created'), I18n.t('Updated'), '']);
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
            const list = await CredentialApi.list();
            table.clear();

            if (list.length === 0) {
                table.setEmpty(I18n.t('No credentials.'));
            }

            for (const cred of list.sort((a, b): number => a.id.localeCompare(b.id))) {
                this._renderRow(table, cred);
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }
    }

    /**
     * One row.
     * @param {SimpleTable} table
     * @param {CredentialEntry} cred
     * @protected
     */
    protected _renderRow(table: SimpleTable, cred: CredentialEntry): void {
        let actions: JQuery | null = null;

        if (Session.hasRight(Right.credential_write)) {
            const menu = new ButtonMenu2({icon: 'fa-solid fa-bars', shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});

            menu.addMenuItem(I18n.t('Edit'), (): void => {
                CredentialDialog.open(cred, (): void => {
                    this._reload().then();
                });
            }, 'fa-solid fa-pen');

            menu.addMenuItem(I18n.t('Delete'), (): void => {
                Confirm.ask(I18n.t('Delete credential'), I18n.t('Delete credential %s? Entries referencing it fail afterwards.', cred.id), I18n.t('Delete'), true).then(async(ok: boolean): Promise<void> => {
                    if (!ok) {
                        return;
                    }

                    try {
                        await CredentialApi.delete(cred.id);
                        Toast.success(I18n.t('Credential deleted'));
                    } catch (e) {
                        Toast.error(e);
                    }

                    await this._reload();
                });
            }, 'fa-solid fa-trash');

            actions = menu.getElement();
        }

        table.addRow([
            Html.code(cred.id),
            cred.type,
            cred.name,
            cred.tenants === null ? Html.muted(I18n.t('all')) : cred.tenants.join(', '),
            Format.dateTime(cred.created),
            Format.dateTime(cred.updated),
            actions
        ]);
    }

}