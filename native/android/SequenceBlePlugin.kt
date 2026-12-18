package br.com.noitedejogos.sequence

import android.Manifest
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.Context
import android.content.Intent
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import android.util.Base64
import android.view.WindowManager
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONObject
import java.util.UUID
import java.util.ArrayDeque

@CapacitorPlugin(name="SequenceBle", permissions=[
 Permission(alias="nearby", strings=[Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT,Manifest.permission.BLUETOOTH_ADVERTISE]),
 Permission(alias="location", strings=[Manifest.permission.ACCESS_FINE_LOCATION])
])
class SequenceBlePlugin: Plugin() {
 companion object {
  val SERVICE: UUID=UUID.fromString("d820b100-5e0a-4cf7-a529-9f8b8ccde001")
  val RX: UUID=UUID.fromString("d820b101-5e0a-4cf7-a529-9f8b8ccde001")
  val TX: UUID=UUID.fromString("d820b102-5e0a-4cf7-a529-9f8b8ccde001")
  val META: UUID=UUID.fromString("d820b103-5e0a-4cf7-a529-9f8b8ccde001")
  val CCC: UUID=UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
 }
 private val main=Handler(Looper.getMainLooper())
 private val manager get()=context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
 private val adapter get()=manager.adapter
 private var server: BluetoothGattServer?=null
 private var client: BluetoothGatt?=null
 private var tx: BluetoothGattCharacteristic?=null
 private var rx: BluetoothGattCharacteristic?=null
 private var host=false
 private var metadata="{}"
 private var roomName="NJ|Mesa|1/4"
 private var hostCall: PluginCall?=null
 private var connectCall: PluginCall?=null
 private var discovering=false
 private var clientMetadata="{}"
 private var clientMtu=20
 private val clients=mutableMapOf<String,BluetoothDevice>()
 private val mtus=mutableMapOf<String,Int>()
 private val found=mutableMapOf<String,BluetoothDevice>()
 private data class Out(val peer:String,val data:ByteArray,val call:PluginCall)
 private val queue=ArrayDeque<Out>()
 private var active:Out?=null
 private var scanning=false
 private var receiverRegistered=false
 private fun emitConnection(id:String,connected:Boolean,mtu:Int=20,meta:String="{}") {
  notifyListeners("connection",JSObject().put("peerId",id).put("connected",connected).put("mtu",mtu).put("metadata",meta))
 }
 private fun failure(message:String){notifyListeners("failure",JSObject().put("message",message))}
 private val stateReceiver=object:BroadcastReceiver(){override fun onReceive(c:Context?,intent:Intent?){if(intent?.getIntExtra(BluetoothAdapter.EXTRA_STATE,-1)==BluetoothAdapter.STATE_OFF){stopNative();failure("Bluetooth desativado. Ative-o para continuar.")}}}
 override fun load(){
  if(Build.VERSION.SDK_INT>=33)context.registerReceiver(stateReceiver,IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED),Context.RECEIVER_NOT_EXPORTED)
  else context.registerReceiver(stateReceiver,IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED))
  receiverRegistered=true
 }
 private fun permitted()=getPermissionState(if(Build.VERSION.SDK_INT>=31)"nearby" else "location")==PermissionState.GRANTED
 @PluginMethod fun initialize(call:PluginCall){
  if(!permitted()){requestPermissionForAliases(arrayOf(if(Build.VERSION.SDK_INT>=31)"nearby" else "location"),call,"permissionReady");return}
  ready(call)
 }
 @PermissionCallback private fun permissionReady(call:PluginCall){if(permitted())ready(call)else call.reject("Permita o acesso a dispositivos próximos/Bluetooth para encontrar as salas.")}
 private fun ready(call:PluginCall){
  if(adapter==null){call.reject("Este aparelho não tem Bluetooth LE.");return}
  call.resolve(JSObject().put("enabled",adapter!!.isEnabled).put("canHost",adapter!!.isMultipleAdvertisementSupported).put("platform","android"))
 }
 private fun check(call:PluginCall):Boolean {
  if(!permitted()){call.reject("Permissão Bluetooth não concedida. Abra novamente o modo Bluetooth e permita o acesso.");return false}
  if(adapter?.isEnabled!=true){call.reject("Ative o Bluetooth do aparelho.");return false};return true
 }
 private val scan=object:ScanCallback(){
  override fun onScanResult(type:Int,result:ScanResult){main.post{val record=result.scanRecord?:return@post;found[result.device.address]=result.device
   val name=record.getServiceData(ParcelUuid(SERVICE))?.toString(Charsets.UTF_8)?:record.deviceName?:"04Mesa"
   notifyListeners("room",JSObject().put("id",result.device.address).put("name","Mesa de "+name.drop(2)).put("players",name.take(1).toIntOrNull()?:0).put("maxPlayers",name.drop(1).take(1).toIntOrNull()?:4).put("rssi",result.rssi))}}
  override fun onScanFailed(code:Int){main.post{scanning=false;failure("Não foi possível buscar salas Bluetooth ("+code+"). Tente novamente.")}}
 }
 @PluginMethod fun startScan(call:PluginCall){main.post{
  if(!check(call))return@post;if(host){call.reject("Saia da sala atual antes de buscar outra.");return@post}
  if(Build.VERSION.SDK_INT<31){val lm=context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
   if(!lm.isProviderEnabled(LocationManager.GPS_PROVIDER)&&!lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)){call.reject("Neste Android, ative a localização para a busca Bluetooth. A localização não é coletada.");return@post}}
  stopScanNative();try{val scanner=adapter?.bluetoothLeScanner?:throw IllegalStateException("Busca Bluetooth indisponível");scanner.startScan(listOf(ScanFilter.Builder().setServiceUuid(ParcelUuid(SERVICE)).build()),ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scan);scanning=true;call.resolve()}catch(e:Exception){call.reject("Busca Bluetooth indisponível: "+e.message)}
 }}
 private fun stopScanNative(){if(scanning){try{adapter?.bluetoothLeScanner?.stopScan(scan)}catch(_:Exception){};scanning=false}}
 @PluginMethod fun stopScan(call:PluginCall){main.post{stopScanNative();call.resolve()}}
 private val advertising=object:AdvertiseCallback(){
  override fun onStartSuccess(settings:AdvertiseSettings){main.post{hostCall?.resolve();hostCall=null}}
  override fun onStartFailure(code:Int){main.post{hostCall?.reject("Este aparelho não conseguiu anunciar a sala Bluetooth ("+code+").");hostCall=null;failure("Falha ao anunciar a sala. Tente criar novamente.")}}
 }
 private fun advertise(){
  val advertiser=adapter?.bluetoothLeAdvertiser?:throw IllegalStateException("Este aparelho não pode criar salas BLE.")
  advertiser.stopAdvertising(advertising)
  // Never change the user's system Bluetooth name. Service data carries room metadata.
  val meta=JSONObject(metadata);val label=meta.optString("host","Mesa").let{if(it=="Anfitrião")"Mesa" else it}.take(9)
  val packed=(meta.optInt("players",1).toString()+meta.optInt("maxPlayers",4)+label).toByteArray(Charsets.UTF_8)
  advertiser.startAdvertising(AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).setConnectable(true).setTimeout(0).build(),AdvertiseData.Builder().addServiceUuid(ParcelUuid(SERVICE)).build(),AdvertiseData.Builder().addServiceData(ParcelUuid(SERVICE),packed).build(),advertising)
 }
 @PluginMethod fun startHost(call:PluginCall){main.post{
  if(!check(call))return@post;if(adapter?.isMultipleAdvertisementSupported!=true){call.reject("Este aparelho pode entrar, mas não anunciar salas Bluetooth.");return@post}
  stopNative();host=true;metadata=call.getString("metadata")?:"{}";roomName=(call.getString("name")?:"NJ|Mesa|1/4").take(20);hostCall=call
  try{server=manager.openGattServer(context,serverCallbacks);if(server==null)throw IllegalStateException("Servidor BLE indisponível")
   val service=BluetoothGattService(SERVICE,BluetoothGattService.SERVICE_TYPE_PRIMARY)
   tx=BluetoothGattCharacteristic(TX,BluetoothGattCharacteristic.PROPERTY_NOTIFY,0)
   tx!!.addDescriptor(BluetoothGattDescriptor(CCC,BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE))
   service.addCharacteristic(tx);service.addCharacteristic(BluetoothGattCharacteristic(RX,BluetoothGattCharacteristic.PROPERTY_WRITE,BluetoothGattCharacteristic.PERMISSION_WRITE));service.addCharacteristic(BluetoothGattCharacteristic(META,BluetoothGattCharacteristic.PROPERTY_READ,BluetoothGattCharacteristic.PERMISSION_READ))
   if(!server!!.addService(service))throw IllegalStateException("Não foi possível registrar o serviço")
   activity.runOnUiThread{activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)}
   main.postDelayed({if(hostCall===call){hostCall=null;call.reject("Tempo esgotado ao criar a sala Bluetooth.");stopNative()}},10000)
  }catch(e:Exception){hostCall=null;stopNative();call.reject(e.message)}
 }}
 @PluginMethod fun updateHost(call:PluginCall){main.post{if(!host){call.reject("Não há sala Bluetooth criada.");return@post};metadata=call.getString("metadata")?:metadata;val name=(call.getString("name")?:roomName).take(20);try{if(name!=roomName){roomName=name;advertise()};call.resolve()}catch(e:Exception){call.reject(e.message)}}}
 private val serverCallbacks=object:BluetoothGattServerCallback(){
  override fun onServiceAdded(status:Int,service:BluetoothGattService){main.post{if(!host)return@post;if(status==BluetoothGatt.GATT_SUCCESS)try{advertise()}catch(e:Exception){hostCall?.reject(e.message);hostCall=null}else{hostCall?.reject("Falha ao registrar serviço Bluetooth.");hostCall=null}}}
  override fun onConnectionStateChange(device:BluetoothDevice,status:Int,newState:Int){main.post{if(newState==BluetoothProfile.STATE_DISCONNECTED){clients.remove(device.address);mtus.remove(device.address);emitConnection(device.address,false);cancelPeer(device.address,"Aparelho desconectado.")}}}
  override fun onMtuChanged(device:BluetoothDevice,mtu:Int){main.post{mtus[device.address]=(mtu-3).coerceAtLeast(20)}}
  override fun onCharacteristicReadRequest(device:BluetoothDevice,requestId:Int,offset:Int,characteristic:BluetoothGattCharacteristic){main.post{
   if(characteristic.uuid!=META){server?.sendResponse(device,requestId,BluetoothGatt.GATT_READ_NOT_PERMITTED,offset,null);return@post}
   val data=metadata.toByteArray(Charsets.UTF_8);if(offset>data.size){server?.sendResponse(device,requestId,BluetoothGatt.GATT_INVALID_OFFSET,offset,null);return@post}
   server?.sendResponse(device,requestId,BluetoothGatt.GATT_SUCCESS,offset,data.copyOfRange(offset,minOf(data.size,offset+(mtus[device.address]?:20)+2)))
  }}
  override fun onDescriptorReadRequest(device:BluetoothDevice,requestId:Int,offset:Int,descriptor:BluetoothGattDescriptor){main.post{server?.sendResponse(device,requestId,BluetoothGatt.GATT_SUCCESS,offset,if(clients.containsKey(device.address))BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE else BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE)}}
  override fun onDescriptorWriteRequest(device:BluetoothDevice,requestId:Int,descriptor:BluetoothGattDescriptor,preparedWrite:Boolean,responseNeeded:Boolean,offset:Int,value:ByteArray){main.post{
   val limit=try{JSONObject(metadata).optInt("maxPlayers",4)-1}catch(_:Exception){3}
   val enabled=value.contentEquals(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
   if(descriptor.uuid!=CCC||offset!=0||preparedWrite||(enabled&&!clients.containsKey(device.address)&&clients.size>=limit)){if(responseNeeded)server?.sendResponse(device,requestId,BluetoothGatt.GATT_FAILURE,offset,null);server?.cancelConnection(device);return@post}
   if(enabled)clients[device.address]=device else clients.remove(device.address)
   if(responseNeeded)server?.sendResponse(device,requestId,BluetoothGatt.GATT_SUCCESS,offset,value)
   emitConnection(device.address,enabled,mtus[device.address]?:20,metadata)
  }}
  override fun onCharacteristicWriteRequest(device:BluetoothDevice,requestId:Int,characteristic:BluetoothGattCharacteristic,preparedWrite:Boolean,responseNeeded:Boolean,offset:Int,value:ByteArray){main.post{
   val valid=characteristic.uuid==RX&&!preparedWrite&&offset==0&&clients.containsKey(device.address)&&value.size<=512
   if(responseNeeded)server?.sendResponse(device,requestId,if(valid)BluetoothGatt.GATT_SUCCESS else BluetoothGatt.GATT_WRITE_NOT_PERMITTED,offset,null)
   if(valid)notifyListeners("packet",JSObject().put("peerId",device.address).put("data",Base64.encodeToString(value,Base64.NO_WRAP)))
  }}
  override fun onNotificationSent(device:BluetoothDevice,status:Int){main.post{if(active?.peer==device.address)complete(status)}}
 }
 @PluginMethod fun connect(call:PluginCall){main.post{
  if(!check(call))return@post;if(host){call.reject("O anfitrião não pode entrar em outra sala.");return@post}
  val id=call.getString("peerId")?:run{call.reject("Sala inválida.");return@post}
  connectCall?.reject("Conexão anterior substituída.");client?.close();client=null;connectCall=call;discovering=false;clientMetadata="{}";clientMtu=20;rx=null
  try{val device=found[id]?:adapter!!.getRemoteDevice(id);client=device.connectGatt(context,false,clientCallbacks,BluetoothDevice.TRANSPORT_LE)
   main.postDelayed({if(connectCall===call){connectCall=null;client?.disconnect();call.reject("Não foi possível conectar. Aproxime os aparelhos e mantenha o anfitrião aberto.")}},15000)
  }catch(e:Exception){connectCall=null;call.reject(e.message)}
 }}
 private fun discover(gatt:BluetoothGatt){if(!discovering){discovering=true;if(!gatt.discoverServices()){connectCall?.reject("Não foi possível descobrir a sala.");connectCall=null}}}
 private val clientCallbacks=object:BluetoothGattCallback(){
  override fun onConnectionStateChange(gatt:BluetoothGatt,status:Int,newState:Int){main.post{
   if(gatt!==client)return@post
   if(newState==BluetoothProfile.STATE_CONNECTED&&status==BluetoothGatt.GATT_SUCCESS){gatt.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH);if(!gatt.requestMtu(185))discover(gatt);main.postDelayed({if(gatt===client)discover(gatt)},1500)}
   else if(newState==BluetoothProfile.STATE_DISCONNECTED){connectCall?.reject("O anfitrião desconectou.");connectCall=null;emitConnection(gatt.device.address,false);cancelPeer(gatt.device.address,"Conexão interrompida.");gatt.close();client=null;rx=null}
  }}
  override fun onMtuChanged(gatt:BluetoothGatt,mtu:Int,status:Int){main.post{if(gatt===client){if(status==BluetoothGatt.GATT_SUCCESS)clientMtu=(mtu-3).coerceAtLeast(20);discover(gatt)}}}
  override fun onServicesDiscovered(gatt:BluetoothGatt,status:Int){main.post{
   if(gatt!==client)return@post;val service=gatt.getService(SERVICE);rx=service?.getCharacteristic(RX);val meta=service?.getCharacteristic(META)
   if(status!=BluetoothGatt.GATT_SUCCESS||rx==null||meta==null||service?.getCharacteristic(TX)==null){connectCall?.reject("Sala Bluetooth incompatível.");connectCall=null;gatt.disconnect();return@post}
   if(!gatt.readCharacteristic(meta)){connectCall?.reject("Não foi possível ler a sala.");connectCall=null;gatt.disconnect()}
  }}
  private fun metadataRead(gatt:BluetoothGatt,characteristic:BluetoothGattCharacteristic,value:ByteArray,status:Int){main.post{
   if(gatt!==client||characteristic.uuid!=META)return@post;if(status!=BluetoothGatt.GATT_SUCCESS){gatt.disconnect();return@post};clientMetadata=value.toString(Charsets.UTF_8)
   val characteristicTx=gatt.getService(SERVICE)?.getCharacteristic(TX)?:return@post;val descriptor=characteristicTx.getDescriptor(CCC)?:return@post
   if(!gatt.setCharacteristicNotification(characteristicTx,true)){gatt.disconnect();return@post}
   if(Build.VERSION.SDK_INT>=33)gatt.writeDescriptor(descriptor,BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) else {descriptor.value=BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;gatt.writeDescriptor(descriptor)}
  }}
  @Deprecated("Legacy callback") override fun onCharacteristicRead(gatt:BluetoothGatt,c:BluetoothGattCharacteristic,status:Int){if(Build.VERSION.SDK_INT<33)metadataRead(gatt,c,c.value?:byteArrayOf(),status)}
  override fun onCharacteristicRead(gatt:BluetoothGatt,c:BluetoothGattCharacteristic,value:ByteArray,status:Int){metadataRead(gatt,c,value,status)}
  override fun onDescriptorWrite(gatt:BluetoothGatt,descriptor:BluetoothGattDescriptor,status:Int){main.post{if(gatt!==client)return@post;if(status==BluetoothGatt.GATT_SUCCESS){emitConnection(gatt.device.address,true,clientMtu,clientMetadata);connectCall?.resolve();connectCall=null}else{connectCall?.reject("A sala recusou a conexão.");connectCall=null;gatt.disconnect()}}}
  private fun packet(gatt:BluetoothGatt,c:BluetoothGattCharacteristic,data:ByteArray){main.post{if(gatt===client&&c.uuid==TX)notifyListeners("packet",JSObject().put("peerId",gatt.device.address).put("data",Base64.encodeToString(data,Base64.NO_WRAP)))}}
  @Deprecated("Legacy callback") override fun onCharacteristicChanged(gatt:BluetoothGatt,c:BluetoothGattCharacteristic){if(Build.VERSION.SDK_INT<33)packet(gatt,c,c.value?:byteArrayOf())}
  override fun onCharacteristicChanged(gatt:BluetoothGatt,c:BluetoothGattCharacteristic,value:ByteArray){packet(gatt,c,value)}
  override fun onCharacteristicWrite(gatt:BluetoothGatt,c:BluetoothGattCharacteristic,status:Int){main.post{if(active?.peer==gatt.device.address)complete(status)}}
 }
 @PluginMethod fun send(call:PluginCall){main.post{
  if(!check(call))return@post;val id=call.getString("peerId")?:"";val data=try{Base64.decode(call.getString("data"),Base64.DEFAULT)}catch(_:Exception){call.reject("Pacote Bluetooth inválido.");return@post}
  if(data.size>512||queue.size>256){call.reject("Fila Bluetooth cheia ou pacote inválido.");return@post};queue.add(Out(id,data,call));pump()
 }}
 private fun pump(){
  if(active!=null||queue.isEmpty())return;val item=queue.removeFirst();active=item
  try{val success=if(host){val device=clients[item.peer]?:throw IllegalStateException("Aparelho desconectado");val c=tx?:throw IllegalStateException("Sala encerrada")
    if(Build.VERSION.SDK_INT>=33)server?.notifyCharacteristicChanged(device,c,false,item.data)==BluetoothStatusCodes.SUCCESS else {c.value=item.data;server?.notifyCharacteristicChanged(device,c,false)==true}
   }else{val gatt=client?:throw IllegalStateException("Anfitrião desconectado");val c=rx?:throw IllegalStateException("Sala não está pronta");if(gatt.device.address!=item.peer)throw IllegalStateException("Destino inválido")
    if(Build.VERSION.SDK_INT>=33)gatt.writeCharacteristic(c,item.data,BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT)==BluetoothStatusCodes.SUCCESS else {c.writeType=BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;c.value=item.data;gatt.writeCharacteristic(c)}
   };if(!success)throw IllegalStateException("O Bluetooth está ocupado")
   main.postDelayed({if(active===item){cancelPeer(item.peer,"O aparelho não respondeu ao envio.");if(host)clients[item.peer]?.let{server?.cancelConnection(it)}else client?.disconnect();pump()}},6000)
  }catch(e:Exception){active=null;item.call.reject(e.message);pump()}
 }
 private fun complete(status:Int){val item=active?:return;active=null;if(status==BluetoothGatt.GATT_SUCCESS)item.call.resolve()else item.call.reject("Falha no envio Bluetooth ("+status+").");pump()}
 private fun cancelPeer(id:String,message:String){if(active?.peer==id){active?.call?.reject(message);active=null};val retained=queue.filter{it.peer!=id};queue.filter{it.peer==id}.forEach{it.call.reject(message)};queue.clear();queue.addAll(retained)}
 @PluginMethod fun disconnect(call:PluginCall){main.post{val id=call.getString("peerId")?:"";if(host)clients[id]?.let{server?.cancelConnection(it)}else if(client?.device?.address==id)client?.disconnect();call.resolve()}}
 private fun stopNative(){
  stopScanNative();try{adapter?.bluetoothLeAdvertiser?.stopAdvertising(advertising)}catch(_:Exception){}
  hostCall?.reject("Sala encerrada.");hostCall=null;connectCall?.reject("Conexão encerrada.");connectCall=null
  active?.call?.reject("Bluetooth encerrado.");active=null;queue.forEach{it.call.reject("Bluetooth encerrado.")};queue.clear()
  try{client?.disconnect();client?.close();server?.close()}catch(_:Exception){};client=null;server=null;tx=null;rx=null;clients.clear();mtus.clear();host=false
  activity?.runOnUiThread{activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)}
 }
 @PluginMethod fun stop(call:PluginCall){main.post{stopNative();call.resolve()}}
 override fun handleOnDestroy(){main.post{stopNative();if(receiverRegistered){context.unregisterReceiver(stateReceiver);receiverRegistered=false}}}
}
