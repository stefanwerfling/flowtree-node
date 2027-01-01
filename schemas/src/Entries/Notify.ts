// New: config schema of the built-in node entry Notify (E3 of flowtree docs/entries-roadmap.md)
import {type ExtractSchemaResultType, Vts} from 'vts';

/**
 * Look of a notification.
 */
export enum NotifyLevel {
    'info' = 'info',
    'success' = 'success',
    'warning' = 'warning',
    'danger' = 'danger'
}

export const SchemaNotifyConfig = Vts.object({
    title: Vts.string({description: 'Title, placeholders like {{params.order}}'}),
    text: Vts.optional(Vts.string({description: 'Text, placeholders'})),
    level: Vts.optional(Vts.enum(NotifyLevel, {description: 'Look (default info)'})),
    users: Vts.optional(Vts.array(Vts.string({description: 'User name'}))),
    groups: Vts.optional(Vts.array(Vts.string({description: 'Group name'}))),
    roles: Vts.optional(Vts.array(Vts.string({description: 'Role'}))),
    expression: Vts.optional(Vts.string({description: 'User names from the params, comma separated, e.g. {{params.manager}}'})),
    linkProcess: Vts.optional(Vts.boolean({description: 'Open the process from the message (default yes)'}))
}, {description: 'Config of Notify (a message in the bell of users, groups or roles)'});

export type NotifyConfig = ExtractSchemaResultType<typeof SchemaNotifyConfig>;