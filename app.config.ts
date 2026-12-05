import { ExpoConfig, ConfigContext } from 'expo/config';
import { AndroidConfig, withAndroidManifest, withGradleProperties } from 'expo/config-plugins';
import { execSync } from 'child_process';

// only tag local builds, EAS Cloud builds already carry the channel/version
const getGitBranchName = (): string | null => {
  try {
    const branchName = execSync('git rev-parse --abbrev-ref HEAD', {
      stdio: ['pipe', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    if (branchName !== 'main') {
      return branchName;
    }
  } catch (error) {
    console.warn('Failed to get git branch name:', error);
  }
  return null;
};

// default 512m metaspace OOMs the Gradle daemon on release builds
const withGradleMemory = (config: ExpoConfig) =>
  withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => item.type !== 'property' || item.key !== 'org.gradle.jvmargs',
    );
    cfg.modResults.push({
      type: 'property',
      key: 'org.gradle.jvmargs',
      value: '-Xmx4096m -XX:MaxMetaspaceSize=1024m',
    });
    return cfg;
  });

// react-native-ble-plx's library manifest flags BLUETOOTH_SCAN as neverForLocation,
// which makes Android strip beacon advertisements from scan results
const withBeaconScanPermission = (config: ExpoConfig) =>
  withAndroidManifest(config, (cfg) => {
    AndroidConfig.Manifest.ensureToolsAvailable(cfg.modResults);
    const permissions = (cfg.modResults.manifest['uses-permission'] ??= []);
    let scan = permissions.find(
      (item) => item.$['android:name'] === 'android.permission.BLUETOOTH_SCAN',
    );
    if (!scan) {
      scan = { $: { 'android:name': 'android.permission.BLUETOOTH_SCAN' } };
      permissions.push(scan);
    }
    (scan.$ as Record<string, string>)['tools:remove'] = 'android:usesPermissionFlags';
    return cfg;
  });

export default ({ config }: ConfigContext): ExpoConfig =>
  withBeaconScanPermission(
    withGradleMemory({
      ...config,
      ...(process.env.APP_SLUG && { slug: process.env.APP_SLUG }),
      ...(process.env.APP_NAME && { name: process.env.APP_NAME }),
      ...(process.env.APP_ICON && { icon: process.env.APP_ICON }),
      extra: {
        ...config.extra,
        buildDate: new Date().toISOString(), // https://stackoverflow.com/a/65970202
        gitBranch: getGitBranchName(),
      },
    } as ExpoConfig),
  );
