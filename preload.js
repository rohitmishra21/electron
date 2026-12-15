const { contextBridge } = require('electron')

// The app talks to the backend over plain HTTP, so the renderer needs nothing
// from Node. This only tells the UI it is running inside the desktop app.
contextBridge.exposeInMainWorld('desktop', {
  isElectron: true,
  platform: process.platform,
})
