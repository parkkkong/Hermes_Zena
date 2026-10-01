const { app, BrowserWindow, globalShortcut, screen, ipcMain, Menu } = require('electron');
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

// Electron 기본 상단 메뉴바(File, Edit, View, Window) 영구 완전 제거
Menu.setApplicationMenu(null);

// GPU 프로세스 크래시 방지 및 투명 창 WebGL 활성화 플래그
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('use-angle', 'd3d11');

let win;
let workspaceWin = null;
let hermesProcess = null;
let nextProcess = null;

// ─── 경로 / 포트 상수 ──────────────────────────────────────────────────────
const PROJECT_ROOT = path.resolve(__dirname, '..');
const NEXT_DEV_PORT = 3000;
const HERMES_PORT = 8643;

// ============================================================================
// [1단계] 기존 프로세스 정리
// ============================================================================

/**
 * Windows taskkill로 기존 electron / 포트3000 점유 프로세스를 강제 종료.
 * 자기 자신(현재 PID)은 제외.
 */
function killStaleProcesses() {
  const myPid = process.pid;
  console.log(`[Init] 기존 프로세스 정리 시작 (현재 PID: ${myPid})`);

  // 기존 Electron 인스턴스 정리 (자기 자신 제외)
  try {
    const result = execSync(
      `wmic process where "name='electron.exe'" get ProcessId /format:value`,
      { encoding: 'utf8', timeout: 5000 }
    );
    const pids = result
      .split('\n')
      .map(l => parseInt(l.replace('ProcessId=', '').trim()))
      .filter(pid => !isNaN(pid) && pid > 0 && pid !== myPid);

    for (const pid of pids) {
      try {
        execSync(`taskkill /PID ${pid} /F`, { timeout: 3000 });
        console.log(`[Init] 기존 Electron 종료: PID ${pid}`);
      } catch (_) {}
    }
  } catch (_) {}

  // 포트 3000 점유 프로세스 정리 (Next.js 잔여 프로세스)
  try {
    const result = execSync(
      `netstat -ano -p TCP | findstr ":${NEXT_DEV_PORT} "`,
      { encoding: 'utf8', timeout: 5000 }
    );
    const lines = result.trim().split('\n').filter(l => l.includes('LISTENING'));
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      const pid = parseInt(parts[parts.length - 1]);
      if (pid && pid !== myPid) {
        try {
          execSync(`taskkill /PID ${pid} /F`, { timeout: 3000 });
          console.log(`[Init] 포트 ${NEXT_DEV_PORT} 점유 프로세스 종료: PID ${pid}`);
        } catch (_) {}
      }
    }
  } catch (_) {}

  console.log('[Init] 기존 프로세스 정리 완료');
}

// ============================================================================
// 유틸: 포트가 열릴 때까지 500ms 간격 폴링
// ============================================================================

function waitForPort(port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const interval = setInterval(() => {
      const req = http.request({ host: '127.0.0.1', port, method: 'GET', path: '/' }, () => {
        clearInterval(interval);
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          clearInterval(interval);
          reject(new Error(`Port ${port} timeout after ${timeoutMs}ms`));
        }
      });
      req.end();
    }, 500);
  });
}

// ============================================================================
// [2단계] Hermes Gateway 시작
// ============================================================================

function findHermesExe() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'hermes', 'bin', 'hermes.exe'),
    path.join(process.env.USERPROFILE || '', '.hermes', 'bin', 'hermes.exe'),
    'hermes.exe', // PATH에 등록된 경우
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function startHermes() {
  return new Promise((resolve) => {
    const hermesExe = findHermesExe();
    if (!hermesExe) {
      console.warn('[Hermes] hermes.exe 를 찾을 수 없습니다. 건너뜁니다.');
      return resolve(false);
    }

    console.log(`[Hermes] 게이트웨이 시작: ${hermesExe}`);
    hermesProcess = spawn(hermesExe, ['gateway', 'run'], {
      detached: false,
      stdio: 'ignore',
      env: { ...process.env },
    });

    hermesProcess.on('error', (err) => {
      console.error('[Hermes] 게이트웨이 실행 실패:', err.message);
      hermesProcess = null;
      resolve(false);
    });

    hermesProcess.on('exit', (code, signal) => {
      console.log(`[Hermes] 게이트웨이 종료 (code=${code}, signal=${signal})`);
      hermesProcess = null;
    });

    // 포트 8643이 열릴 때까지 최대 8초 대기
    waitForPort(HERMES_PORT, 8000)
      .then(() => {
        console.log(`[Hermes] 게이트웨이 준비 완료 (port ${HERMES_PORT})`);
        resolve(true);
      })
      .catch(() => {
        console.warn('[Hermes] 포트 응답 대기 시간 초과 — 계속 진행합니다.');
        resolve(false);
      });
  });
}

function stopHermes() {
  if (hermesProcess && !hermesProcess.killed) {
    console.log('[Hermes] 게이트웨이 종료 중...');
    try { hermesProcess.kill('SIGTERM'); } catch (_) {}
    hermesProcess = null;
  }
}

// ============================================================================
// [3단계] Next.js Dev 서버 시작
// ============================================================================

function startNextDev() {
  return new Promise((resolve) => {
    console.log('[Next.js] 개발 서버 시작...');

    // Windows에서 .cmd 파일은 shell: true 없이 spawn하면 EINVAL 에러 발생
    nextProcess = spawn('npm', ['run', 'dev'], {
      cwd: PROJECT_ROOT,
      detached: false,
      stdio: 'pipe',
      shell: true,
      env: { ...process.env },
    });

    nextProcess.stdout.on('data', (data) => {
      process.stdout.write(`[Next.js] ${data}`);
    });
    nextProcess.stderr.on('data', (data) => {
      process.stderr.write(`[Next.js] ${data}`);
    });

    nextProcess.on('error', (err) => {
      console.error('[Next.js] 서버 실행 실패:', err.message);
      nextProcess = null;
      resolve(false);
    });

    nextProcess.on('exit', (code) => {
      console.log(`[Next.js] 서버 종료 (code=${code})`);
      nextProcess = null;
    });

    // 포트 3000이 열릴 때까지 최대 30초 대기
    waitForPort(NEXT_DEV_PORT, 30000)
      .then(() => {
        console.log(`[Next.js] 서버 준비 완료 (port ${NEXT_DEV_PORT})`);
        resolve(true);
      })
      .catch(() => {
        console.warn('[Next.js] 포트 응답 대기 시간 초과 — 계속 진행합니다.');
        resolve(false);
      });
  });
}

function stopNext() {
  if (nextProcess && !nextProcess.killed) {
    console.log('[Next.js] 서버 종료 중...');
    try { nextProcess.kill('SIGTERM'); } catch (_) {}
    nextProcess = null;
  }
}

function openWorkspaceWindow() {
  if (workspaceWin && !workspaceWin.isDestroyed()) {
    workspaceWin.show();
    workspaceWin.focus();
    return;
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: scrW, height: scrH } = primaryDisplay.workAreaSize;
  const wWidth = Math.min(1500, Math.floor(scrW * 0.88));
  const wHeight = Math.min(960, Math.floor(scrH * 0.90));
  const wX = Math.floor((scrW - wWidth) / 2);
  const wY = Math.floor((scrH - wHeight) / 2);

  // path는 파일 상단에서 이미 require됨
  workspaceWin = new BrowserWindow({
    width: wWidth,
    height: wHeight,
    x: wX,
    y: wY,
    minWidth: 900,
    minHeight: 650,
    frame: false,
    autoHideMenuBar: true,
    hasShadow: true,
    backgroundColor: '#121218',
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  workspaceWin.setMenuBarVisibility(false);
  workspaceWin.removeMenu();
  workspaceWin.loadURL(`http://localhost:${NEXT_DEV_PORT}/chat`);
  workspaceWin.once('ready-to-show', () => {
    workspaceWin.show();
    workspaceWin.focus();
  });
  workspaceWin.on('closed', () => {
    workspaceWin = null;
  });
}

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  const winWidth = 400;
  const winHeight = 600;
  const posX = width - winWidth - 20;
  const posY = height - winHeight - 20;

  win = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: posX,
    y: posY,
    transparent: true,   // 배경 투명화
    frame: false,        // 타이틀바 제거
    alwaysOnTop: true,   // 항상 위에 노출
    resizable: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false
    }
  });

  // [🖥️ 워크스페이스 ↗] 클릭 시 일반 브라우저 창 대신 네이티브 일렉트론 윈도우로 열기
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.includes('/chat')) {
      openWorkspaceWindow();
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  win.setMenuBarVisibility(false);
  win.loadURL(`http://localhost:${NEXT_DEV_PORT}`);

  win.webContents.on('did-finish-load', () => {
    const [x, y] = win.getPosition();
    console.log(`[Main] 일렉트론 윈도우 배치 완료: 화면 우측 하단 (x=${x}, y=${y}, 크기: ${winWidth}x${winHeight})`);
    win.show();
    win.focus();

    // 6초 후 렌더링 상태 캡처
    setTimeout(async () => {
      try {
        const image = await win.webContents.capturePage();
        const savePath = path.join(__dirname, 'electron_debug_capture.png');
        fs.writeFileSync(savePath, image.toPNG());
        console.log(`[Main] 렌더링 캡처 저장: ${savePath}`);
      } catch (err) {
        console.error('[Main] 캡처 실패:', err);
      }
    }, 6000);
  });

  // 처음 투명도 기본값 설정 (Windows 투명 창 WebGL 텍스처 보존을 위해 기본 1.0 유지)
  win.setOpacity(1.0);

  // 단축키 등록: Ctrl + Alt + Up (투명도 올리기)
  globalShortcut.register('CommandOrControl+Alt+Up', () => {
    let currentOpacity = win.getOpacity();
    if (currentOpacity < 1.0) {
      win.setOpacity(Math.min(1.0, currentOpacity + 0.05));
    }
  });

  // 단축키 등록: Ctrl + Alt + Down (투명도 낮추기)
  globalShortcut.register('CommandOrControl+Alt+Down', () => {
    let currentOpacity = win.getOpacity();
    if (currentOpacity > 0.2) { // 너무 투명해지면 안 보이니까 최소 0.2로 제한
      win.setOpacity(Math.max(0.2, currentOpacity - 0.05));
    }
  });

  // 단축키 등록: F12 (개발자 도구 토글)
  globalShortcut.register('F12', () => {
    win.webContents.toggleDevTools();
  });
}

// ============================================================================
// 메인 부트스트랩 — 순서 보장
// ============================================================================

app.whenReady().then(async () => {
  console.log('\n==============================');
  console.log('  ZENA Desktop Avatar 시작');
  console.log('==============================\n');

  // 1. 기존 프로세스 정리
  killStaleProcesses();

  // 2. Hermes 게이트웨이 시작 (실패해도 계속 진행)
  await startHermes();

  // 3. Next.js 개발 서버 시작 (포트 3000 열릴 때까지 대기)
  await startNextDev();

  // 4. 모든 서비스 준비 완료 → Electron 창 생성
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// ============================================================================
// 종료 처리
// ============================================================================

app.on('will-quit', () => {
  console.log('\n[Shutdown] ZENA 종료 중...');
  globalShortcut.unregisterAll();
  stopHermes();
  stopNext();
});

// 윈도우 제어 IPC 핸들러 (최소화, 최대화, 닫기)
ipcMain.on('window-minimize', (event) => {
  const targetWin = BrowserWindow.fromWebContents(event.sender);
  if (targetWin) targetWin.minimize();
});

ipcMain.on('window-maximize', (event) => {
  const targetWin = BrowserWindow.fromWebContents(event.sender);
  if (targetWin) {
    if (targetWin.isMaximized()) {
      targetWin.unmaximize();
    } else {
      targetWin.maximize();
    }
  }
});

ipcMain.on('window-close', (event) => {
  const targetWin = BrowserWindow.fromWebContents(event.sender);
  if (targetWin) targetWin.close();
});

ipcMain.on('open-workspace', () => {
  openWorkspaceWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});