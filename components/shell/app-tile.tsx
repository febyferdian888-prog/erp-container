import type { AppEntry, AppKey } from "@/lib/navigation";

const soft = { fill: "currentColor", opacity: 0.38, stroke: "none" } as const;

const GLYPH: Record<AppKey, React.ReactNode> = {
  ringkasan: (
    <>
      <path d="M4 17a8 8 0 1 1 16 0z" {...soft} />
      <path d="M4 17a8 8 0 1 1 16 0M12 17l4-5.5" />
      <circle cx="12" cy="17" r="1.7" fill="currentColor" stroke="none" />
    </>
  ),
  penjualan: (
    <>
      <path d="M12.8 3.8H19a1.3 1.3 0 0 1 1.3 1.3v6.2l-8.4 8.4a1.7 1.7 0 0 1-2.4 0l-5.1-5.1a1.7 1.7 0 0 1 0-2.4z" {...soft} />
      <path d="M12.8 3.8H19a1.3 1.3 0 0 1 1.3 1.3v6.2l-8.4 8.4a1.7 1.7 0 0 1-2.4 0l-5.1-5.1a1.7 1.7 0 0 1 0-2.4z" />
      <circle cx="16" cy="8.1" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  pengadaan: (
    <>
      <rect x="3.5" y="12.5" width="8" height="8" rx="1" {...soft} />
      <rect x="12.5" y="12.5" width="8" height="8" rx="1" {...soft} />
      <rect x="8" y="3.5" width="8" height="8" rx="1" />
      <path d="M12 3.5v3M3.5 12.5h8v8h-8zM12.5 12.5h8v8h-8zM7.5 12.5v2.6M16.5 12.5v2.6" />
    </>
  ),
  gudang: (
    <>
      <path d="M3.4 9.6 12 4.2l8.6 5.4v10.6H3.4z" {...soft} />
      <path d="M3.4 20.2V9.6L12 4.2l8.6 5.4v10.6M7.4 20.2v-7.4h9.2v7.4M7.4 16.4h9.2" />
    </>
  ),
  operasional: (
    <>
      <rect x="3" y="11.5" width="18" height="8.5" rx="1" {...soft} />
      <path d="M12 2.8v3.4M12 6.2 5.6 11.5h12.8zM3 11.5h18V20H3zM7.5 14v3.5M12 14v3.5M16.5 14v3.5" />
    </>
  ),
  keuangan: (
    <>
      <rect x="2.8" y="5.5" width="16" height="10.5" rx="1.4" {...soft} />
      <path d="M13 16H4.2a1.4 1.4 0 0 1-1.4-1.4V6.9a1.4 1.4 0 0 1 1.4-1.4h13.2a1.4 1.4 0 0 1 1.4 1.4v4" />
      <circle cx="10.8" cy="10.7" r="2.3" />
      <circle cx="17.6" cy="16.6" r="3.9" fill="currentColor" stroke="none" />
    </>
  ),
  sdm: (
    <>
      <circle cx="16.8" cy="9.2" r="2.7" {...soft} />
      <path d="M15.4 14.2c3.2-.4 5.3 1.5 5.8 5h-4.6z" {...soft} />
      <circle cx="9" cy="8" r="3.4" />
      <path d="M2.8 19.4c.5-3.6 2.9-5.6 6.2-5.6s5.7 2 6.2 5.6z" />
    </>
  ),
  laporan: (
    <>
      <path d="M3.8 14h3.9v6.2H3.8zM10 11.2h3.9v9H10zM16.3 8.6h3.9v11.6h-3.9z" {...soft} />
      <path d="M3.8 20.2h16.4M4.2 10l5.6-4 3.6 2.2 6-5" />
    </>
  ),
  approval: (
    <>
      <path d="M5.2 11.4h13.6a1.2 1.2 0 0 1 1.2 1.2v3.2H4v-3.2a1.2 1.2 0 0 1 1.2-1.2z" {...soft} />
      <path d="M9.4 11.4c1-1.6.2-2.6-.2-3.9a2.9 2.9 0 1 1 5.6 0c-.4 1.3-1.2 2.3-.2 3.9M4 15.8v-3.2a1.2 1.2 0 0 1 1.2-1.2h13.6a1.2 1.2 0 0 1 1.2 1.2v3.2zM5 19.8h14" />
    </>
  ),
  pengaturan: (
    <>
      <path d="M3.8 6.8h8.4M17 6.8h3.2M3.8 12h2.4M11 12h9.2M3.8 17.2h7.4M16 17.2h4.2" />
      <circle cx="14.6" cy="6.8" r="2.3" fill="currentColor" stroke="none" />
      <circle cx="8.6" cy="12" r="2.3" fill="currentColor" stroke="none" />
      <circle cx="13.6" cy="17.2" r="2.3" fill="currentColor" stroke="none" />
    </>
  ),
};

export function AppTile({ app, size = 56 }: { app: Pick<AppEntry, "key" | "color">; size?: number }) {
  const style = { "--tile": app.color, width: size, height: size, borderRadius: Math.max(6, Math.round(size * 0.24)) } as React.CSSProperties;
  return (
    <span className="tile" style={style} aria-hidden="true">
      <svg width={Math.round(size * 0.6)} height={Math.round(size * 0.6)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {GLYPH[app.key]}
      </svg>
    </span>
  );
}
