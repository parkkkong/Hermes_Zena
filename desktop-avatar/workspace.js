const { app, BrowserWindow, ipcMain, screen, Menu } = require('electron');
const path = require('path');

const fs = require('fs');

// Electron 기본 상단 메뉴바(File, Edit, View, Window) 영구 완전 제거
Menu.setApplicationMenu(null);

// GPU 가속 및 렌더링 최적화 플래그
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

let workspaceWin = null;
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

function isBoundsVisibleOnAnyScreen(bounds) {
  if (!bounds || typeof bounds.x !== 'number' || typeof bounds.y !== 'number') {
    return false;
  }
  const displays = screen.getAllDisplays();
  return displays.some(display => {
    const { x, y, width, height } = display.workArea;
    const winW = bounds.width || 200;
    const winH = bounds.height || 200;
    return bounds.x + winW > x + 60 && bounds.x < x + width - 60 &&
           bounds.y + winH > y + 60 && bounds.y < y + height - 60;
  });
}

function getWorkspaceBounds() {
  const boundsData = loadWindowBounds();
  const saved = boundsData.workspace;

  if (saved && isBoundsVisibleOnAnyScreen(saved)) {
    console.log(`[Bounds] 저장된 워크스페이스 위치 복원: (x=${saved.x}, y=${saved.y}, ${saved.width}x${saved.height})`);
    return {
      x: saved.x,
      y: saved.y,
      width: saved.width || 1400,
      height: saved.height || 900,
    };
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  const winWidth = Math.min(1500, Math.floor(width * 0.88));
  const winHeight = Math.min(960, Math.floor(height * 0.90));
  return {
    x: Math.floor((width - winWidth) / 2),
    y: Math.floor((height - winHeight) / 2),
    width: winWidth,
    height: winHeight,
  };
}

let workspaceSaveTimer = null;
function scheduleSaveWorkspaceBounds() {
  if (workspaceSaveTimer) clearTimeout(workspaceSaveTimer);
  workspaceSaveTimer = setTimeout(() => {
    if (workspaceWin && !workspaceWin.isDestroyed() && !workspaceWin.isMaximized()) {
      saveWindowBounds('workspace', workspaceWin.getBounds());
    }
  }, 500);
}

function createWorkspaceWindow() {
  const { x: posX, y: posY, width: winWidth, height: winHeight } = getWorkspaceBounds();

  workspaceWin = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: posX,
    y: posY,
    minWidth: 900,
    minHeight: 650,
    frame: false,             // 타이틀바 없는 옵시디언/VSCode 스타일
    autoHideMenuBar: true,
    hasShadow: true,
    backgroundColor: '#121218',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  workspaceWin.setMenuBarVisibility(false);
  workspaceWin.removeMenu();

  workspaceWin.on('move', scheduleSaveWorkspaceBounds);
  workspaceWin.on('resize', scheduleSaveWorkspaceBounds);

  workspaceWin.loadURL('http://localhost:3000/chat');

  workspaceWin.on('closed', () => {
    workspaceWin = null;
  });

  console.log(`[Workspace] ZENA Workspace Electron 윈도우 생성 완료: (x=${posX}, y=${posY}, 크기: ${winWidth}x${winHeight})`);
}

// 윈도우 제어 IPC 핸들러 (최소화, 최대화, 닫기)
ipcMain.on('window-minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.minimize();
});

ipcMain.on('window-maximize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  }
});

ipcMain.on('window-close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.close();
});

app.whenReady().then(() => {
  createWorkspaceWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWorkspaceWindow();
    }
  });
});

app.on('will-quit', () => {
  try {
    if (workspaceWin && !workspaceWin.isDestroyed() && !workspaceWin.isMaximized()) {
      saveWindowBounds('workspace', workspaceWin.getBounds());
    }
  } catch (_) {}
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
