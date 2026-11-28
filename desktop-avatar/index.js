const { app, BrowserWindow, globalShortcut, screen, ipcMain, Menu, Tray, nativeImage } = require('electron');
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
let isAppQuitting = false;
let hermesProcess = null;
let nextProcess = null;
let rvcProcess = null;
let tray = null;


// ─── 경로 / 포트 상수 ──────────────────────────────────────────────────────
const PROJECT_ROOT = path.resolve(__dirname, '..');
const NEXT_DEV_PORT = 3000;
const HERMES_PORT = 8643;
const RVC_PORT = 8002;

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

  // 기존 Electron 인스턴스 정리 (자기 자신 제외) — Windows 11 호환 tasklist 사용
  try {
    const result = execSync(
      `tasklist /FI "IMAGENAME eq electron.exe" /FO CSV /NH`,
      { encoding: 'utf8', timeout: 5000 }
    );
    const lines = result.trim().split('\n');
    for (const line of lines) {
      const match = line.match(/^"electron\.exe","(\d+)"/i);
      if (match) {
        const pid = parseInt(match[1]);
        if (pid && pid !== myPid) {
          try {
            execSync(`taskkill /PID ${pid} /F`, { timeout: 3000 });
            console.log(`[Init] 기존 Electron 종료: PID ${pid}`);
          } catch (_) {}
        }
      }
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

  // 포트 8643 점유 프로세스 정리 (기존 Hermes 게이트웨이 강제 재시작을 통해 최신 config.yaml 반영)
  try {
    const result = execSync(
      `netstat -ano -p TCP | findstr ":${HERMES_PORT} "`,
      { encoding: 'utf8', timeout: 5000 }
    );
    const lines = result.trim().split('\n').filter(l => l.includes('LISTENING'));
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      const pid = parseInt(parts[parts.length - 1]);
      if (pid && pid !== myPid) {
        try {
          execSync(`taskkill /PID ${pid} /T /F`, { timeout: 3000 });
          console.log(`[Init] 기존 Hermes 게이트웨이(포트 ${HERMES_PORT}) 종료: PID ${pid}`);
        } catch (_) {}
      }
    }
  } catch (_) {}

  console.log('[Init] 기존 프로세스 정리 완료');
}

// ============================================================================
// 유틸: 포트가 열릴 때까지 500ms 간격 폴링
// ============================================================================

function waitForPort(port, timeoutMs, path = '/') {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const interval = setInterval(() => {
      const req = http.request({ host: '127.0.0.1', port, method: 'GET', path }, (res) => {
        if (res.statusCode && res.statusCode < 500) {
          clearInterval(interval);
          resolve();
        }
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
    const localAppData = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
    const hermesRoot = path.join(localAppData, 'hermes');
    const gatewayCmd = path.join(hermesRoot, 'gateway-service', 'Hermes_Gateway.cmd');
    const hermesPython = path.join(hermesRoot, 'hermes-agent', 'venv', 'Scripts', 'python.exe');

    const cleanEnv = {
      ...process.env,
      HERMES_HOME: hermesRoot,
      PYTHONIOENCODING: 'utf-8',
      HERMES_GATEWAY_DETACHED: '1',
      HERMES_SUPERVISED_CHILD: '1',
      VIRTUAL_ENV: path.join(hermesRoot, 'hermes-agent', 'venv'),
      PYTHONPATH: path.join(hermesRoot, 'hermes-agent') + (process.env.PYTHONPATH ? `;${process.env.PYTHONPATH}` : ''),
    };
    delete cleanEnv.HERMES_PROFILE;

    if (fs.existsSync(hermesPython)) {
      console.log(`[Hermes] 호스트 게이트웨이 새로 시작: ${hermesPython} -m hermes_cli.main gateway run`);
      hermesProcess = spawn(hermesPython, ['-m', 'hermes_cli.main', 'gateway', 'run', '--replace'], {
        cwd: hermesRoot,
        detached: false,
        stdio: 'ignore',
        windowsHide: true,
        env: cleanEnv,
      });
    } else if (fs.existsSync(gatewayCmd)) {
      console.log(`[Hermes] 게이트웨이 서비스 스크립트로 시작: ${gatewayCmd}`);
      hermesProcess = spawn('cmd.exe', ['/c', gatewayCmd], {
        cwd: hermesRoot,
        detached: false,
        stdio: 'ignore',
        windowsHide: true,
        env: cleanEnv,
      });
    } else {
      const hermesExe = findHermesExe();
      if (!hermesExe) {
        console.warn('[Hermes] 실행 가능한 Hermes 런타임을 찾을 수 없습니다. 건너뜁니다.');
        return resolve(false);
      }
      console.log(`[Hermes] 게이트웨이 시작: ${hermesExe}`);
      hermesProcess = spawn(hermesExe, ['-p', 'default', 'gateway', 'run', '--replace'], {
        cwd: hermesRoot,
        detached: false,
        stdio: 'ignore',
        windowsHide: true,
        env: cleanEnv,
      });
    }

    hermesProcess.on('error', (err) => {
      console.error('[Hermes] 게이트웨이 실행 실패:', err.message);
      hermesProcess = null;
      resolve(false);
    });

    hermesProcess.on('exit', (code, signal) => {
      console.log(`[Hermes] 게이트웨이 종료 (code=${code}, signal=${signal})`);
      hermesProcess = null;
    });

    // 포트 8643이 열릴 때까지 최대 12초 대기
    waitForPort(HERMES_PORT, 12000)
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
// [2.5단계] RVC Voice Conversion 서버 시작
// ============================================================================

function startRvc() {
  return new Promise((resolve) => {
    // 1. 이미 포트 8002가 떠 있는지 즉시 확인
    const checkReq = http.request({ host: '127.0.0.1', port: RVC_PORT, method: 'GET', path: '/health' }, (res) => {
      if (res.statusCode === 200) {
        console.log(`[RVC] 포트 ${RVC_PORT}에서 기존 RVC 서버가 이미 실행 중입니다.`);
        return resolve(true);
      }
      spawnRvc();
    });
    checkReq.on('error', () => {
      spawnRvc();
    });
    checkReq.end();

    function spawnRvc() {
      const pythonExe = path.join(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe');
      const rvcScript = path.join(PROJECT_ROOT, 'scripts', 'rvc_server.py');

      if (!fs.existsSync(pythonExe) || !fs.existsSync(rvcScript)) {
        console.warn('[RVC] 파이썬 가상환경 또는 rvc_server.py가 없습니다. RVC 기동을 건너뜁니다.');
        return resolve(false);
      }

      console.log(`[RVC] 로컬 GPU RVC 서버 시작: ${pythonExe} scripts/rvc_server.py --port ${RVC_PORT}`);
      rvcProcess = spawn(pythonExe, [rvcScript, '--port', String(RVC_PORT)], {
        cwd: PROJECT_ROOT,
        detached: false,
        stdio: 'ignore',
        windowsHide: true,
        env: { ...process.env },
      });

      rvcProcess.on('error', (err) => {
        console.error('[RVC] 서버 실행 실패:', err.message);
        rvcProcess = null;
        resolve(false);
      });

      rvcProcess.on('exit', (code, signal) => {
        console.log(`[RVC] 서버 종료 (code=${code}, signal=${signal})`);
        rvcProcess = null;
      });

      // 모델 VRAM 로딩 시간 고려 최대 15초 대기
      waitForPort(RVC_PORT, 15000, '/health')
        .then(() => {
          console.log(`[RVC] RVC 서버 준비 완료 (port ${RVC_PORT})`);
          resolve(true);
        })
        .catch(() => {
          console.warn('[RVC] 포트 응답 대기 시간 초과 — 계속 진행합니다.');
          resolve(false);
        });
    }
  });
}

function stopRvc() {
  if (rvcProcess && !rvcProcess.killed) {
    console.log('[RVC] 서버 종료 중...');
    try { rvcProcess.kill('SIGTERM'); } catch (_) {}
    rvcProcess = null;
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

// ============================================================================
// [창 위치/크기 기억 및 복원]
// ============================================================================

const BOUNDS_FILE = path.join(__dirname, 'window-bounds.json');

function loadWindowBounds() {
  try {
    if (fs.existsSync(BOUNDS_FILE)) {
      const raw = fs.readFileSync(BOUNDS_FILE, 'utf8');
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn('[Bounds] 위치 설정 파일 읽기 실패:', e.message);
  }
  return {};
}

function saveWindowBounds(key, bounds) {
  try {
    const current = loadWindowBounds();
    current[key] = bounds;
    fs.writeFileSync(BOUNDS_FILE, JSON.stringify(current, null, 2), 'utf8');
  } catch (e) {
    console.warn(`[Bounds] ${key} 위치 저장 실패:`, e.message);
  }
}

/**
 * 저장된 bounds가 현재 활성화된 모니터 영역 내에 유효하게 들어있는지 검증 (화면 이탈 방지)
 */
function isBoundsVisibleOnAnyScreen(bounds) {
  if (!bounds || typeof bounds.x !== 'number' || typeof bounds.y !== 'number') {
    return false;
  }
  const displays = screen.getAllDisplays();
  return displays.some(display => {
    const { x, y, width, height } = display.workArea;
    const winW = bounds.width || 200;
    const winH = bounds.height || 200;
    // 창의 일부(최소 60px)라도 작업 영역 안에 걸치는지 확인
    return bounds.x + winW > x + 60 && bounds.x < x + width - 60 &&
           bounds.y + winH > y + 60 && bounds.y < y + height - 60;
  });
}

function getAvatarBounds() {
  const boundsData = loadWindowBounds();
  // 하위 호환: { avatar: {...} } 또는 기존 루트의 { x, y, width, height }
  const saved = boundsData.avatar || (typeof boundsData.x === 'number' ? boundsData : null);

  if (saved && isBoundsVisibleOnAnyScreen(saved)) {
    let targetX = saved.x;
    let targetY = saved.y;
    // 윈도우 보이지 않는 테두리 마진으로 발생하는 -2, -7 등 음수 좌상단 보정
    if (targetX < 0 && targetX > -30) targetX = 0;
    if (targetY < 0 && targetY > -30) targetY = 0;

    console.log(`[Bounds] 저장된 아바타 위치 복원: (x=${targetX}, y=${targetY}, ${saved.width}x${saved.height})`);
    return {
      x: targetX,
      y: targetY,
      width: saved.width || 400,
      height: saved.height || 600,
    };
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  const winWidth = 400;
  const winHeight = 600;
  return {
    x: width - winWidth - 20,
    y: height - winHeight - 20,
    width: winWidth,
    height: winHeight,
  };
}

function getWorkspaceBounds() {
  const boundsData = loadWindowBounds();
  const saved = boundsData.workspace;

  if (saved && isBoundsVisibleOnAnyScreen(saved)) {
    let targetX = saved.x;
    let targetY = saved.y;
    if (targetX < 0 && targetX > -30) targetX = 0;
    if (targetY < 0 && targetY > -30) targetY = 0;

    console.log(`[Bounds] 저장된 워크스페이스 위치 복원: (x=${targetX}, y=${targetY}, ${saved.width}x${saved.height})`);
    return {
      x: targetX,
      y: targetY,
      width: saved.width || 1400,
      height: saved.height || 900,
    };
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: scrW, height: scrH } = primaryDisplay.workAreaSize;
  const wWidth = Math.min(1500, Math.floor(scrW * 0.88));
  const wHeight = Math.min(960, Math.floor(scrH * 0.90));
  return {
    x: Math.floor((scrW - wWidth) / 2),
    y: Math.floor((scrH - wHeight) / 2),
    width: wWidth,
    height: wHeight,
  };
}

let avatarSaveTimer = null;
function scheduleSaveAvatarBounds() {
  if (avatarSaveTimer) clearTimeout(avatarSaveTimer);
  avatarSaveTimer = setTimeout(() => {
    if (win && !win.isDestroyed() && !win.isMinimized()) {
      saveWindowBounds('avatar', win.getBounds());
    }
  }, 500);
}

let workspaceSaveTimer = null;
function scheduleSaveWorkspaceBounds() {
  if (workspaceSaveTimer) clearTimeout(workspaceSaveTimer);
  workspaceSaveTimer = setTimeout(() => {
    if (workspaceWin && !workspaceWin.isDestroyed() && !workspaceWin.isMaximized() && !workspaceWin.isMinimized()) {
      saveWindowBounds('workspace', workspaceWin.getBounds());
    }
  }, 500);
}

function isWorkspaceActive() {
  return Boolean(
    workspaceWin &&
      !workspaceWin.isDestroyed() &&
      workspaceWin.isVisible() &&
      !workspaceWin.isMinimized()
  );
}

function openWorkspaceWindow(isPreload = false) {
  if (workspaceWin && !workspaceWin.isDestroyed()) {
    if (!isPreload) {
      workspaceWin.show();
      workspaceWin.focus();
      // 워크스페이스 활성화 시 아바타 창 자동 숨김 (GPU 0% 완전 절약)
      if (win && !win.isDestroyed() && win.isVisible()) {
        win.hide();
        console.log('[Workspace] 워크스페이스 활성화됨(0ms 인스턴트 복원) -> 아바타 창 자동 숨김 (GPU 0% 절약)');
      }
    }
    return;
  }

  const { x: wX, y: wY, width: wWidth, height: wHeight } = getWorkspaceBounds();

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
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: true,
    },
  });

  workspaceWin.setMenuBarVisibility(false);
  workspaceWin.removeMenu();

  // F5 또는 Ctrl+R / Cmd+R 누를 때 새로고침 지원
  workspaceWin.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r'))) {
      console.log('[Workspace] 워크스페이스 창 새로고침 (F5 / Ctrl+R)');
      workspaceWin.webContents.reload();
      event.preventDefault();
    }
  });

  workspaceWin.setBounds({ x: wX, y: wY, width: wWidth, height: wHeight });

  workspaceWin.on('move', scheduleSaveWorkspaceBounds);
  workspaceWin.on('resize', scheduleSaveWorkspaceBounds);

  workspaceWin.loadURL(`http://localhost:${NEXT_DEV_PORT}/chat`);

  // [핵심] 창 닫기 시 파괴(destroy)하지 않고 무손실 숨김(hide) 처리 -> 다음 재실행 시 0.000초 즉시 복구!
  workspaceWin.on('close', (event) => {
    if (!isAppQuitting) {
      event.preventDefault();
      workspaceWin.hide();
      // 워크스페이스 숨김 -> 아바타 창 즉시 자동 복원
      if (win && !win.isDestroyed() && !win.isVisible()) {
        showAndFocusAvatar();
        console.log('[Workspace] 워크스페이스 창 숨김(hide 유지) -> 아바타 창 자동 복원 (다음 오픈 시 0ms 즉시 실행 준비)');
      }
      return false;
    }
  });

  workspaceWin.once('ready-to-show', () => {
    workspaceWin.setBounds({ x: wX, y: wY, width: wWidth, height: wHeight });
    if (!isPreload) {
      workspaceWin.show();
      workspaceWin.focus();
      if (win && !win.isDestroyed() && win.isVisible()) {
        win.hide();
        console.log('[Workspace] 워크스페이스 창 열림 -> 아바타 창 자동 숨김 (GPU 0% 절약)');
      }
    } else {
      console.log('[Workspace] 워크스페이스 백그라운드 프리로드 완료 (0ms 인스턴트 대기 상태)');
    }
  });

  workspaceWin.on('minimize', () => {
    // 워크스페이스 최소화 시 아바타 창 다시 복원
    if (win && !win.isDestroyed() && !win.isVisible()) {
      showAndFocusAvatar();
      console.log('[Workspace] 워크스페이스 최소화됨 -> 아바타 창 자동 복원');
    }
  });

  workspaceWin.on('restore', () => {
    // 워크스페이스 복원 시 아바타 창 다시 숨김
    if (win && !win.isDestroyed() && win.isVisible()) {
      win.hide();
      console.log('[Workspace] 워크스페이스 복원됨 -> 아바타 창 자동 숨김 (GPU 0% 절약)');
    }
  });

  workspaceWin.on('closed', () => {
    workspaceWin = null;
    if (win && !win.isDestroyed() && !win.isVisible()) {
      showAndFocusAvatar();
      console.log('[Workspace] 워크스페이스 창 완전히 종료됨 -> 아바타 창 자동 복원');
    }
  });
}

function createWindow() {
  const { x: posX, y: posY, width: winWidth, height: winHeight } = getAvatarBounds();

  win = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: posX,
    y: posY,
    show: false,          // 생성 시 강제 기본위치 튐 방지
    transparent: true,   // 배경 투명화
    frame: false,        // 타이틀바 제거
    alwaysOnTop: true,   // 항상 위에 노출
    resizable: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: true
    }
  });

  // Windows 투명 창 DWM 위치 버그 방지: 생성 즉시 명시적 setBounds 호출
  win.setBounds({ x: posX, y: posY, width: winWidth, height: winHeight });

  win.on('move', scheduleSaveAvatarBounds);
  win.on('resize', scheduleSaveAvatarBounds);
  win.on('close', () => {
    if (avatarSaveTimer) clearTimeout(avatarSaveTimer);
    if (win && !win.isDestroyed() && !win.isMinimized()) {
      saveWindowBounds('avatar', win.getBounds());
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

  // F5 또는 Ctrl+R / Cmd+R 누를 때 새로고침 지원
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r'))) {
      console.log('[Main] 아바타 창 새로고침 (F5 / Ctrl+R)');
      win.webContents.reload();
      event.preventDefault();
    }
  });

  win.loadURL(`http://localhost:${NEXT_DEV_PORT}`);

  win.once('ready-to-show', () => {
    win.setBounds({ x: posX, y: posY, width: winWidth, height: winHeight });
    if (isWorkspaceActive()) {
      if (win.isVisible()) win.hide();
      return;
    }
    win.show();
    win.focus();
    minimizeConsoleWindow();
  });

  win.webContents.on('did-finish-load', () => {
    win.setBounds({ x: posX, y: posY, width: winWidth, height: winHeight });
    const { x, y, width: curW, height: curH } = win.getBounds();
    console.log(`[Main] 일렉트론 윈도우 배치 완료: (x=${x}, y=${y}, 크기: ${curW}x${curH})`);
    if (isWorkspaceActive()) {
      if (win.isVisible()) win.hide();
      console.log('[Main] 워크스페이스 활성 상태 감지 -> 아바타 리로드 후 숨김 유지');
      return;
    }
    win.show();
    win.focus();
    minimizeConsoleWindow();

    // 아바타 로딩 완료 후 1.5초 뒤 워크스페이스 백그라운드 프리로드 (0초 즉시 오픈 보장)
    setTimeout(() => {
      if (!workspaceWin) {
        console.log('[Workspace] 워크스페이스 백그라운드 프리로드 시작...');
        openWorkspaceWindow(true);
      }
    }, 1500);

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

  // 창 포커스 / 표시 / 복원 시 웹 입력창에 자동 포커스 이벤트 전송
  win.on('focus', () => {
    win.webContents.send('focus-input');
  });
  win.on('show', () => {
    win.webContents.send('focus-input');
  });
  win.on('restore', () => {
    win.webContents.send('focus-input');
  });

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

/**
 * 아바타 창 로드 완료 시 콘솔(cmd) 창을 작업표시줄/트레이로 자동 최소화
 */
function minimizeConsoleWindow() {
  try {
    const psScript = path.join(PROJECT_ROOT, 'scripts', 'minimize_console.ps1');
    if (fs.existsSync(psScript)) {
      const ppid = process.ppid || 0;
      spawn('powershell', [
        '-WindowStyle', 'Hidden',
        '-ExecutionPolicy', 'Bypass',
        '-File', psScript,
        '-Title', 'ZENA 3D Desktop Avatar',
        '-Action', 'minimize',
        '-ParentPid', String(ppid)
      ], {
        detached: true,
        stdio: 'ignore'
      });
      console.log(`[Main] 아바타 준비 완료 -> 콘솔창 작업표시줄/트레이로 자동 최소화 요청 (PPID: ${ppid})`);
    }
  } catch (err) {
    console.warn('[Main] 콘솔창 최소화 실패:', err.message);
  }
}

/**
 * 트레이 또는 활성화 시 아바타 창을 전면으로 띄우고 입력창에 즉각 포커스 주입
 */
function showAndFocusAvatar() {
  if (!win || win.isDestroyed()) return;

  if (win.isMinimized()) {
    win.restore();
  }
  if (!win.isVisible()) {
    win.show();
  }
  win.focus();

  // 렌더러 입력창에 포커스 주입 (즉시 1회 + 렌더러 스케줄링 대기 100ms 후 1회)
  win.webContents.send('focus-input');
  setTimeout(() => {
    if (win && !win.isDestroyed()) {
      win.webContents.send('focus-input');
    }
  }, 100);
}

/**
 * 시스템 트레이 생성 및 트레이 클릭 이벤트 등록
 */
function createTray() {
  if (tray) return;

  const iconPath = path.join(PROJECT_ROOT, 'public', 'zena-avatar.png');
  let trayIcon;
  try {
    if (fs.existsSync(iconPath)) {
      trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    } else {
      trayIcon = nativeImage.createEmpty();
    }
  } catch (_) {
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('ZENA - 데스크탑 AI 아바타');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '✨ ZENA 열기 (입력창 자동 포커스)',
      click: () => showAndFocusAvatar(),
    },
    {
      label: '🖥️ 와이드 워크스페이스 열기',
      click: () => openWorkspaceWindow(),
    },
    {
      label: '📟 콘솔 창 트레이로 최소화',
      click: () => minimizeConsoleWindow(),
    },
    { type: 'separator' },
    {
      label: '종료',
      click: () => app.quit(),
    },
  ]);

  tray.setContextMenu(contextMenu);

  // 트레이 좌클릭 / 더블클릭 시 즉각 창 활성화 및 입력창 자동 포커스
  tray.on('click', () => {
    showAndFocusAvatar();
  });
  tray.on('double-click', () => {
    showAndFocusAvatar();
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

  // 2.5. 로컬 GPU RVC 서버 시작 (실패해도 계속 진행)
  await startRvc();

  // 3. Next.js 개발 서버 시작 (포트 3000 열릴 때까지 대기)
  await startNextDev();

  // 4. 모든 서비스 준비 완료 → Electron 창 및 시스템 트레이 생성
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else if (isWorkspaceActive()) {
      workspaceWin.focus();
    } else {
      showAndFocusAvatar();
    }
  });
});


// ============================================================================
// 종료 처리
// ============================================================================

app.on('before-quit', () => {
  isAppQuitting = true;
});

app.on('will-quit', () => {
  console.log('\n[Shutdown] ZENA 종료 중...');
  try {
    if (win && !win.isDestroyed()) {
      saveWindowBounds('avatar', win.getBounds());
    }
    if (workspaceWin && !workspaceWin.isDestroyed() && !workspaceWin.isMaximized()) {
      saveWindowBounds('workspace', workspaceWin.getBounds());
    }
  } catch (_) {}
  globalShortcut.unregisterAll();
  stopHermes();
  stopRvc();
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
  if (targetWin === workspaceWin && !isAppQuitting) {
    workspaceWin.hide();
    if (win && !win.isDestroyed() && !win.isVisible()) {
      showAndFocusAvatar();
      console.log('[Workspace] IPC window-close -> 워크스페이스 숨김 & 아바타 복원 (0ms 재오픈 대기)');
    }
    return;
  }
  if (targetWin) targetWin.close();
});

ipcMain.on('open-workspace', () => {
  openWorkspaceWindow();
});

// 미디어 제어 IPC 핸들러 (음악/영상 재생, 일시정지, 다음곡 등)
ipcMain.handle('media-control', async (_event, action) => {
  const scriptPath = path.join(PROJECT_ROOT, 'scripts', 'media_control.ps1');
  const safeAction = (action || 'play_pause').toString().toLowerCase().trim();

  return new Promise((resolve) => {
    const ps = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Action', safeAction],
      { windowsHide: true }
    );

    let stdout = '';
    let stderr = '';
    ps.stdout.on('data', (d) => { stdout += d.toString(); });
    ps.stderr.on('data', (d) => { stderr += d.toString(); });

    ps.on('close', (code) => {
      if (code === 0) {
        console.log(`[Electron Media] 제어 성공: ${safeAction} (${stdout.trim()})`);
        resolve({ success: true, action: safeAction, output: stdout.trim() });
      } else {
        console.error(`[Electron Media] 제어 실패 (code ${code}):`, stderr);
        resolve({ success: false, action: safeAction, error: stderr });
      }
    });

    ps.on('error', (err) => {
      console.error('[Electron Media] 프로세스 에러:', err);
      resolve({ success: false, action: safeAction, error: err.message });
    });
  });
});

// 시스템 모니터(화면) 끄기 IPC 핸들러
ipcMain.handle('turn-off-monitor', async () => {
  const scriptPath = path.join(PROJECT_ROOT, 'scripts', 'monitor_off.ps1');

  return new Promise((resolve) => {
    const ps = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { windowsHide: true }
    );

    let stdout = '';
    let stderr = '';
    ps.stdout.on('data', (d) => { stdout += d.toString(); });
    ps.stderr.on('data', (d) => { stderr += d.toString(); });

    ps.on('close', (code) => {
      if (code === 0) {
        console.log(`[Electron System] 모니터 끄기 성공 (${stdout.trim()})`);
        resolve({ success: true, output: stdout.trim() });
      } else {
        console.error(`[Electron System] 모니터 끄기 실패 (code ${code}):`, stderr);
        resolve({ success: false, error: stderr });
      }
    });

    ps.on('error', (err) => {
      console.error('[Electron System] 프로세스 에러:', err);
      resolve({ success: false, error: err.message });
    });
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});