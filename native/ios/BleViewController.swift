import Capacitor
class BleViewController: CAPBridgeViewController {
 override func capacitorDidLoad() { bridge?.registerPluginInstance(SequenceBlePlugin()) }
}
