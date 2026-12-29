import {Badge2, BadgeType2, ButtonClass2, ButtonDefault2, ButtonMenu2, ButtonMenuPosition2, Card2, CardBodyType2} from 'bambooo';
import type {UserEntry} from 'flowtree-node-schemas';
import {User as UserApi} from '../Api/User';
import {UserDialog} from '../Admin/UserDialog';
import {Confirm} from '../Dialogs/Confirm';
import {Session} from '../Session';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';

/**
 * User administration.
 */
export class Users extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'users';

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Users.NAME;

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
        this._setTitle('Users');

        this._card = new Card2({title: 'Users', bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        const add = new ButtonDefault2({title: 'New user', icon: 'fa-user-plus', btnClass: ButtonClass2.primary});
        add.setOnClickFn((): void => {
            UserDialog.open(null, (): void => {
                this._reload().then();
            });
        });
        add.appendTo(this._card.getToolsElement());

        this._table = new SimpleTable(['User name', 'Role', 'State', 'Created', 'Id', '']);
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
            const list = await UserApi.list();
            table.clear();

            for (const user of list.sort((a, b): number => a.username.localeCompare(b.username))) {
                this._renderRow(table, user);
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
     * @param {UserEntry} user
     * @protected
     */
    protected _renderRow(table: SimpleTable, user: UserEntry): void {
        const menu = new ButtonMenu2({icon: 'fa-solid fa-bars', shape: 'btn-sm', position: ButtonMenuPosition2.none, positionRight: true});
        const own = Session.getUser()?.id === user.id;

        menu.addMenuItem('Edit', (): void => {
            UserDialog.open(user, (): void => {
                this._reload().then();
            });
        }, 'fa-solid fa-pen');

        if (!own) {
            menu.addMenuItem('Delete', (): void => {
                Confirm.ask('Delete user', `Delete user ${user.username}?`, 'Delete', true).then(async(ok: boolean): Promise<void> => {
                    if (!ok) {
                        return;
                    }

                    try {
                        await UserApi.delete(user.id);
                        Toast.success('User deleted');
                    } catch (e) {
                        Toast.error(e);
                    }

                    await this._reload();
                });
            }, 'fa-solid fa-trash');
        }

        const name = jQuery('<span/>').append(Html.text(user.username));

        if (own) {
            name.append(' ', Html.muted('(you)'));
        }

        table.addRow([
            name,
            new Badge2({text: user.role, type: BadgeType2.info}).getElement(),
            new Badge2({text: user.disabled ? 'disabled' : 'active', type: user.disabled ? BadgeType2.secondary : BadgeType2.success}).getElement(),
            Format.dateTime(user.created),
            Html.code(user.id),
            menu.getElement()
        ]);
    }

}