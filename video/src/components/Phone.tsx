// Cornice di un telefono Android: barra di stato, eventuale barra di Chrome, schermo con le pagine vere.
import React from 'react';

export const SCREEN_W = 393;
export const SCREEN_H = 852;
export const STATUS_H = 30;
export const CHROME_H = 56;
export const BEZEL = 12;

const Icons: React.FC<{ color: string }> = ({ color }) => (
  <svg width="62" height="14" viewBox="0 0 62 14" fill={color}>
    {/* segnale */}
    <path d="M1 13h2v-3H1zM5 13h2V8H5zM9 13h2V5H9zM13 13h2V2h-2z" />
    {/* wi-fi */}
    <path d="M27 12.5 21.5 7a8 8 0 0 1 11 0zM20 5.5l-1.2-1.2a12 12 0 0 1 16.4 0L34 5.5a10.3 10.3 0 0 0-14 0z" />
    {/* batteria */}
    <rect x="40" y="2" width="19" height="10" rx="2.5" fill="none" stroke={color} strokeWidth="1.3" />
    <rect x="42" y="4" width="12" height="6" rx="1" />
    <rect x="59.6" y="5" width="1.6" height="4" rx=".6" />
  </svg>
);

export const StatusBar: React.FC<{ dark?: boolean; bg?: string }> = ({ dark, bg }) => {
  const color = dark ? '#fff' : '#1b1b1b';
  return (
    <div style={{ height: STATUS_H, background: bg ?? 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 22px 0 26px', fontFamily: 'Roboto, Inter, sans-serif', fontSize: 14, fontWeight: 500, color }}>
      <span>21:30</span>
      <Icons color={color} />
    </div>
  );
};

export const ChromeBar: React.FC<{ url: string }> = ({ url }) => (
  <div style={{ height: CHROME_H, background: '#fff', display: 'flex', alignItems: 'center', gap: 10, padding: '0 10px 0 12px', borderBottom: '1px solid #e3e3e3', fontFamily: 'Roboto, Inter, sans-serif' }}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="#444"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" /></svg>
    <div style={{ flex: 1, height: 38, borderRadius: 19, background: '#eef1f4', display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', overflow: 'hidden' }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="#444"><path d="M3 7h12v2H3zm0 8h8v2H3zm14-10a3 3 0 1 1 0 6 3 3 0 0 1 0-6m-4 10a3 3 0 1 1 0 6 3 3 0 0 1 0-6" /></svg>
      <span style={{ fontSize: 16, color: '#1f1f1f', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{url}</span>
    </div>
    <div style={{ width: 20, height: 20, border: '2px solid #444', borderRadius: 4, fontSize: 11, fontWeight: 700, display: 'grid', placeItems: 'center', color: '#444' }}>1</div>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="#444"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
  </div>
);

export const Phone: React.FC<{ x: number; y: number; scale: number; opacity: number; shake?: number; label: string; children: React.ReactNode }> = ({ x, y, scale, opacity, shake = 0, label, children }) => {
  const w = SCREEN_W + BEZEL * 2, h = SCREEN_H + BEZEL * 2;
  return (
    <div style={{ position: 'absolute', left: x - (w * scale) / 2, top: y, width: w, height: h, transform: `translateX(${shake}px) scale(${scale})`, transformOrigin: '0 0', opacity }}>
      <div style={{ position: 'absolute', top: -46, left: 0, right: 0, textAlign: 'center', fontFamily: 'Inter, sans-serif', fontSize: 24, fontWeight: 600, color: '#3d4350', letterSpacing: 0.3 }}>{label}</div>
      <div style={{ position: 'absolute', inset: 0, borderRadius: 56, background: '#17181b', boxShadow: '0 30px 60px rgba(20,30,60,.22), 0 6px 16px rgba(20,30,60,.16), inset 0 0 0 2px #2c2e33' }} />
      <div style={{ position: 'absolute', left: BEZEL, top: BEZEL, width: SCREEN_W, height: SCREEN_H, borderRadius: 44, overflow: 'hidden', background: '#fff' }}>
        {children}
        {/* fotocamera */}
        <div style={{ position: 'absolute', top: 9, left: SCREEN_W / 2 - 6, width: 12, height: 12, borderRadius: 6, background: '#0b0b0c', zIndex: 50 }} />
      </div>
    </div>
  );
};
