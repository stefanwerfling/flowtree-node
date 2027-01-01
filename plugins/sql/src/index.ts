import {SqlPlugin} from './SqlPlugin.js';

export {SqlPlugin} from './SqlPlugin.js';
export {type SqlConfig, SqlHandler, type SqlResult, SchemaSqlConfig} from './SqlHandler.js';
export {type PreparedSql, SqlStatement} from './SqlStatement.js';

/**
 * Plugin class (the host constructs the default export of "main").
 */
export default SqlPlugin;