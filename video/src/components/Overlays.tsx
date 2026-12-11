// Schermate del sistema disegnate sopra lo schermo della calcolatrice: home, schermata di blocco, Always On Display.
// La calcolatrice, il sito e Wikipedia sono le pagine vere; queste sono solo il contorno del telefono.
import React from 'react';
import { Img, staticFile } from 'remotion';
import { SCREEN_H, SCREEN_W, StatusBar } from './Phone.tsx';

const font = 'Roboto, Inter, sans-serif';
const WALL = 'linear-gradient(160deg, #23324f 0%, #3f4f7a 45%, #7a6a8f 100%)';

const AppIcon: React.FC<{ color: string; glyph: string; label: string }> = ({ color, glyph, label }) => (
  <div style={{ width: 76, textAlign: 'center', fontFamily: font, fontSize: 13, color: '#fff' }}>
    <div style={{ width: 60, height: 60, margin: '0 auto 6px', borderRadius: 20, background: color, display: 'grid', placeItems: 'center', fontSize: 26, color: '#3f4f7a' }}>{glyph}</div>
    {label}
  </div>
);

export const HomeScreen: React.FC<{ opacity: number; icon: number; tap?: number; label: string }> = ({ opacity, icon, tap = -1, label }) => {
  const press = tap >= 0 && tap < 1 ? 1 - Math.abs(tap - 0.4) * 1.5 : 0;
  return (
    <div style={{ position: 'absolute', inset: 0, background: WALL, opacity, zIndex: 30 }}>
      <StatusBar dark />
      <div style={{ textAlign: 'center', fontFamily: font, color: '#fff', marginTop: 60, fontSize: 64, fontWeight: 300 }}>21:30</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 520, display: 'flex', justifyContent: 'space-around', padding: '0 18px' }}>
        <AppIcon color="#e9eef6" glyph="☏" label="" />
        <AppIcon color="#e9eef6" glyph="✉" label="" />
        <AppIcon color="#e9eef6" glyph="◎" label="" />
        <div style={{ width: 76, textAlign: 'center', fontFamily: font, fontSize: 13, color: '#fff', opacity: icon, transform: `scale(${0.6 + 0.4 * icon})` }}>
          <div style={{ position: 'relative', width: 60, height: 60, margin: '0 auto 6px' }}>
            <Img src={staticFile('icon-192.png')} style={{ width: 60, height: 60, borderRadius: 20, filter: press > 0 ? 'brightness(.85)' : undefined }} />
            {press > 0 && <div style={{ position: 'absolute', left: 7, top: 7, width: 46, height: 46, borderRadius: 23, background: 'rgba(40,40,40,.28)', border: '2px solid rgba(255,255,255,.9)', opacity: Math.min(1, press * 2) }} />}
          </div>
          {label}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 30, right: 30, bottom: 40, height: 52, borderRadius: 26, background: 'rgba(255,255,255,.85)' }} />
    </div>
  );
};

/** Schermata di blocco con la notifica della calcolatrice (stessi testi del service worker). */
export const LockScreen: React.FC<{ opacity: number; notif: number; aod?: boolean; tapIcon?: number; app: string; date: string }> = ({ opacity, notif, aod, tapIcon = 0, app, date }) => {
  if (aod) {
    // Always On Display: nero, orologio e icona della notifica; toccandola compare il testo.
    return (
      <div style={{ position: 'absolute', inset: 0, background: '#000', opacity, zIndex: 30, fontFamily: font, color: '#cfcfcf' }}>
        <div style={{ textAlign: 'center', marginTop: 230, fontSize: 58, fontWeight: 300 }}>21:30</div>
        <div style={{ textAlign: 'center', fontSize: 15, marginTop: 4 }}>{date}</div>
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 26, opacity: notif }}>
          <Img src={staticFile('icon-192.png')} style={{ width: 26, height: 26, borderRadius: 13, opacity: 0.85 }} />
        </div>
        <div style={{ margin: '18px 40px 0', textAlign: 'center', opacity: tapIcon }}>
          <div style={{ fontSize: 17, color: '#e8e8e8', fontWeight: 500 }}><span data-lock="title" /></div>
          <div style={{ fontSize: 13, marginTop: 4, whiteSpace: 'pre-line', color: '#9a9a9a' }}><span data-lock="body" /></div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', inset: 0, background: WALL, opacity, zIndex: 30, fontFamily: font }}>
      <StatusBar dark />
      <div style={{ textAlign: 'center', color: '#fff', marginTop: 70, fontSize: 82, fontWeight: 300, lineHeight: 1 }}>21:30</div>
      <div style={{ textAlign: 'center', color: '#fff', fontSize: 17, marginTop: 10 }}>{date}</div>
      <div style={{ margin: '40px 14px 0', borderRadius: 24, background: 'rgba(250,250,252,.94)', padding: '14px 16px', opacity: notif, transform: `translateY(${(1 - notif) * -20}px)`, boxShadow: '0 4px 14px rgba(0,0,0,.18)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#555' }}>
          <Img src={staticFile('icon-192.png')} style={{ width: 20, height: 20, borderRadius: 10 }} />
          {app} · ora
        </div>
        <div style={{ fontSize: 16, fontWeight: 600, color: '#1b1b1b', marginTop: 8 }}><span data-lock="title" /></div>
        <div style={{ fontSize: 14, color: '#444', marginTop: 3, whiteSpace: 'pre-line', lineHeight: 1.35 }}><span data-lock="body" /></div>
      </div>
      <svg style={{ position: 'absolute', left: SCREEN_W / 2 - 14, top: SCREEN_H - 90 }} width="28" height="28" viewBox="0 0 24 24" fill="#fff"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5m-3 8V7a3 3 0 0 1 6 0v3z" /></svg>
    </div>
  );
};
