import {EmailPlugin} from './EmailPlugin.js';

export {EmailPlugin} from './EmailPlugin.js';
export {type Address, MailAddress} from './MailAddress.js';
export {type MailContent, MailMessage} from './MailMessage.js';
export {type SendEmailConfig, SendEmailHandler, SchemaSendEmailConfig} from './SendEmailHandler.js';
export {SmtpClient, type SmtpOptions, type SmtpReply, type SmtpResult, SmtpSecurity} from './SmtpClient.js';

/**
 * Plugin class (the host constructs the default export of "main").
 */
export default EmailPlugin;