# Docker deployment on Windows

This setup runs MySQL, the NestJS API, and the Next.js website with Docker Desktop. GitHub Actions publishes new API/web images to GHCR and builds a Flutter debug APK on pushes to `main` or `master`. The Windows updater checks GHCR every five minutes and recreates only changed containers. APKs are downloadable from the workflow run's **Artifacts** section for 30 days; install them on phones manually.

## One-time setup

1. Install Docker Desktop and enable **Start Docker Desktop when you sign in**.
2. In GitHub, enable Actions for this repository. After the first successful workflow run, make both GHCR packages public, or sign in on this PC with a token that has `read:packages`:

   ```powershell
   $env:GHCR_TOKEN | docker login ghcr.io -u SamnangGit1 --password-stdin
   ```

   For a private package, create a GitHub classic personal access token with `read:packages`, then set it in the current PowerShell session before running the command.
3. Copy `.env.example` to `.env`. Set unique alphanumeric database passwords, a random `JWT_SECRET` with at least 32 characters, a bootstrap admin password with at least 12 characters, the company's actual staff Wi-Fi/LAN CIDR(s) in `ALLOWED_ATTENDANCE_CIDRS`, and the PC's current LAN IPv4 address in `HOST_LAN_IP`. Never commit `.env`. The Compose file adds its private service subnet to the attendance allowlist for web-proxied check-ins.
4. If the mobile app should call another API URL, set the repository Actions variable `MOBILE_API_BASE_URL` to that URL (for example `https://attendance.example.com/api`). Otherwise, the APK uses the LAN default `http://129web:3002/api`; make sure `129web` resolves on staff devices.
5. In PowerShell, from the repository folder, install the scheduled tasks:

   ```powershell
   .\scripts\windows\install-autostart.ps1
   ```

   If the installer created `.env` and stopped, edit that file and run the command again. The start task runs at Windows login, waits for Docker, starts/pulls the containers, and opens `http://localhost:3001`. The update task checks for a newer GHCR image every five minutes.
6. Create the initial admin account once after the services are healthy:

   ```powershell
   docker compose run --rm api npm run db:seed
   ```

   The login is the `BOOTSTRAP_ADMIN_USERNAME` and `BOOTSTRAP_ADMIN_PASSWORD` values in `.env`.

The web/API ports are `3001` and `3002`; MySQL is not exposed on the host. Data is kept in Docker volumes. Allow these ports through Windows Firewall only for the trusted company network. The web server creates a local certificate authority for LAN HTTPS; visit `https://HOST_LAN_IP:3001/ca.crt` from each scanning device and install/trust that certificate before using its camera. Print the QR from `https://HOST_LAN_IP:3001/staff/qr`, not from `localhost`, so it contains the address phones can reach.

## Updates and mobile distribution

Push changes to `main` or `master`. Once the workflow publishes both GHCR images, the PC's scheduled task downloads and applies them. GitHub workflow failures must be fixed before the updater can receive the new images. MySQL data and generated HTTPS certificates persist across container updates.

The APK is built automatically but is not installed onto phones. Automatic phone installation requires Google Play managed publishing or an MDM solution; neither is configured here.
