import rawV2SqlSchema from '../../database/migrations/001_v2_axon_schema.sql?raw';
import rawEtlSql from '../../database/migrations/002_etl_from_db_axon.sql?raw';

export const FULL_SQL_SCHEMA: string = rawV2SqlSchema;
export const ETL_MIGRATION_SQL: string = rawEtlSql;
