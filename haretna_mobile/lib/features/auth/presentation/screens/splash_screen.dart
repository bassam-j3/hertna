import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/haretna_colors.dart';
import '../../../../shared/widgets/haretna_logo.dart';
import '../controllers/auth_controller.dart';

class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(authControllerProvider.notifier).checkSession();
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.haretna;
    return Scaffold(
      // Same white as the native launch screen in light mode, so the hand-off
      // from the Android splash to Flutter is seamless.
      backgroundColor: context.isDarkMode ? c.background : Colors.white,
      body: SafeArea(
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const HaretnaLogo.full(size: 220),
              const SizedBox(height: 8),
              Text(
                'مساعدة الجيران، بموافقة وخصوصية',
                style: TextStyle(color: c.textSecondary),
              ),
              const SizedBox(height: 32),
              const SizedBox(
                width: 28,
                height: 28,
                child: CircularProgressIndicator(strokeWidth: 2.5),
              ),
              const SizedBox(height: 12),
              Text(
                'جارٍ التحقق من الجلسة الآمنة…',
                style: TextStyle(color: c.textMuted, fontSize: 12),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
