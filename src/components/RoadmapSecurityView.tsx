import { useState } from 'react';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import {
  ROADMAP_PHASES,
  SECURITY_PILLARS,
  STARTER_MODULES,
} from '../data/blueprintData';

export function RoadmapSecurityView() {
  const [selectedModuleId, setSelectedModuleId] = useState<string>(STARTER_MODULES[0].id);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const activeModule =
    STARTER_MODULES.find((m) => m.id === selectedModuleId) ?? STARTER_MODULES[0];

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(activeModule.promptTemplate);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setCopiedPrompt(false);
    }
  };

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="space-y-1.5 border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-blue-700">
          Keamanan Zero-Trust · Enkripsi Nilai · Rencana Eksekusi 12 Minggu
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">
          Integritas Keamanan &amp; Roadmap Implementasi Fase 1–4
        </h1>
        <p className="text-sm text-slate-600">
          Standar perlindungan data nilai siswa, anti-kecurangan real-time, serta tahapan pengerjaan terukur dari fondasi Go hingga produksi penuh.
        </p>
      </div>

      {/* Security Pillars */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <ShieldCheck className="w-5 h-5 text-blue-700" />
          <h2 className="text-lg font-bold text-slate-950">01. Pilar Keamanan &amp; Enkripsi Data Nilai</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {SECURITY_PILLARS.map((pillar) => (
            <div
              key={pillar.id}
              className="bg-white border border-slate-200 rounded-lg p-6 space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-950">{pillar.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{pillar.mechanism}</p>
              <div className="pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-500">
                <p>
                  <strong className="text-slate-700 font-medium">Penegakan:</strong> {pillar.enforcement}
                </p>
                <p>
                  <strong className="text-slate-700 font-medium">Target Proteksi:</strong> {pillar.protectionTarget}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Roadmap Phases 1-4 */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-950">02. Roadmap Implementasi Bertahap (Fase 1 – Fase 4)</h2>
          <p className="text-xs text-slate-500">Total estimasi 12 minggu · Rilis inkremental siap uji beban</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {ROADMAP_PHASES.map((phase) => (
            <div
              key={phase.phase}
              className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-blue-700">{phase.phase}</span>
                  <span className="font-mono text-slate-500 tabular-nums">{phase.duration}</span>
                </div>
                <h3 className="text-base font-bold text-slate-950">{phase.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{phase.focus}</p>
                <ul className="space-y-2 pt-1">
                  {phase.deliverables.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                      <span className="font-mono text-slate-400 tabular-nums">0{idx + 1}.</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <p className="text-xs text-emerald-800 pt-3 border-t border-slate-100">
                <strong className="font-semibold">Kriteria Selesai:</strong> {phase.exitCriteria}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Module Kickoff Selector */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-950">
            03. Pilih Modul Pertama untuk Generasi Kode (Tahap 2)
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Pilih salah satu modul di bawah ini lalu salin perintahnya atau tulis langsung di chat untuk mulai membangun kode produksi.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {STARTER_MODULES.map((mod) => {
            const active = mod.id === activeModule.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setSelectedModuleId(mod.id)}
                className={`text-left p-4 rounded-lg border transition-colors space-y-2 ${
                  active
                    ? 'border-blue-700 bg-blue-50/60'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <p className="text-sm font-bold text-slate-950">{mod.title}</p>
                <p className="font-mono text-[11px] text-blue-700">{mod.stack}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{mod.description}</p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Perintah siap kirim untuk Tahap 2:</p>
            <p className="font-mono text-xs font-medium text-slate-900 truncate mt-0.5">
              {activeModule.promptTemplate}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyPrompt}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedPrompt ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Perintah Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Perintah Modul</span>
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  );
}
