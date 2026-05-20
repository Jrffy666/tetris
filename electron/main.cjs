const { app, BrowserWindow, shell } = require("electron");
const path = require("node:path");

const startUrl = process.env.ELECTRON_START_URL;

function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 900,
    minWidth: 900,
    minHeight: 720,
    backgroundColor: "#030511",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => {
    window.show();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  if (startUrl) {
    window.loadURL(startUrl);
  } else {
    window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
