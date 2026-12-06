import { useState } from 'react';
import { ChevronDown, ChevronRight, Folder, Layers, Server, Smartphone, Database, Cpu } from 'lucide-react';
import {
  CONCURRENCY_LAYERS,
  MONOREPO_TREE,
  type MonorepoNode,
} from '../data/blueprintData';
import { flattenMonorepoNodes } from '../utils/blueprintFilter';

export function ArchitectureView() {
  const [selectedId, setSelectedId] = useState<string>('backend');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    backend: true,
    'exam-runner-vue': true,
    'portal-react': true,
  });

  const allNodes = flattenMonorepoNodes(MONOREPO_TREE);
  const selectedNode = allNodes.find((n) => n.id === selectedId) ?? MONOREPO_TREE[0];

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderNode = (node: MonorepoNode, depth = 0) => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isExpanded = Boolean(expandedIds[node.id]);
    const isSelected = selectedId === node.id;

    return (
      <div key={node.id}>
        <div
          className={`flex items-center gap-1.5 rounded-md transition-colors ${
            isSelected
              ? 'bg-blue-50 text-blue-900'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
          }`}
          style={{ paddingLeft: `${depth * 18 + 8}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleExpand(node.id)}
              aria-label={isExpanded ? `Tutup ${node.name}` : `Buka ${node.name}`}
              aria-expanded={isExpanded}
              className="p-1.5 text-slate-400 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
            >
              {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          ) : (
            <span className="w-7 shrink-0" aria-hidden="true" />
          )}
          <button
            type="button"
            onClick={() => setSelectedId(node.id)}
            className="flex-1 flex items-center gap-2.5 py-2.5 pr-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 rounded min-w-0"
          >
            <Folder className={`w-4 h-4 shrink-0 ${isSelected ? 'text-blue-700' : 'text-slate-400'}`} />
            <span className="font-mono text-xs truncate">{node.path}</span>
          </button>
        </div>

        {hasChildren && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {node.children!.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-10">
      {/* Executive Intro & Key Architecture Numbers */}
      <section className="space-y-6">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs font-medium text-blue-700 tracking-wide">
            Tahap 1 · Blueprint Arsitektur Sistem &amp; Monorepo
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">
            Ekosistem Multi-Tenant CBT Berkonkurensi Tinggi &amp; Modern LMS
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Dirancang untuk 10.000+ peserta ujian serentak lintas sekolah, bimbingan belajar, sertifikasi, dan rekrutmen dengan pemisahan frontend Vue 3 (Exam Runner offline-first) dan React 19 (Admin, Guru &amp; LMS) di atas Modular Monolith Go 1.23+.
          </p>
        </div>

        {/* Clean 4-column Key Specs Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Target Konkurensi</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-950">10.000+</p>
            <p className="text-xs text-slate-500">Peserta ujian simultan</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Navigasi Exam Runner</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-950">0 ms</p>
            <p className="text-xs text-slate-500">Single-Payload + IndexedDB</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Tipe Soal JSONB</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-950">10+ Tipe</p>
            <p className="text-xs text-slate-500">AKM, Hotspot, Audio, Code</p>
          </div>
          <div className="p-5 space-y-1">
            <p className="text-xs text-slate-500">Keamanan Nilai</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-950">AES-256</p>
            <p className="text-xs text-slate-500">GCM + HMAC-SHA256</p>
          </div>
        </div>
      </section>

      {/* Topologi Lapisan Sistem */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-950">01. Topologi Layanan &amp; Pemisahan Micro-Frontend</h2>
          <p className="text-xs text-slate-500">Edge Routing · Modular Monolith Go · Data Tier</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Layer 1: Client Applications */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center gap-2.5 text-slate-950">
              <Smartphone className="w-5 h-5 text-blue-700 shrink-0" />
              <h3 className="text-sm font-bold">Lapisan Aplikasi Klien</h3>
            </div>
            <div className="space-y-4 divide-y divide-slate-100">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">Vue.js 3 Exam Runner (/exam)</p>
                <p className="text-xs text-slate-500">Composition API · Pinia · PWA · IndexedDB</p>
                <p className="text-xs text-slate-600 leading-relaxed pt-1">
                  Khusus peserta ujian. Bundle sangat ringan (&lt;120KB gzip), navigasi 0ms, tahan putus sinyal, dilengkapi guard anti-cheat.
                </p>
              </div>
              <div className="pt-4 space-y-1">
                <p className="text-sm font-semibold text-slate-900">React 19 Admin, Guru &amp; LMS (/portal)</p>
                <p className="text-xs text-slate-500">TypeScript · TanStack Query · WebSocket</p>
                <p className="text-xs text-slate-600 leading-relaxed pt-1">
                  Dashboard pengawasan live, Bank Soal 10+ tipe, koreksi rubrik, analitik kompetensi, LMS modern, dan layar publik leaderboard.
                </p>
              </div>
            </div>
          </div>

          {/* Layer 2: Go Modular Monolith */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center gap-2.5 text-slate-950">
              <Server className="w-5 h-5 text-blue-700 shrink-0" />
              <h3 className="text-sm font-bold">Lapisan Backend Go 1.23+</h3>
            </div>
            <div className="space-y-3 text-xs text-slate-600">
              <div className="pb-3 border-b border-slate-100">
                <p className="font-semibold text-slate-900">API Gateway &amp; Core Auth</p>
                <p className="mt-0.5">Fiber v3, Rate Limiter Redis, Multi-Tenant Resolver, JWT RS256 + Refresh Rotation, Device Lock.</p>
              </div>
              <div className="pb-3 border-b border-slate-100">
                <p className="font-semibold text-slate-900">Exam Engine &amp; Auto-Grader</p>
                <p className="mt-0.5">Seeded Shuffle, Single-Payload Builder, Server Timer, Scoring Engine 10+ tipe soal, Enkripsi AES-256-GCM.</p>
              </div>
              <div className="pb-3 border-b border-slate-100">
                <p className="font-semibold text-slate-900">Real-Time Proctoring Hub</p>
                <p className="mt-0.5">WebSocket Rooms per ujian, Redis Pub/Sub lintas instance, log pelanggaran &amp; remote Lock/Extra Time.</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Modern LMS &amp; Notification Worker</p>
                <p className="mt-0.5">Kursus, materi, penugasan, forum, gamifikasi XP/Badge, serta pengiriman Web Push VAPID terjadwal.</p>
              </div>
            </div>
          </div>

          {/* Layer 3: High-Throughput Data & Workers */}
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center gap-2.5 text-slate-950">
              <Database className="w-5 h-5 text-blue-700 shrink-0" />
              <h3 className="text-sm font-bold">Lapisan Data &amp; Buffering</h3>
            </div>
            <div className="space-y-4 divide-y divide-slate-100 text-xs text-slate-600">
              <div>
                <p className="font-semibold text-slate-900">PostgreSQL 16+ (via PgBouncer)</p>
                <p className="mt-0.5 leading-relaxed">
                  Source of truth relasional + JSONB terindeks GIN. Mode transaction pooling menjaga koneksi DB tetap efisien di bawah 150 koneksi aktif.
                </p>
              </div>
              <div className="pt-4">
                <p className="font-semibold text-slate-900">Redis 7 Cluster</p>
                <p className="mt-0.5 leading-relaxed">
                  Write-Behind autosave buffer (exam:buf), distributed lock submit, rate limiting, blacklist JWT, dan Pub/Sub WebSocket Proctoring.
                </p>
              </div>
              <div className="pt-4">
                <p className="font-semibold text-slate-900">S3 / MinIO Object Storage</p>
                <p className="mt-0.5 leading-relaxed">
                  Penyimpanan terisolasi untuk gambar soal, audio speaking, materi video/PDF LMS, dan ekspor laporan PDF/Excel.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Strategi High-Concurrency */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-950">02. Strategi High-Concurrency (10.000+ Peserta Serentak)</h2>
          <p className="text-xs text-slate-500">Redis Write-Behind · Offline Sync · Anti-Race Condition</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {CONCURRENCY_LAYERS.map((layer) => (
            <div
              key={layer.id}
              className="bg-white border border-slate-200 rounded-lg p-6 space-y-3"
            >
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex items-baseline gap-2.5 min-w-0">
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">{layer.step}</span>
                  <h3 className="text-sm font-bold text-slate-950">{layer.title}</h3>
                </div>
                <span className="font-mono text-xs text-emerald-700 whitespace-nowrap shrink-0 tabular-nums">
                  {layer.metric}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{layer.mechanism}</p>
              <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                <strong className="text-slate-700 font-medium">Dampak:</strong> {layer.benefit}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Monorepo Structure Explorer */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 border-b border-slate-200 pb-3">
          <h2 className="text-lg font-bold text-slate-950">03. Struktur Folder Monorepo Bersih</h2>
          <p className="text-xs text-slate-500">Klik folder untuk melihat tanggung jawab &amp; arsitektur modul</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 rounded-lg bg-white overflow-hidden">
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 p-4 space-y-1 bg-slate-50/50">
            <div className="flex items-center gap-2 px-2 pb-2 mb-2 border-b border-slate-200 text-xs font-semibold text-slate-700">
              <Layers className="w-4 h-4 text-slate-500" />
              <span>axon-edtech-platform/</span>
            </div>
            {MONOREPO_TREE.map((node) => renderNode(node))}
          </div>

          <div className="lg:col-span-7 p-6 space-y-5">
            <div className="space-y-1.5 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2 text-xs text-blue-700 font-mono">
                <Cpu className="w-3.5 h-3.5" />
                <span>{selectedNode.path}</span>
              </div>
              <h3 className="text-base font-bold text-slate-950">{selectedNode.name}</h3>
              <p className="text-xs text-slate-500">{selectedNode.stack}</p>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">{selectedNode.summary}</p>

            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-900">Tanggung Jawab Utama</h4>
              <ul className="space-y-2.5">
                {selectedNode.details.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-600 leading-relaxed">
                    <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                      0{idx + 1}.
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
