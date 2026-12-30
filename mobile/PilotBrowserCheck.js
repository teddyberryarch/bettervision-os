import React,{useEffect,useRef} from 'react';
import {View,StyleSheet} from 'react-native';
import {WebView} from 'react-native-webview';
import {pilotErrorCode} from './pilot-connection';
import {proofTarget,browserProofScript,acceptBrowserProof} from './pilot-browser-proof';

// This isolated, credential-free WebView is never a substitute for the proof.
// It independently checks the same URL/status/redirect/instance fingerprint.
export default function PilotBrowserCheck({origin,fingerprint,onFinish}){
 const web=useRef(null),done=useRef(false);
 const nonce=useRef(String(Date.now())+'-'+Math.random().toString(36).slice(2)).current;
 const target=proofTarget(origin);
 const finish=(ok,code)=>{if(done.current)return;done.current=true;onFinish(ok,code)};
 useEffect(()=>{
  done.current=false;
  const timer=setTimeout(()=>finish(false,'P07'),15000);
  return ()=>{done.current=true;clearTimeout(timer)};
 },[]);
 const allow=({url})=>{
  if(url===target||url==='about:blank')return true;
  finish(false,'P04');return false;
 };
 return <View style={styles.offscreen} importantForAccessibility="no-hide-descendants" pointerEvents="none">
  <WebView ref={web} source={{uri:target}} style={styles.proof} originWhitelist={['*']} incognito
   javaScriptEnabled domStorageEnabled={false} cacheEnabled={false} sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
   allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
   mixedContentMode="never" setSupportMultipleWindows={false} onShouldStartLoadWithRequest={allow}
   onNavigationStateChange={s=>{if(s.url&&s.url!==target&&s.url!=='about:blank')finish(false,'P04')}}
   onLoadEnd={e=>{if(e.nativeEvent.url===target&&!done.current)web.current?.injectJavaScript(browserProofScript(target,nonce));else if(e.nativeEvent.url!=='about:blank')finish(false,'P04')}}
   onMessage={e=>{try{acceptBrowserProof(origin,fingerprint,nonce,e.nativeEvent);finish(true,'')}catch(error){finish(false,pilotErrorCode(error))}}}
   onHttpError={()=>finish(false,'P03')} onError={()=>finish(false,'P02')}/>
 </View>
}
const styles=StyleSheet.create({offscreen:{position:'absolute',width:1,height:1,opacity:0,overflow:'hidden'},proof:{width:1,height:1}});
