import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'api_client.dart';

final apiClientProvider = Provider<ApiClient>(
  (ref) => ApiClient(
    onUnauthorized: () => ref.read(signedInProvider.notifier).set(false),
  ),
);
final signedInProvider = NotifierProvider<SignedInNotifier, bool>(
  SignedInNotifier.new,
);

class SignedInNotifier extends Notifier<bool> {
  @override
  bool build() => false;
  void set(bool value) => state = value;
}
