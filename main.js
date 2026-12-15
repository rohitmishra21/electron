const { app, BrowserWindow, session, screen, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

// Dev server port (see "dev" in package.json). Override with VITE_DEV_PORT.
const DEV_PORT = process.env.VITE_DEV_PORT || '5199'

let mainWindow = null

const boundsFile = () => path.join(app.getPath('userData'), 'window-bounds.json')

// Restore the last position, but only if it still lands on a connected display.
function loadBounds () {
  try {
    const saved = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'))
    const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
      saved.x < a.x + a.width && saved.x + saved.width > a.x &&
      saved.y < a.y + a.height && saved.y + saved.height > a.y
    )
    if (onScreen) return saved
  } catch {
    // first run, or the file is unreadable
  }
  return null
}

function saveBounds (win) {
  try {
    fs.writeFileSync(boundsFile(), JSON.stringify(win.getBounds()))
  } catch (err) {
    console.error('Could not save window bounds:', err.message)
  }
}

function createWindow () {
  const win = new BrowserWindow({
    ...(loadBounds() || { width: 520, height: 760 }),
    minWidth: 380,
    minHeight: 480,
    title: 'Interview Practice',
    backgroundColor: '#14161b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow = win

  // Links (e.g. "get a key") open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  win.on('close', () => saveBounds(win))
  win.on('closed', () => { if (mainWindow === win) mainWindow = null })

  if (!app.isPackaged) {
    win.loadURL(`http://localhost:${DEV_PORT}`)
  } else {
    win.loadFile(path.join(__dirname, 'dist', 'index.html'))
  }
}

// One instance only: launching again focuses the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    // The microphone is the only permission this app needs.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'media')
    })

    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
