import type {ValueTransformer} from 'typeorm';

/**
 * BIGINT columns come back as strings from mysql2: read them as numbers (Unix ms fit into 2^53).
 */
export const NumberTransformer: ValueTransformer = {
    to: (value: unknown): unknown => value,
    from: (value: unknown): number | null => value === null || value === undefined ? null : Number(value)
};

/**
 * TINYINT(1) <-> boolean.
 */
export const BoolTransformer: ValueTransformer = {
    to: (value: unknown): number => value === true ? 1 : 0,
    from: (value: unknown): boolean => Number(value) === 1
};