import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.jawadtrader22.boloai',
  appName: 'Bolo AI',
  webDir: 'dist',
  android: { path: 'android-app' },
  plugins: { LocalNotifications: { smallIcon: 'ic_stat_bolo', iconColor: '#10b981' } },
};

export default config;
