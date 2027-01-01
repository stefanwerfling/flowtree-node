import {
    type IBasePage2,
    type IPageLoader2,
    LangTextV2,
    MainSidebar2,
    NavbarLinkButton2,
    PageLoader2,
    type PageSideMenuEntry2,
    Sidebar2,
    SidebarLogo2,
    UtilAvatarGenerator2,
    UtilColor2,
    Wrapper2
} from 'bambooo';
import {Right} from 'flowtree-node-schemas';
import {ApiCall} from './Api/ApiCall';
import {Login as LoginApi} from './Api/Login';
import {Confirm} from './Dialogs/Confirm';
import {PasswordDialog} from './Dialogs/PasswordDialog';
import {Nav} from './Nav';
import type {BasePage} from './Pages/BasePage';
import {Credentials as CredentialsPage} from './Pages/Credentials';
import {Peers as PeersPage} from './Pages/Peers';
import {Plugins as PluginsPage} from './Pages/Plugins';
import {Dashboard as DashboardPage} from './Pages/Dashboard';
import {Home as HomePage} from './Pages/Home';
import {Inbox as InboxPage} from './Pages/Inbox';
import {ProcessDetail as ProcessDetailPage} from './Pages/ProcessDetail';
import {Processes as ProcessesPage} from './Pages/Processes';
import {Users as UsersPage} from './Pages/Users';
import {Workflows as WorkflowsPage} from './Pages/Workflows';
import {Session} from './Session';
import {MessageBell} from './Notification/MessageBell';
import {TaskBell} from './Task/TaskBell';
import {I18n} from './I18n/I18n';
import {LanguageMenu} from './I18n/LanguageMenu';
import {TaskEvents} from './Task/TaskEvents';
import {TaskPanel} from './Task/TaskPanel';

/**
 * Page loader: a facade over the bambooo v2 PageLoader (AdminLTE 4 shell) — side menu gated by the rights of
 * the logged in user, navbar buttons (password, logout), session check before the first page.
 */
export class PageLoader {

    /**
     * Instance.
     * @protected
     */
     
    protected static _instance: PageLoader | null = null;

    /**
     * Instance of the page loader.
     * @returns {PageLoader}
     */
    public static getInstance(): PageLoader {
        if (PageLoader._instance === null) {
            PageLoader._instance = new PageLoader();
        }

        return PageLoader._instance;
    }

    /**
     * Login page.
     */
    public static readonly LOGIN_URL = 'login.html';

    /**
     * bambooo page loader.
     * @protected
     */
    protected _loader: IPageLoader2;

    /**
     * User loaded.
     * @protected
     */
    protected _userLoaded: boolean = false;

    /**
     * Navbar extras built.
     * @protected
     */
    protected _navbarBuilt: boolean = false;

    /**
     * Side menu (aclRight = right of the backend route the page needs).
     * @protected
     */
    protected _menu: PageSideMenuEntry2<new () => IBasePage2>[] = [
        {
            name: DashboardPage.NAME,
            title: new LangTextV2({text: 'Dashboard'}),
            icon: 'fa-solid fa-gauge',
            aclRight: Right.node_read,
            ref: DashboardPage
        },
        {
            name: HomePage.NAME,
            title: new LangTextV2({text: 'Home'}),
            icon: 'fa-solid fa-house',
            aclRight: Right.workflow_start,
            ref: HomePage
        },
        {
            name: InboxPage.NAME,
            title: new LangTextV2({text: 'Inbox'}),
            icon: 'fa-solid fa-inbox',
            aclRight: Right.task_work,
            ref: InboxPage
        },
        {
            name: WorkflowsPage.NAME,
            title: new LangTextV2({text: 'Workflows'}),
            icon: 'fa-solid fa-diagram-project',
            aclRight: Right.workflow_read,
            ref: WorkflowsPage
        },
        {
            name: ProcessesPage.NAME,
            title: new LangTextV2({text: 'Processes'}),
            icon: 'fa-solid fa-gears',
            aclRight: Right.process_read,
            ref: ProcessesPage
        },
        {
            name: CredentialsPage.NAME,
            title: new LangTextV2({text: 'Credentials'}),
            icon: 'fa-solid fa-key',
            aclRight: Right.credential_read,
            ref: CredentialsPage
        },
        {
            name: PeersPage.NAME,
            title: new LangTextV2({text: 'Peers'}),
            icon: 'fa-solid fa-network-wired',
            aclRight: Right.node_read,
            ref: PeersPage
        },
        {
            name: PluginsPage.NAME,
            title: new LangTextV2({text: 'Plugins'}),
            icon: 'fa-solid fa-puzzle-piece',
            aclRight: Right.node_read,
            ref: PluginsPage
        },
        {
            name: UsersPage.NAME,
            title: new LangTextV2({text: 'Users'}),
            icon: 'fa-solid fa-users',
            aclRight: Right.user_admin,
            ref: UsersPage
        }
    ];

    /**
     * Constructor.
     */
    public constructor() {
        this._loader = PageLoader2.getInstance({
            wrapper: new Wrapper2({
                mainsidebar: new MainSidebar2({
                    logo: new SidebarLogo2({title: {text: 'FlowTree Node'}}),
                    sidebar: new Sidebar2()
                })
            }),
            navbar: {
                fullsize: true
            },
            user: {
                onload: (): void => {
                    this._applyUserPanel();
                }
            },
            menu: this._menu,
            access: (right?: string): boolean => Session.hasRight(right)
        });

        ApiCall.setUnauthorizedHandler((): void => {
            window.location.replace(PageLoader.LOGIN_URL);
        });

        Nav.register((page: BasePage): Promise<boolean> => this.load(page));
    }

    /**
     * Load the first page the user may see.
     * @returns {Promise<boolean>}
     */
    public async loadStart(): Promise<boolean> {
        if (!await this._ensureUser()) {
            return false;
        }

        for (const entry of this._menu) {
            if (entry.ref !== undefined && Session.hasRight(entry.aclRight)) {
                return this.load(new entry.ref() as BasePage);
            }
        }

        return this.load(new DashboardPage());
    }

    /**
     * Load a page.
     * @param {BasePage} page
     * @returns {Promise<boolean>}
     */
    public async load(page: BasePage): Promise<boolean> {
        if (!await this._ensureUser()) {
            return false;
        }

        const result = await this._loader.load(page);

        this._applyNavbarExtras();

        return result;
    }

    /**
     * Load the logged in user once (redirect to the login page without a session).
     * @returns {Promise<boolean>}
     * @protected
     */
    protected async _ensureUser(): Promise<boolean> {
        if (this._userLoaded) {
            return true;
        }

        let user = null;

        try {
            user = await LoginApi.isLogin();
        } catch (e) {
            console.error(e);
        }

        if (user === null) {
            window.location.replace(PageLoader.LOGIN_URL);
            return false;
        }

        Session.setUser(user);
        this._userLoaded = true;

        return true;
    }

    /**
     * Sidebar user panel (avatar, name, role; click: change password).
     * @protected
     */
    protected _applyUserPanel(): void {
        const user = Session.getUser();
        const panel = this._loader.getWrapper().getMainSidebar()?.getSidebar().getUserPanel();

        if (user === null || panel === null || panel === undefined) {
            return;
        }

        panel.setImage(UtilAvatarGenerator2.generateAvatar(user.username.substring(0, 2).toUpperCase(), 'white', UtilColor2.getColor(user.username)));
        panel.setUsername(`${user.username} (${user.role})`);
        panel.setOnClickFn((): void => {
            PasswordDialog.open();
        });
    }

    /**
     * Navbar buttons: change password, logout (once).
     * @protected
     */
    protected _applyNavbarExtras(): void {
        if (this._navbarBuilt) {
            return;
        }

        const navbar = this._loader.getWrapper().getNavbar();

        if (navbar === null) {
            return;
        }

        const right = navbar.getRightNavbar();

        LanguageMenu.add(right);

        if (Session.hasRight(Right.task_work)) {
            const bell = new TaskBell(right, (): void => {
                this.load(new InboxPage()).then();
            }, (id: string): void => {
                TaskPanel.open(id, (): void => {
                    bell.refresh().then();
                }, (processId: string): void => {
                    this.load(new ProcessDetailPage(processId)).then();
                }).catch((e: unknown): void => {
                    console.error(e);
                });
            });

            const messages = new MessageBell(right, (processId: string): void => {
                this.load(new ProcessDetailPage(processId)).then();
            });

            TaskEvents.start();
            bell.refresh().then();
            messages.refresh().then();
        }

        const password = new NavbarLinkButton2(right, 'fa-user-lock', (): void => {
            PasswordDialog.open();
        });

        password.getLiElement().attr('title', I18n.t('Change password'));

        const logout = new NavbarLinkButton2(right, 'fa-sign-out-alt', (): void => {
            Confirm.ask(I18n.t('Logout'), I18n.t('Log out of FlowTree Node?'), I18n.t('Logout')).then(async(ok: boolean): Promise<void> => {
                if (ok) {
                    try {
                        await LoginApi.logout();
                    } catch (e) {
                        console.error(e);
                    }

                    window.location.replace(PageLoader.LOGIN_URL);
                }
            });
        });

        logout.getLiElement().attr('title', I18n.t('Logout'));

        this._navbarBuilt = true;
    }

}