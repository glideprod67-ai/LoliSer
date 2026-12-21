/* LoliSer — интеграция с браузером по умолчанию Windows (реестр HKCU) */
'use strict';

const { execFileSync } = require('child_process');

const PROG_ID = 'LoliSer';

function electron() {
  try { return require('electron'); } catch (e) { return null; }
}

function regQueryProgId() {
  if (process.platform !== 'win32') return '';
  try {
    const out = execFileSync('reg', [
      'query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice', '/v', 'ProgId',
    ], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    const m = /ProgId\s+REG_SZ\s+(\S+)/i.exec(out);
    return m ? m[1].trim() : '';
  } catch (e) {
    return '';
  }
}

function isDefaultBrowser() {
  if (process.platform !== 'win32') return false;
  const p = regQueryProgId();
  return p === PROG_ID || p.indexOf(PROG_ID + '.') === 0;
}

function regAdd(key, name, value, type) {
  const args = ['add', key];
  if (name) args.push('/v', name); else args.push('/ve');
  args.push('/t', type || 'REG_SZ', '/d', value, '/f');
  execFileSync('reg', args, { windowsHide: true, timeout: 8000, stdio: 'ignore' });
}

function launchCommand() {
  const exe = process.execPath;
  const el = electron();
  const app = el && el.app;
  if (app && !app.isPackaged && process.argv && process.argv.length >= 2) {
    return '"' + exe + '" "' + app.getAppPath() + '" "%1"';
  }
  return '"' + exe + '" "%1"';
}

function registerDefaultBrowser() {
  if (process.platform !== 'win32') return false;
  const cmd = launchCommand();
  const icon = process.execPath + ',0';
  const cap = 'Software\\Clients\\StartMenuInternet\\LoliSer\\Capabilities';
  const desc = 'Приватный браузер LoliSer: поиск без истории, оригинальные сайты, загрузки и блокировка рекламы';
  try {
    regAdd('HKCU\\Software\\Classes\\LoliSer', '', 'LoliSer Browser');
    regAdd('HKCU\\Software\\Classes\\LoliSer', 'URL Protocol', '');
    regAdd('HKCU\\Software\\Classes\\LoliSer\\Application', 'ApplicationName', 'LoliSer');
    regAdd('HKCU\\Software\\Classes\\LoliSer\\Application', 'ApplicationDescription', desc);
    regAdd('HKCU\\Software\\Classes\\LoliSer\\Application', 'ApplicationIcon', icon);
    regAdd('HKCU\\Software\\Classes\\LoliSer\\DefaultIcon', '', icon);
    regAdd('HKCU\\Software\\Classes\\LoliSer\\shell\\open\\command', '', cmd);

    regAdd('HKCU\\Software\\Clients\\StartMenuInternet\\LoliSer', '', 'LoliSer');
    regAdd('HKCU\\Software\\Clients\\StartMenuInternet\\LoliSer\\DefaultIcon', '', icon);
    regAdd('HKCU\\Software\\Clients\\StartMenuInternet\\LoliSer\\shell\\open\\command', '', cmd);
    regAdd('HKCU\\' + cap, 'ApplicationName', 'LoliSer');
    regAdd('HKCU\\' + cap, 'ApplicationDescription', desc);
    regAdd('HKCU\\' + cap, 'ApplicationIcon', icon);
    regAdd('HKCU\\' + cap + '\\UrlAssociations\\http', 'UserChoice', 'LoliSer');
    regAdd('HKCU\\' + cap + '\\UrlAssociations\\https', 'UserChoice', 'LoliSer');
    regAdd('HKCU\\Software\\RegisteredApplications', 'LoliSer', cap);

    const el = electron();
    if (el && el.app) {
      try { el.app.setAsDefaultProtocolClient('http'); } catch (e) {}
      try { el.app.setAsDefaultProtocolClient('https'); } catch (e) {}
    }
    return true;
  } catch (e) {
    return false;
  }
}

function openDefaultAppsSettings() {
  const el = electron();
  if (!el || !el.shell || process.platform !== 'win32') return false;
  try { el.shell.openExternal('ms-settings:defaultapps'); return true; } catch (e) { return false; }
}

module.exports = { PROG_ID, isDefaultBrowser, registerDefaultBrowser, openDefaultAppsSettings };
