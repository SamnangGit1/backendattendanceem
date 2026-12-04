import 'package:flutter/services.dart';

class ScannerBridge {
  static const _channel = MethodChannel('attendance_em/fingerprint');

  /// The vendor SDK must perform a real match and return its enrolled template reference.
  /// This method intentionally has no fallback to device-unlock biometrics.
  Future<ScannerMatch> scan() async {
    try {
      final result = await _channel.invokeMapMethod<String, dynamic>(
        'scanFingerprint',
      );
      if (result == null ||
          result['credentialRef'] is! String ||
          (result['credentialRef'] as String).isEmpty) {
        throw PlatformException(
          code: 'INVALID_MATCH',
          message: 'Scanner did not return a verified credential reference.',
        );
      }
      return ScannerMatch(
        credentialRef: result['credentialRef'] as String,
        matchScore: result['matchScore'] as int?,
      );
    } on MissingPluginException {
      throw Exception(
        'Fingerprint scanning is not configured. This app needs the external scanner manufacturer\'s Android SDK; the phone unlock sensor is not connected to employee attendance.',
      );
    } on PlatformException catch (error) {
      if (error.code == 'SCANNER_SDK_NOT_CONFIGURED') {
        throw Exception(
          'Fingerprint scanning is unavailable: the external scanner SDK has not been added. Provide the scanner make and model to connect it.',
        );
      }
      throw Exception(error.message ?? 'Fingerprint scanner could not complete the scan.');
    }
  }
}

class ScannerMatch {
  const ScannerMatch({required this.credentialRef, this.matchScore});
  final String credentialRef;
  final int? matchScore;
}
