import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';
import {Role} from '../ACL/Rights.js';

export const SchemaUserEntry = Vts.object({
    id: Vts.string({description: 'User id'}),
    username: Vts.string({description: 'User name'}),
    role: Vts.enum(Role, {description: 'Role'}),
    disabled: Vts.boolean({description: 'Login disabled'}),
    created: Vts.number({description: 'Unix ms'})
}, {description: 'User'});

export type UserEntry = ExtractSchemaResultType<typeof SchemaUserEntry>;

export const SchemaUserListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaUserEntry)
}, {description: 'Users'});

export type UserListResponse = ExtractSchemaResultType<typeof SchemaUserListResponse>;

export const SchemaUserSaveRequest = Vts.object({
    id: Vts.optional(Vts.string({description: 'User id, empty for a new user'})),
    username: Vts.string({description: 'User name'}),
    role: Vts.enum(Role, {description: 'Role'}),
    disabled: Vts.boolean({description: 'Login disabled'}),
    password: Vts.optional(Vts.string({description: 'New password (required for a new user)'}))
}, {description: 'Create or update a user'});

export type UserSaveRequest = ExtractSchemaResultType<typeof SchemaUserSaveRequest>;

export const SchemaIdRequest = Vts.object({
    id: Vts.string({description: 'Id'})
}, {description: 'Request with an id'});

export type IdRequest = ExtractSchemaResultType<typeof SchemaIdRequest>;

export const SchemaPasswordRequest = Vts.object({
    current: Vts.string({description: 'Current password'}),
    password: Vts.string({description: 'New password'})
}, {description: 'Change the own password'});

export type PasswordRequest = ExtractSchemaResultType<typeof SchemaPasswordRequest>;