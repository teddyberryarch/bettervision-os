import React,{useMemo,useRef,useState,useEffect} from 'react';
import {BackHandler,Platform,Pressable,StatusBar,StyleSheet,Text,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import Constants from 'expo-constants';
import {fetch as expoFetch} from 'expo/fetch';
import PilotBrowserCheck from './PilotBrowserCheck';
import demoHtml from './demo.generated';
import {nativeHomeScript} from './native-nav';
import {verifyPilotConnection,pilotPath,pilotErrorCode} from './pilot-connection';

const config=Constants.expoConfig?.extra||{};
const role=config.role==='store'?'store':'customer';
const origin=config.pilot||'';
const demo=!origin;
const buildVersion=Constants.expoConfig?.version||'개발본';
const entry=origin+'/mobile.html?role='+role;
const customerRoutes=new Set(['/mobile.html','/customer-chart.html','/customer-access.html','/activate-account.html','/scan.html']);
const staffRoutes=new Set(['/mobile.html','/profile.html','/measure.html','/scan.html','/exam.html','/master-order.html','/workorder.html','/fit.html','/eyewear.html','/customer-enrollment.html','/store.html','/pos-connector.html','/flow.html','/counter.html','/quote.html','/login.html','/activate-account.html','/chart.html','/chart-display.html','/frames.html','/rx.html','/equipment.html','/catalog.html']);

export default function App(){
 const web=useRef(null),[canBack,setCanBack]=useState(false),[onLegacy,setOnLegacy]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0),[verified,setVerified]=useState(demo),[browserCheck,setBrowserCheck]=useState(false);
 const pilotFailure=code=>setError('격리 파일럿을 확인하지 못했습니다. 서버와 앱의 환경 설정을 확인하세요. ('+code+')');
 useEffect(()=>{
  if(demo)return;
  const controller=new AbortController();
  setVerified(false);setBrowserCheck(false);
  verifyPilotConnection(origin,config.pilotFingerprint,{signal:controller.signal,fetcher:expoFetch})
    .then(()=>{if(!controller.signal.aborted){console.info('[BV Pilot] verified by ExpoFetch');setVerified(true)}})
    .catch(e=>{if(controller.signal.aborted)return;const code=pilotErrorCode(e);
      if(['P02','P04','P07'].includes(code)){console.info('[BV Pilot] independent WebView verification: '+code);setBrowserCheck(true)}
      else pilotFailure(code);
    });
  return ()=>controller.abort();
 },[reload]);
 const source=useMemo(()=>demo?{html:demoHtml.replace('__BV_ROLE__',role)}:{uri:entry},[reload]);
 useEffect(()=>{const s=BackHandler.addEventListener('hardwareBackPress',()=>{if(canBack){web.current?.goBack();return true}return false});return ()=>s.remove()},[canBack]);
 const allow=({url})=>{
  if(demo)return url==='about:blank'||url.startsWith('data:text/html');
  return (role==='store'?staffRoutes:customerRoutes).has(pilotPath(origin,url));
 };
 const home=()=>{if(error||!verified)return;web.current?.injectJavaScript(nativeHomeScript({demo,entry,resume:role==='store'}))};
 return <SafeAreaProvider><SafeAreaView style={styles.root} edges={['top','bottom','left','right']}>
  <StatusBar barStyle="dark-content" backgroundColor="#F2F4F6"/>
  <View style={styles.toolbar}>
   <Pressable accessibilityRole="button" onPress={()=>canBack?web.current?.goBack():home()}><Text style={styles.action}>‹ 뒤로</Text></Pressable>
   <Text style={styles.title}>{demo?'오프라인 시연':'격리 파일럿'} · {buildVersion}</Text>
   <Pressable accessibilityRole="button" onPress={home}><Text style={styles.action}>{!demo&&role==='store'&&onLegacy?'업무 복귀':'홈'}</Text></Pressable>
  </View>
  {error?<View style={styles.error}><Text>{error}{demo?' 다시 시작하면 현재 가상 데이터가 초기화됩니다.':''}</Text><Pressable accessibilityRole="button" onPress={()=>{setError('');setVerified(demo);setCanBack(false);setOnLegacy(false);setReload(x=>x+1)}}><Text style={styles.action}>{demo?'시연 다시 시작':'다시 연결'}</Text></Pressable></View>:null}
  {!verified&&!error?<View style={styles.wait}><Text>격리 파일럿 연결 확인 중…</Text></View>:null}
  {browserCheck&&!verified&&!error?<PilotBrowserCheck key={'verify-'+reload} origin={origin} fingerprint={config.pilotFingerprint} onFinish={(ok,code)=>{setBrowserCheck(false);if(ok){console.info('[BV Pilot] verified by WebView');setVerified(true)}else pilotFailure(code)}}/>:null}
  {verified?<WebView key={reload} ref={web} source={source} style={styles.web} originWhitelist={['*']} onShouldStartLoadWithRequest={allow}
   onNavigationStateChange={s=>{setCanBack(s.canGoBack);const path=pilotPath(origin,s.url);setOnLegacy(!demo&&path!==null&&path!=='/mobile.html')}} javaScriptEnabled domStorageEnabled cacheEnabled={false}
   allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} mixedContentMode="never"
   sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} setSupportMultipleWindows={false}
   mediaPlaybackRequiresUserAction onError={()=>setError('앱 화면을 열지 못했습니다. 연결 또는 파일럿 URL을 확인하세요.')}
   onHttpError={e=>{if(e.nativeEvent.statusCode>=500)setError('파일럿 서버 오류입니다. 운영 데이터에 재시도하지 마세요.')}} />:null}
 </SafeAreaView></SafeAreaProvider>;
}
const styles=StyleSheet.create({root:{flex:1,backgroundColor:'#F2F4F6'},web:{flex:1,backgroundColor:'#F2F4F6'},toolbar:{height:42,paddingHorizontal:16,alignItems:'center',justifyContent:'space-between',flexDirection:'row',backgroundColor:'#F2F4F6'},action:{fontSize:15,color:'#1F3A5F',fontWeight:'600',paddingVertical:8},title:{fontSize:13,color:'#6B7684'},wait:{flex:1,alignItems:'center',justifyContent:'center',padding:16},error:{padding:16,backgroundColor:'#FDF1DF'}});
