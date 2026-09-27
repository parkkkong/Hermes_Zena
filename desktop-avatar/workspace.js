const { app, BrowserWindow, ipcMain, screen, Menu } = require('electron');
const path = require('path');

// Electron 기본 상단 메뉴바(File, Edit, View, Window) 영구 완전 제거
Menu.setApplicationMenu(null);

// GPU 가속 및 렌더링 최적화 플래그
app.commandLine.appendSwitch('disable-gpu-sandbox');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

let workspaceWin = null;

function createWorkspaceWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  const winWidth = Math.min(1500, Math.floor(width * 0.88));
  const winHeight = Math.min(960, Math.floor(height * 0.90));
  const posX = Math.floor((width - winWidth) / 2);
  const posY = Math.floor((height - winHeight) / 2);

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
  workspaceWin.loadURL('http://localhost:3000/chat');

  workspaceWin.on('closed', () => {
    workspaceWin = null;
  });

  console.log(`[Workspace] ZENA Workspace Electron 윈도우 생성 완료: ${winWidth}x${winHeight}`);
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

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
