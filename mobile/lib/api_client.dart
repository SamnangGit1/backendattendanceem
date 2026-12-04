import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class ApiClient {
  ApiClient({this.onUnauthorized})
    : dio = Dio(
        BaseOptions(
          baseUrl: const String.fromEnvironment(
            'API_BASE_URL',
            defaultValue: 'http://192.168.18.249:3002/api',
          ),
          connectTimeout: const Duration(seconds: 12),
          receiveTimeout: const Duration(seconds: 18),
          headers: {'Accept': 'application/json'},
        ),
      ) {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await storage.read(key: 'access_token');
          if (token != null && token.isNotEmpty)
            options.headers['Authorization'] = 'Bearer $token';
          handler.next(options);
        },
        onError: (error, handler) async {
          if (error.response?.statusCode == 401 &&
              !error.requestOptions.path.endsWith('/auth/login')) {
            await storage.delete(key: 'access_token');
            onUnauthorized?.call();
          }
          handler.next(error);
        },
      ),
    );
  }

  final Dio dio;
  final void Function()? onUnauthorized;
  static const storage = FlutterSecureStorage();
  static const _deviceCodeKey = 'scanner_device_code';
  static const _scannerKeyKey = 'scanner_api_key';

  String message(Object error) {
    if (error is DioException) {
      if (error.response?.statusCode == 401)
        return 'Your session expired. Sign out and sign in again.';
      final data = error.response?.data;
      if (data is Map && data['message'] != null)
        return data['message'].toString();
      if (error.type == DioExceptionType.connectionError ||
          error.type == DioExceptionType.connectionTimeout) {
        final host = Uri.tryParse(dio.options.baseUrl)?.host;
        final server = host == null ? 'the attendance server' : host;
        return 'Cannot reach $server. Join company Wi-Fi or connect to the company VPN.';
      }
    }
    return error.toString().replaceFirst('Exception: ', '');
  }

  Future<Map<String, dynamic>> login(String username, String password) async {
    final response = await dio.post(
      '/auth/login',
      data: {'username': username, 'password': password},
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  Future<Map<String, dynamic>> updateAccount({
    required String currentPassword,
    String? username,
    String? newPassword,
  }) async {
    final response = await dio.patch(
      '/auth/account',
      data: {
        'currentPassword': currentPassword,
        if (username != null) 'username': username,
        if (newPassword != null) 'newPassword': newPassword,
      },
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  Future<List<dynamic>> attendance() async =>
      _list((await dio.get('/attendance')).data);
  Future<void> mobileCheckIn() async {
    await dio.post('/attendance/mobile-check-in');
  }

  Future<Map<String, dynamic>?> salary() async {
    final data = (await dio.get('/me/salary')).data;
    return data == null ? null : Map<String, dynamic>.from(data as Map);
  }

  Future<List<dynamic>> payslips() async =>
      _list((await dio.get('/me/payslips')).data);
  Future<List<dynamic>> leaveTypes() async =>
      _list((await dio.get('/leave-requests/types')).data);
  Future<List<dynamic>> leaveRequests() async =>
      _list((await dio.get('/leave-requests')).data);
  Future<void> submitLeave({
    required int leaveTypeId,
    required DateTime start,
    required DateTime end,
    required String reason,
  }) async {
    await dio.post(
      '/leave-requests',
      data: {
        'leaveTypeId': leaveTypeId,
        'startDate': _date(start),
        'endDate': _date(end),
        'reason': reason,
      },
    );
  }

  Future<void> configureScanner(String code, String apiKey) async {
    await storage.write(key: _deviceCodeKey, value: code.trim());
    await storage.write(key: _scannerKeyKey, value: apiKey.trim());
  }

  Future<(String?, String?)> scannerConfig() async => (
    await storage.read(key: _deviceCodeKey),
    await storage.read(key: _scannerKeyKey),
  );
  Future<void> clearScanner() async {
    await storage.delete(key: _deviceCodeKey);
    await storage.delete(key: _scannerKeyKey);
  }

  Future<void> scanAttendance({
    required String credentialRef,
    int? matchScore,
  }) async {
    final (deviceCode, scannerKey) = await scannerConfig();
    if (deviceCode == null ||
        scannerKey == null ||
        deviceCode.isEmpty ||
        scannerKey.isEmpty)
      throw Exception(
        'Configure this managed scanner device in Profile before scanning.',
      );
    await dio.post(
      '/attendance/scan',
      data: {
        'deviceCode': deviceCode,
        'credentialRef': credentialRef,
        if (matchScore != null) 'matchScore': matchScore,
      },
      options: Options(headers: {'x-scanner-key': scannerKey}),
    );
  }

  static List<dynamic> _list(dynamic value) =>
      value is List ? value : <dynamic>[];
  static String _date(DateTime value) =>
      '${value.year.toString().padLeft(4, '0')}-${value.month.toString().padLeft(2, '0')}-${value.day.toString().padLeft(2, '0')}';
}
