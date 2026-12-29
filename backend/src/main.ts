import {FlowtreeNodeBackend} from './Application/FlowtreeNodeBackend.js';

/**
 * flowtree-node entry point.
 */
(async(): Promise<void> => {
    await new FlowtreeNodeBackend().start();
})();