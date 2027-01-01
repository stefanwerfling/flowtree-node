import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';
import {NotifyLevel} from '../Entries/Notify.js';

export const SchemaNotificationItem = Vts.object({
    id: Vts.string({description: 'Notification id'}),
    title: Vts.string({description: 'Title'}),
    text: Vts.or([Vts.string(), Vts.null()], {description: 'Text'}),
    level: Vts.enum(NotifyLevel, {description: 'Look'}),
    process: Vts.or([Vts.string(), Vts.null()], {description: 'Process to open'}),
    workflow: Vts.or([Vts.string(), Vts.null()], {description: 'Workflow of the process'}),
    created: Vts.number({description: 'Unix ms'}),
    read: Vts.boolean({description: 'Read'})
}, {description: 'A message to the user'});

export type NotificationItem = ExtractSchemaResultType<typeof SchemaNotificationItem>;

export const SchemaNotificationListRequest = Vts.object({
    unread: Vts.optional(Vts.boolean({description: 'Only unread ones'})),
    limit: Vts.optional(Vts.number({description: 'Max. items (default 20, max 100)'}))
}, {description: 'Messages of the user, newest first'});

export type NotificationListRequest = ExtractSchemaResultType<typeof SchemaNotificationListRequest>;

export const SchemaNotificationListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaNotificationItem),
    unread: Vts.number({description: 'Unread messages of the user'})
}, {description: 'Messages of the user'});

export type NotificationListResponse = ExtractSchemaResultType<typeof SchemaNotificationListResponse>;

export const SchemaNotificationReadRequest = Vts.object({
    ids: Vts.optional(Vts.array(Vts.string({description: 'Notification id'}))),
    all: Vts.optional(Vts.boolean({description: 'Mark all as read'}))
}, {description: 'Mark messages of the user as read'});

export type NotificationReadRequest = ExtractSchemaResultType<typeof SchemaNotificationReadRequest>;