import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),mobile=path.join(root,'mobile'),platform=process.argv[2];
if(!['android','ios'].includes(platform))throw Error('Use android ou ios.');
if(platform==='ios'&&process.platform!=='darwin')throw Error('A compilação iOS exige macOS com Xcode 16 ou posterior.');
function run(command,args,cwd=mobile){const result=spawnSync(command,args,{cwd,stdio:'inherit'});if(result.status!==0)throw Error('Falha: '+command+' '+args.join(' '));}
run(process.execPath,[path.join(root,'scripts/build.mjs')],root);
const output=path.join(root,'native-www');fs.mkdirSync(output,{recursive:true});
for(const asset of ['icons','vendor','manifest.webmanifest'])fs.cpSync(path.join(root,asset),path.join(output,asset),{recursive:true});
const require=createRequire(path.join(mobile,'package.json'));
const {build}=require('esbuild');await build({stdin:{contents:"import {registerPlugin} from '@capacitor/core';window.SequenceBleNative=registerPlugin('SequenceBle');",resolveDir:mobile},bundle:true,format:'iife',target:['es2020'],outfile:path.join(output,'native-bridge.js')});
fs.writeFileSync(path.join(output,'index.html'),fs.readFileSync(path.join(root,'index.html'),'utf8').replace('</head>','<script src="native-bridge.js"></script></head>'));
const cap=path.join(mobile,'node_modules/@capacitor/cli/bin/capacitor');
if(!fs.existsSync(path.join(mobile,platform)))run(process.execPath,[cap,'add',platform]);
if(platform==='android'){
 const dest=path.join(mobile,'android/app/src/main/java/br/com/noitedejogos/sequence');fs.mkdirSync(dest,{recursive:true});
 for(const file of ['MainActivity.java','SequenceBlePlugin.kt'])fs.copyFileSync(path.join(root,'native/android',file),path.join(dest,file));
 const manifestFile=path.join(mobile,'android/app/src/main/AndroidManifest.xml');let manifest=fs.readFileSync(manifestFile,'utf8');
 if(!manifest.includes('android.permission.BLUETOOTH_SCAN'))manifest=manifest.replace('<application',`<uses-feature android:name="android.hardware.bluetooth_le" android:required="false"/>
 <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30"/>
 <uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30"/>
 <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30"/>
 <uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"/>
 <uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
 <uses-permission android:name="android.permission.BLUETOOTH_ADVERTISE"/>
 <application`);fs.writeFileSync(manifestFile,manifest);
 const gradle=path.join(mobile,'android/build.gradle');let main=fs.readFileSync(gradle,'utf8');if(!main.includes('kotlin-gradle-plugin'))main=main.replace('dependencies {',"dependencies {\n        classpath 'org.jetbrains.kotlin:kotlin-gradle-plugin:2.0.21'");fs.writeFileSync(gradle,main);
 const appGradle=path.join(mobile,'android/app/build.gradle');let app=fs.readFileSync(appGradle,'utf8');if(!app.includes('org.jetbrains.kotlin.android'))app=app.replace("apply plugin: 'com.android.application'","apply plugin: 'com.android.application'\napply plugin: 'org.jetbrains.kotlin.android'")+"\nandroid { kotlinOptions { jvmTarget = '21' } }\n";fs.writeFileSync(appGradle,app);
}else{
 const dest=path.join(mobile,'ios/App/App');for(const file of ['SequenceBlePlugin.swift','BleViewController.swift'])fs.copyFileSync(path.join(root,'native/ios',file),path.join(dest,file));
 const plist=path.join(dest,'Info.plist');let info=fs.readFileSync(plist,'utf8');if(!info.includes('NSBluetoothAlwaysUsageDescription'))info=info.replace('</dict>',"<key>NSBluetoothAlwaysUsageDescription</key><string>Encontrar amigos e jogar Sequence por Bluetooth sem internet.</string>\n</dict>");fs.writeFileSync(plist,info);
 const storyboard=path.join(dest,'Base.lproj/Main.storyboard');let view=fs.readFileSync(storyboard,'utf8');view=view.replace('customClass="CAPBridgeViewController" customModule="Capacitor"','customClass="BleViewController" customModule="App" customModuleProvider="target"');if(!view.includes('customClass="BleViewController"'))throw Error('O template iOS mudou; registre BleViewController antes de compilar.');fs.writeFileSync(storyboard,view);
 run('ruby',[path.join(root,'scripts/ios-project.rb')],mobile);
}
run(process.execPath,[cap,'sync',platform]);console.log(platform+' pronto para compilar.');
