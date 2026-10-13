const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  openWorkspace: () => ipcRenderer.send('open-workspace'),
  mediaControl: (action) => ipcRenderer.invoke('media-control', action),
  turnOffMonitor: () => ipcRenderer.invoke('turn-off-monitor'),
  onFocusInput: (callback) => {
    ipcRenderer.on('focus-input', callback);
    return () => ipcRenderer.removeListener('focus-input', callback);
  },
  isElectron: true,
});


