import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:intl/intl.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import 'api_client.dart';
import 'providers.dart';

const navy = Color(0xFF17243B);
const blue = Color(0xFF4778F5);
const paper = Color(0xFFF5F7FB);

void main() => runApp(const ProviderScope(child: AttendanceApp()));

class AttendanceApp extends ConsumerWidget {
  const AttendanceApp({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) => MaterialApp(
    title: 'VScan',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(seedColor: blue),
      scaffoldBackgroundColor: paper,
      appBarTheme: const AppBarTheme(
        backgroundColor: paper,
        foregroundColor: navy,
        elevation: 0,
      ),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: Color(0xFFEDF0F5)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: const Color(0xFFF8FAFD),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide.none,
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 14,
        ),
      ),
    ),
    home: const AuthGate(),
  );
}

class AuthGate extends ConsumerStatefulWidget {
  const AuthGate({super.key});
  @override
  ConsumerState<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends ConsumerState<AuthGate> {
  bool _checking = true;
  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final token = await const FlutterSecureStorage().read(key: 'access_token');
    if (!mounted) return;
    ref.read(signedInProvider.notifier).set(token != null);
    setState(() => _checking = false);
  }

  @override
  Widget build(BuildContext context) {
    if (_checking)
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    return ref.watch(signedInProvider) ? const AppShell() : const LoginScreen();
  }
}

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _username = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _error;
  @override
  void dispose() {
    _username.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final result = await ref
          .read(apiClientProvider)
          .login(_username.text.trim(), _password.text);
      await ApiClient.storage.write(
        key: 'access_token',
        value: result['accessToken'] as String,
      );
      await ApiClient.storage.write(
        key: 'username',
        value: (result['user'] as Map)['username'] as String?,
      );
      ref.read(signedInProvider.notifier).set(true);
    } catch (e) {
      setState(() => _error = ref.read(apiClientProvider).message(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(25),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(26),
                  child: Form(
                    key: _form,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Container(
                          width: 52,
                          height: 52,
                          decoration: BoxDecoration(
                            color: blue.withValues(alpha: .1),
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(16),
                            child: Image.asset(
                              'assets/images/vscanlogo.png',
                              fit: BoxFit.cover,
                            ),
                          ),
                        ),
                        const SizedBox(height: 22),
                        Text(
                          'Welcome back',
                          style: Theme.of(
                            context,
                          ).textTheme.headlineMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: navy,
                          ),
                        ),
                        const SizedBox(height: 7),
                        Text(
                          'Sign in to view your attendance and payroll.',
                          style: TextStyle(color: Colors.blueGrey.shade400),
                        ),
                        const SizedBox(height: 28),
                        TextFormField(
                          controller: _username,
                          autofillHints: const [AutofillHints.username],
                          decoration: const InputDecoration(
                            labelText: 'Employee username',
                            prefixIcon: Icon(Icons.person_outline),
                          ),
                          validator:
                              (v) =>
                                  v == null || v.trim().isEmpty
                                      ? 'Enter your username'
                                      : null,
                        ),
                        const SizedBox(height: 14),
                        TextFormField(
                          controller: _password,
                          obscureText: true,
                          autofillHints: const [AutofillHints.password],
                          decoration: const InputDecoration(
                            labelText: 'Password',
                            prefixIcon: Icon(Icons.lock_outline),
                          ),
                          validator:
                              (v) =>
                                  v == null || v.length < 8
                                      ? 'Enter your password'
                                      : null,
                          onFieldSubmitted: (_) => _submit(),
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 14),
                          ErrorBox(_error!),
                        ],
                        const SizedBox(height: 20),
                        FilledButton(
                          onPressed: _busy ? null : _submit,
                          style: FilledButton.styleFrom(
                            backgroundColor: blue,
                            padding: const EdgeInsets.symmetric(vertical: 15),
                          ),
                          child:
                              _busy
                                  ? const SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  )
                                  : const Text('Sign in'),
                        ),
                        const SizedBox(height: 16),
                        Text(
                          'Secure employee access',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            color: Colors.blueGrey.shade300,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class AppShell extends ConsumerStatefulWidget {
  const AppShell({super.key});
  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  int _index = 0;
  final _titles = const ['Home', 'Attendance', 'Salary', 'Profile'];
  @override
  Widget build(BuildContext context) {
    final pages = [
      HomeScreen(
        onLeave:
            () => Navigator.of(
              context,
            ).push(MaterialPageRoute(builder: (_) => const LeaveScreen())),
      ),
      const AttendanceScreen(),
      const SalaryScreen(),
      ProfileScreen(onLogout: _logout),
    ];
    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Container(
              width: 31,
              height: 31,
              decoration: BoxDecoration(
                color: blue,
                borderRadius: BorderRadius.circular(10),
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: Image.asset(
                  'assets/images/vscanlogo.png',
                  fit: BoxFit.cover,
                ),
              ),
            ),
            const SizedBox(width: 10),
            Text(
              'VScan',
              style: const TextStyle(
                fontWeight: FontWeight.w800,
                letterSpacing: -.4,
                color: navy,
              ),
            ),
            const Spacer(),
            Text(
              _titles[_index],
              style: TextStyle(
                fontSize: 13,
                color: Colors.blueGrey.shade400,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
      body: SafeArea(child: IndexedStack(index: _index, children: pages)),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        backgroundColor: Colors.white,
        indicatorColor: blue.withValues(alpha: .1),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.event_note_outlined),
            selectedIcon: Icon(Icons.event_note),
            label: 'Attendance',
          ),
          NavigationDestination(
            icon: Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: Icon(Icons.account_balance_wallet),
            label: 'Salary',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Profile',
          ),
        ],
      ),
    );
  }

  Future<void> _logout() async {
    await ApiClient.storage.delete(key: 'access_token');
    ref.read(signedInProvider.notifier).set(false);
  }
}

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key, required this.onLeave});
  final VoidCallback onLeave;
  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  bool _scanning = false;
  String? _scanMessage;
  bool _scanOk = false;
  Future<void> _scan() async {
    final qrValue = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder:
          (context) => SizedBox(
            height: MediaQuery.sizeOf(context).height * .78,
            child: const _AttendanceQrScanner(),
          ),
    );
    if (!mounted || qrValue == null) return;
    final qr = Uri.tryParse(qrValue);
    if (qr == null) {
      setState(() {
        _scanMessage =
            'This QR is not from the company web address. Print the poster from the company Wi-Fi web page and try again.';
        _scanOk = false;
      });
      return;
    }
    final apiHost =
        Uri.parse(ref.read(apiClientProvider).dio.options.baseUrl).host;
    const qrHost = String.fromEnvironment('ATTENDANCE_QR_HOST');
    final expectedQrHost = qrHost.isEmpty ? apiHost : qrHost;
    if (!{'http', 'https'}.contains(qr.scheme) ||
        qr.host != expectedQrHost ||
        qr.path != '/staff' ||
        qr.queryParameters['site'] != 'company') {
      setState(() {
        _scanMessage =
            'This QR is not from the company web address. Print the poster from the company Wi-Fi web page and try again.';
        _scanOk = false;
      });
      return;
    }

    setState(() => _scanning = true);
    try {
      await ref.read(apiClientProvider).mobileCheckIn();
      if (!mounted) return;
      setState(() {
        _scanMessage = 'QR scanned. Attendance recorded successfully.';
        _scanOk = true;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _scanMessage = _scanError(e);
        _scanOk = false;
      });
    } finally {
      if (mounted) setState(() => _scanning = false);
    }
  }

  String _scanError(Object error) => ref.read(apiClientProvider).message(error);

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.storage.read(key: 'username');
    return FutureBuilder<String?>(
      future: user,
      builder: (context, snapshot) {
        final name = snapshot.data ?? 'Employee';
        return RefreshIndicator(
          onRefresh: () => ref.read(apiClientProvider).attendance(),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(18, 8, 18, 28),
            children: [
              Text(
                'Hello, $name',
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w800,
                  color: navy,
                ),
              ),
              const SizedBox(height: 5),
              Text(
                DateFormat('EEEE, MMMM d').format(DateTime.now()),
                style: TextStyle(color: Colors.blueGrey.shade400),
              ),
              const SizedBox(height: 21),
              _ScanCard(scanning: _scanning, onScan: _scan),
              if (_scanMessage != null) ...[
                const SizedBox(height: 12),
                _scanOk ? SuccessBox(_scanMessage!) : ErrorBox(_scanMessage!),
              ],
              const SizedBox(height: 19),
              Row(
                children: [
                  Expanded(
                    child: FuturePanel(
                      title: 'Today at work',
                      future: ref.read(apiClientProvider).attendance(),
                      errorMessage: ref.read(apiClientProvider).message,
                      builder: (data) {
                        final key = DateFormat(
                          'yyyy-MM-dd',
                        ).format(DateTime.now());
                        final today =
                            data
                                .where((e) => '${e['date']}'.startsWith(key))
                                .toList();
                        final row = today.isEmpty ? null : today.first;
                        return Column(
                          children: [
                            _TimeRow(
                              label: 'Shift 1 check-in',
                              value: _time(row?['morningIn']),
                            ),
                            _TimeRow(
                              label: 'Shift 1 check-out',
                              value: _time(row?['morningOut']),
                            ),
                            _TimeRow(
                              label: 'Shift 2 check-in',
                              value: _time(row?['afternoonIn']),
                            ),
                            _TimeRow(
                              label: 'Shift 2 check-out',
                              value: _time(row?['afternoonOut']),
                            ),
                          ],
                        );
                      },
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Card(
                child: InkWell(
                  borderRadius: BorderRadius.circular(18),
                  onTap: widget.onLeave,
                  child: Padding(
                    padding: const EdgeInsets.all(17),
                    child: Row(
                      children: [
                        Container(
                          width: 43,
                          height: 43,
                          decoration: BoxDecoration(
                            color: const Color(0xFFFFF3DF),
                            borderRadius: BorderRadius.circular(13),
                          ),
                          child: const Icon(
                            Icons.event_available_outlined,
                            color: Color(0xFFD08D1D),
                          ),
                        ),
                        const SizedBox(width: 13),
                        const Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Request time off',
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: navy,
                                ),
                              ),
                              SizedBox(height: 4),
                              Text(
                                'Send a leave request to HR',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: Colors.blueGrey,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const Icon(Icons.chevron_right, color: Colors.blueGrey),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _AttendanceQrScanner extends StatefulWidget {
  const _AttendanceQrScanner();
  @override
  State<_AttendanceQrScanner> createState() => _AttendanceQrScannerState();
}

class _AttendanceQrScannerState extends State<_AttendanceQrScanner> {
  bool _found = false;

  void _onDetect(BarcodeCapture capture) {
    if (_found || capture.barcodes.isEmpty) return;
    final value = capture.barcodes.first.rawValue;
    if (value == null || value.isEmpty) return;
    _found = true;
    Navigator.of(context).pop(value);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Scan company QR'),
      leading: IconButton(
        icon: const Icon(Icons.close),
        onPressed: () => Navigator.of(context).pop(),
      ),
    ),
    body: Column(
      children: [
        Expanded(
          child: Stack(
            alignment: Alignment.center,
            children: [
              MobileScanner(onDetect: _onDetect),
              IgnorePointer(
                child: Container(
                  width: 250,
                  height: 250,
                  decoration: BoxDecoration(
                    border: Border.all(color: Colors.white, width: 3),
                    borderRadius: BorderRadius.circular(20),
                  ),
                ),
              ),
            ],
          ),
        ),
        const Padding(
          padding: EdgeInsets.all(20),
          child: Text(
            'Place the full company attendance QR inside the frame.',
            textAlign: TextAlign.center,
          ),
        ),
      ],
    ),
  );
}

class _ScanCard extends StatelessWidget {
  const _ScanCard({required this.scanning, required this.onScan});
  final bool scanning;
  final VoidCallback onScan;
  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      gradient: const LinearGradient(
        colors: [Color(0xFF234477), Color(0xFF4778F5)],
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
      ),
      borderRadius: BorderRadius.circular(22),
      boxShadow: [
        BoxShadow(
          color: blue.withValues(alpha: .2),
          blurRadius: 22,
          offset: const Offset(0, 9),
        ),
      ],
    ),
    padding: const EdgeInsets.all(21),
    child: Column(
      children: [
        Row(
          children: [
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Ready to check in?',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  SizedBox(height: 5),
                  Text(
                    'Scan the company QR to record attendance',
                    style: TextStyle(color: Color(0xFFD7E3FF), fontSize: 12),
                  ),
                ],
              ),
            ),
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: .13),
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Icon(Icons.qr_code_2, color: Colors.white, size: 20),
            ),
          ],
        ),
        const SizedBox(height: 22),
        InkWell(
          onTap: scanning ? null : onScan,
          borderRadius: BorderRadius.circular(50),
          child: Container(
            width: 88,
            height: 88,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: Colors.white.withValues(alpha: .16),
              border: Border.all(
                color: Colors.white.withValues(alpha: .45),
                width: 1.5,
              ),
            ),
            child: Center(
              child:
                  scanning
                      ? const SizedBox(
                        width: 31,
                        height: 31,
                        child: CircularProgressIndicator(
                          color: Colors.white,
                          strokeWidth: 2.5,
                        ),
                      )
                      : const Icon(
                        Icons.qr_code_scanner,
                        color: Colors.white,
                        size: 48,
                      ),
            ),
          ),
        ),
        const SizedBox(height: 11),
        Text(
          scanning ? 'Verifying attendance...' : 'Tap to scan company QR',
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.w600,
            fontSize: 12,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          'Attendance is recorded after the company QR is scanned.',
          style: TextStyle(
            color: Colors.white.withValues(alpha: .75),
            fontSize: 10,
          ),
        ),
      ],
    ),
  );
}

class AttendanceScreen extends ConsumerWidget {
  const AttendanceScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) => RefreshIndicator(
    onRefresh: () => ref.read(apiClientProvider).attendance(),
    child: ListView(
      padding: const EdgeInsets.all(18),
      children: [
        Text(
          'Attendance history',
          style: Theme.of(context).textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w800,
            color: navy,
          ),
        ),
        const SizedBox(height: 5),
        Text(
          'Your recorded work days and check-in times',
          style: TextStyle(color: Colors.blueGrey.shade400),
        ),
        const SizedBox(height: 15),
        FuturePanel(
          title: 'Recent days',
          future: ref.read(apiClientProvider).attendance(),
          builder:
              (rows) =>
                  rows.isEmpty
                      ? const _Empty('No attendance records yet.')
                      : Column(
                        children:
                            rows.map((r) => _AttendanceTile(row: r)).toList(),
                      ),
        ),
      ],
    ),
  );
}

class _AttendanceTile extends StatelessWidget {
  const _AttendanceTile({required this.row});
  final Map<String, dynamic> row;
  @override
  Widget build(BuildContext context) {
    final date = DateTime.tryParse('${row['date']}') ?? DateTime.now();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(15),
        child: Column(
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    DateFormat('EEE, MMM d').format(date),
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      color: navy,
                    ),
                  ),
                ),
                _StatusChip('${row['primaryStatus'] ?? 'INCOMPLETE'}'),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _smallTime(
                    'Shift 1',
                    row['morningIn'],
                    row['morningOut'],
                  ),
                ),
                Expanded(
                  child: _smallTime(
                    'Shift 2',
                    row['afternoonIn'],
                    row['afternoonOut'],
                  ),
                ),
              ],
            ),
            const Divider(height: 21),
            Row(
              children: [
                _tinyMetric(
                  'Worked',
                  '${(numValue(row['workedMinutes']) / 60).floor()}h ${numValue(row['workedMinutes']) % 60}m',
                ),
                const Spacer(),
                _tinyMetric(
                  'Late',
                  row['lateMinutes'] == null
                      ? '0 min'
                      : '${row['lateMinutes']} min',
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

Widget _smallTime(String label, dynamic start, dynamic end) => Column(
  crossAxisAlignment: CrossAxisAlignment.start,
  children: [
    Text(label, style: const TextStyle(fontSize: 10, color: Colors.blueGrey)),
    const SizedBox(height: 4),
    Text(
      '${_time(start)}  Ã¢â‚¬â€œ  ${_time(end)}',
      style: const TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w600,
        color: navy,
      ),
    ),
  ],
);
Widget _tinyMetric(String title, String value) => Row(
  children: [
    Text(
      '$title ',
      style: TextStyle(fontSize: 11, color: Colors.blueGrey.shade400),
    ),
    Text(
      value,
      style: const TextStyle(
        fontSize: 11,
        fontWeight: FontWeight.w700,
        color: navy,
      ),
    ),
  ],
);

class SalaryScreen extends ConsumerWidget {
  const SalaryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return ListView(
      padding: const EdgeInsets.all(18),
      children: [
        Text(
          'Salary & payslips',
          style: Theme.of(context).textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w800,
            color: navy,
          ),
        ),
        const SizedBox(height: 5),
        Text(
          'Your current salary and approved payroll history',
          style: TextStyle(color: Colors.blueGrey.shade400),
        ),
        const SizedBox(height: 15),
        FuturePanel<Map<String, dynamic>?>(
          title: 'Current salary',
          future: ref.read(apiClientProvider).salary(),
          builder: (salary) {
            if (salary == null)
              return const _Empty('Salary details are not available.');
            return Container(
              width: double.infinity,
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: navy,
                borderRadius: BorderRadius.circular(17),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'BASIC MONTHLY',
                    style: TextStyle(
                      color: Color(0xFFAFC2E3),
                      fontSize: 10,
                      letterSpacing: 1.2,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _money(salary['basicSalary']),
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      fontSize: 30,
                    ),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    'Effective ${_date(salary['effectiveFrom'])}',
                    style: const TextStyle(
                      color: Color(0xFFB8C7DE),
                      fontSize: 11,
                    ),
                  ),
                ],
              ),
            );
          },
        ),
        const SizedBox(height: 14),
        FuturePanel<List<dynamic>>(
          title: 'Payslip history',
          future: ref.read(apiClientProvider).payslips(),
          builder: (rows) {
            if (rows.isEmpty)
              return const _Empty('Approved payslips will appear here.');
            return Column(
              children:
                  rows.map((item) {
                    final row = Map<String, dynamic>.from(item as Map);
                    final pay =
                        row['payroll'] is Map
                            ? Map<String, dynamic>.from(row['payroll'] as Map)
                            : <String, dynamic>{};
                    final month = numValue(pay['month']);
                    final year = numValue(pay['year']);
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: const Color(0xFFEAF0FF),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: const Icon(
                          Icons.receipt_long_outlined,
                          color: blue,
                        ),
                      ),
                      title: Text(
                        DateFormat(
                          'MMMM yyyy',
                        ).format(DateTime(year, month, 1)),
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          color: navy,
                        ),
                      ),
                      subtitle: Text(
                        'Net salary Â· ${_status(pay['status'])}',
                        style: const TextStyle(fontSize: 11),
                      ),
                      trailing: Text(
                        _money(row['netSalary']),
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          color: navy,
                        ),
                      ),
                    );
                  }).toList(),
            );
          },
        ),
      ],
    );
  }
}

class LeaveScreen extends ConsumerStatefulWidget {
  const LeaveScreen({super.key});
  @override
  ConsumerState<LeaveScreen> createState() => _LeaveScreenState();
}

class _LeaveScreenState extends ConsumerState<LeaveScreen> {
  int? _type;
  DateTime? _start;
  DateTime? _end;
  final _reason = TextEditingController();
  bool _sending = false;
  String? _message;
  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _pick(bool start) async {
    final picked = await showDatePicker(
      context: context,
      initialDate:
          start
              ? (_start ?? DateTime.now())
              : (_end ?? _start ?? DateTime.now()),
      firstDate: DateTime.now().subtract(const Duration(days: 365)),
      lastDate: DateTime.now().add(const Duration(days: 730)),
    );
    if (picked != null) setState(() => start ? _start = picked : _end = picked);
  }

  Future<void> _submit() async {
    if (_type == null ||
        _start == null ||
        _end == null ||
        _reason.text.trim().isEmpty) {
      setState(
        () => _message = 'Choose a leave type, dates, and enter a reason.',
      );
      return;
    }
    if (_end!.isBefore(_start!)) {
      setState(
        () => _message = 'The end date must be on or after the start date.',
      );
      return;
    }
    setState(() => _sending = true);
    try {
      await ref
          .read(apiClientProvider)
          .submitLeave(
            leaveTypeId: _type!,
            start: _start!,
            end: _end!,
            reason: _reason.text.trim(),
          );
      setState(() => _message = 'Leave request sent to HR.');
      _reason.clear();
    } catch (e) {
      setState(() => _message = ref.read(apiClientProvider).message(e));
    } finally {
      setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Request leave')),
    body: ListView(
      padding: const EdgeInsets.all(18),
      children: [
        FuturePanel(
          title: 'New request',
          future: ref.read(apiClientProvider).leaveTypes(),
          builder:
              (types) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<int>(
                    initialValue: _type,
                    decoration: const InputDecoration(labelText: 'Leave type'),
                    items:
                        types.map((t) {
                          final item = Map<String, dynamic>.from(t as Map);
                          return DropdownMenuItem<int>(
                            value: numValue(item['id']),
                            child: Text(
                              '${item['name']} Ã‚Â· ${item['isPaid'] == true ? 'Paid' : 'Unpaid'}',
                            ),
                          );
                        }).toList(),
                    onChanged: (value) => setState(() => _type = value),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _pick(true),
                          icon: const Icon(Icons.calendar_today_outlined),
                          label: Text(
                            _start == null
                                ? 'Start date'
                                : DateFormat('MMM d, y').format(_start!),
                          ),
                        ),
                      ),
                      const SizedBox(width: 9),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _pick(false),
                          icon: const Icon(Icons.event_outlined),
                          label: Text(
                            _end == null
                                ? 'End date'
                                : DateFormat('MMM d, y').format(_end!),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _reason,
                    minLines: 3,
                    maxLines: 5,
                    decoration: const InputDecoration(
                      labelText: 'Reason',
                      alignLabelWithHint: true,
                    ),
                  ),
                  if (_message != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(
                        _message!,
                        style: TextStyle(
                          color:
                              _message!.contains('sent')
                                  ? Colors.green
                                  : Colors.red,
                        ),
                      ),
                    ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _sending ? null : _submit,
                    child:
                        _sending
                            ? const SizedBox(
                              width: 19,
                              height: 19,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                            : const Text('Submit request'),
                  ),
                ],
              ),
        ),
        const SizedBox(height: 15),
        FuturePanel(
          title: 'My requests',
          future: ref.read(apiClientProvider).leaveRequests(),
          builder:
              (rows) =>
                  rows.isEmpty
                      ? const _Empty('You have no leave requests.')
                      : Column(
                        children:
                            rows
                                .map(
                                  (r) => ListTile(
                                    contentPadding: EdgeInsets.zero,
                                    leading: const Icon(
                                      Icons.event_note_outlined,
                                      color: blue,
                                    ),
                                    title: Text(
                                      '${_date(r['startDate'])} Ã¢â‚¬â€œ ${_date(r['endDate'])}',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    subtitle: Text(
                                      '${r['reason'] ?? ''}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    trailing: _StatusChip(
                                      '${r['status'] ?? 'PENDING'}',
                                    ),
                                  ),
                                )
                                .toList(),
                      ),
        ),
      ],
    ),
  );
}

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key, required this.onLogout});
  final VoidCallback onLogout;
  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  final _code = TextEditingController();
  final _key = TextEditingController();
  bool _saved = false;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final c = await ApiClient.storage.read(key: 'scanner_device_code');
    final k = await ApiClient.storage.read(key: 'scanner_api_key');
    if (mounted)
      setState(() {
        _code.text = c ?? '';
        _key.text = k ?? '';
        _saved = c != null && k != null;
      });
  }

  Future<void> _editAccount() async {
    final savedUsername = await ApiClient.storage.read(key: 'username') ?? '';
    if (!mounted) return;
    final username = TextEditingController(text: savedUsername);
    final currentPassword = TextEditingController();
    final newPassword = TextEditingController();
    var saving = false;
    String? error;

    try {
      final updated = await showDialog<bool>(
        context: context,
        builder:
            (dialogContext) => StatefulBuilder(
              builder:
                  (dialogContext, setDialogState) => AlertDialog(
                    title: const Text('Update account'),
                    content: SingleChildScrollView(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          TextField(
                            controller: username,
                            textInputAction: TextInputAction.next,
                            decoration: const InputDecoration(
                              labelText: 'Username',
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: currentPassword,
                            obscureText: true,
                            textInputAction: TextInputAction.next,
                            decoration: const InputDecoration(
                              labelText: 'Current password (required)',
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: newPassword,
                            obscureText: true,
                            decoration: const InputDecoration(
                              labelText: 'New password (optional)',
                              helperText: 'At least 8 characters',
                            ),
                          ),
                          if (error != null) ...[
                            const SizedBox(height: 10),
                            Text(
                              error!,
                              style: TextStyle(
                                color: Theme.of(context).colorScheme.error,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    actions: [
                      TextButton(
                        onPressed:
                            saving
                                ? null
                                : () => Navigator.of(dialogContext).pop(false),
                        child: const Text('Cancel'),
                      ),
                      FilledButton(
                        onPressed:
                            saving
                                ? null
                                : () async {
                                  final nextUsername = username.text.trim();
                                  final nextPassword = newPassword.text;
                                  if (currentPassword.text.isEmpty) {
                                    setDialogState(
                                      () =>
                                          error =
                                              'Enter your current password.',
                                    );
                                    return;
                                  }
                                  if (nextUsername.length < 3) {
                                    setDialogState(
                                      () =>
                                          error =
                                              'Username must be at least 3 characters.',
                                    );
                                    return;
                                  }
                                  if (nextPassword.isNotEmpty &&
                                      nextPassword.length < 8) {
                                    setDialogState(
                                      () =>
                                          error =
                                              'New password must be at least 8 characters.',
                                    );
                                    return;
                                  }
                                  if (nextUsername == savedUsername &&
                                      nextPassword.isEmpty) {
                                    setDialogState(
                                      () =>
                                          error =
                                              'Enter a new username or password.',
                                    );
                                    return;
                                  }
                                  setDialogState(() {
                                    saving = true;
                                    error = null;
                                  });
                                  try {
                                    final result = await ref
                                        .read(apiClientProvider)
                                        .updateAccount(
                                          currentPassword: currentPassword.text,
                                          username:
                                              nextUsername == savedUsername
                                                  ? null
                                                  : nextUsername,
                                          newPassword:
                                              nextPassword.isEmpty
                                                  ? null
                                                  : nextPassword,
                                        );
                                    final user = Map<String, dynamic>.from(
                                      result['user'] as Map,
                                    );
                                    await ApiClient.storage.write(
                                      key: 'username',
                                      value: user['username'] as String,
                                    );
                                    if (dialogContext.mounted) {
                                      Navigator.of(dialogContext).pop(true);
                                    }
                                  } catch (cause) {
                                    if (dialogContext.mounted) {
                                      setDialogState(
                                        () =>
                                            error = ref
                                                .read(apiClientProvider)
                                                .message(cause),
                                      );
                                    }
                                  } finally {
                                    if (dialogContext.mounted) {
                                      setDialogState(() => saving = false);
                                    }
                                  }
                                },
                        child: Text(saving ? 'Saving…' : 'Save changes'),
                      ),
                    ],
                  ),
            ),
      );
      if (updated == true && mounted) {
        setState(() {});
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Account updated successfully.')),
        );
      }
    } finally {
      username.dispose();
      currentPassword.dispose();
      newPassword.dispose();
    }
  }

  @override
  void dispose() {
    _code.dispose();
    _key.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(18),
    children: [
      Text(
        'Profile & device',
        style: Theme.of(context).textTheme.titleLarge?.copyWith(
          fontWeight: FontWeight.w800,
          color: navy,
        ),
      ),
      const SizedBox(height: 5),
      Text(
        'Manage your session and optional external scanner settings.',
        style: TextStyle(color: Colors.blueGrey.shade400),
      ),
      const SizedBox(height: 15),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(17),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Row(
                children: [
                  Icon(Icons.phonelink_lock_outlined, color: blue),
                  SizedBox(width: 9),
                  Text(
                    'Scanner device setup',
                    style: TextStyle(fontWeight: FontWeight.w700, color: navy),
                  ),
                ],
              ),
              const SizedBox(height: 7),
              Text(
                'Only set these values on an organization-managed attendance device. The scanner key is kept in Android secure storage.',
                style: TextStyle(
                  fontSize: 12,
                  color: Colors.blueGrey.shade400,
                  height: 1.45,
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _code,
                decoration: const InputDecoration(
                  labelText: 'Scanner device code',
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _key,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'One-time scanner API key',
                ),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () async {
                  if (_code.text.trim().isEmpty || _key.text.trim().isEmpty)
                    return;
                  await ref
                      .read(apiClientProvider)
                      .configureScanner(_code.text, _key.text);
                  _key.clear();
                  setState(() => _saved = true);
                  if (context.mounted)
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(
                        content: Text('Scanner credentials saved securely.'),
                      ),
                    );
                },
                child: Text(
                  _saved
                      ? 'Update scanner credentials'
                      : 'Save scanner credentials',
                ),
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 12),
      Card(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.person_outline, color: blue),
                title: const Text('Employee account'),
                subtitle: FutureBuilder<String?>(
                  future: ApiClient.storage.read(key: 'username'),
                  builder: (c, s) => Text(s.data ?? 'Signed in'),
                ),
              ),
              Align(
                alignment: Alignment.centerRight,
                child: Padding(
                  padding: const EdgeInsets.only(right: 12, bottom: 8),
                  child: TextButton.icon(
                    onPressed: _editAccount,
                    icon: const Icon(Icons.manage_accounts_outlined),
                    label: const Text('Change username or password'),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 12),
      OutlinedButton.icon(
        onPressed: widget.onLogout,
        icon: const Icon(Icons.logout),
        label: const Text('Sign out'),
      ),
    ],
  );
}

class FuturePanel<T> extends StatelessWidget {
  const FuturePanel({
    super.key,
    required this.title,
    required this.future,
    this.errorMessage,
    required this.builder,
  });
  final String title;
  final Future<T> future;
  final String Function(Object error)? errorMessage;
  final Widget Function(T data) builder;
  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(fontWeight: FontWeight.w700, color: navy),
          ),
          const SizedBox(height: 12),
          FutureBuilder<T>(
            future: future,
            builder: (context, s) {
              if (s.connectionState == ConnectionState.waiting)
                return const Padding(
                  padding: EdgeInsets.all(18),
                  child: Center(
                    child: SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  ),
                );
              if (s.hasError)
                return Text(
                  errorMessage?.call(s.error!) ??
                      s.error.toString().replaceFirst('Exception: ', ''),
                  style: const TextStyle(color: Colors.red, fontSize: 12),
                );
              return builder(s.data as T);
            },
          ),
        ],
      ),
    ),
  );
}

class _TimeRow extends StatelessWidget {
  const _TimeRow({required this.label, required this.value});
  final String label, value;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: TextStyle(color: Colors.blueGrey.shade400, fontSize: 12),
          ),
        ),
        Text(
          value,
          style: const TextStyle(
            color: navy,
            fontWeight: FontWeight.w700,
            fontSize: 12,
          ),
        ),
      ],
    ),
  );
}

class _StatusChip extends StatelessWidget {
  const _StatusChip(this.label);
  final String label;
  @override
  Widget build(BuildContext context) {
    final s = label.toLowerCase();
    final color =
        s.contains('approve') || s.contains('present') || s.contains('paid')
            ? const Color(0xFF168564)
            : s.contains('late') || s.contains('pending')
            ? const Color(0xFFB7801F)
            : s.contains('reject') || s.contains('absent')
            ? const Color(0xFFCE6267)
            : const Color(0xFF718099);
    final bg =
        s.contains('approve') || s.contains('present') || s.contains('paid')
            ? const Color(0xFFE7F7F1)
            : s.contains('late') || s.contains('pending')
            ? const Color(0xFFFFF4DF)
            : s.contains('reject') || s.contains('absent')
            ? const Color(0xFFFFF0F0)
            : const Color(0xFFF0F3F7);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        _status(label),
        style: TextStyle(
          fontSize: 10,
          fontWeight: FontWeight.w700,
          color: color,
        ),
      ),
    );
  }
}

class ErrorBox extends StatelessWidget {
  const ErrorBox(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: const Color(0xFFFFF0F0),
      borderRadius: BorderRadius.circular(10),
    ),
    child: Text(
      text,
      style: const TextStyle(color: Color(0xFFB8424A), fontSize: 12),
    ),
  );
}

class SuccessBox extends StatelessWidget {
  const SuccessBox(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: const Color(0xFFE7F7F1),
      borderRadius: BorderRadius.circular(10),
    ),
    child: Text(
      text,
      style: const TextStyle(color: Color(0xFF168564), fontSize: 12),
    ),
  );
}

class _Empty extends StatelessWidget {
  const _Empty(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 22),
    child: Center(
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: TextStyle(color: Colors.blueGrey.shade400, fontSize: 12),
      ),
    ),
  );
}

String _time(dynamic value) {
  if (value == null) return '--';
  final parsed = DateTime.tryParse('$value');
  return parsed == null ? '--' : DateFormat('h:mm a').format(parsed.toLocal());
}

String _date(dynamic value) {
  if (value == null) return 'Ã¢â‚¬â€';
  final parsed = DateTime.tryParse('$value');
  return parsed == null ? 'Ã¢â‚¬â€' : DateFormat('MMM d, y').format(parsed);
}

String _money(dynamic value) {
  final amount = value is num ? value : double.tryParse('$value') ?? 0;
  return NumberFormat.currency(symbol: '\$', decimalDigits: 2).format(amount);
}

String _status(dynamic value) => '${value ?? 'PENDING'}'
    .replaceAll('_', ' ')
    .toLowerCase()
    .split(' ')
    .map((p) => p.isEmpty ? p : '${p[0].toUpperCase()}${p.substring(1)}')
    .join(' ');
int numValue(dynamic value) =>
    value is num ? value.toInt() : int.tryParse('$value') ?? 0;
