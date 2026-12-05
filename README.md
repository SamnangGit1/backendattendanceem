# VScan workspace

Employee attendance and payroll system workspace:

- `backend/` â€” NestJS API, Fastify, Prisma/MySQL, Swagger
- `web/` â€” HR/admin dashboard (Next.js, Tailwind CSS, Recharts)
- `mobile/` â€” Flutter employee application

## Start the API

From `backend/`, configure `.env`, then run `npm run start:dev`. Swagger is at `http://localhost:3002/docs`. The API allows the local dashboard origins (`http://localhost:3001` and `http://127.0.0.1:3001`) by default; set `CORS_ORIGIN` to a comma-separated list of dashboard origins for other setups.

## Start the admin website

From `web/`, copy `.env.example` to `.env.local`, then run `npm install` and `npm run dev`. It starts at `http://localhost:3001` and uses the API at `http://localhost:3002/api` by default. Sign in with an HR Admin or Super Admin account.

## Monthly staff attendance

HR Admins and Super Admins can open **Monthly attendance** to review one month at a time, search staff, and see per-day A (absent), P (present), L (late), E (early checkout), and C (all scheduled punches complete) counts. The calendar below the staff cards supports company-wide working-day and off-day exceptions for Sundays, holidays, and festivals; add an optional note to identify the occasion. Overrides can be reset to the employee's weekly schedule and configured holidays. A working-day override allows attendance scans on an otherwise off or holiday date, while an off-day override blocks scans.

Attendance checkouts after a scheduled shift remain recorded within that shift's configured checkout window, but no longer create automatic overtime entries. Default checkout windows close two hours after the scheduled end: 12:59 PM for an 11:00 AM session and 6:59 PM for a 5:00 PM session. Existing overtime records are not removed.

## Staff QR attendance

Open `/staff/qr` on the deployed web host to print a company QR poster on an A4 portrait page; its QR points to that host's `/staff?site=company` URL. If the company server is `192.168.18.249`, open `http://192.168.18.249:3001/staff/qr` on a device connected to company Wi-Fi and print from there; do not print the phone's QR while the page is using `localhost` or `127.0.0.1`. Employees sign in on `/staff`, then use the live camera on HTTPS or scan a photo of the printed QR to record the next scheduled check-in or check-out; signing in or opening the QR link alone does not record attendance. The web staff page continuously scans with the live camera in secure HTTPS browser contexts and retains photo capture as a fallback and also includes attendance history, leave requests, salary/payslips, and profile settings. Android app users scan the same QR in the app; the app records attendance without a fingerprint prompt. Employees can update their username or password from the staff page or mobile app Profile. Super Admins can create HR Admin accounts from **User accounts**, manage departments and positions from **Departments & positions**, or leave those profile fields blank when creating an employee; the employee can still sign in. Set `ALLOWED_ATTENDANCE_CIDRS` in `backend/.env` to the company's client network CIDR(s). Attendance API requests from other networks are rejected. The `192.168.18.249` address is private to the company LAN; plain HTTP on this address cannot access the iPhone camera, so live web scanning requires a trusted HTTPS hostname and certificate; access from another Wi-Fi or mobile data requires the company's VPN or a separately secured public HTTPS deployment. For the page itself to be unreachable off Wi-Fi, publish it only through company network DNS/firewall; the API allowlist protects attendance writes but cannot prevent a publicly hosted static page from loading.

### Local demo accounts

After configuring `backend/.env` and running `npm run db:seed` from `backend/`, use:

- Admin: `admin` / `pwd11111`
- Employee: `demo.employee` / `pwds2222`

These short passwords are for local development only. Choose stronger passwords before deploying.

## Start the employee app

See `mobile/README.md`. The app uses Android emulator API address `10.0.2.2:3002` by default. Its attendance flow scans the company QR and then records attendance without phone-biometric confirmation.

## Docker startup and GitHub updates

For Windows Docker Desktop startup, GitHub-published API/web images, and automatic APK build instructions, see [deployment/README.md](./deployment/README.md). After setup, the PC opens the dashboard at Windows login and checks for new images every five minutes.

## Fingerprint device

The app sends a scanner verified `credentialRef` and scanner API key to the API. The Android native method channel is at `attendance_em/fingerprint`; it currently returns an explicit â€œSDK not configuredâ€ response. Provide the scanner manufacturer/model and Android SDK to implement its real match API. Phone unlock biometrics are not used to identify employees.

