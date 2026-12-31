import {UnauthorizedError} from 'bambooo';
import {Login} from './inc/Api/Login';
import {I18n} from './inc/I18n/I18n';
import {ErrorText} from './inc/Utils/ErrorText';

/**
 * Login page (plain jQuery): login/login, then the app.
 */
const init = (): void => {
    I18n.init();
    document.title = `FlowTree Node - ${I18n.t('Login')}`;
    jQuery('.login-box-msg').text(I18n.t('Sign in to start your session'));
    jQuery('#input_username').attr('placeholder', I18n.t('User name'));
    jQuery('#input_password').attr('placeholder', I18n.t('Password'));
    jQuery('#btnsignin').text(I18n.t('Sign In'));

    const error = jQuery('#login_error');
    const button = jQuery('#btnsignin');

    const showError = (message: string): void => {
        error.text(message).removeClass('d-none');
    };

    Login.isLogin().then((user): void => {
        if (user !== null) {
            window.location.replace('index.html');
        }
    }).catch((e: unknown): void => {
        console.error(e);
    });

    jQuery('#login_form').on('submit', (event: JQuery.SubmitEvent): void => {
        event.preventDefault();

        const username = String(jQuery('#input_username').val() ?? '').trim();
        const password = String(jQuery('#input_password').val() ?? '');

        error.addClass('d-none');

        if (username === '' || password === '') {
            showError(I18n.t('Please enter user name and password.'));
            return;
        }

        button.prop('disabled', true);

        Login.login(username, password).then((): void => {
            window.location.replace('index.html');
        }).catch((e: unknown): void => {
            // a 401 here means wrong credentials, not an expired session: show the server's message
            showError(e instanceof UnauthorizedError && e.message !== '' ? e.message : ErrorText.of(e));
            button.prop('disabled', false);
        });
    });
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}