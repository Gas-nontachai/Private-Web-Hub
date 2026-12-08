import 'package:flutter/material.dart';

import '../core/ad_blocking.dart';
import '../core/settings.dart';

class AdGuardStatus extends StatelessWidget {
  const AdGuardStatus({super.key, required this.settings});
  final SiteSettings settings;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<AdGuardState>(
    valueListenable: AdGuardEngine.instance.state,
    builder: (_, state, _) {
      if (!settings.blockAdsEnabled || state == AdGuardState.ready) {
        return const SizedBox.shrink();
      }
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(
          children: [
            const Icon(Icons.shield_outlined),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(
                liveRegion: true,
                child: Text(
                  state == AdGuardState.failed
                      ? 'AdGuard ไม่พร้อม · เลือกเว็บเพื่อดูทางเลือก'
                      : 'กำลังเตรียม AdGuard · เลือกเว็บได้เลย',
                ),
              ),
            ),
            if (state == AdGuardState.failed)
              TextButton(
                onPressed: () => AdGuardEngine.instance.retry(),
                child: const Text('ลองอีกครั้ง'),
              ),
          ],
        ),
      );
    },
  );
}

class BrowserPreparation extends StatelessWidget {
  const BrowserPreparation({
    super.key,
    required this.siteName,
    required this.failed,
    required this.onCancel,
    required this.onRetry,
    required this.onContinue,
  });
  final String siteName;
  final bool failed;
  final VoidCallback onCancel, onRetry, onContinue;

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (!failed) const CircularProgressIndicator(),
          if (failed) const Icon(Icons.shield_outlined, size: 40),
          const SizedBox(height: 16),
          Text(siteName, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          Semantics(
            liveRegion: true,
            child: Text(
              failed
                  ? 'เตรียมตัวกรองไม่สำเร็จ · ยังไม่ได้เปิดเว็บไซต์'
                  : 'กำลังเตรียมตัวกรอง · จะเปิดเว็บให้อัตโนมัติเมื่อพร้อม',
              textAlign: TextAlign.center,
            ),
          ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 12,
            runSpacing: 12,
            alignment: WrapAlignment.center,
            children: [
              if (failed)
                FilledButton(
                  autofocus: true,
                  onPressed: onRetry,
                  child: const Text('ลองอีกครั้ง'),
                ),
              OutlinedButton(
                autofocus: !failed,
                onPressed: onCancel,
                child: const Text('กลับ'),
              ),
              if (failed)
                TextButton(
                  onPressed: onContinue,
                  child: const Text('เปิดด้วยกฎเฉพาะเว็บ (ไม่มี AdGuard)'),
                ),
            ],
          ),
        ],
      ),
    ),
  );
}
