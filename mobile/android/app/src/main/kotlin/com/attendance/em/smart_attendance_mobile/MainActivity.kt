package com.attendance.em.smart_attendance_mobile

import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterFragmentActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "attendance_em/fingerprint")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "scanFingerprint" -> result.error(
                        "SCANNER_SDK_NOT_CONFIGURED",
                        "Connect the scanner manufacturer's Android SDK before scanning.",
                        null
                    )
                    else -> result.notImplemented()
                }
            }
    }
}
