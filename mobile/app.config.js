const role=process.env.BV_ROLE==='store'?'store':'customer';
const base=(process.env.BV_PILOT_URL||'').trim();
let pilot='';
if(base){
 const u=new URL(base);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.hostname==='bettervision-os-production.up.railway.app')throw Error('격리 파일럿 HTTPS origin만 설정하세요.');
 pilot=u.origin;
}
const pro=role==='store';
module.exports={expo:{name:pro?'BETTERVISION PRO':'BETTERVISION',slug:pro?'bettervision-pro':'bettervision-customer',version:'0.17.0',orientation:'default',userInterfaceStyle:'light',ios:{bundleIdentifier:pro?'com.bettervision.pro':'com.bettervision.customer',supportsTablet:true,infoPlist:{NSCameraUsageDescription:'안면 측정 및 피팅 참고에 카메라를 사용합니다.'}},android:{package:pro?'com.bettervision.pro':'com.bettervision.customer',permissions:['android.permission.CAMERA']},extra:{role,pilot,mode:pilot?'pilot':'demo'}}};
