import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';
import {Role} from '../ACL/Rights.js';

export const SchemaLoginRequest = Vts.object({
    username: Vts.string({description: 'User name'}),
    password: Vts.string({description: 'Password'})
}, {description: 'Login request'});

export type LoginRequest = ExtractSchemaResultType<typeof SchemaLoginRequest>;

export const SchemaSessionUser = Vts.object({
    id: Vts.string({description: 'User id'}),
    username: Vts.string({description: 'User name'}),
    role: Vts.enum(Role, {description: 'Role'}),
    rights: Vts.array(Vts.string({description: 'Right'}))
}, {description: 'Logged in user'});

export type SessionUser = ExtractSchemaResultType<typeof SchemaSessionUser>;

export const SchemaIsLoginResponse = SchemaDefaultReturn.extend({
    status: Vts.boolean({description: 'Logged in'}),
    user: Vts.optional(SchemaSessionUser)
}, {description: 'Login state'});

export type IsLoginResponse = ExtractSchemaResultType<typeof SchemaIsLoginResponse>;