import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [platform, profile, location, ...extraArgs] = process.argv.slice(2);
const environments = {
    development: 'development',
    preview: 'preview',
    production: 'production',
    'prod-apk': 'production',
    simulator: 'development',
};

if (
    !['android', 'ios'].includes(platform) ||
    !Object.hasOwn(environments, profile) ||
    !['local', 'cloud'].includes(location) ||
    (platform === 'android' && profile === 'simulator') ||
    (platform === 'ios' && profile === 'prod-apk') ||
    extraArgs.length > 0
) {
    throw new Error('Use a build:android:* or build:ios:* package script.');
}

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const args = ['build', '--platform', platform, '--profile', profile];

if (location === 'local') {
    const parent = join(
        projectRoot,
        'artifacts',
        platform,
        environments[profile],
    );
    mkdirSync(parent, { recursive: true });
    const timestamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
    const directory = mkdtempSync(join(parent, `${profile}-${timestamp}-`));
    const extension =
        platform === 'android'
            ? profile === 'production'
                ? 'aab'
                : 'apk'
            : profile === 'simulator'
                ? 'tar.gz'
                : 'ipa';
    const output = join(directory, `retail-management-system.${extension}`);
    args.push('--local', '--output', output);
    console.log(`Local build output: ${output}`);
}

// Argument arrays preserve paths containing spaces without shell interpolation.
const result = spawnSync('eas', args, {
    cwd: projectRoot,
    stdio: 'inherit',
    env: process.env,
});

if (result.error?.code === 'ENOENT') {
    throw new Error('EAS CLI is required on PATH. See README.md prerequisites.');
}
if (result.error) throw result.error;
process.exit(result.status ?? 1);
