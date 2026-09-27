const { app, BrowserWindow, globalShortcut, screen, ipcMain, Menu } = require('electron');

// Electron 기본 상단 메뉴바(File, Edit, View, Window) 영구 완전 제거
Menu.setApplicationMenu(null);

// GPU 프로세스 크래시 방지 및 투명 창 WebGL 활성화 플래그
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('use-angle', 'd3d11');

let win;
let workspaceWin = null;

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

  const path = require('path');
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
  workspaceWin.loadURL('http://localhost:3000/chat');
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
      preload: require('path').join(__dirname, 'preload.js'),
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
  win.loadURL('http://localhost:3000');

  win.webContents.on('did-finish-load', () => {
    const [x, y] = win.getPosition();
    console.log(`[Main] 일렉트론 윈도우 배치 완료: 화면 우측 하단 (x=${x}, y=${y}, 크기: ${winWidth}x${winHeight})`);
    win.show();
    win.focus();

    // 6초 후 렌더링 상태 캡처
    setTimeout(async () => {
      try {
        const image = await win.webContents.capturePage();
        const fs = require('fs');
        const path = require('path');
        const savePath = path.join(__dirname, 'electron_debug_capture.png');
        fs.writeFileSync(savePath, image.toPNG());
        console.log(`[Main] 렌더링 캡처 저장 완료: ${savePath}`);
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

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// 앱이 종료될 때 등록된 글로벌 단축키 싹 해제하기 (메모리 누수 방지)
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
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