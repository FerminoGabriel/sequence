package br.com.noitedejogos.sequence;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
public class MainActivity extends BridgeActivity {
 @Override public void onCreate(Bundle savedInstanceState) {
  registerPlugin(SequenceBlePlugin.class);
  super.onCreate(savedInstanceState);
 }
}
