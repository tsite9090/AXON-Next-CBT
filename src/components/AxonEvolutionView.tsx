import { useState } from 'react';
import { ArrowRight, Check, Copy, Download, Flame, Layers, Zap } from 'lucide-react';
import {
  ETL_MAPPING_STEPS,
  INDEX_PRUNING_SPECS,
  REDIS_OFFLOAD_SPECS,
  STEP_BY_STEP_MODULES,
} from '../data/axonEvolutionData';
import { ETL_MIGRATION_SQL } from '../data/sqlSchema';

export function AxonEvolutionView({ onDownloadSql }: { onDownloadSql: () => void }) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedModCode, setSelectedModCode] = useState<string>(STEP_BY_STEP_MODULES[0].code);

  const activeMod =
    STEP_BY_STEP_MODULES.find((m) => m.code === selectedModCode) ?? STEP_BY_STEP_MODULES[0];

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleDownloadEtl = () => {
    const blob = new Blob([ETL_MIGRATION_SQL], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '002_etl_from_db_axon.sql';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-10">
      {/* Header */}
      <section className="space-y-6">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs font-medium text-blue-700">
            Evolusi Produksi MySQL db_axon (23 Tabel) → PostgreSQL V2 + Redis 7 + Go + Vue 3 + React 19
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">
            Upgrade Skema db_axon Menjadi Platform CBT &amp; Modern LMS Multi-Tenant
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Mempertahankan seluruh keunggulan produksi db_axon (Waiting Room, Device Lock, Cheat Logs, Live TV Display Tokens, Distribusi Tipe/Kesulitan, Riwayat Kelas) sambil menyatukan Unified Auth + RBAC, memangkas indeks redundan, memindahkan tabel ephemeral ke Redis, dan menambahkan 11 tipe soal JSONB + Modern LMS.
          </p>
        </div>

        {/* Quantitative Impact Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Tabel Dipindah ke Redis</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-950">5 Tabel</p>
            <p className="text-xs text-slate-500">Waiting Room, Online, Cache, Sessions</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Pemangkasan Indeks</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700">13 → 3</p>
            <p className="text-xs text-slate-500">Pada exam_participants</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Upgrade Tipe Soal</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-950">6 → 11</p>
            <p className="text-xs text-slate-500">AKM + Ordering, Hotspot, Audio, Code</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Password Lama Siswa</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-blue-700">100% Utuh</p>
            <p className="text-xs text-slate-500">Normalisasi bcrypt $2y$ → $2a$</p>
          </div>
        </div>
      </section>

      {/* 1. Tabel db_axon yang Dipindahkan ke Redis */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-blue-700" />
            <h2 className="text-lg font-bold text-slate-950">
              01. Tabel db_axon yang Dipindahkan ke Redis &amp; Desain Key
            </h2>
          </div>
          <p className="text-xs text-slate-500">Eliminasi write-storm SQL saat pembukaan ujian</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 w-52">Tabel Lama db_axon</th>
                <th className="py-3 px-4 w-52">Struktur &amp; TTL Redis</th>
                <th className="py-3 px-4 w-72">Pola Key Redis</th>
                <th className="py-3 px-4">Alasan Arsitektural</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {REDIS_OFFLOAD_SPECS.map((item) => (
                <tr key={item.legacyTable} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4 align-top font-mono font-semibold text-slate-950">
                    {item.legacyTable}
                  </td>
                  <td className="py-3.5 px-4 align-top space-y-1">
                    <p className="font-semibold text-slate-800">{item.redisStructure}</p>
                    <p className="text-slate-500">{item.ttlPolicy}</p>
                  </td>
                  <td className="py-3.5 px-4 align-top font-mono text-[11px] text-blue-800 break-words">
                    {item.keyPattern}
                  </td>
                  <td className="py-3.5 px-4 align-top text-slate-600 leading-relaxed">
                    {item.rationale}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Audit Pemangkasan Indeks Redundan */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-blue-700" />
            <h2 className="text-lg font-bold text-slate-950">
              02. Audit Pemangkasan Indeks Redundan untuk Autosave Super Cepat
            </h2>
          </div>
          <button
            type="button"
            onClick={onDownloadSql}
            className="text-xs font-medium text-blue-700 hover:underline self-start sm:self-auto"
          >
            Unduh 001_v2_axon_schema.sql
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 w-56">Evolusi Tabel</th>
                <th className="py-3 px-4 w-32 text-right">Indeks Lama → V2</th>
                <th className="py-3 px-4">Indeks Redundan yang Dipangkas</th>
                <th className="py-3 px-4 w-56">Dampak Penulisan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {INDEX_PRUNING_SPECS.map((spec) => (
                <tr key={spec.legacyTable} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4 align-top font-mono">
                    <span className="text-slate-500">{spec.legacyTable}</span>
                    <div className="flex items-center gap-1 text-slate-950 font-semibold mt-0.5">
                      <ArrowRight className="w-3 h-3 text-blue-700 shrink-0" />
                      <span>{spec.v2Table}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums font-bold text-emerald-700">
                    {spec.beforeCount} → {spec.afterCount}
                  </td>
                  <td className="py-3.5 px-4 align-top text-slate-600 leading-relaxed">
                    {spec.removedRedundancies}
                  </td>
                  <td className="py-3.5 px-4 align-top font-medium text-slate-900">
                    {spec.writeGain}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Strategi & Skrip Migrasi ETL */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              03. Strategi &amp; Skrip ETL Migrasi Data (db_axon → PostgreSQL V2)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              6 langkah deterministik via schema staging legacy_axon dengan pelestarian password bcrypt &amp; isolasi kunci jawaban
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopy('etl', ETL_MIGRATION_SQL)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap"
            >
              {copiedKey === 'etl' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>ETL Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin SQL ETL</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadEtl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh 002_etl.sql</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ETL_MAPPING_STEPS.map((item) => (
            <div key={item.step} className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-xs font-bold text-blue-700 tabular-nums">{item.step}</span>
                <p className="font-mono text-xs font-semibold text-slate-950 break-words">
                  {item.sourceTables} → {item.targetTables}
                </p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{item.transformationRule}</p>
              <p className="text-xs text-emerald-800 pt-2 border-t border-slate-100">
                <strong className="font-medium">Jaminan Migrasi:</strong> {item.zeroDowntimeNote}
              </p>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs">
            <span className="font-mono font-semibold text-slate-900">
              database/migrations/002_etl_from_db_axon.sql
            </span>
            <span className="text-slate-500">Idempoten · ON CONFLICT SAFE</span>
          </div>
          <pre className="p-5 bg-slate-950 text-slate-100 text-xs overflow-x-auto max-h-96 leading-relaxed">
            <code>{ETL_MIGRATION_SQL}</code>
          </pre>
        </div>
      </section>

      {/* 4. Urutan Step-by-Step Pembangunan Modul */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
          <Layers className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="text-base font-bold text-slate-950">
              04. Urutan Step-by-Step Modul Pembangunan (Modul 1 – Modul 5)
            </h2>
            <p className="text-xs text-slate-500">
              Klik modul untuk melihat ruang lingkup &amp; salin perintah eksekusi tahap berikutnya
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-2">
            {STEP_BY_STEP_MODULES.map((mod) => {
              const active = mod.code === activeMod.code;
              return (
                <button
                  key={mod.code}
                  type="button"
                  onClick={() => setSelectedModCode(mod.code)}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                    active
                      ? 'border-blue-700 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-blue-700">{mod.order}</span>
                    <span className="text-slate-500">{mod.dependsOn}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-950 mt-1">{mod.title}</p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4 bg-slate-50/40">
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="font-mono text-xs font-semibold text-blue-700">
                  {activeMod.order} · {activeMod.stack}
                </p>
                <h3 className="text-base font-bold text-slate-950">{activeMod.title}</h3>
              </div>
              <ul className="space-y-2">
                {activeMod.scope.map((line, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs sm:text-sm text-slate-700 leading-relaxed">
                    <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">0{i + 1}.</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-mono text-xs text-slate-800 truncate">{activeMod.promptCommand}</p>
              <button
                type="button"
                onClick={() => handleCopy('mod', activeMod.promptCommand)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                {copiedKey === 'mod' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Perintah Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Perintah {activeMod.order}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
