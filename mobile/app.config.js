const role=process.env.BV_ROLE==='store'?'store':'customer';
const base=(process.env.BV_PILOT_URL||'').trim();
const instance=(process.env.BV_PILOT_INSTANCE_ID||'').trim();
const requestedMode=(process.env.BV_BUILD_MODE||'').trim();
if(requestedMode&&!['demo','pilot'].includes(requestedMode))throw Error('지원하지 않는 빌드 모드입니다.');
if(requestedMode==='pilot'&&!base)throw Error('파일럿 빌드는 BV_PILOT_URL이 필요합니다.');
if((requestedMode==='demo'&&(base||instance))||(!base&&instance))throw Error('오프라인 빌드에는 파일럿 환경을 지정할 수 없습니다.');
let pilot='',pilotFingerprint='';
if(base){
 const u=new URL(base);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.hostname==='bettervision-os-production.up.railway.app')throw Error('격리 파일럿 HTTPS origin만 설정하세요.');
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(instance))throw Error('BV_PILOT_INSTANCE_ID UUID가 필요합니다.');
 pilot=u.origin;
 pilotFingerprint=require('node:crypto').createHash('sha256').update(instance).digest('hex');
}
const pro=role==='store';
module.exports={expo:{name:pro?'BETTERVISION PRO':'BETTERVISION',slug:pro?'bettervision-pro':'bettervision-customer',version:'0.33.0',orientation:'default',userInterfaceStyle:'light',ios:{bundleIdentifier:pro?'com.bettervision.pro':'com.bettervision.customer',supportsTablet:true,infoPlist:{NSCameraUsageDescription:'안면 측정 및 피팅 참고에 카메라를 사용합니다.'}},android:{package:pro?'com.bettervision.pro':'com.bettervision.customer',permissions:['android.permission.CAMERA']},extra:{role,pilot,pilotFingerprint,mode:pilot?'pilot':'demo'}}};
