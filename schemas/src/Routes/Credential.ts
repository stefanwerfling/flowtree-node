import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaCredentialEntry = Vts.object({
    id: Vts.string({description: 'Credential id (referenced by entries)'}),
    type: Vts.string({description: 'Type, e.g. smtp, oauth2, api'}),
    name: Vts.string({description: 'Display name'}),
    tenants: Vts.or([Vts.array(Vts.string()), Vts.null()], {description: 'Allowed tenants, all with null'}),
    created: Vts.number({description: 'Unix ms'}),
    updated: Vts.number({description: 'Unix ms'})
}, {description: 'Credential without its value (values never leave the server)'});

export type CredentialEntry = ExtractSchemaResultType<typeof SchemaCredentialEntry>;

export const SchemaCredentialListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaCredentialEntry)
}, {description: 'Credentials'});

export type CredentialListResponse = ExtractSchemaResultType<typeof SchemaCredentialListResponse>;

export const SchemaCredentialSaveRequest = Vts.object({
    id: Vts.string({description: 'Credential id'}),
    type: Vts.string({description: 'Type'}),
    name: Vts.string({description: 'Display name'}),
    tenants: Vts.or([Vts.array(Vts.string()), Vts.null()], {description: 'Allowed tenants'}),
    value: Vts.optional(Vts.unknown({description: 'New value (write only); keeps the stored value without'}))
}, {description: 'Create or update a credential'});

export type CredentialSaveRequest = ExtractSchemaResultType<typeof SchemaCredentialSaveRequest>;