import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaGroupEntry = Vts.object({
    id: Vts.string({description: 'Group id'}),
    name: Vts.string({description: 'Group name (used in task assignees)'}),
    description: Vts.string({description: 'Description'}),
    members: Vts.array(Vts.string({description: 'User id'})),
    created: Vts.number({description: 'Unix ms'})
}, {description: 'User group'});

export type GroupEntry = ExtractSchemaResultType<typeof SchemaGroupEntry>;

export const SchemaGroupListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaGroupEntry)
}, {description: 'Groups'});

export type GroupListResponse = ExtractSchemaResultType<typeof SchemaGroupListResponse>;

export const SchemaGroupSaveRequest = Vts.object({
    id: Vts.optional(Vts.string({description: 'Group id, empty for a new group'})),
    name: Vts.string({description: 'Group name'}),
    description: Vts.optional(Vts.string({description: 'Description'})),
    members: Vts.array(Vts.string({description: 'User id'}))
}, {description: 'Create or update a group (members replace the old ones)'});

export type GroupSaveRequest = ExtractSchemaResultType<typeof SchemaGroupSaveRequest>;