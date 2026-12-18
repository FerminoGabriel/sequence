import Foundation
import CoreBluetooth
import Capacitor
import UIKit

@objc(SequenceBlePlugin)
public class SequenceBlePlugin: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralManagerDelegate, CBPeripheralDelegate {
 public let identifier = "SequenceBlePlugin"
 public let jsName = "SequenceBle"
 public let pluginMethods: [CAPPluginMethod] = ["initialize","startScan","stopScan","startHost","updateHost","connect","disconnect","send","stop"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
 private let serviceID = CBUUID(string:"d820b100-5e0a-4cf7-a529-9f8b8ccde001")
 private let rxID = CBUUID(string:"d820b101-5e0a-4cf7-a529-9f8b8ccde001")
 private let txID = CBUUID(string:"d820b102-5e0a-4cf7-a529-9f8b8ccde001")
 private let metaID = CBUUID(string:"d820b103-5e0a-4cf7-a529-9f8b8ccde001")
 private var central: CBCentralManager?
 private var peripheralManager: CBPeripheralManager?
 private var initializers: [CAPPluginCall] = []
 private var hostCall: CAPPluginCall?
 private var connectCall: CAPPluginCall?
 private var host = false
 private var metadata = "{}"
 private var roomName = "04Mesa"
 private var tx: CBMutableCharacteristic?
 private var target: CBPeripheral?
 private var rx: CBCharacteristic?
 private var targetTx: CBCharacteristic?
 private var targetMetadata = "{}"
 private var metadataReady = false
 private var notificationsReady = false
 private var announcedConnection = false
 private var found: [UUID:CBPeripheral] = [:]
 private var lastFound: [UUID:TimeInterval] = [:]
 private var subscribers: [UUID:CBCentral] = [:]
 private struct Outgoing { let id: UUID; let data: Data; let call: CAPPluginCall; let token: UUID }
 private var outgoing: [Outgoing] = []
 private var active: Outgoing?
 private func error(_ message:String) { notifyListeners("failure", data:["message":message]) }
 private func connection(_ id:UUID, _ connected:Bool, mtu:Int=20, meta:String="{}") { notifyListeners("connection",data:["peerId":id.uuidString,"connected":connected,"mtu":mtu,"metadata":meta]) }
 @objc func initialize(_ call:CAPPluginCall) { DispatchQueue.main.async {
  self.initializers.append(call)
  if self.central == nil { self.central = CBCentralManager(delegate:self,queue:.main,options:[CBCentralManagerOptionShowPowerAlertKey:true]) }
  if self.peripheralManager == nil { self.peripheralManager = CBPeripheralManager(delegate:self,queue:.main,options:[CBPeripheralManagerOptionShowPowerAlertKey:true]) }
  self.initialized()
 }}
 private func initialized() {
  guard let c=central, let p=peripheralManager, c.state != .unknown, p.state != .unknown, c.state != .resetting, p.state != .resetting else { return }
  let calls=initializers; initializers=[]
  if c.state == .unauthorized || p.state == .unauthorized { calls.forEach{$0.reject("Permita o Bluetooth para encontrar e criar salas próximas.")};return }
  if c.state == .unsupported { calls.forEach{$0.reject("Este aparelho não oferece Bluetooth LE.")};return }
  calls.forEach{$0.resolve(["enabled":c.state == .poweredOn,"canHost":p.state != .unsupported,"platform":"ios"])}
 }
 public func centralManagerDidUpdateState(_ central:CBCentralManager) { initialized();if central.state == .poweredOff || central.state == .unauthorized { if let target=target { connection(target.identifier,false) };error("Bluetooth indisponível. Ative-o e permita o acesso para continuar.") } }
 public func peripheralManagerDidUpdateState(_ peripheral:CBPeripheralManager) { initialized();if host && peripheral.state != .poweredOn { for id in subscribers.keys {connection(id,false)};subscribers.removeAll();error("O Bluetooth do anfitrião foi interrompido.") } }
 private func available(_ call:CAPPluginCall) -> Bool { if central?.state != .poweredOn { call.reject("Ative o Bluetooth e permita o acesso ao aplicativo.");return false };return true }
 @objc func startScan(_ call:CAPPluginCall) { DispatchQueue.main.async {
  guard self.available(call) else{return};if self.host {call.reject("Saia da sala antes de buscar outra.");return}
  self.central?.stopScan();self.central?.scanForPeripherals(withServices:[self.serviceID],options:[CBCentralManagerScanOptionAllowDuplicatesKey:true]);call.resolve()
 }}
 @objc func stopScan(_ call:CAPPluginCall) { DispatchQueue.main.async { self.central?.stopScan();call.resolve() } }
 public func centralManager(_ central:CBCentralManager,didDiscover peripheral:CBPeripheral,advertisementData:[String:Any],rssi RSSI:NSNumber) {
  found[peripheral.identifier]=peripheral
  if Date().timeIntervalSince1970-(lastFound[peripheral.identifier] ?? 0)<0.7{return};lastFound[peripheral.identifier]=Date().timeIntervalSince1970
  let services=advertisementData[CBAdvertisementDataServiceDataKey] as? [CBUUID:Data]
  let name=services?[serviceID].flatMap{String(data:$0,encoding:.utf8)} ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? "04Mesa"
  let digits=Array(name.prefix(2));let count=digits.first.flatMap{Int(String($0))} ?? 0;let max=digits.count>1 ? Int(String(digits[1])) ?? 4:4
  notifyListeners("room",data:["id":peripheral.identifier.uuidString,"name":"Mesa de "+String(name.dropFirst(2)),"players":count,"maxPlayers":max,"rssi":RSSI.intValue])
 }
 @objc func startHost(_ call:CAPPluginCall) { DispatchQueue.main.async {
  guard self.available(call) else{return};guard self.peripheralManager?.state == .poweredOn else{call.reject("Bluetooth de anúncio indisponível.");return}
  self.stopNative();self.host=true;self.hostCall=call;self.metadata=call.getString("metadata") ?? "{}"
  let service=CBMutableService(type:self.serviceID,primary:true)
  let rx=CBMutableCharacteristic(type:self.rxID,properties:[.write],value:nil,permissions:[.writeable])
  self.tx=CBMutableCharacteristic(type:self.txID,properties:[.notify],value:nil,permissions:[])
  let meta=CBMutableCharacteristic(type:self.metaID,properties:[.read],value:nil,permissions:[.readable])
  service.characteristics=[rx,self.tx!,meta];self.peripheralManager?.add(service);UIApplication.shared.isIdleTimerDisabled=true
  DispatchQueue.main.asyncAfter(deadline:.now()+10){if self.hostCall === call{self.hostCall=nil;call.reject("Tempo esgotado ao criar a sala Bluetooth.");self.stopNative()}}
 }}
 private func advertise() {
  let meta=(try? JSONSerialization.jsonObject(with:Data(metadata.utf8))) as? [String:Any] ?? [:]
  let label=(meta["host"] as? String ?? "Mesa");let short=label == "Anfitrião" ? "Mesa":String(label.prefix(9))
  roomName="\(meta["players"] as? Int ?? 1)\(meta["maxPlayers"] as? Int ?? 4)"+short
  peripheralManager?.stopAdvertising();peripheralManager?.startAdvertising([CBAdvertisementDataServiceUUIDsKey:[serviceID],CBAdvertisementDataLocalNameKey:roomName])
 }
 public func peripheralManager(_ peripheral:CBPeripheralManager,didAdd service:CBService,error:Error?) { if let error=error {hostCall?.reject(error.localizedDescription);hostCall=nil}else if host{advertise()} }
 public func peripheralManagerDidStartAdvertising(_ peripheral:CBPeripheralManager,error:Error?) { if let error=error {hostCall?.reject(error.localizedDescription);self.error("Não foi possível anunciar a sala Bluetooth.")}else{hostCall?.resolve()};hostCall=nil }
 @objc func updateHost(_ call:CAPPluginCall) { DispatchQueue.main.async { guard self.host else{call.reject("A sala está encerrada.");return};let old=self.metadata;self.metadata=call.getString("metadata") ?? old;if old != self.metadata{self.advertise()};call.resolve() } }
 public func peripheralManager(_ peripheral:CBPeripheralManager,didReceiveRead request:CBATTRequest) {
  guard request.characteristic.uuid == metaID else{peripheral.respond(to:request,withResult:.readNotPermitted);return}
  let data=Data(metadata.utf8);guard request.offset<=data.count else{peripheral.respond(to:request,withResult:.invalidOffset);return}
  request.value=data.subdata(in:request.offset..<data.count);peripheral.respond(to:request,withResult:.success)
 }
 public func peripheralManager(_ peripheral:CBPeripheralManager,central:CBCentral,didSubscribeTo characteristic:CBCharacteristic) {
  guard characteristic.uuid == txID else{return};let meta=(try? JSONSerialization.jsonObject(with:Data(metadata.utf8))) as? [String:Any] ?? [:]
  guard subscribers[central.identifier] != nil || subscribers.count<(meta["maxPlayers"] as? Int ?? 4)-1 else{return}
  subscribers[central.identifier]=central;connection(central.identifier,true,mtu:central.maximumUpdateValueLength,meta:metadata)
 }
 public func peripheralManager(_ peripheral:CBPeripheralManager,central:CBCentral,didUnsubscribeFrom characteristic:CBCharacteristic) { subscribers.removeValue(forKey:central.identifier);cancel(central.identifier,"Aparelho desconectado.");connection(central.identifier,false) }
 public func peripheralManager(_ peripheral:CBPeripheralManager,didReceiveWrite requests:[CBATTRequest]) {
  guard let first=requests.first else{return}
  guard requests.allSatisfy({$0.characteristic.uuid == rxID && $0.offset==0 && subscribers[$0.central.identifier] != nil && ($0.value?.count ?? 0)<=512}) else{peripheral.respond(to:first,withResult:.writeNotPermitted);return}
  peripheral.respond(to:first,withResult:.success)
  for request in requests {if let data=request.value {notifyListeners("packet",data:["peerId":request.central.identifier.uuidString,"data":data.base64EncodedString()])}}
 }
 public func peripheralManagerIsReady(toUpdateSubscribers peripheral:CBPeripheralManager) { pump() }
 @objc func connect(_ call:CAPPluginCall) { DispatchQueue.main.async {
  guard self.available(call) else{return};guard !self.host,let value=call.getString("peerId"),let id=UUID(uuidString:value),let device=self.found[id] ?? self.central?.retrievePeripherals(withIdentifiers:[id]).first else{call.reject("Sala não encontrada. Busque novamente.");return}
  self.connectCall?.reject("Conexão anterior substituída.");if let previous=self.target,self.target?.state != .disconnected {self.central?.cancelPeripheralConnection(previous)}
  self.target=device;self.connectCall=call;self.rx=nil;self.targetTx=nil;self.metadataReady=false;self.notificationsReady=false;self.announcedConnection=false;device.delegate=self;self.central?.connect(device,options:nil)
  DispatchQueue.main.asyncAfter(deadline:.now()+15){if self.connectCall === call{self.connectCall=nil;call.reject("A sala não respondeu. Aproxime os aparelhos e mantenha o anfitrião aberto.");self.central?.cancelPeripheralConnection(device)}}
 }}
 public func centralManager(_ central:CBCentralManager,didConnect peripheral:CBPeripheral) { peripheral.discoverServices([serviceID]) }
 public func centralManager(_ central:CBCentralManager,didFailToConnect peripheral:CBPeripheral,error:Error?) { connectCall?.reject(error?.localizedDescription ?? "Não foi possível conectar à sala.");connectCall=nil;connection(peripheral.identifier,false) }
 public func centralManager(_ central:CBCentralManager,didDisconnectPeripheral peripheral:CBPeripheral,error:Error?) { cancel(peripheral.identifier,"Anfitrião desconectado.");connection(peripheral.identifier,false);if peripheral===target{connectCall?.reject("O anfitrião desconectou.");connectCall=nil;rx=nil;targetTx=nil} }
 public func peripheral(_ peripheral:CBPeripheral,didDiscoverServices error:Error?) { guard error==nil,let service=peripheral.services?.first(where:{$0.uuid==serviceID}) else{central?.cancelPeripheralConnection(peripheral);return};peripheral.discoverCharacteristics([rxID,txID,metaID],for:service) }
 public func peripheral(_ peripheral:CBPeripheral,didDiscoverCharacteristicsFor service:CBService,error:Error?) { guard error==nil else{central?.cancelPeripheralConnection(peripheral);return};for c in service.characteristics ?? [] {if c.uuid==rxID{rx=c};if c.uuid==txID{targetTx=c;peripheral.setNotifyValue(true,for:c)};if c.uuid==metaID{peripheral.readValue(for:c)}} }
 private func connectedIfReady(_ peripheral:CBPeripheral) { if metadataReady && notificationsReady && rx != nil && !announcedConnection {announcedConnection=true;connection(peripheral.identifier,true,mtu:peripheral.maximumWriteValueLength(for:.withResponse),meta:targetMetadata);connectCall?.resolve();connectCall=nil} }
 public func peripheral(_ peripheral:CBPeripheral,didUpdateNotificationStateFor characteristic:CBCharacteristic,error:Error?) { if error != nil{central?.cancelPeripheralConnection(peripheral);return};notificationsReady=characteristic.isNotifying;connectedIfReady(peripheral) }
 public func peripheral(_ peripheral:CBPeripheral,didUpdateValueFor characteristic:CBCharacteristic,error:Error?) { guard error==nil,let data=characteristic.value else{return};if characteristic.uuid==metaID{targetMetadata=String(data:data,encoding:.utf8) ?? "{}";metadataReady=true;connectedIfReady(peripheral)}else if characteristic.uuid==txID{notifyListeners("packet",data:["peerId":peripheral.identifier.uuidString,"data":data.base64EncodedString()])} }
 public func peripheral(_ peripheral:CBPeripheral,didWriteValueFor characteristic:CBCharacteristic,error:Error?) { guard let item=active,item.id==peripheral.identifier else{return};active=nil;if let error=error{item.call.reject(error.localizedDescription)}else{item.call.resolve()};pump() }
 public func peripheral(_ peripheral:CBPeripheral,didModifyServices invalidatedServices:[CBService]) { if invalidatedServices.contains(where:{$0.uuid==serviceID}){central?.cancelPeripheralConnection(peripheral)} }
 @objc func send(_ call:CAPPluginCall) { DispatchQueue.main.async {
  guard let value=call.getString("peerId"),let id=UUID(uuidString:value),let encoded=call.getString("data"),let data=Data(base64Encoded:encoded),data.count<=512,self.outgoing.count<256 else{call.reject("Pacote Bluetooth inválido ou fila cheia.");return}
  let item=Outgoing(id:id,data:data,call:call,token:UUID());self.outgoing.append(item);self.pump()
  DispatchQueue.main.asyncAfter(deadline:.now()+6){if self.active?.token==item.token || self.outgoing.contains(where:{$0.token==item.token}){self.cancel(id,"O aparelho não respondeu ao envio.");if !self.host,let target=self.target{self.central?.cancelPeripheralConnection(target)};self.pump()}}
 }}
 private func pump() {
  guard active==nil,!outgoing.isEmpty else{return};let item=outgoing[0]
  if host {guard let subscriber=subscribers[item.id],let tx=tx else{outgoing.removeFirst().call.reject("Aparelho desconectado.");pump();return};guard item.data.count<=subscriber.maximumUpdateValueLength else{outgoing.removeFirst().call.reject("Pacote maior que o MTU Bluetooth.");pump();return};if peripheralManager?.updateValue(item.data,for:tx,onSubscribedCentrals:[subscriber]) == true{outgoing.removeFirst().call.resolve();pump()}}
  else {outgoing.removeFirst();guard let target=target,target.identifier==item.id,target.state == .connected,let rx=rx else{item.call.reject("Anfitrião desconectado.");pump();return};active=item;target.writeValue(item.data,for:rx,type:.withResponse)}
 }
 private func cancel(_ id:UUID,_ message:String) { if active?.id==id{active?.call.reject(message);active=nil};for item in outgoing where item.id==id{item.call.reject(message)};outgoing.removeAll{$0.id==id} }
 @objc func disconnect(_ call:CAPPluginCall) { DispatchQueue.main.async {if let value=call.getString("peerId"),let id=UUID(uuidString:value){if self.host{self.subscribers.removeValue(forKey:id);self.connection(id,false);self.cancel(id,"Conexão encerrada.")}else if let target=self.target,target.identifier==id{self.central?.cancelPeripheralConnection(target)}};call.resolve() } }
 private func stopNative() {central?.stopScan();peripheralManager?.stopAdvertising();peripheralManager?.removeAllServices();hostCall?.reject("Sala encerrada.");hostCall=nil;connectCall?.reject("Conexão encerrada.");connectCall=nil;if let target=target{central?.cancelPeripheralConnection(target)};active?.call.reject("Bluetooth encerrado.");active=nil;outgoing.forEach{$0.call.reject("Bluetooth encerrado.")};outgoing=[];subscribers=[:];target=nil;rx=nil;tx=nil;host=false;UIApplication.shared.isIdleTimerDisabled=false}
 @objc func stop(_ call:CAPPluginCall) { DispatchQueue.main.async {self.stopNative();call.resolve()} }
}
