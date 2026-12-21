export type DetectedOs =
  | 'ios'
  | 'ipados'
  | 'android'
  | 'windows'
  | 'macos'
  | 'linux'
  | 'unknown';

export type DetectedBrowser =
  | 'safari'
  | 'chrome'
  | 'edge'
  | 'firefox'
  | 'samsung'
  | 'in-app'
  | 'unknown';

export interface PwaDetectInput {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  isStandalone: boolean;
  hasBeforeInstallPrompt: boolean;
}

export interface PwaGuide {
  os: DetectedOs;
  browser: DetectedBrowser;
  isStandalone: boolean;
  hasBeforeInstallPrompt: boolean;
  environmentLabel: string;
  supportsNativePrompt: boolean;
  supportsInstall: boolean;
  title: string;
  subtitle: string;
  steps: string[];
  note?: string;
  copyText: string;
}

export function detectPwaEnvironment(input: PwaDetectInput): PwaGuide {
  const ua = (input.userAgent || '').toLowerCase();
  const platform = (input.platform || '').toLowerCase();
  const maxTouchPoints = Number(input.maxTouchPoints || 0);

  // Detect OS (including iPadOS 13+ reporting desktop MacIntel UA with touch points)
  let os: DetectedOs = 'unknown';
  if (/iphone|ipod/.test(ua)) {
    os = 'ios';
  } else if (/ipad/.test(ua) || (platform === 'macintel' && maxTouchPoints > 1)) {
    os = 'ipados';
  } else if (/android/.test(ua)) {
    os = 'android';
  } else if (/win/.test(ua) || platform.startsWith('win')) {
    os = 'windows';
  } else if (/mac os x|macintosh/.test(ua) || platform.startsWith('mac')) {
    os = 'macos';
  } else if (/linux|x11/.test(ua)) {
    os = 'linux';
  }

  // Detect Browser
  let browser: DetectedBrowser = 'unknown';
  if (/fban|fbav|instagram|line\/|tiktok|snapchat|wv\)/.test(ua)) {
    browser = 'in-app';
  } else if (/samsungbrowser/.test(ua)) {
    browser = 'samsung';
  } else if (/edg\/|edga\/|edgios/.test(ua)) {
    browser = 'edge';
  } else if (/firefox|fxios/.test(ua)) {
    browser = 'firefox';
  } else if (/crios|chrome|chromium/.test(ua)) {
    browser = 'chrome';
  } else if (/safari/.test(ua)) {
    browser = 'safari';
  }

  const osLabelMap: Record<DetectedOs, string> = {
    ios: 'iPhone',
    ipados: 'iPad',
    android: 'Android',
    windows: 'Windows',
    macos: 'macOS',
    linux: 'Linux',
    unknown: 'Your Device',
  };

  const browserLabelMap: Record<DetectedBrowser, string> = {
    safari: 'Safari',
    chrome: 'Chrome',
    edge: 'Edge',
    firefox: 'Firefox',
    samsung: 'Samsung Internet',
    'in-app': 'In-App Browser',
    unknown: 'Browser',
  };

  const environmentLabel = `${osLabelMap[os]} · ${browserLabelMap[browser]}`;

  if (input.isStandalone) {
    return {
      os,
      browser,
      isStandalone: true,
      hasBeforeInstallPrompt: false,
      environmentLabel,
      supportsNativePrompt: false,
      supportsInstall: false,
      title: 'Already Installed',
      subtitle: 'AutoBuffer Studio is running as a standalone app.',
      steps: [],
      copyText: 'AutoBuffer Studio is already installed on this device.',
    };
  }

  // Feature detection takes primary precedence over UA heuristics
  if (input.hasBeforeInstallPrompt) {
    const steps = [
      'Click "Install App" below to open your browser’s native install prompt.',
      'Confirm the installation in the dialog shown by your browser.',
      'Launch AutoBuffer Studio directly from your home screen, taskbar, or dock.',
    ];
    return {
      os,
      browser,
      isStandalone: false,
      hasBeforeInstallPrompt: true,
      environmentLabel,
      supportsNativePrompt: true,
      supportsInstall: true,
      title: 'Ready for One-Tap Install',
      subtitle: `Your browser (${environmentLabel}) supports direct app installation.`,
      steps,
      copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
    };
  }

  // In-app webviews typically block home screen installation
  if (browser === 'in-app') {
    const steps = [
      'Open the menu inside this in-app browser.',
      os === 'ios' || os === 'ipados'
        ? 'Choose "Open in Safari".'
        : 'Choose "Open in Chrome" or your default system browser.',
      'Then install AutoBuffer Studio from the browser menu.',
    ];
    return {
      os,
      browser,
      isStandalone: false,
      hasBeforeInstallPrompt: false,
      environmentLabel,
      supportsNativePrompt: false,
      supportsInstall: false,
      title: 'Open in Your Main Browser',
      subtitle: 'In-app browsers do not allow adding web apps directly.',
      steps,
      note: 'Switching to Safari or Chrome unlocks full installation support.',
      copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
    };
  }

  // iOS / iPadOS
  if (os === 'ios' || os === 'ipados') {
    if (browser === 'safari') {
      const steps = [
        `Tap the Share icon in the Safari ${os === 'ipados' ? 'toolbar (top right)' : 'bottom toolbar'}.`,
        'Scroll down the share sheet and tap "Add to Home Screen".',
        'Optionally edit the name, then tap "Add" in the top right corner.',
      ];
      return {
        os,
        browser,
        isStandalone: false,
        hasBeforeInstallPrompt: false,
        environmentLabel,
        supportsNativePrompt: false,
        supportsInstall: true,
        title: `Install on ${osLabelMap[os]} Safari`,
        subtitle: 'Add AutoBuffer Studio to your Home Screen for full-screen launch.',
        steps,
        copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
      };
    }

    const steps = [
      'Tap the Share button inside the address bar or browser menu.',
      'If "Add to Home Screen" is not visible, open this page in Safari.',
      'In Safari, tap Share → "Add to Home Screen" → "Add".',
    ];
    return {
      os,
      browser,
      isStandalone: false,
      hasBeforeInstallPrompt: false,
      environmentLabel,
      supportsNativePrompt: false,
      supportsInstall: true,
      title: `Install on ${osLabelMap[os]}`,
      subtitle: 'Safari provides the most reliable Home Screen installation on iOS.',
      steps,
      copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
    };
  }

  // Android
  if (os === 'android') {
    if (browser === 'chrome') {
      const steps = [
        'Tap the three-dot menu (⋮) in the top right corner of Chrome.',
        'Select "Install app" or "Add to Home screen".',
        'Tap "Install" to add AutoBuffer Studio to your app drawer.',
      ];
      return {
        os,
        browser,
        isStandalone: false,
        hasBeforeInstallPrompt: false,
        environmentLabel,
        supportsNativePrompt: false,
        supportsInstall: true,
        title: 'Install on Android Chrome',
        subtitle: 'Use Chrome’s menu if the automatic prompt has not appeared yet.',
        steps,
        copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
      };
    }

    if (browser === 'samsung') {
      const steps = [
        'Tap the menu button (≡) at the bottom right of Samsung Internet.',
        'Tap "Add page to" → "Home screen".',
        'Confirm by tapping "Add".',
      ];
      return {
        os,
        browser,
        isStandalone: false,
        hasBeforeInstallPrompt: false,
        environmentLabel,
        supportsNativePrompt: false,
        supportsInstall: true,
        title: 'Install on Samsung Internet',
        subtitle: 'Add AutoBuffer Studio directly to your Android home screen.',
        steps,
        copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
      };
    }

    const steps = [
      `Open the ${browserLabelMap[browser]} menu.`,
      'Select "Install" or "Add to Home screen".',
      'If unavailable, open this link in Google Chrome for full PWA support.',
    ];
    return {
      os,
      browser,
      isStandalone: false,
      hasBeforeInstallPrompt: false,
      environmentLabel,
      supportsNativePrompt: false,
      supportsInstall: true,
      title: 'Install on Android',
      subtitle: 'Steps may vary slightly depending on your browser.',
      steps,
      copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
    };
  }

  // macOS
  if (os === 'macos') {
    if (browser === 'safari') {
      const steps = [
        'In the macOS menu bar, click File.',
        'Select "Add to Dock…".',
        'Click "Add" to launch AutoBuffer Studio like a native Mac app.',
      ];
      return {
        os,
        browser,
        isStandalone: false,
        hasBeforeInstallPrompt: false,
        environmentLabel,
        supportsNativePrompt: false,
        supportsInstall: true,
        title: 'Add to Dock on macOS Safari',
        subtitle: 'Requires macOS Sonoma (14) or newer.',
        steps,
        copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
      };
    }

    if (browser === 'chrome' || browser === 'edge') {
      const steps = [
        `Look for the install icon on the right side of the ${browserLabelMap[browser]} address bar.`,
        `Or open the menu → ${browser === 'edge' ? 'Apps → "Install this site as an app"' : 'Save and share → "Install AutoBuffer"'}.`,
        'Confirm installation to add it to your Applications & Dock.',
      ];
      return {
        os,
        browser,
        isStandalone: false,
        hasBeforeInstallPrompt: false,
        environmentLabel,
        supportsNativePrompt: false,
        supportsInstall: true,
        title: `Install on macOS ${browserLabelMap[browser]}`,
        subtitle: 'Run AutoBuffer Studio in its own dedicated window.',
        steps,
        copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
      };
    }
  }

  // Windows
  if (os === 'windows' && (browser === 'edge' || browser === 'chrome')) {
    const steps = [
      `Click the install icon inside the right edge of the ${browserLabelMap[browser]} address bar.`,
      `Or open the menu (⋯ / ⋮) → ${browser === 'edge' ? 'Apps → "Install AutoBuffer"' : 'Cast, save, and share → "Install AutoBuffer"'}.`,
      'Click "Install" to pin AutoBuffer Studio to your Start Menu or Taskbar.',
    ];
    return {
      os,
      browser,
      isStandalone: false,
      hasBeforeInstallPrompt: false,
      environmentLabel,
      supportsNativePrompt: false,
      supportsInstall: true,
      title: `Install on Windows ${browserLabelMap[browser]}`,
      subtitle: 'Launch AutoBuffer Studio as a desktop window.',
      steps,
      copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
    };
  }

  // Firefox desktop / unsupported fallback
  if (browser === 'firefox') {
    const steps = [
      'Desktop Firefox does not natively support installing web apps.',
      'For a standalone app window, open AutoBuffer Studio in Chrome, Edge, or Safari.',
      'You can still bookmark this page or use AutoBuffer Studio directly in your browser.',
    ];
    return {
      os,
      browser,
      isStandalone: false,
      hasBeforeInstallPrompt: false,
      environmentLabel,
      supportsNativePrompt: false,
      supportsInstall: false,
      title: 'Browser Installation Not Supported',
      subtitle: 'Desktop Firefox does not include a built-in web app installer.',
      steps,
      copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...steps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
    };
  }

  const fallbackSteps = [
    'Open your browser menu (usually in the top right corner).',
    'Look for "Install app", "Add to Home screen", or "Add to Dock".',
    'If unavailable, open AutoBuffer Studio in Chrome, Edge, or Safari.',
  ];
  return {
    os,
    browser,
    isStandalone: false,
    hasBeforeInstallPrompt: false,
    environmentLabel,
    supportsNativePrompt: false,
    supportsInstall: false,
    title: 'Manual Installation Steps',
    subtitle: 'Your browser did not expose an automatic install prompt.',
    steps: fallbackSteps,
    copyText: [`Install AutoBuffer Studio (${environmentLabel})`, ...fallbackSteps.map((s, i) => `${i + 1}. ${s}`)].join('\n'),
  };
}
