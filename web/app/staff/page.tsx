'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import NextImage from 'next/image';
import jsQR from 'jsqr';
import { Camera, Image as ImageIcon, Lock, LogOut, ScanLine, SwitchCamera, X, Zap, ZapOff } from 'lucide-react';
import { BarcodeFormat, BrowserQRCodeReader } from '@zxing/browser';
import { DecodeHintType } from '@zxing/library';
import { getApiBaseUrl } from '../../lib/api';

type Session = { token: string; user: { username: string; role: string } };
type StaffTab = 'Home' | 'Attendance' | 'Leave' | 'Salary' | 'Profile';
type LensStatus = { kind: 'idle' | 'success' | 'error'; text: string };
type ZoomRange = { min: number; max: number; step: number };

type BarcodeDetectorLike = { detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>> };
type BarcodeDetectorCtor = {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

export default function StaffPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [liveCameraAvailable, setLiveCameraAvailable] = useState(false);
  const [httpsOriginUrl, setHttpsOriginUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<ZoomRange | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [lensStatus, setLensStatus] = useState<LensStatus>({ kind: 'idle', text: 'Point camera at the company QR poster' });
  const [message, setMessage] = useState('');
  const [todayRefresh, setTodayRefresh] = useState(0);
  const [activeTab, setActiveTab] = useState<StaffTab>('Home');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const cameraInput = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const statusResetTimerRef = useRef<number | null>(null);
  const scanLock = useRef(false);
  const lastRejected = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const cameraRequest = useRef(0);

  useEffect(() => {
    setLiveCameraAvailable(Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia));
    if (window.location.protocol === 'http:') {
      setHttpsOriginUrl(`https://${window.location.host}${window.location.pathname}${window.location.search}`);
    }
    try {
      const saved = localStorage.getItem('attendance_staff_session');
      if (saved) {
        try {
          const value = JSON.parse(saved) as Session;
          if (value.user?.role === 'EMPLOYEE' && !isAccessTokenExpired(value.token)) setSession(value);
          else {
            localStorage.removeItem('attendance_staff_session');
            setError('Your saved sign-in has expired. Please sign in again.');
          }
        } catch {
          localStorage.removeItem('attendance_staff_session');
          setError('Your saved sign-in could not be restored. Please sign in again.');
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? `Could not restore your saved sign-in: ${cause.message}` : 'Could not restore your saved sign-in.');
    } finally {
      setAuthLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    const expiresAt = accessTokenExpiresAt(session.token);
    if (expiresAt === null) return;
    const timeout = window.setTimeout(() => {
      localStorage.removeItem('attendance_staff_session');
      setSession(null);
      setError('Your saved sign-in has expired. Please sign in again.');
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [session]);

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetchWithTimeout(`${getApiBaseUrl()}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, rememberMe: true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.message || 'Sign in failed');
      if (result.user?.role !== 'EMPLOYEE') throw new Error('Use an employee account on the staff check-in page.');
      const next = { token: result.accessToken, user: result.user };
      localStorage.setItem('attendance_staff_session', JSON.stringify(next));
      setSession(next);
    } catch (cause) {
      setError(formatFetchError(cause, 'Sign in failed'));
    } finally {
      setBusy(false);
    }
  };

  const checkIn = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetchWithTimeout(`${getApiBaseUrl()}/attendance/staff-check-in`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeSession.token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.message || 'Could not record attendance');
      setMessage(`${result.event?.eventType === 'CHECK_OUT' ? 'Check-out' : 'Check-in'} recorded successfully.`);
      setTodayRefresh((value) => value + 1);
    } catch (cause) {
      setError(formatFetchError(cause, 'Could not record attendance'));
    } finally {
      setBusy(false);
    }
  }, []);

  const updateAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!session) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetchWithTimeout(`${getApiBaseUrl()}/auth/account`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          ...(newUsername.trim() && newUsername.trim() !== session.user.username ? { username: newUsername.trim() } : {}),
          ...(newPassword ? { newPassword } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.message || 'Could not update your account');
      const next = { ...session, user: { ...session.user, ...result.user } };
      localStorage.setItem('attendance_staff_session', JSON.stringify(next));
      setSession(next);
      setCurrentPassword('');
      setNewUsername('');
      setNewPassword('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setMessage('Account updated successfully.');
    } catch (cause) {
      setError(formatFetchError(cause, 'Could not update your account'));
    } finally {
      setBusy(false);
    }
  };

  const validateCompanyQr = useCallback((value: string): string | null => {
    let scanned: URL;
    try {
      scanned = new URL(value.trim());
    } catch {
      return 'This QR code does not contain a valid company attendance link.';
    }
    const sameHost = scanned.hostname === window.location.hostname;
    const bothLocalCompany = isLocalOrPrivateHost(scanned.hostname)
      && isLocalOrPrivateHost(window.location.hostname)
      && (scanned.port || (scanned.protocol === 'https:' ? '443' : '80'))
        === (window.location.port || (window.location.protocol === 'https:' ? '443' : '80'));
    if (
      !['http:', 'https:'].includes(scanned.protocol)
      || (!sameHost && !bothLocalCompany)
      || scanned.pathname !== '/staff'
      || scanned.searchParams.get('site') !== 'company'
    ) {
      return 'This QR belongs to another web address. Scan the company attendance poster.';
    }
    return null;
  }, []);

  const stopCamera = useCallback(() => {
    cameraRequest.current += 1;
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (statusResetTimerRef.current !== null) {
      window.clearTimeout(statusResetTimerRef.current);
      statusResetTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    trackRef.current = null;
    if (video.current) {
      video.current.pause();
      video.current.srcObject = null;
    }
    scanLock.current = false;
    setTorchSupported(false);
    setTorchOn(false);
    setZoomRange(null);
    setZoomLevel(1);
    setScanning(false);
  }, []);

  useEffect(() => {
    if (activeTab !== 'Home') stopCamera();
  }, [activeTab, stopCamera]);

  useEffect(() => () => {
    stopCamera();
  }, [stopCamera]);

  const startCamera = useCallback(async (requestedCameraId?: string) => {
    setError('');
    setMessage('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError('Live camera requires HTTPS on this address. Tap "Open Live Camera (HTTPS)" or use photo scan below.');
      return;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }

    const requestId = ++cameraRequest.current;
    scanLock.current = false;
    setTorchOn(false);
    setLensStatus({ kind: 'idle', text: 'Starting hardware camera…' });
    setScanning(true);

    try {
      const targetId = requestedCameraId ?? selectedCamera;
      const videoConstraints: MediaTrackConstraints = targetId
        ? { deviceId: { exact: targetId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } };

      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraints });
      if (cameraRequest.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0] || null;
      trackRef.current = track;

      if (track && typeof track.applyConstraints === 'function') {
        try {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
          });
        } catch {
          // Focus mode constraint is optional across devices.
        }
      }

      const capabilities = (track?.getCapabilities?.() ?? {}) as {
        torch?: boolean;
        zoom?: { min?: number; max?: number; step?: number };
      };
      setTorchSupported(Boolean(capabilities.torch));
      if (capabilities.zoom && typeof capabilities.zoom.min === 'number' && typeof capabilities.zoom.max === 'number' && capabilities.zoom.max > capabilities.zoom.min) {
        const min = capabilities.zoom.min;
        const max = Math.min(capabilities.zoom.max, 4);
        const step = capabilities.zoom.step || 0.1;
        setZoomRange({ min, max, step });
        setZoomLevel(min);
      } else {
        setZoomRange(null);
      }

      if (video.current) {
        video.current.srcObject = stream;
        await video.current.play().catch(() => {});
      }

      const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput');
      if (cameraRequest.current !== requestId) return;
      setCameras(inputs);
      const activeDeviceId = track?.getSettings?.().deviceId;
      if (activeDeviceId) setSelectedCamera(activeDeviceId);
      else if (!targetId && inputs.length) {
        const mainRear = inputs.find((d) => /back|rear|environment/i.test(d.label) && !/wide|ultra|macro|depth|tele/i.test(d.label))
          || inputs.find((d) => /back|rear|environment/i.test(d.label))
          || inputs[0];
        if (mainRear) setSelectedCamera(mainRear.deviceId);
      }

      setLensStatus({ kind: 'idle', text: 'Point camera at the company QR poster' });

      const detector = await createQrBarcodeDetector();
      const zxingReader = createZxingQrReader();
      const offscreen = document.createElement('canvas');
      const offscreenCtx = offscreen.getContext('2d', { willReadFrequently: true });
      let frameIndex = 0;

      const scheduleNext = () => {
        if (cameraRequest.current !== requestId) return;
        scanTimerRef.current = window.setTimeout(() => {
          void scanFrame();
        }, 90);
      };

      const scanFrame = async () => {
        if (cameraRequest.current !== requestId) return;
        const el = video.current;
        if (!el || el.readyState < 2 || el.videoWidth === 0 || el.videoHeight === 0 || scanLock.current) {
          scheduleNext();
          return;
        }

        frameIndex += 1;
        let detectedText: string | null = null;

        if (detector) {
          try {
            const codes = await detector.detect(el);
            detectedText = codes.find((code) => code.rawValue)?.rawValue ?? null;
          } catch {
            // Fall through to canvas decoding.
          }
        }

        if (!detectedText && offscreenCtx) {
          const vw = el.videoWidth;
          const vh = el.videoHeight;
          const cropRatio = frameIndex % 3 === 1 ? 0.48 : frameIndex % 3 === 2 ? 0.72 : 1;
          if (cropRatio < 1) {
            const cropSize = Math.floor(Math.min(vw, vh) * cropRatio);
            const sx = Math.floor((vw - cropSize) / 2);
            const sy = Math.floor((vh - cropSize) / 2);
            const target = Math.min(640, cropSize);
            offscreen.width = target;
            offscreen.height = target;
            offscreenCtx.drawImage(el, sx, sy, cropSize, cropSize, 0, 0, target, target);
          } else {
            const scale = Math.min(1, 720 / Math.max(vw, vh));
            offscreen.width = Math.max(1, Math.round(vw * scale));
            offscreen.height = Math.max(1, Math.round(vh * scale));
            offscreenCtx.drawImage(el, 0, 0, offscreen.width, offscreen.height);
          }

          if (frameIndex % 2 === 0) {
            applyContrastGrayscale(offscreenCtx, offscreen.width, offscreen.height);
          }

          const imgData = offscreenCtx.getImageData(0, 0, offscreen.width, offscreen.height);
          const jsQrResult = jsQR(imgData.data, imgData.width, imgData.height, {
            inversionAttempts: frameIndex % 4 === 0 ? 'attemptBoth' : 'dontInvert',
          });
          detectedText = jsQrResult?.data ?? null;

          if (!detectedText && frameIndex % 3 === 0) {
            try {
              detectedText = zxingReader.decodeFromCanvas(offscreen).getText();
            } catch {
              // No QR in this frame.
            }
          }
        }

        if (cameraRequest.current !== requestId) return;

        if (detectedText) {
          const validationError = validateCompanyQr(detectedText);
          if (validationError) {
            const nowMs = Date.now();
            if (detectedText !== lastRejected.current.text || nowMs - lastRejected.current.time > 2500) {
              lastRejected.current = { text: detectedText, time: nowMs };
              navigator.vibrate?.([40, 40, 40]);
              setLensStatus({ kind: 'error', text: validationError });
              if (statusResetTimerRef.current !== null) window.clearTimeout(statusResetTimerRef.current);
              statusResetTimerRef.current = window.setTimeout(() => {
                setLensStatus({ kind: 'idle', text: 'Point camera at the company QR poster' });
              }, 2400);
            }
          } else {
            scanLock.current = true;
            navigator.vibrate?.(75);
            setLensStatus({ kind: 'success', text: 'QR recognized! Recording attendance…' });
            await new Promise((resolve) => window.setTimeout(resolve, 260));
            if (cameraRequest.current !== requestId) return;
            stopCamera();
            await checkIn(session);
            return;
          }
        }

        scheduleNext();
      };

      scheduleNext();
    } catch (cause) {
      stopCamera();
      const name = cause instanceof Error ? cause.name : '';
      setError(
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Camera permission was denied. Allow camera access in your browser settings and try again.'
          : name === 'NotFoundError' || name === 'DevicesNotFoundError'
            ? 'No camera was found on this device. You can still use "Scan QR from a photo".'
            : 'Could not start the live camera. Check permission and make sure no other app is using it.',
      );
    }
  }, [checkIn, selectedCamera, session, stopCamera, validateCompanyQr]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Ignore unsupported torch toggle.
    }
  };

  const handleZoomChange = async (value: number) => {
    const track = trackRef.current;
    setZoomLevel(value);
    if (!track || !zoomRange) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: value } as unknown as MediaTrackConstraintSet],
      });
    } catch {
      // Ignore zoom constraint errors.
    }
  };

  const switchCamera = () => {
    if (cameras.length < 2) return;
    const currentIndex = cameras.findIndex((c) => c.deviceId === selectedCamera);
    const nextCamera = cameras[(currentIndex + 1) % cameras.length];
    if (nextCamera) {
      setSelectedCamera(nextCamera.deviceId);
      void startCamera(nextCamera.deviceId);
    }
  };

  const handleCameraCapture = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const image = input.files?.[0];
    if (!image) return;
    if (scanning) stopCamera();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const value = await decodeQrFromImageFile(image);
      if (!value) {
        setError('QR not detected. Move closer, hold the camera straight, make the QR fill most of the photo, and avoid glare.');
        return;
      }
      const validationError = validateCompanyQr(value);
      if (validationError) {
        setError(validationError);
        return;
      }
      await checkIn(session);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read the QR photo.');
    } finally {
      input.value = '';
      setBusy(false);
    }
  };

  const logout = () => {
    stopCamera();
    localStorage.removeItem('attendance_staff_session');
    setSession(null);
    setMessage('');
  };

  return (
    <main style={{ minHeight: '100vh', background: '#f4f7fb', display: 'grid', placeItems: 'start center', padding: 20, color: '#15233b', fontFamily: 'Arial,sans-serif' }}>
      <section style={{ width: 'min(100%, 880px)', background: 'white', borderRadius: 20, padding: '24px clamp(18px, 4vw, 34px)', boxShadow: '0 12px 45px #20365a12' }}>
        <PwaInstallGuide />
        {!authLoaded ? (
          <p role="status" style={{ color: '#7f8ba0', textAlign: 'center', padding: 24 }}>Restoring your saved sign-in...</p>
        ) : !session ? (
          <div style={{ width: 'min(100%, 460px)', margin: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#4778f5', fontWeight: 750, fontSize: 18 }}>
              <NextImage src="/vscanlogo.png" alt="VScan logo" width={34} height={34} style={{ borderRadius: 9, objectFit: 'cover' }} /> VScan{' '}
              <span style={{ color: '#8994a5', fontWeight: 500, fontSize: 14 }}>Staff attendance</span>
            </div>
            <form onSubmit={login} style={{ display: 'grid', gap: 14, marginTop: 28 }}>
              <h1 style={{ fontSize: 25, margin: '0 0 2px' }}>Staff sign in</h1>
              <p style={{ color: '#7f8ba0', margin: '0 0 8px', lineHeight: 1.5 }}>Use your employee account. Signing in does not record attendance; scan the company QR when you are ready.</p>
              {error && <p role="alert" style={errorStyle}>{error}</p>}
              <label style={fieldStyle}>Username<input required autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} style={inputStyle} /></label>
              <label style={fieldStyle}>Password<input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} style={inputStyle} /></label>
              <button disabled={busy} style={buttonStyle}>{busy ? 'Signing in…' : 'Sign in'}</button>
              <a href="/staff/qr" style={{ color: '#4778f5', textAlign: 'center', fontSize: 13, textDecoration: 'none' }}>View and print the company QR poster</a>
            </form>
          </div>
        ) : (
          <>
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 15 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#4778f5', fontWeight: 750, fontSize: 18 }}>
                <NextImage src="/vscanlogo.png" alt="VScan logo" width={34} height={34} style={{ borderRadius: 9, objectFit: 'cover' }} /> VScan{' '}
                <span style={{ color: '#8994a5', fontWeight: 500, fontSize: 14 }}>Hello, {session.user.username}</span>
              </div>
              <button aria-label="Sign out" onClick={logout} style={iconButton}><LogOut size={18} /></button>
            </header>
            <nav aria-label="Staff sections" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '22px 0' }}>
              {(['Home', 'Attendance', 'Leave', 'Salary', 'Profile'] as StaffTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab);
                    if (tab === 'Profile') setNewUsername(session.user.username);
                  }}
                  style={{ ...secondaryButton, width: 'auto', padding: '10px 16px', background: activeTab === tab ? '#4778f5' : '#edf2ff', color: activeTab === tab ? 'white' : '#315fcb' }}
                >
                  {tab}
                </button>
              ))}
            </nav>
            {error && <p role="alert" style={errorStyle}>{error}</p>}
            {message && <p role="status" style={successStyle}>{message}</p>}
            {activeTab === 'Home' && (
              <div>
                <h1 style={headingStyle}>Staff attendance</h1>
                <p style={subheadingStyle}>Tap the camera scanner below to preview live like Google Lens and scan the workplace QR.</p>
                <div style={cameraCardStyle}>
                  <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={handleCameraCapture} style={{ display: 'none' }} />
                  {liveCameraAvailable ? (
                    <>
                      <button type="button" onClick={() => void startCamera()} disabled={busy} className="lens-trigger">
                        <span className="lens-trigger-icon">
                          <ScanLine size={28} />
                        </span>
                        <span style={{ flex: 1 }}>
                          <strong style={{ display: 'block', fontSize: 16, marginBottom: 3 }}>{busy ? 'Recording attendance…' : 'Open Live Camera Scanner'}</strong>
                          <small style={{ display: 'block', opacity: 0.88, fontSize: 12 }}>Instant Google Lens-style QR scan using your rear camera</small>
                        </span>
                        <Camera size={20} style={{ opacity: 0.9, flex: 'none' }} />
                      </button>
                      <button type="button" onClick={() => cameraInput.current?.click()} disabled={busy} style={{ ...secondaryButton, marginTop: 10 }}>
                        <ImageIcon size={17} /> {busy ? 'Reading QR…' : 'Or scan QR from a photo'}
                      </button>
                    </>
                  ) : (
                    <>
                      <p style={{ color: '#617087', lineHeight: 1.5, marginTop: 0 }}>
                        Live camera requires HTTPS. Open the HTTPS address below for live Google Lens-style scanning, or use photo scan.
                      </p>
                      {httpsOriginUrl && (
                        <a href={httpsOriginUrl} style={{ ...buttonStyle, textDecoration: 'none', marginBottom: 10 }}>
                          <Lock size={17} /> Open Live Camera (HTTPS)
                        </a>
                      )}
                      <button type="button" onClick={() => cameraInput.current?.click()} disabled={busy} style={httpsOriginUrl ? secondaryButton : buttonStyle}>
                        <Camera size={18} /> {busy ? 'Reading QR…' : 'Scan QR from a photo'}
                      </button>
                      <small style={{ display: 'block', color: '#7f8ba0', lineHeight: 1.45, marginTop: 10 }}>
                        On iPhone/Android, if HTTPS shows a local certificate warning, tap Advanced → Proceed (or{' '}
                        <a href="/ca.crt" style={{ color: '#4778f5' }}>download the local CA certificate</a>).
                      </small>
                    </>
                  )}
                </div>
                <StaffToday session={session} refreshKey={todayRefresh} />
              </div>
            )}
            {activeTab === 'Attendance' && <StaffAttendance session={session} />}
            {activeTab === 'Leave' && <StaffLeave session={session} />}
            {activeTab === 'Salary' && <StaffSalary session={session} />}
            {activeTab === 'Profile' && (
              <section>
                <h1 style={headingStyle}>Profile &amp; account</h1>
                <p style={subheadingStyle}>Your current username is shown below. For security, saved passwords are never displayed; enter your current password to confirm changes.</p>
                <form onSubmit={updateAccount} style={{ display: 'grid', gap: 12, maxWidth: 500 }}>
                  <label style={fieldStyle}>Username<input required minLength={3} maxLength={50} autoComplete="username" value={newUsername} onChange={(event) => setNewUsername(event.target.value)} style={inputStyle} /></label>
                  <label style={fieldStyle}>Current password<div style={passwordFieldStyle}><input required type={showCurrentPassword ? 'text' : 'password'} autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} style={inputStyle} /><button type="button" className="btn-subtle" onClick={() => setShowCurrentPassword((value) => !value)}>{showCurrentPassword ? 'Hide' : 'Show'}</button></div></label>
                  <label style={fieldStyle}>New password (optional)<div style={passwordFieldStyle}><input type={showNewPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} style={inputStyle} /><button type="button" className="btn-subtle" onClick={() => setShowNewPassword((value) => !value)}>{showNewPassword ? 'Hide' : 'Show'}</button></div></label>
                  <button disabled={busy} style={buttonStyle}>{busy ? 'Saving…' : 'Save account changes'}</button>
                </form>
              </section>
            )}
            <p style={{ borderTop: '1px solid #edf0f5', paddingTop: 15, color: '#9aa5b5', fontSize: 11, lineHeight: 1.5, marginBottom: 0 }}>Scan the company QR on company Wi-Fi to record check-in or check-out.</p>
          </>
        )}
      </section>

      {scanning && (
        <div className="lens-overlay" role="dialog" aria-modal="true" aria-label="Live QR Camera Scanner">
          <video ref={video} muted playsInline autoPlay className="lens-video" />

          <div className="lens-topbar">
            <button type="button" className="lens-icon-btn" aria-label="Close camera" onClick={stopCamera}>
              <X size={20} />
            </button>
            <strong style={{ fontSize: 15, letterSpacing: 0.2 }}>Scan Attendance QR</strong>
            <div style={{ display: 'flex', gap: 8 }}>
              {torchSupported && (
                <button type="button" className={`lens-icon-btn ${torchOn ? 'active' : ''}`} aria-label={torchOn ? 'Turn flash off' : 'Turn flash on'} onClick={() => void toggleTorch()}>
                  {torchOn ? <Zap size={18} /> : <ZapOff size={18} />}
                </button>
              )}
              {cameras.length > 1 && (
                <button type="button" className="lens-icon-btn" aria-label="Switch camera" onClick={switchCamera}>
                  <SwitchCamera size={18} />
                </button>
              )}
            </div>
          </div>

          <div className="lens-stage">
            <div className={`lens-frame ${lensStatus.kind === 'success' ? 'detected' : ''}`}>
              <span className="lens-corner tl" />
              <span className="lens-corner tr" />
              <span className="lens-corner bl" />
              <span className="lens-corner br" />
              {lensStatus.kind !== 'success' && <span className="lens-beam" />}
            </div>
          </div>

          <div className="lens-dock">
            <div className={`lens-pill ${lensStatus.kind === 'error' ? 'error' : lensStatus.kind === 'success' ? 'success' : ''}`} role="status">
              {lensStatus.text}
            </div>
            {zoomRange && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#e2e8f0', fontSize: 12, background: 'rgba(15,23,42,.66)', padding: '6px 14px', borderRadius: 999 }}>
                <span>{zoomLevel.toFixed(1)}x</span>
                <input
                  type="range"
                  min={zoomRange.min}
                  max={zoomRange.max}
                  step={zoomRange.step}
                  value={zoomLevel}
                  onChange={(event) => void handleZoomChange(Number(event.target.value))}
                  style={{ width: 140 }}
                />
              </label>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => cameraInput.current?.click()}
                style={{ border: '1px solid rgba(255,255,255,.28)', background: 'rgba(15,23,42,.74)', color: '#fff', borderRadius: 999, padding: '10px 18px', display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}
              >
                <ImageIcon size={17} /> Photo / Gallery
              </button>
              <button
                type="button"
                onClick={stopCamera}
                style={{ border: '1px solid rgba(255,255,255,.22)', background: 'rgba(255,255,255,.14)', color: '#fff', borderRadius: 999, padding: '10px 18px', fontWeight: 600 }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

function PwaInstallGuide() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [installError, setInstallError] = useState('');

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setIsInstalled(standalone);

    const userAgent = navigator.userAgent.toLowerCase();
    setIsIos(/iphone|ipad|ipod/.test(userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleAppInstalled = () => setIsInstalled(true);

    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === 'accepted') setIsInstalled(true);
    } catch (cause) {
      console.error('Could not start the VScan installation prompt.', cause);
      setInstallError('Installation could not be started. Use your browser menu to add VScan to your Home Screen.');
    }
  };

  if (isInstalled) return null;

  return (
    <aside style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 18, padding: '12px 14px', borderRadius: 12, background: '#edf2ff', color: '#315fcb' }}>
      <div>
        <strong style={{ fontSize: 13 }}>Add VScan to your Home Screen</strong>
        <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.4 }}>
          {installError || (isIos
            ? 'In Safari, tap Share, then Add to Home Screen.'
            : 'Use your browser menu to install VScan or add it to your Home Screen.')}
        </p>
      </div>
      {installPrompt && <button type="button" onClick={() => void install()} style={{ ...secondaryButton, width: 'auto', flex: 'none', padding: '9px 12px', background: '#4778f5', color: 'white' }}>Install</button>}
    </aside>
  );
}

async function fetchWithTimeout(input: string, init: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

function formatFetchError(cause: unknown, fallback: string): string {
  if (cause instanceof DOMException && cause.name === 'AbortError') {
    return 'Request timed out. Check company Wi-Fi and ensure both web and API servers are running.';
  }
  if (cause instanceof TypeError) {
    return 'Cannot reach the attendance API. Connect to company Wi-Fi and ensure the web and API servers are running on the company network.';
  }
  return cause instanceof Error ? cause.message : fallback;
}

function accessTokenExpiresAt(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as { exp?: unknown };
    return typeof decoded.exp === 'number' ? decoded.exp * 1000 : null;
  } catch {
    return null;
  }
}

function isAccessTokenExpired(token: string): boolean {
  const expiresAt = accessTokenExpiresAt(token);
  return expiresAt === null || expiresAt <= Date.now();
}

function isLocalOrPrivateHost(hostname: string) {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return false;
  return parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168);
}

function createZxingQrReader() {
  const hints = new Map<DecodeHintType, boolean | BarcodeFormat[]>([
    [DecodeHintType.TRY_HARDER, true],
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE]],
  ]);
  return new BrowserQRCodeReader(hints);
}

async function createQrBarcodeDetector(): Promise<BarcodeDetectorLike | null> {
  const Detector = (window as Window & { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Detector) return null;
  try {
    if (typeof Detector.getSupportedFormats === 'function') {
      const formats = await Detector.getSupportedFormats();
      if (!formats.includes('qr_code')) return null;
    }
    return new Detector({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

async function tryDecodeCanvas(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  detector: BarcodeDetectorLike | null,
  zxingReader: BrowserQRCodeReader,
): Promise<string | null> {
  if (detector) {
    try {
      const codes = await detector.detect(canvas);
      const match = codes.find((code) => code.rawValue)?.rawValue;
      if (match) return match;
    } catch {
      // Try JS decoders below.
    }
  }

  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const jsQrDirect = jsQR(imageData.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
  if (jsQrDirect?.data) return jsQrDirect.data;

  try {
    return zxingReader.decodeFromCanvas(canvas).getText();
  } catch {
    return null;
  }
}

function applyContrastGrayscale(context: CanvasRenderingContext2D, width: number, height: number) {
  const imageData = context.getImageData(0, 0, width, height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const stretched = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
    data[i] = stretched;
    data[i + 1] = stretched;
    data[i + 2] = stretched;
  }
  context.putImageData(imageData, 0, 0);
}

async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const detector = await createQrBarcodeDetector();
  const zxingReader = createZxingQrReader();

  let source: CanvasImageSource;
  let sourceWidth = 0;
  let sourceHeight = 0;
  let cleanup: () => void = () => {};

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    source = bitmap;
    sourceWidth = bitmap.width;
    sourceHeight = bitmap.height;
    cleanup = () => bitmap.close();
  } else {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    await image.decode();
    source = image;
    sourceWidth = image.naturalWidth;
    sourceHeight = image.naturalHeight;
    cleanup = () => URL.revokeObjectURL(url);
  }

  try {
    if (detector) {
      try {
        const codes = await detector.detect(source);
        const match = codes.find((code) => code.rawValue)?.rawValue;
        if (match) return match;
      } catch {
        // Continue with scaled and cropped attempts.
      }
    }

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';

    const maxSourceDim = Math.max(sourceWidth, sourceHeight);
    for (const targetDim of [1200, 800, 520, 1800]) {
      const scale = Math.min(1, targetDim / maxSourceDim);
      const width = Math.max(64, Math.round(sourceWidth * scale));
      const height = Math.max(64, Math.round(sourceHeight * scale));
      canvas.width = width;
      canvas.height = height;
      context.drawImage(source, 0, 0, sourceWidth, sourceHeight, 0, 0, width, height);
      const direct = await tryDecodeCanvas(canvas, context, detector, zxingReader);
      if (direct) return direct;

      if (targetDim <= 1200) {
        applyContrastGrayscale(context, width, height);
        const enhanced = await tryDecodeCanvas(canvas, context, detector, zxingReader);
        if (enhanced) return enhanced;
      }
    }

    const shortSide = Math.min(sourceWidth, sourceHeight);
    const crops = [
      { x: 0.5, y: 0.5, size: 0.78 },
      { x: 0.5, y: 0.5, size: 0.54 },
      { x: 0, y: 0, size: 0.68 },
      { x: 1, y: 0, size: 0.68 },
      { x: 0, y: 1, size: 0.68 },
      { x: 1, y: 1, size: 0.68 },
      { x: 0.5, y: 0.2, size: 0.68 },
      { x: 0.5, y: 0.8, size: 0.68 },
    ];

    for (const crop of crops) {
      const side = Math.max(64, Math.floor(shortSide * crop.size));
      const sx = Math.floor((sourceWidth - side) * crop.x);
      const sy = Math.floor((sourceHeight - side) * crop.y);
      const outSide = Math.min(960, Math.max(480, side));
      canvas.width = outSide;
      canvas.height = outSide;
      context.drawImage(source, sx, sy, side, side, 0, 0, outSide, outSide);
      const direct = await tryDecodeCanvas(canvas, context, detector, zxingReader);
      if (direct) return direct;

      applyContrastGrayscale(context, outSide, outSide);
      const enhanced = await tryDecodeCanvas(canvas, context, detector, zxingReader);
      if (enhanced) return enhanced;
    }

    return null;
  } finally {
    cleanup();
  }
}

const inputStyle: React.CSSProperties = { width: '100%', padding: 12, borderRadius: 9, border: '1px solid #dfe5ee', outlineColor: '#4778f5' };
const buttonStyle: React.CSSProperties = { width: '100%', border: 0, borderRadius: 9, background: '#4778f5', color: 'white', padding: 13, fontWeight: 700, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, cursor: 'pointer' };
const secondaryButton: React.CSSProperties = { ...buttonStyle, background: '#edf2ff', color: '#315fcb' };
const iconButton: React.CSSProperties = { border: '1px solid #e9edf3', borderRadius: 9, background: 'white', color: '#75839a', padding: 10, cursor: 'pointer' };
const fieldStyle: React.CSSProperties = { display: 'grid', gap: 6, textAlign: 'left', fontSize: 13 };
const headingStyle: React.CSSProperties = { fontSize: 24, margin: '0 0 5px' };
const subheadingStyle: React.CSSProperties = { color: '#7f8ba0', lineHeight: 1.5, margin: '0 0 18px' };
const cameraCardStyle: React.CSSProperties = { border: '1px solid #e9edf3', borderRadius: 15, padding: 18, textAlign: 'center', maxWidth: 560 };
const passwordFieldStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 };
const errorStyle: React.CSSProperties = { color: '#b8424a', background: '#fff0f0', padding: 12, borderRadius: 9, lineHeight: 1.45 };
const successStyle: React.CSSProperties = { color: '#14835f', background: '#e8f7f1', padding: 12, borderRadius: 9 };

type AttendanceRow = { uuid: string; date: string; primaryStatus: string; morningIn?: string | null; morningOut?: string | null; afternoonIn?: string | null; afternoonOut?: string | null; workedMinutes: number; lateMinutes: number };
type LeaveType = { id: number; name: string; isPaid: boolean; requiresDocument: boolean };
type LeaveRequest = { uuid: string; startDate: string; endDate: string; reason: string; status: string; leaveType?: { name: string } };
type Salary = { basicSalary: number | string; effectiveFrom: string; workingDaysPerMonth: number; workingHoursPerDay: number };
type Payslip = { uuid: string; netSalary: number | string; payroll: { month: number; year: number; status: string } };

async function staffApi<T>(session: Session, path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetchWithTimeout(`${getApiBaseUrl()}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${session.token}`,
      ...options.headers,
    },
    cache: 'no-store',
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = Array.isArray(data?.message) ? data.message.join(', ') : data?.message;
    throw new Error(message || `Request failed (${response.status})`);
  }
  return data as T;
}

function useStaffData<T>(session: Session, path: string, externalRefresh = 0) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void staffApi<T>(session, path)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session, path, reload, externalRefresh]);
  return { data, loading, error, refresh: () => setReload((value) => value + 1) };
}

function localDayKey() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function staffDate(value?: string | null) {
  if (!value) return '—';
  const parsed = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(parsed);
}
function staffTime(value?: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(parsed);
}
function staffMoney(value?: number | string | null) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(value || 0));
}
function staffStatus(value?: string) {
  return (value || 'PENDING').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
}

function StaffToday({ session, refreshKey }: { session: Session; refreshKey: number }) {
  const today = localDayKey();
  const { data, loading, error } = useStaffData<AttendanceRow[]>(session, `/attendance?from=${today}&to=${today}`, refreshKey);
  const row = data?.[0];
  return (
    <section style={{ marginTop: 18 }}>
      <h2 style={{ fontSize: 17 }}>Today at work</h2>
      {loading ? (
        <p style={subheadingStyle}>Loading today’s attendance…</p>
      ) : error ? (
        <p role="alert" style={errorStyle}>{error}</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
          {[
            ['Shift 1 check-in', row?.morningIn],
            ['Shift 1 check-out', row?.morningOut],
            ['Shift 2 check-in', row?.afternoonIn],
            ['Shift 2 check-out', row?.afternoonOut],
          ].map(([label, value]) => (
            <div key={label} style={dataCardStyle}>
              <small>{label}</small>
              <strong>{staffTime(value as string | null | undefined)}</strong>
            </div>
          ))}
          <div style={{ ...dataCardStyle, gridColumn: '1 / -1' }}>
            Status: <strong>{staffStatus(row?.primaryStatus)}</strong>
          </div>
        </div>
      )}
    </section>
  );
}

function StaffAttendance({ session }: { session: Session }) {
  const { data, loading, error } = useStaffData<AttendanceRow[]>(session, '/attendance');
  return (
    <section>
      <h1 style={headingStyle}>Attendance history</h1>
      <p style={subheadingStyle}>Your recorded work days and check-in times.</p>
      {loading && <p>Loading attendance…</p>}
      {error && <p role="alert" style={errorStyle}>{error}</p>}
      {!loading && !error && !data?.length && <p style={emptyStyle}>No attendance records yet.</p>}
      <div style={{ display: 'grid', gap: 11 }}>
        {data?.map((row) => (
          <article key={row.uuid} style={dataCardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
              <strong>{staffDate(row.date)}</strong>
              <span>{staffStatus(row.primaryStatus)}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(135px,1fr))', gap: 8, fontSize: 13 }}>
              <span>Shift 1: {staffTime(row.morningIn)} / {staffTime(row.morningOut)}</span>
              <span>Shift 2: {staffTime(row.afternoonIn)} / {staffTime(row.afternoonOut)}</span>
              <span>Worked: {Math.floor((row.workedMinutes || 0) / 60)}h {(row.workedMinutes || 0) % 60}m</span>
              <span>Late: {row.lateMinutes || 0} min</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function StaffSalary({ session }: { session: Session }) {
  const salary = useStaffData<Salary | null>(session, '/me/salary');
  const payslips = useStaffData<Payslip[]>(session, '/me/payslips');
  return (
    <section>
      <h1 style={headingStyle}>Salary &amp; payslips</h1>
      <p style={subheadingStyle}>Your current salary and approved payroll history.</p>
      <article style={{ ...dataCardStyle, background: '#15233b', color: 'white', marginBottom: 16 }}>
        <small style={{ color: '#b8c7de' }}>BASIC MONTHLY</small>
        {salary.loading ? (
          <p>Loading salary…</p>
        ) : salary.error ? (
          <p role="alert">{salary.error}</p>
        ) : salary.data ? (
          <>
            <h2 style={{ fontSize: 30, margin: '8px 0' }}>{staffMoney(salary.data.basicSalary)}</h2>
            <p style={{ margin: 0, color: '#b8c7de' }}>Effective {staffDate(salary.data.effectiveFrom)}</p>
          </>
        ) : (
          <p>Salary details are not available.</p>
        )}
      </article>
      <h2 style={{ fontSize: 17 }}>Payslip history</h2>
      {payslips.loading && <p>Loading payslips…</p>}
      {payslips.error && <p role="alert" style={errorStyle}>{payslips.error}</p>}
      {!payslips.loading && !payslips.error && !payslips.data?.length && <p style={emptyStyle}>Approved payslips will appear here.</p>}
      <div style={{ display: 'grid', gap: 9 }}>
        {payslips.data?.map((item) => (
          <article key={item.uuid} style={{ ...dataCardStyle, display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <span>
              {new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(new Date(item.payroll.year, item.payroll.month - 1, 1))}
              <small style={{ display: 'block', marginTop: 4 }}>{staffStatus(item.payroll.status)}</small>
            </span>
            <strong>{staffMoney(item.netSalary)}</strong>
          </article>
        ))}
      </div>
    </section>
  );
}

function StaffLeave({ session }: { session: Session }) {
  const requests = useStaffData<LeaveRequest[]>(session, '/leave-requests');
  const types = useStaffData<LeaveType[]>(session, '/leave-requests/types');
  const [typeId, setTypeId] = useState('');
  const [startDate, setStartDate] = useState(localDayKey());
  const [endDate, setEndDate] = useState(localDayKey());
  const [reason, setReason] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!typeId && types.data?.length) setTypeId(String(types.data[0].id));
  }, [typeId, types.data]);
  const selectedType = types.data?.find((type) => String(type.id) === typeId);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setFormError('');
    setNotice('');
    try {
      await staffApi(session, '/leave-requests', {
        method: 'POST',
        body: JSON.stringify({ leaveTypeId: Number(typeId), startDate, endDate, reason: reason.trim(), ...(documentUrl ? { documentUrl } : {}) }),
      });
      setReason('');
      setDocumentUrl('');
      setNotice('Leave request sent to HR.');
      requests.refresh();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not submit leave request.');
    } finally {
      setSending(false);
    }
  };
  return (
    <section>
      <h1 style={headingStyle}>Leave requests</h1>
      <p style={subheadingStyle}>Submit time off requests and check their status.</p>
      <form onSubmit={submit} style={{ ...dataCardStyle, display: 'grid', gap: 12, marginBottom: 20 }}>
        {formError && <p role="alert" style={errorStyle}>{formError}</p>}
        {notice && <p role="status" style={successStyle}>{notice}</p>}
        {types.error && <p role="alert" style={errorStyle}>{types.error}</p>}
        <label style={fieldStyle}>
          Leave type
          <select required value={typeId} onChange={(event) => setTypeId(event.target.value)} style={inputStyle}>
            <option value="">Choose type</option>
            {types.data?.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
                {type.isPaid ? ' (Paid)' : ' (Unpaid)'}
              </option>
            ))}
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
          <label style={fieldStyle}>Start date<input required type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} style={inputStyle} /></label>
          <label style={fieldStyle}>End date<input required type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} style={inputStyle} /></label>
        </div>
        <label style={fieldStyle}>Reason<textarea required maxLength={255} value={reason} onChange={(event) => setReason(event.target.value)} style={{ ...inputStyle, minHeight: 85 }} /></label>
        {selectedType?.requiresDocument && <label style={fieldStyle}>Supporting document URL<input required type="url" value={documentUrl} onChange={(event) => setDocumentUrl(event.target.value)} style={inputStyle} /></label>}
        <button disabled={sending || types.loading || !types.data?.length} style={buttonStyle}>{sending ? 'Sending…' : 'Submit leave request'}</button>
      </form>
      <h2 style={{ fontSize: 17 }}>My requests</h2>
      {requests.loading && <p>Loading requests…</p>}
      {requests.error && <p role="alert" style={errorStyle}>{requests.error}</p>}
      {!requests.loading && !requests.error && !requests.data?.length && <p style={emptyStyle}>You have no leave requests.</p>}
      <div style={{ display: 'grid', gap: 9 }}>
        {requests.data?.map((item) => (
          <article key={item.uuid} style={dataCardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <strong>{item.leaveType?.name || 'Leave'}</strong>
              <span>{staffStatus(item.status)}</span>
            </div>
            <p style={{ margin: '8px 0' }}>{staffDate(item.startDate)} – {staffDate(item.endDate)}</p>
            <small>{item.reason}</small>
          </article>
        ))}
      </div>
    </section>
  );
}

const dataCardStyle: React.CSSProperties = { background: '#f8fafd', border: '1px solid #e9edf3', borderRadius: 12, padding: 15 };
const emptyStyle: React.CSSProperties = { color: '#8792a5', padding: 20, textAlign: 'center' };
