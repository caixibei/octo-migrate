const { contextBridge, ipcRenderer } = require('electron');

// 只向渲染层暴露最小能力集：选文件、扫描、导入控制、进度订阅、配置读写、
// 应用信息、外链打开与更新检查；外链的域名白名单在主进程校验。
// 数据库凭据与文件句柄都留在主进程，渲染层拿不到 Node 权限。
contextBridge.exposeInMainWorld('api', {
  selectFile: () => ipcRenderer.invoke('dialog:selectFile'),
  scanFile: (filePath) => ipcRenderer.invoke('file:scan', filePath),
  startImport: (payload) => ipcRenderer.invoke('import:start', payload),
  stopImport: () => ipcRenderer.invoke('import:stop'),
  probeServer: (config) => ipcRenderer.invoke('server:probe', config),
  getLocale: () => ipcRenderer.sendSync('i18n:locale'),
  getMessages: () => ipcRenderer.sendSync('i18n:messages'),
  setLocale: (locale) => ipcRenderer.invoke('i18n:set', locale),
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  getRecommend: () => ipcRenderer.invoke('sys:recommend'),
  previewAuth: (payload) => ipcRenderer.invoke('auth:preview', payload),
  authPresets: () => ipcRenderer.sendSync('auth:presets'),
  listAuthUsers: (payload) => ipcRenderer.invoke('auth:listUsers', payload),
  previewGrant: (payload) => ipcRenderer.invoke('auth:previewGrant', payload),
  previewReset: (payload) => ipcRenderer.invoke('db:previewReset', payload),
  listSchemas: (payload) => ipcRenderer.invoke('db:listSchemas', payload),
  checkScript: (payload) => ipcRenderer.invoke('script:check', payload),
  getAbout: () => ipcRenderer.invoke('app:about'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateEvent: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('update:event', handler);
    return () => ipcRenderer.removeListener('update:event', handler);
  },
  onScanProgress: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('file:scanProgress', handler);
    return () => ipcRenderer.removeListener('file:scanProgress', handler);
  },
  onImportProgress: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('import:progress', handler);
    return () => ipcRenderer.removeListener('import:progress', handler);
  },
  onImportLog: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('import:log', handler);
    return () => ipcRenderer.removeListener('import:log', handler);
  },
  onImportWorkers: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('import:workers', handler);
    return () => ipcRenderer.removeListener('import:workers', handler);
  }
});