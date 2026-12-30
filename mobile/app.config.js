const role=process.env.BV_ROLE==='store'?'store':'customer';
const base=(process.env.BV_PILOT_URL||'').trim();
let pilot='',pilotFingerprint='';
if(base){
 const u=new URL(base);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.hostname==='bettervision-os-production.up.railway.app')throw Error('격리 파일럿 HTTPS origin만 설정하세요.');
 const instance=(process.env.BV_PILOT_INSTANCE_ID||'').trim();
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(instance))throw Error('BV_PILOT_INSTANCE_ID UUID가 필요합니다.');
 pilot=u.origin;
 pilotFingerprint=require('node:crypto').createHash('sha256').update(instance).digest('hex');
}
const pro=role==='store';
module.exports={expo:{name:pro?'BETTERVISION PRO':'BETTERVISION',slug:pro?'bettervision-pro':'bettervision-customer',version:'0.17.0',orientation:'default',userInterfaceStyle:'light',ios:{bundleIdentifier:pro?'com.bettervision.pro':'com.bettervision.customer',supportsTablet:true,infoPlist:{NSCameraUsageDescription:'안면 측정 및 피팅 참고에 카메라를 사용합니다.'}},android:{package:pro?'com.bettervision.pro':'com.bettervision.customer',permissions:['android.permission.CAMERA']},extra:{role,pilot,pilotFingerprint,mode:pilot?'pilot':'demo'}}};
