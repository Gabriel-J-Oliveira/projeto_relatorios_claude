const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const url = new URL(process.env.LAB_TEST_URL || 'http://127.0.0.1:8179/analytics-lab/');
if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw new Error('O smoke visual aceita somente o Analytics Lab local em HTTP loopback.');
}

const chromeCandidates = [
  path.join(process.env.PROGRAMFILES || '', 'Google/Chrome/Application/chrome.exe'),
  path.join(process.env['ProgramFiles(x86)'] || '', 'Google/Chrome/Application/chrome.exe'),
  path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const chrome = process.env.LAB_CHROME || chromeCandidates.find(candidate => candidate && fs.existsSync(candidate));
if (process.env.LAB_CHROME && !fs.existsSync(process.env.LAB_CHROME)) {
  throw new Error('LAB_CHROME aponta para um executável inexistente.');
}

process.env.LAB_TEST_URL = url.toString();
process.env.LAB_SCREENSHOTS ||= path.join(root, 'artifacts', 'playwright', 'analytics-lab-shell');
if (chrome) process.env.LAB_CHROME = chrome;
fs.mkdirSync(process.env.LAB_SCREENSHOTS, { recursive: true });

const result = spawnSync(process.execPath, [path.join(root, 'analytics_lab', 'test_shell_browser.cjs')], {
  cwd: root,
  env: process.env,
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
