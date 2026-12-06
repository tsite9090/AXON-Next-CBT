import type {
  ApiEndpointSpec,
  JsonbQuestionTypeSpec,
  MonorepoNode,
  TableSpec,
} from '../data/blueprintData';

export interface SqlSchemaStats {
  tableCount: number;
  enumCount: number;
  indexCount: number;
  lineCount: number;
}

export function parseSqlSchemaStats(sql: string): SqlSchemaStats {
  const tableMatches = sql.match(/CREATE TABLE\s+[a-z0-9_]+/gi) ?? [];
  const enumMatches = sql.match(/CREATE TYPE\s+[a-z0-9_]+\s+AS ENUM/gi) ?? [];
  const indexMatches = sql.match(/CREATE INDEX\s+[a-z0-9_]+/gi) ?? [];
  const lineCount = sql.trim() === '' ? 0 : sql.split(/\r?\n/).length;

  return {
    tableCount: tableMatches.length,
    enumCount: enumMatches.length,
    indexCount: indexMatches.length,
    lineCount,
  };
}

export function filterTables(
  tables: TableSpec[],
  domain: 'all' | TableSpec['domain'],
  query: string
): TableSpec[] {
  const normalized = query.trim().toLowerCase();
  return tables.filter((table) => {
    const matchesDomain = domain === 'all' || table.domain === domain;
    if (!matchesDomain) return false;
    if (!normalized) return true;
    return (
      table.name.toLowerCase().includes(normalized) ||
      table.purpose.toLowerCase().includes(normalized) ||
      table.keyColumns.some((col) => col.toLowerCase().includes(normalized))
    );
  });
}

export function filterEndpoints(
  endpoints: ApiEndpointSpec[],
  domain: 'all' | ApiEndpointSpec['domain'],
  query: string
): ApiEndpointSpec[] {
  const normalized = query.trim().toLowerCase();
  return endpoints.filter((ep) => {
    const matchesDomain = domain === 'all' || ep.domain === domain;
    if (!matchesDomain) return false;
    if (!normalized) return true;
    return (
      ep.path.toLowerCase().includes(normalized) ||
      ep.method.toLowerCase().includes(normalized) ||
      ep.summary.toLowerCase().includes(normalized) ||
      ep.notes.toLowerCase().includes(normalized)
    );
  });
}

export function flattenMonorepoNodes(nodes: MonorepoNode[]): MonorepoNode[] {
  const flat: MonorepoNode[] = [];
  for (const node of nodes) {
    flat.push(node);
    if (node.children && node.children.length > 0) {
      flat.push(...flattenMonorepoNodes(node.children));
    }
  }
  return flat;
}

export function validateQuestionTypeCoverage(
  questionTypes: JsonbQuestionTypeSpec[]
): { complete: boolean; total: number; missingCategories: string[] } {
  const requiredIds = [
    'single_choice',
    'multiple_response',
    'true_false_matrix',
    'matching_pairs',
    'short_answer',
    'essay_rubric',
    'ordering_sequence',
    'image_hotspot',
    'audio_speaking',
    'math_code',
  ];
  const presentIds = new Set(questionTypes.map((item) => item.id));
  const missingCategories = requiredIds.filter((id) => !presentIds.has(id));
  return {
    complete: missingCategories.length === 0,
    total: questionTypes.length,
    missingCategories,
  };
}
