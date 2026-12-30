const role=process.env.BV_ROLE==='store'?'store':'customer';
const version='0.39.0';
const {isPilotOrigin}=require('./pilot-connection');
const requestedMode=(process.env.BV_BUILD_MODE||'').trim();
const releaseFlag=(process.env.BV_PILOT_RELEASE||'').trim();
if(!['','0','1'].includes(releaseFlag))throw Error('잘못된 파일럿 릴리스 선택입니다.');
const release=releaseFlag==='1'?require('./pilot-release.json'):null;
const suppliedBase=(process.env.BV_PILOT_URL||'').trim();
const instance=(process.env.BV_PILOT_INSTANCE_ID||'').trim();
if(release&&(requestedMode!=='pilot'||suppliedBase||instance||release.version!==version||
 release.origin!=='https://bettervision-mobile-api-pilot.up.railway.app'||!/^[a-f0-9]{64}$/.test(release.instanceFingerprint||'')))throw Error('고정 파일럿 릴리스 구성을 확인하세요.');
const base=release?release.origin:suppliedBase;
if(requestedMode&&!['demo','pilot'].includes(requestedMode))throw Error('지원하지 않는 빌드 모드입니다.');
if(requestedMode==='pilot'&&!base)throw Error('파일럿 빌드는 BV_PILOT_URL이 필요합니다.');
if((requestedMode==='demo'&&(base||instance))||(!base&&instance))throw Error('오프라인 빌드에는 파일럿 환경을 지정할 수 없습니다.');
let pilot='',pilotFingerprint='';
if(base){
 const u=new URL(base);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.hostname==='bettervision-os-production.up.railway.app')throw Error('격리 파일럿 HTTPS origin만 설정하세요.');
 if(!release&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(instance))throw Error('BV_PILOT_INSTANCE_ID UUID가 필요합니다.');
 pilot=u.origin;
 if(!isPilotOrigin(pilot))throw Error('지원되는 정규 HTTPS 파일럿 origin이 아닙니다.');
 pilotFingerprint=release?release.instanceFingerprint:require('node:crypto').createHash('sha256').update(instance).digest('hex');
}
const pro=role==='store';
module.exports={expo:{name:pro?'BETTERVISION PRO':'BETTERVISION',slug:pro?'bettervision-pro':'bettervision-customer',version,orientation:'default',userInterfaceStyle:'light',ios:{bundleIdentifier:pro?'com.bettervision.pro':'com.bettervision.customer',supportsTablet:true,infoPlist:{NSCameraUsageDescription:'안면 측정 및 피팅 참고에 카메라를 사용합니다.'}},android:{package:pro?'com.bettervision.pro':'com.bettervision.customer',permissions:['android.permission.CAMERA']},extra:{role,pilot,pilotFingerprint,mode:pilot?'pilot':'demo'}}};
