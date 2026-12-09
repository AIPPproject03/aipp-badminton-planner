import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();

test('Electron IPC parity: every preload channel has a matching main.ts handler and every api.ts method supports window.aippBridge', () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.ts'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(ROOT, 'electron/preload.ts'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(ROOT, 'src/client/api.ts'), 'utf8');

  // 1. Extract ipcMain.handle('channel', ...) in main.ts
  const mainChannels = new Set<string>();
  for (const match of mainSrc.matchAll(/ipcMain\.handle\(\s*['"]([^'"]+)['"]/g)) {
    mainChannels.add(match[1]);
  }

  // 2. Extract ipcRenderer.invoke('channel', ...) in preload.ts
  const preloadChannels = new Set<string>();
  for (const match of preloadSrc.matchAll(/ipcRenderer\.invoke\(\s*['"]([^'"]+)['"]/g)) {
    preloadChannels.add(match[1]);
  }

  assert.ok(mainChannels.size >= 45, `Expected >=45 IPC handlers, found ${mainChannels.size}`);
  for (const ch of preloadChannels) {
    assert.ok(mainChannels.has(ch), `Missing ipcMain.handle for preload channel "${ch}"`);
  }
  for (const ch of mainChannels) {
    assert.ok(preloadChannels.has(ch), `Unused ipcMain.handle "${ch}" not invoked by preload.ts`);
  }

  // 3. Verify Electron security posture in main.ts
  assert.match(mainSrc, /contextIsolation:\s*true/);
  assert.match(mainSrc, /nodeIntegration:\s*false/);
  assert.match(mainSrc, /sandbox:\s*true/);
  assert.match(mainSrc, /webSecurity:\s*true/);
  assert.match(mainSrc, /requestSingleInstanceLock\(\)/);
  assert.match(mainSrc, /setWindowOpenHandler/);

  // 4. Verify every preload bridge method exists on aippApi and routes via window.aippBridge
  const bridgeObjMatch = preloadSrc.match(/const bridge:\s*AippDesktopBridge\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(bridgeObjMatch, 'Could not find bridge object in preload.ts');
  const bridgeMethods = Array.from(bridgeObjMatch[1].matchAll(/^\s{2}([a-zA-Z0-9_]+)\s*:/gm)).map(
    (m) => m[1]
  );
  assert.ok(bridgeMethods.length >= 45, `Expected >=45 bridge methods, found ${bridgeMethods.length}`);

  for (const method of bridgeMethods) {
    const pattern = new RegExp(`${method}\\([^)]*\\)[^{]*\\{[\\s\\S]*?window\\.aippBridge\\.${method}\\(`);
    assert.match(
      apiSrc,
      pattern,
      `aippApi.${method} must delegate to window.aippBridge.${method} for offline Electron mode`
    );
  }
});

test('Electron packaging config, relative Vite base, Windows icon assets, and compiled CommonJS entrypoint are valid', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    main: string;
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  const builderCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'electron-builder.json'), 'utf8')) as {
    appId: string;
    win: { icon: string; target: Array<{ target: string }> };
    asarUnpack: string[];
  };
  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');

  assert.equal(pkg.main, 'dist-electron/electron/main.js');
  assert.ok(pkg.dependencies.exceljs, 'exceljs must be in dependencies');
  assert.ok(pkg.dependencies['pdf-lib'], 'pdf-lib must be in dependencies');
  assert.ok(pkg.dependencies['better-sqlite3'], 'better-sqlite3 must be in dependencies');
  assert.ok(!pkg.dependencies.electron, 'electron must NOT be in runtime dependencies (breaks electron-builder)');
  assert.ok(!pkg.dependencies['electron-builder'], 'electron-builder must NOT be in runtime dependencies');
  assert.ok(pkg.devDependencies.electron, 'electron must be in devDependencies');
  assert.ok(pkg.devDependencies['electron-builder'], 'electron-builder must be in devDependencies');

  assert.match(viteCfg, /base:\s*['"]\.\/['"]/);
  assert.equal(builderCfg.win.icon, 'build/icon.ico');
  assert.ok(builderCfg.asarUnpack.some((p) => p.includes('better-sqlite3')));

  // Verify compiled electron artifacts & icons exist after prepare/build:electron
  assert.ok(fs.existsSync(path.join(ROOT, 'build/icon.ico')), 'build/icon.ico must exist');
  assert.ok(fs.existsSync(path.join(ROOT, 'build/icon.png')), 'build/icon.png must exist');
  assert.ok(fs.existsSync(path.join(ROOT, 'dist/index.html')), 'dist/index.html must exist');
  assert.ok(
    fs.existsSync(path.join(ROOT, 'dist-electron/electron/main.js')),
    'dist-electron/electron/main.js must exist'
  );
  assert.ok(
    fs.existsSync(path.join(ROOT, 'dist-electron/electron/preload.js')),
    'dist-electron/electron/preload.js must exist'
  );
  const distElectronPkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'dist-electron/package.json'), 'utf8')
  ) as { type: string };
  assert.equal(distElectronPkg.type, 'commonjs');

  // Verify dist/index.html uses relative ./assets/ paths (critical for Electron file:// loading)
  const indexHtml = fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8');
  assert.ok(indexHtml.includes('./assets/'), 'dist/index.html must reference relative ./assets/ for Electron file://');
});
