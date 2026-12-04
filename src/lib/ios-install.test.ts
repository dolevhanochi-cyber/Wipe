import { shouldShowIosInstallHint } from './ios-install';

const iphoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

describe('iOS install hint', () => {
  test('shows only in iOS Safari before the app is installed', () => {
    expect(
      shouldShowIosInstallHint({
        userAgent: iphoneSafari,
        platform: 'iPhone',
        maxTouchPoints: 5,
        navigatorStandalone: false,
        displayModeStandalone: false,
      }),
    ).toBe(true);
    expect(
      shouldShowIosInstallHint({
        userAgent: iphoneSafari,
        platform: 'iPhone',
        maxTouchPoints: 5,
        navigatorStandalone: true,
        displayModeStandalone: false,
      }),
    ).toBe(false);
    expect(
      shouldShowIosInstallHint({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
        navigatorStandalone: false,
        displayModeStandalone: false,
      }),
    ).toBe(false);
    expect(
      shouldShowIosInstallHint({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 0,
        navigatorStandalone: false,
        displayModeStandalone: false,
      }),
    ).toBe(false);
  });
});
