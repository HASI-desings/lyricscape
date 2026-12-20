'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('lyricscape', {
  status: call('spotify:status'),
  connect: call('spotify:connect'),
  cancel: call('spotify:cancel'),
  disconnect: call('spotify:disconnect'),
  now: call('spotify:now'),
  control: call('spotify:control'),
  setClientId: call('config:setClientId'),
  lyrics: call('lyrics:get'),
  pin: call('win:pin'),
  mini: call('win:mini'),
  keepAwake: call('power:keepAwake'),
  openExternal: call('shell:open'),
  onStatus: (fn) => ipcRenderer.on('spotify:status', (_e, s) => fn(s)),
});
