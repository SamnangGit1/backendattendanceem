# VScan mobile

Flutter employee app for the Smart Attendance & Payroll API.

## Run

1. Start the API from `../backend` and confirm `GET /api/health` works.
2. Install Flutter dependencies with `flutter pub get`.
3. Configure the API URL for the Android target. Android emulator: `http://10.0.2.2:3002/api`; company Wi-Fi device: `http://192.168.18.249:3002/api`.
4. Run `flutter run --dart-define=API_BASE_URL=http://192.168.18.249:3002/api`. If the web app and API use different hostnames, also set `--dart-define=ATTENDANCE_QR_HOST=<web-hostname>` to match the staff QR poster.

The app includes employee login, attendance history, salary/payslips, leave requests, and QR-based attendance. Tap the attendance action and scan the company QR poster; after the QR is validated, the app records attendance without a fingerprint prompt. Camera access is requested by the scanner. Use HTTPS for deployed API connections.

The `192.168.18.249` address is reachable only from the company network unless staff connect through the company's VPN. Print the QR poster from `http://192.168.18.249:3001/staff/qr` so the code contains an address the phone can reach.

To build a test APK, run `flutter build apk --debug` from this directory. The output is `build/app/outputs/flutter-apk/app-debug.apk`. For separately hosted web and API services, pass the same `ATTENDANCE_QR_HOST` dart define when building.

Debug APKs allow the existing HTTP company-LAN API URL. For release builds, set `API_BASE_URL` to an HTTPS endpoint; the HTTP allowance is limited to Android debug builds.
