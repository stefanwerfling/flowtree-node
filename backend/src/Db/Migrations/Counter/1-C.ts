import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table counter: counters shared by the processes of a tenant (SharedCounter entry).
 */
export class CreateTableCounter1767000000014 implements MigrationInterface {

    public name = 'CreateTableCounter1767000000014';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `counter` (' +
            '  `tenant` varchar(128) NOT NULL DEFAULT \'\',' +
            '  `name` varchar(128) NOT NULL,' +
            '  `value` double NOT NULL,' +
            '  `updated` bigint NOT NULL,' +
            '  PRIMARY KEY (`tenant`, `name`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('counter', true);
    }

}