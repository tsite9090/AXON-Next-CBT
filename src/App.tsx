import { useState } from 'react';
import {
  Database,
  Download,
  FileCode2,
  GitBranch,
  Layers,
  Menu,
  Server,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Stage1WorkbenchView } from './components/Stage1WorkbenchView';
import { AxonEvolutionView } from './components/AxonEvolutionView';
import { ArchitectureView } from './components/ArchitectureView';
import { DatabaseSchemaView } from './components/DatabaseSchemaView';
import { ApiContractView } from './components/ApiContractView';
import { RoadmapSecurityView } from './components/RoadmapSecurityView';
import { FULL_SQL_SCHEMA } from './data/sqlSchema';

type NavSection = 'stage1' | 'evolution' | 'architecture' | 'database' | 'api' | 'roadmap';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  breadcrumb: string;
  icon: typeof Layers;
}> = [
  {
    id: 'stage1',
    label: 'Tahap 1: Core Backend',
    breadcrumb: 'Tahap 1: Core Backend Go, Auth & Crypto Lab',
    icon: Server,
  },
  {
    id: 'evolution',
    label: 'Evolusi db_axon → V2',
    breadcrumb: 'Evolusi db_axon, Redis Offload & ETL',
    icon: GitBranch,
  },
  {
    id: 'architecture',
    label: 'Arsitektur & Monorepo',
    breadcrumb: 'Arsitektur Sistem & Monorepo',
    icon: Layers,
  },
  {
    id: 'database',
    label: 'Skema V2 & 11 Soal',
    breadcrumb: 'PostgreSQL V2 & 11 Tipe Soal JSONB',
    icon: Database,
  },
  {
    id: 'api',
    label: 'API & Waiting Room',
    breadcrumb: 'REST, Waiting Room & WebSocket',
    icon: FileCode2,
  },
  {
    id: 'roadmap',
    label: 'Keamanan & Roadmap',
    breadcrumb: 'Keamanan & Roadmap Fase 1–4',
    icon: ShieldCheck,
  },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('stage1');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];

  const handleDownloadSql = () => {
    const blob = new Blob([FULL_SQL_SCHEMA], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '001_v2_axon_schema.sql';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSelectSection = (id: NavSection) => {
    setActiveSection(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Tutup menu navigasi"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-slate-950/40 z-30 lg:hidden"
        />
      )}

      {/* Sidebar Workspace Navigation (256px) */}
      <aside
        className={`h-screen w-64 bg-white border-r border-slate-200 flex-col justify-between shrink-0 ${
          mobileMenuOpen
            ? 'flex fixed inset-y-0 left-0 z-40 shadow-xl'
            : 'hidden lg:flex lg:sticky lg:top-0'
        }`}
      >
        <div className="flex flex-col">
          {/* Brand */}
          <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                handleSelectSection('stage1');
              }}
              className="text-base font-extrabold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              AXON EdTech
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu"
              className="p-2 text-slate-500 hover:text-slate-900 lg:hidden"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="Navigasi Blueprint" className="p-4 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Quiet Stack Summary Footer in Sidebar */}
        <div className="p-5 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">Tahap 1 · Selesai</p>
          <p>Go 1.23 · Vue 3 · React 19</p>
          <p>PostgreSQL 16 · Redis 7 · AES-256</p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div id="top" className="flex-1 flex flex-col min-w-0">
        {/* Contextual Top Header Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="p-2 -ml-2 text-slate-600 hover:text-slate-950 lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">AXON V2</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{currentNav.breadcrumb}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadSql}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh SQL Migrasi</span>
          </button>
        </header>

        {/* Active Section Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-8">
          {activeSection === 'stage1' && <Stage1WorkbenchView />}
          {activeSection === 'evolution' && <AxonEvolutionView onDownloadSql={handleDownloadSql} />}
          {activeSection === 'architecture' && <ArchitectureView />}
          {activeSection === 'database' && <DatabaseSchemaView onDownloadSql={handleDownloadSql} />}
          {activeSection === 'api' && <ApiContractView />}
          {activeSection === 'roadmap' && <RoadmapSecurityView />}
        </main>
      </div>
    </div>
  );
}
