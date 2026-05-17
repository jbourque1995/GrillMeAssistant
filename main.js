const { app, BrowserWindow, shell, ipcMain, clipboard } = require('electron');
const path = require('path');


ipcMain.handle('grill-me:copy-text', async (_event, text) => {
  clipboard.writeText(String(text || ''));
  return true;
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 960,
    minHeight: 650,
    title: 'Grill Me Assistant',
    backgroundColor: '#101827',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.loadFile('index.html');

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
