// Export portable synthetic-data demos, one home-screen target per role.
// This is a web demo, not a native iOS build or an OS-connected pilot.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const dest = path.resolve(process.argv[2] || 'phone-demo');
const scratch = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'bv-preview-'));
try {
  execFileSync(process.execPath, [path.join(__dirname, 'embed-demo.cjs'), scratch]);
  fs.mkdirSync(dest, { recursive: true });
  const apps = [
    { dir: 'customer', file: 'BETTERVISION_Consumer_Demo.html', name: 'BETTERVISION', short_name: 'BV', color: '#1F3A5F' },
    { dir: 'store', file: 'BETTERVISION_Store_Demo.html', name: 'BETTERVISION PRO', short_name: 'BV PRO', color: '#344F61' }
  ];
  for (const app of apps) {
    const target = path.join(dest, app.dir);
    fs.mkdirSync(target, { recursive: true });
    const original = fs.readFileSync(path.join(scratch, app.file), 'utf8');
    const html = original.replace('img-src data:;', "img-src 'self' data:; manifest-src 'self';")
      .replace('</head>', `<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default"><meta name="apple-mobile-web-app-title" content="${app.name}"><meta name="theme-color" content="${app.color}"><link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon.png"></head>`)
      .replace(/<title>[^<]*<\/title>/, `<title>${app.name} 데모</title>`);
    fs.writeFileSync(path.join(target, 'index.html'), html);
    fs.writeFileSync(path.join(target, 'manifest.webmanifest'), JSON.stringify({ id: './', name: app.name, short_name: app.short_name, start_url: './', scope: './', display: 'standalone', theme_color: app.color, background_color: '#F2F4F6', icons: [{ src: 'icon.png', sizes: '192x192', type: 'image/png' }] }, null, 2));
    fs.copyFileSync(path.join(__dirname, 'phone-icons', app.dir + '.png'), path.join(target, 'icon.png'));
  }
  fs.writeFileSync(path.join(dest, 'index.html'), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>BETTERVISION 모바일 데모</title><style>*{box-sizing:border-box}body{margin:0;background:#F2F4F6;color:#191F28;font:16px/1.6 system-ui,sans-serif}main{max-width:460px;margin:0 auto;padding:44px 20px}h1{font-size:27px;line-height:1.25}p{color:#536171}a{display:block;padding:18px;margin:12px 0;background:#1F3A5F;color:white;text-decoration:none;border-radius:12px;font-weight:700}a+a{background:#344F61}small{display:block;color:#536171}</style></head><body><main><h1>BETTERVISION 모바일 데모</h1><p>테스트할 앱을 선택하세요. Safari 공유 메뉴에서 홈 화면에 추가할 수 있습니다.</p><a href="customer/">소비자용 앱</a><a href="store/">매장용 PRO 앱</a><small>합성 데이터 데모입니다. 실제 고객 정보 입력 금지. 네이티브 TrueDepth 및 운영 OS 연결은 제공하지 않습니다.</small></main></body></html>`);
} finally {
  // Remove only the known, uniquely created OS temporary directory contents.
  for (const file of fs.readdirSync(scratch)) fs.unlinkSync(path.join(scratch, file));
  fs.rmdirSync(scratch);
}
console.log('Phone web demo exported: ' + dest);
