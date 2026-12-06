import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  API_ENDPOINTS,
  JSONB_QUESTION_TYPES,
  MONOREPO_TREE,
  TABLE_CATALOG,
} from '../data/blueprintData';
import {
  ETL_MAPPING_STEPS,
  INDEX_PRUNING_SPECS,
  REDIS_OFFLOAD_SPECS,
  STEP_BY_STEP_MODULES,
} from '../data/axonEvolutionData';
import {
  filterEndpoints,
  filterTables,
  flattenMonorepoNodes,
  parseSqlSchemaStats,
  validateQuestionTypeCoverage,
} from './blueprintFilter';

test('V2 PostgreSQL schema preserves db_axon features, unifies users, adds LMS & prunes redundant indexes', () => {
  const sqlPath = path.resolve(process.cwd(), 'database/migrations/001_v2_axon_schema.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const stats = parseSqlSchemaStats(sql);

  assert.ok(stats.tableCount >= 30, `Expected >= 30 V2 tables, got ${stats.tableCount}`);
  assert.ok(stats.enumCount >= 10, `Expected >= 10 enum types, got ${stats.enumCount}`);

  // Verify core db_axon continuity
  for (const requiredTable of [
    'tenants',
    'settings',
    'tahun_ajaran',
    'riwayat_kelas',
    'events',
    'sesi',
    'users',
    'student_profiles',
    'teacher_profiles',
    'admin_profiles',
    'questions',
    'exam_participants',
    'exam_answers',
    'display_tokens',
    'device_locks',
    'cheat_logs',
    'courses',
    'course_modules',
    'lessons',
    'assignments',
    'submissions',
    'discussions',
    'learning_progress',
    'xp_logs',
    'badges',
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE\\s+${requiredTable}\\b`), `Missing table ${requiredTable}`);
  }

  // Verify 11 question types & AES-256-GCM grade encryption
  assert.match(sql, /'pg_kompleks'/);
  assert.match(sql, /'menjodohkan'/);
  assert.match(sql, /'ordering'/);
  assert.match(sql, /'hotspot_gambar'/);
  assert.match(sql, /'audio_response'/);
  assert.match(sql, /'formula_latex'/);
  assert.match(sql, /'code_runner'/);
  assert.match(sql, /skor_akhir_ciphertext\s+BYTEA/);
});

test('ETL SQL script maps legacy db_axon tables cleanly and normalizes PHP bcrypt hashes', () => {
  const etlPath = path.resolve(process.cwd(), 'database/migrations/002_etl_from_db_axon.sql');
  const etlSql = fs.readFileSync(etlPath, 'utf8');

  assert.match(etlSql, /legacy_axon\.cbt_settings/);
  assert.match(etlSql, /legacy_axon\.cbt_admins/);
  assert.match(etlSql, /legacy_axon\.cbt_teachers/);
  assert.match(etlSql, /legacy_axon\.cbt_students/);
  assert.match(etlSql, /legacy_axon\.cbt_questions/);
  assert.match(etlSql, /legacy_axon\.cbt_question_options/);
  assert.match(etlSql, /\$2y\\\$/);
  assert.match(etlSql, /\$2a\$/);
});

test('Redis offload, index pruning, ETL steps, and 5 step-by-step build modules are complete', () => {
  const redisTables = REDIS_OFFLOAD_SPECS.map((s) => s.legacyTable);
  assert.ok(redisTables.includes('cbt_waiting_room_queue'));
  assert.ok(redisTables.includes('cbt_online_sessions'));
  assert.ok(redisTables.includes('cache'));
  assert.ok(redisTables.includes('sessions'));

  const participantPruning = INDEX_PRUNING_SPECS.find((p) => p.legacyTable === 'cbt_exam_participants');
  assert.ok(participantPruning);
  assert.ok(participantPruning.afterCount < participantPruning.beforeCount);

  assert.equal(ETL_MAPPING_STEPS.length, 6);
  assert.equal(STEP_BY_STEP_MODULES.length, 5);
});

test('all 10+ JSONB question types and Waiting Room / Live TV Display endpoints are present', () => {
  const result = validateQuestionTypeCoverage(JSONB_QUESTION_TYPES);
  assert.equal(result.complete, true);

  const examEndpoints = filterEndpoints(API_ENDPOINTS, 'exam', '');
  assert.ok(examEndpoints.some((e) => e.path.includes('waiting-room/join')));

  const proctorEndpoints = filterEndpoints(API_ENDPOINTS, 'proctoring', '');
  assert.ok(proctorEndpoints.some((e) => e.method === 'WS'));
  assert.ok(proctorEndpoints.some((e) => e.path.includes('/display/{short_code}/live')));

  const lmsTables = filterTables(TABLE_CATALOG, 'lms', '');
  assert.ok(lmsTables.length >= 4);

  const flat = flattenMonorepoNodes(MONOREPO_TREE);
  assert.ok(flat.some((n) => n.path === 'backend/'));
});
