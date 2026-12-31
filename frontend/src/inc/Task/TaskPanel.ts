import {
    ButtonClass2,
    ButtonDefault2,
    type FormFieldError2,
    type FormFieldSpec2,
    FormRenderer2,
    ModalDialog2,
    ModalDialogType2
} from 'bambooo';
import type {TaskOutcome} from '@stefanwerfling/flowtree/schemas';
import {Right, type TaskDetail, TaskStatus} from 'flowtree-node-schemas';
import {Task as TaskApi} from '../Api/Task';
import {Session} from '../Session';
import {ErrorText} from '../Utils/ErrorText';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';
import {TaskFormat} from './TaskFormat';
import {I18n} from '../I18n/I18n';

/**
 * Work on one task: what the entry rendered (title, description, form), claim / release, one button per outcome.
 * The server checks the submission again; errors come back to the form.
 */
export class TaskPanel {

    /**
     * Button class per outcome style.
     */
    public static readonly STYLES: Readonly<Record<string, ButtonClass2>> = {
        primary: ButtonClass2.primary,
        success: ButtonClass2.success,
        danger: ButtonClass2.danger,
        warning: ButtonClass2.warning,
        info: ButtonClass2.info,
        secondary: ButtonClass2.default
    };

    /**
     * Dialog.
     * @protected
     */
    protected _modal: ModalDialog2;

    /**
     * Task id.
     * @protected
     */
    protected _id: string;

    /**
     * Called after a change (claim, release, submit).
     * @protected
     */
    protected _onChange: () => void;

    /**
     * Open process (only with process_read).
     * @protected
     */
    protected _openProcess: ((processId: string) => void) | null;

    /**
     * Constructor.
     * @param {string} id
     * @param {Function} onChange
     * @param {Function|null} openProcess
     */
    public constructor(id: string, onChange: () => void, openProcess: ((processId: string) => void) | null = null) {
        this._id = id;
        this._onChange = onChange;
        this._openProcess = openProcess;
        this._modal = new ModalDialog2({title: Html.text(I18n.t('Task')), modalType: ModalDialogType2.large});
        this._modal.setOnHidden(async(): Promise<void> => {
            this._modal.destroy();
        });
    }

    /**
     * Open a task.
     * @param {string} id
     * @param {Function} onChange
     * @param {Function|null} openProcess
     * @returns {Promise<TaskPanel>}
     */
    public static async open(id: string, onChange: () => void, openProcess: ((processId: string) => void) | null = null): Promise<TaskPanel> {
        const panel = new TaskPanel(id, onChange, openProcess);

        panel._modal.show();
        await panel.reload();

        return panel;
    }

    /**
     * Load and render the task.
     */
    public async reload(): Promise<void> {
        this._modal.showLoading();

        try {
            this._render(await TaskApi.get(this._id));
        } catch (e) {
            this._modal.getBody().empty().append(jQuery('<div class="alert alert-danger"/>').text(ErrorText.of(e)));
            this._modal.getFooter().empty();
            this._closeButton();
        } finally {
            this._modal.hideLoading();
        }
    }

    /**
     * Render.
     * @param {TaskDetail} task
     * @protected
     */
    protected _render(task: TaskDetail): void {
        const body = this._modal.getBody().empty();
        const footer = this._modal.getFooter().empty();
        const me = Session.getUser()?.id ?? '';

        this._modal.setTitle(Html.text(task.title));

        // meta line
        const meta = jQuery('<div class="d-flex flex-wrap gap-3 align-items-center mb-3 small"/>').appendTo(body);

        meta.append(TaskFormat.status(task.status), TaskFormat.priority(task.priority));

        if (task.due !== null) {
            meta.append(jQuery('<span/>').append(Html.icon('fa-regular fa-clock'), ' ', TaskFormat.due(task.due, task.status)));
        }

        meta.append(jQuery('<span/>').append(Html.muted(`${I18n.t('Workflow')}: `), Html.text(task.workflowName)));

        if (this._openProcess !== null && Session.hasRight(Right.process_read)) {
            const open = this._openProcess;

            meta.append(jQuery('<span/>').append(Html.muted(`${I18n.t('Process')}: `), Html.link(task.process.slice(0, 8), (): void => {
                this._modal.hide();
                open(task.process);
            })));
        }

        if (task.claimedByName !== null && task.status === TaskStatus.claimed) {
            meta.append(jQuery('<span/>').append(Html.muted(`${I18n.t('Claimed by')}: `), Html.text(task.claimedBy === me ? I18n.t('you') : task.claimedByName)));
        }

        const info = task.info;

        if (info === null) {
            const text = task.status === TaskStatus.done ?
                `${I18n.t('Done')}${task.outcome === null ? '' : `: ${task.outcome}`}${task.completedByName === null ? '' : ` ${I18n.t('by %s', task.completedByName)}`}.` :
                I18n.t('This task is no longer waiting (%s).', TaskFormat.statusLabel(task.status));

            body.append(jQuery('<div class="alert alert-secondary"/>').text(text));
            this._closeButton();

            return;
        }

        if (info.description !== undefined && info.description !== '') {
            body.append(jQuery('<p style="white-space: pre-line"/>').text(info.description));
        }

        if (task.outcome !== null && TaskFormat.ACTIVE.includes(task.status)) {
            body.append(jQuery('<div class="alert alert-info"/>').text(I18n.t('Your submission is being processed …')));
        }

        let form: FormRenderer2 | null = null;

        if (info.form !== undefined && info.form.fields.length > 0) {
            form = new FormRenderer2({fields: info.form.fields as FormFieldSpec2[], readOnly: !task.canSubmit});
            form.appendTo(body);

            if (info.errors !== undefined && info.errors.length > 0) {
                form.setErrors(TaskPanel.fieldErrors(info.errors));
            }
        } else if (info.errors !== undefined && info.errors.length > 0) {
            body.append(jQuery('<div class="alert alert-danger"/>').text(info.errors.map((e): string => I18n.fieldError(e.message)).join('\n')));
        }

        if (task.needsClaim && task.canClaim) {
            body.append(jQuery('<div class="form-text"/>').text(I18n.t('Claim the task to work on it; others no longer see it then.')));
        }

        // footer: close | claim / release | outcomes
        this._closeButton();

        const right = jQuery('<div class="d-flex gap-2 flex-wrap"/>').appendTo(footer);

        if (task.canClaim) {
            this._button(right, I18n.t('Claim'), ButtonClass2.default, 'fa-hand', async(): Promise<void> => {
                await TaskApi.claim(task.id);
                Toast.success(I18n.t('Task claimed'));
                this._onChange();
                await this.reload();
            });
        }

        if (task.claimedBy === me && TaskFormat.ACTIVE.includes(task.status) && task.outcome === null) {
            this._button(right, I18n.t('Release'), ButtonClass2.default, 'fa-hand-point-left', async(): Promise<void> => {
                await TaskApi.release(task.id);
                Toast.success(I18n.t('Task released'));
                this._onChange();
                await this.reload();
            });
        }

        if (!task.canSubmit) {
            return;
        }

        for (const outcome of info.outcomes) {
            this._button(right, outcome.label, TaskPanel.STYLES[outcome.style ?? 'primary'] ?? ButtonClass2.primary, null, async(): Promise<void> => this._submit(task, outcome, form));
        }
    }

    /**
     * Field errors of the server with translated messages.
     * @param {FormFieldError2[]} errors
     * @returns {FormFieldError2[]}
     */
    public static fieldErrors(errors: FormFieldError2[]): FormFieldError2[] {
        return errors.map((e: FormFieldError2): FormFieldError2 => ({...e, message: I18n.fieldError(e.message)}));
    }

    /**
     * Submit with an outcome.
     * @param {TaskDetail} task
     * @param {TaskOutcome} outcome
     * @param {FormRenderer2|null} form
     * @protected
     */
    protected async _submit(task: TaskDetail, outcome: TaskOutcome, form: FormRenderer2 | null): Promise<void> {
        if (form !== null && outcome.validate !== false && form.validate().length > 0) {
            return;
        }

        const result = await TaskApi.submit(task.id, outcome.id, form === null ? {} : form.getValues());

        if (!result.ok) {
            if (form === null) {
                Toast.warning(result.errors.map((e): string => I18n.fieldError(e.message)).join('\n'));
            } else {
                form.setErrors(TaskPanel.fieldErrors(result.errors));
            }

            return;
        }

        Toast.success(`${outcome.label}: ${I18n.t('submitted')}`);
        this._onChange();
        this._modal.hide();
    }

    /**
     * Footer close button.
     * @protected
     */
    protected _closeButton(): void {
        const close = new ButtonDefault2({title: I18n.t('Close'), btnClass: ButtonClass2.default});

        close.setOnClickFn((): void => {
            this._modal.hide();
        });
        close.appendTo(this._modal.getFooter());
    }

    /**
     * Footer action button (busy while running, errors as toast).
     * @param {JQuery} target
     * @param {string} title
     * @param {ButtonClass2} btnClass
     * @param {string|null} icon
     * @param {Function} action
     * @protected
     */
    protected _button(target: JQuery, title: string, btnClass: ButtonClass2, icon: string | null, action: () => Promise<void>): void {
        const button = new ButtonDefault2({title: title, btnClass: btnClass, ...icon === null ? {} : {icon: icon}});

        button.setOnClickFn((): void => {
            const el = button.getElement();

            el.prop('disabled', true);
            action().catch((e: unknown): void => {
                Toast.error(e);
            }).finally((): void => {
                el.prop('disabled', false);
            });
        });
        button.appendTo(target);
    }

}