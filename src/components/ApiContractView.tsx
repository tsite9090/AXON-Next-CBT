import { useMemo, useState } from 'react';
import { Check, Copy, Search } from 'lucide-react';
import { API_ENDPOINTS, type ApiEndpointSpec } from '../data/blueprintData';
import { filterEndpoints } from '../utils/blueprintFilter';

const API_DOMAINS: Array<{ value: 'all' | ApiEndpointSpec['domain']; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'auth', label: 'Auth & Keamanan' },
  { value: 'exam', label: 'Exam Engine' },
  { value: 'proctoring', label: 'WebSocket Proctoring' },
  { value: 'lms', label: 'Modern LMS' },
  { value: 'analytics', label: 'Analitik & Notifikasi' },
];

const METHOD_COLOR: Record<ApiEndpointSpec['method'], string> = {
  GET: 'text-emerald-700',
  POST: 'text-blue-700',
  PATCH: 'text-amber-700',
  PUT: 'text-amber-700',
  DELETE: 'text-rose-700',
  WS: 'text-violet-700',
};

export function ApiContractView() {
  const [domain, setDomain] = useState<'all' | ApiEndpointSpec['domain']>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(API_ENDPOINTS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => filterEndpoints(API_ENDPOINTS, domain, query), [domain, query]);
  const selected = filtered.find((ep) => ep.id === selectedId) ?? filtered[0] ?? null;

  const handleCopyContract = async (ep: ApiEndpointSpec) => {
    const content = JSON.stringify(
      {
        method: ep.method,
        path: ep.path,
        auth: ep.auth,
        request: ep.requestPayload ?? null,
        response: ep.responsePayload,
      },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(ep.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 border-b border-slate-200 pb-5">
        <p className="text-xs font-medium text-blue-700">
          REST JSON · WebSocket Proctoring · Idempotent Sync
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">
          Kontrak API Inti (REST &amp; WebSocket)
        </h1>
        <p className="text-sm text-slate-600">
          Spesifikasi endpoint siklus ujian (Start, Batch Sync, Heartbeat, Submit), proctoring real-time, LMS modern, analitik terenkripsi, dan Web Push.
        </p>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {API_DOMAINS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setDomain(opt.value);
                const next = filterEndpoints(API_ENDPOINTS, opt.value, query);
                if (next.length > 0) setSelectedId(next[0].id);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                domain === opt.value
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
          <label htmlFor="api-search" className="sr-only">
            Cari endpoint API
          </label>
          <input
            id="api-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari path, metode, atau fitur..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {filtered.length === 0 || !selected ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900">Endpoint tidak ditemukan</p>
          <p className="text-xs text-slate-500">
            Coba kata kunci lain atau tampilkan semua kategori kontrak API.
          </p>
          <button
            type="button"
            onClick={() => {
              setDomain('all');
              setQuery('');
              setSelectedId(API_ENDPOINTS[0].id);
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
          >
            Reset Filter
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 rounded-lg bg-white overflow-hidden">
          {/* Endpoint List */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-100 bg-slate-50/40">
            <div className="px-4 py-2.5 text-xs text-slate-500 bg-slate-50 tabular-nums">
              {filtered.length} endpoint ditampilkan
            </div>
            {filtered.map((ep) => {
              const isSelected = ep.id === selected.id;
              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => setSelectedId(ep.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors space-y-1 ${
                    isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`font-mono text-xs font-bold w-12 shrink-0 ${METHOD_COLOR[ep.method]}`}
                    >
                      {ep.method}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                      {ep.path}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 pl-14 line-clamp-2">{ep.summary}</p>
                </button>
              );
            })}
          </div>

          {/* Endpoint Detail */}
          <div className="lg:col-span-7 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs text-slate-500">
                  {selected.domainLabel} · Auth: {selected.auth}
                </p>
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className={`font-mono text-sm font-bold ${METHOD_COLOR[selected.method]}`}>
                    {selected.method}
                  </span>
                  <h2 className="font-mono text-sm sm:text-base font-bold text-slate-950 break-all">
                    {selected.path}
                  </h2>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{selected.summary}</p>
              </div>

              <button
                type="button"
                onClick={() => handleCopyContract(selected)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {copiedId === selected.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Kontrak</span>
                  </>
                )}
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-md p-4 text-xs text-slate-700 leading-relaxed">
              <strong className="text-slate-900 font-semibold">Catatan Implementasi: </strong>
              {selected.notes}
            </div>

            {selected.requestPayload && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-900">
                  {selected.method === 'WS' ? 'Contoh Pesan Masuk (Client → Server)' : 'Request Body (JSON)'}
                </p>
                <pre className="p-4 rounded-md bg-slate-950 text-slate-100 text-xs overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
                  <code>{JSON.stringify(selected.requestPayload, null, 2)}</code>
                </pre>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-900">
                {selected.method === 'WS' ? 'Contoh Broadcast Keluar (Server → Proktor)' : 'Response Body (200 OK · JSON)'}
              </p>
              <pre className="p-4 rounded-md bg-slate-950 text-slate-100 text-xs overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
                <code>{JSON.stringify(selected.responsePayload, null, 2)}</code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
