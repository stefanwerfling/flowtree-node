import type {MigrationInterface, QueryRunner} from 'typeorm';

/**
 * Table plugin (entry plugins enabled by the admin).
 */
export class CreateTablePlugin1767000000007 implements MigrationInterface {

    public name = 'CreateTablePlugin1767000000007';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            'CREATE TABLE IF NOT EXISTS `plugin` (' +
            '  `name` varchar(214) NOT NULL,' +
            '  `enabled` tinyint(1) NOT NULL,' +
            '  `updated` bigint NOT NULL,' +
            '  PRIMARY KEY (`name`)' +
            ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('plugin', true);
    }

}