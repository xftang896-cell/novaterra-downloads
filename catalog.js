const catalog = {
  select(config, platform) {
    return config.apps.filter(a => a.platform === platform || a.platform === 'all');
  },
  async attempt(list, first, run) {
    let last;
    for (let n=0; n<list.length; n++) {
      const i=(first+n)%list.length;
      try { return await run(list[i],i); } catch(error) { last=error; }
    }
    throw last || Error('暂无线路');
  },
  validate(config) {
    if (!Array.isArray(config?.apps) || !config.apps.length || !config.apps.every(a =>
      a.name && a.version && a.platform && /^[\w.-]+\.(dmg|exe|apk)$/.test(a.filename) &&
      Number.isSafeInteger(a.size) && a.size>0 && /^[a-f0-9]{64}$/.test(a.sha256) &&
      a.urls?.length===2 && a.urls[0]==='https://www.novaterra.cn/downloads/files/'+a.filename &&
      a.urls[1].startsWith('https://github.com/xftang896-cell/novaterra-downloads/releases/download/') &&
      a.urls[1].endsWith('/'+a.filename))) throw Error('清单无效');
    return config;
  }
};
if(typeof module!=='undefined') module.exports=catalog;
