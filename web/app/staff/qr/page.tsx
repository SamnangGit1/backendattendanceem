'use client';

import { useEffect, useRef, useState } from 'react';
import NextImage from 'next/image';
import { BrowserQRCodeSvgWriter } from '@zxing/browser';

export default function StaffQrPage() {
  const qrContainer = useRef<HTMLDivElement>(null);
  const [qrError, setQrError] = useState('');
  const [qrReady, setQrReady] = useState(false);

  useEffect(() => {
    try {
      const attendanceUrl = new URL('/staff?site=company', window.location.origin);
      const qr = new BrowserQRCodeSvgWriter().write(attendanceUrl.toString(), 270, 270);
      qr.setAttribute('role', 'img');
      qr.setAttribute('aria-label', 'Company staff attendance QR code');
      qrContainer.current?.replaceChildren(qr);
      setQrReady(true);
    } catch {
      setQrError('Could not generate the attendance QR code. Reload this page and try again.');
    }
  }, []);

  const printPoster = () => {
    window.focus();
    window.print();
  };

  return <main className="print-page">
    <section className="poster">
      <div className="poster-wave"><NextImage className="logo-mark" src="/vscanlogo.png" alt="VScan logo" width={54} height={54}/><b>VSCAN</b><small>STAFF ATTENDANCE</small></div>
      <div className="poster-copy"><div lang="km">សូមស្កេន QR Code ដើម្បីកត់ត្រាវត្តមាន</div><span>SCAN TO CHECK IN OR OUT</span></div>
      <div className="qr-frame" ref={qrContainer} aria-live="polite">{qrError && <span role="alert">{qrError}</span>}</div>
      <div className="poster-foot"><strong>STAFF ATTENDANCE</strong><span>Connect to company Wi-Fi before scanning</span><small>សូមភ្ជាប់ Wi-Fi របស់ក្រុមហ៊ុន</small></div>
    </section>
    <button className="print-button" type="button" onClick={printPoster} disabled={!qrReady}>Print QR poster</button>
  </main>;
}
