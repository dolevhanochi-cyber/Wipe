export function shouldShowIosInstallHint(input: {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  navigatorStandalone: boolean;
  displayModeStandalone: boolean;
}): boolean {
  const ua = input.userAgent;
  const iosDevice = /iPad|iPhone|iPod/.test(ua);
  const ipadDesktop = input.platform === 'MacIntel' && input.maxTouchPoints > 1;
  if (!iosDevice && !ipadDesktop) return false;
  if (input.navigatorStandalone || input.displayModeStandalone) return false;
  const otherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(ua);
  return /Safari/.test(ua) && !otherIosBrowser;
}
