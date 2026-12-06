import { useMemo, useState } from 'react';
import { Check, Copy, Download, Search } from 'lucide-react';
import {
  JSONB_QUESTION_TYPES,
  TABLE_CATALOG,
  type TableSpec,
} from '../data/blueprintData';
import { FULL_SQL_SCHEMA } from '../data/sqlSchema';
import { filterTables, parseSqlSchemaStats } from '../utils/blueprintFilter';

type SchemaSubTab = 'tables' | 'jsonb' | 'sql';

const DOMAIN_OPTIONS: Array<{ value: 'all' | TableSpec['domain']; label: string }> = [
  { value: 'all', label: 'Semua Domain' },
  { value: 'tenant-auth', label: 'Multi-Tenant & Auth' },
  { value: 'question-bank', label: 'Bank Soal JSONB' },
  { value: 'lms', label: 'Modern LMS' },
  { value: 'exam-proctor', label: 'Ujian & Proctoring' },
  { value: 'analytics-notify', label: 'Analitik & Notifikasi' },
];

export function DatabaseSchemaView({ onDownloadSql }: { onDownloadSql: () => void }) {
  const [subTab, setSubTab] = useState<SchemaSubTab>('tables');
  const [domainFilter, setDomainFilter] = useState<'all' | TableSpec['domain']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(JSONB_QUESTION_TYPES[0].id);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const sqlStats = useMemo(() => parseSqlSchemaStats(FULL_SQL_SCHEMA), []);
  const filteredTables = useMemo(
    () => filterTables(TABLE_CATALOG, domainFilter, searchQuery),
    [domainFilter, searchQuery]
  );

  const selectedQuestion =
    JSONB_QUESTION_TYPES.find((q) => q.id === selectedQuestionId) ?? JSONB_QUESTION_TYPES[0];

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-700">
            PostgreSQL 16+ · Multi-Tenant · JSONB GIN · AES-256-GCM
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">
            Desain Skema Database &amp; 10+ Tipe Soal JSONB
          </h1>
          <p className="text-sm text-slate-600 tabular-nums">
            {sqlStats.tableCount} tabel relasional · {sqlStats.enumCount} tipe ENUM · {sqlStats.indexCount} indeks performa · {sqlStats.lineCount} baris SQL siap migrasi
          </p>
        </div>

        {/* Segmented Sub-Tab Controls */}
        <div
          role="tablist"
          aria-label="Tampilan skema database"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start md:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'tables'}
            onClick={() => setSubTab('tables')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'tables'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Katalog Tabel
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'jsonb'}
            onClick={() => setSubTab('jsonb')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'jsonb'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            10 Tipe Soal JSONB
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'sql'}
            onClick={() => setSubTab('sql')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'sql'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            SQL Lengkap
          </button>
        </div>
      </div>

      {/* TAB 1: TABLE CATALOG */}
      {subTab === 'tables' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {DOMAIN_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDomainFilter(opt.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    domainFilter === opt.value
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-950'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="table-search" className="sr-only">
                Cari tabel atau kolom
              </label>
              <input
                id="table-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari tabel, kolom, atau fungsi..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {filteredTables.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900">Tidak ada tabel yang cocok</p>
              <p className="text-xs text-slate-500">
                Ubah kata kunci pencarian atau pilih domain lain untuk melihat seluruh skema PostgreSQL.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDomainFilter('all');
                  setSearchQuery('');
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
              >
                Reset Filter
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-56">Tabel PostgreSQL</th>
                    <th className="py-3 px-4 w-40">Domain</th>
                    <th className="py-3 px-4">Peran &amp; Kolom Kunci</th>
                    <th className="py-3 px-4 w-64">Indeks &amp; Integritas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {filteredTables.map((table) => (
                    <tr key={table.name} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 align-top font-mono text-xs font-semibold text-slate-950">
                        {table.name}
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs text-slate-500 whitespace-nowrap">
                        {table.domainLabel}
                      </td>
                      <td className="py-3.5 px-4 align-top space-y-1.5">
                        <p className="text-xs text-slate-700 leading-relaxed">{table.purpose}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {table.keyColumns.join(' · ')}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top font-mono text-[11px] text-slate-600">
                        {table.indexesOrConstraints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 10+ JSONB QUESTION TYPES */}
      {subTab === 'jsonb' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 rounded-lg bg-white overflow-hidden">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-100 bg-slate-50/40">
            {JSONB_QUESTION_TYPES.map((q) => {
              const active = q.id === selectedQuestion.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSelectedQuestionId(q.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors flex items-start gap-3 ${
                    active
                      ? 'bg-blue-50/90 text-blue-950'
                      : 'text-slate-700 hover:bg-slate-100/70'
                  }`}
                >
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums mt-0.5">
                    {q.index}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold truncate">{q.label}</p>
                    <p className="text-xs text-slate-500">
                      {q.category} · <span className="font-mono">{q.enumCode}</span>
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="space-y-1">
                <p className="text-xs text-slate-500">
                  {selectedQuestion.category} · {selectedQuestion.gradingMode}
                </p>
                <h2 className="text-lg font-bold text-slate-950">
                  {selectedQuestion.index}. {selectedQuestion.label}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">{selectedQuestion.description}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    'jsonb',
                    JSON.stringify(
                      {
                        q_type: selectedQuestion.enumCode,
                        content_json: selectedQuestion.contentJson,
                        answer_key_json: selectedQuestion.answerKeyJson,
                        scoring_rule_json: selectedQuestion.scoringRuleJson,
                      },
                      null,
                      2
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {copiedKey === 'jsonb' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin JSONB</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-900">content_json</span>
                  <span className="text-emerald-700">Dikirim ke Exam Runner Vue 3</span>
                </div>
                <pre className="p-4 rounded-md bg-slate-950 text-slate-100 text-xs overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
                  <code>{JSON.stringify(selectedQuestion.contentJson, null, 2)}</code>
                </pre>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-slate-900">answer_key_json</span>
                    <span className="text-rose-700">Terisolasi di Server Go</span>
                  </div>
                  <pre className="p-4 rounded-md bg-slate-950 text-slate-100 text-xs overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
                    <code>{JSON.stringify(selectedQuestion.answerKeyJson, null, 2)}</code>
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-slate-900">scoring_rule_json</span>
                    <span className="text-slate-500">Aturan Auto-Grader</span>
                  </div>
                  <pre className="p-4 rounded-md bg-slate-950 text-slate-100 text-xs overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
                    <code>{JSON.stringify(selectedQuestion.scoringRuleJson, null, 2)}</code>
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FULL SQL MIGRATION */}
      {subTab === 'sql' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
            <div className="space-y-0.5">
              <p className="font-mono text-xs font-semibold text-slate-900">
                database/migrations/001_v2_axon_schema.sql
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {sqlStats.tableCount} tabel · {sqlStats.enumCount} enum · {sqlStats.lineCount} baris · PostgreSQL 16+
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('sql', FULL_SQL_SCHEMA)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                {copiedKey === 'sql' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>SQL Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin SQL</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onDownloadSql}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh .sql</span>
              </button>
            </div>
          </div>

          <pre className="p-5 bg-slate-950 text-slate-100 text-xs overflow-x-auto max-h-[620px] leading-relaxed">
            <code>{FULL_SQL_SCHEMA}</code>
          </pre>
        </div>
      )}
    </div>
  );
}
