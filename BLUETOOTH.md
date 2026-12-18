# Sequence nativo por Bluetooth

Implementação BLE real, em Kotlin/Android e Swift/CoreBluetooth/iOS, usando Capacitor 7.4.3. Os arquivos web e as regras existentes continuam sendo a base do aplicativo. Nenhuma chamada ao Supabase faz parte da sessão Bluetooth. A conexão usa GATT: o anfitrião anuncia um serviço e os convidados operam como centrais. Não usa Wi-Fi, IP, QR, códigos ou o pareamento manual do sistema.

## Uso

1. Instale o aplicativo em cada aparelho e ative o Bluetooth.
2. Abra Sequence → Bluetooth. Permita o acesso a Bluetooth/dispositivos próximos.
3. O anfitrião escolhe mesa de quatro ou seis jogadores e toca em **Criar sala**.
4. Os amigos tocam em **Buscar salas próximas** e em **Entrar** na sala desejada. A busca se mantém ativa e atualiza a lista automaticamente.
5. Cada um escolhe um personagem. O anfitrião toca em **Iniciar partida**. Lugares livres ficam com bots.

Quatro jogadores mantêm as duas duplas existentes. Seis jogadores usam dois trios alternados, cinco cartas por pessoa e duas sequências para vencer. Convidado 1 integra o trio de Gabriel/Gabriela e Convidado 2 o de Iverson/Ana Paula. As cores permanecem azul e verde. O modo de seis existe no Bluetooth; a sala Supabase continua com quatro lugares.

Mantenham o app em primeiro plano. O anfitrião mantém a tela acordada. O aplicativo não muda o nome Bluetooth do sistema. Em Android até 11, o próprio sistema exige a permissão de localização e a localização ativada para escanear BLE; o app não lê coordenadas.

## Arquitetura e privacidade

- `source/site.html` é a base web preservada. `scripts/build.mjs` injeta a integração e gera `index.html` e o cache PWA. Não edite somente o HTML gerado: alterações de interface e regras devem ser reconciliadas na base.
- O `NearbyTable` existente continua aplicando regras, turnos, cartas, fichas, sequências e vitória. Foi generalizado para a quantidade de jogadores; `NightRoomTransport.tableClass` acrescenta identidades, reservas, deduplicação e reconexão, sem reimplementar as regras.
- Os adaptadores Supabase e Bluetooth expõem o contrato de intenções `request`. O online mantém sua validação no servidor atual; o BLE valida no anfitrião. Os demais modos continuam disponíveis.
- Cada destinatário recebe uma projeção própria: sua mão, contagens públicas, tabuleiro e descartes. Mãos adversárias e ordem do monte não são transmitidas.
- ECDH P-256 + HKDF + AES-256-GCM protegem o canal de cartas, com contador por conexão e chave do anfitrião fixada após a primeira entrada. Não há transmissão de chaves privadas. A primeira conexão é baseada em confiança inicial na sala escolhida, sem verificação externa de identidade; não se promete proteção contra um anfitrião malicioso ou ataque ativo nessa primeira entrada.
- O anfitrião necessariamente possui o estado completo para administrar a partida. O estado privado é salvo somente no armazenamento local do anfitrião. Segredos de retomada identificam os convidados sem expô-los aos outros jogadores.
- A UI usa a atualização otimista existente, revertendo quando o anfitrião recusa. O tabuleiro conserva a atualização por casas já implementada. Mudanças de estado são deltas por campos/índices e snapshots completos só na entrada ou recuperação.

## Protocolo e falhas

Frames versionados têm CRC16, identificador, índice e total de fragmentos. O tamanho respeita o payload negociado do GATT, com fallback de 20 bytes. Há fila por conexão, confirmação de mensagem, retransmissão, limites de memória e deduplicação. As filas nativas respeitam os callbacks de escrita/notificação e o backpressure do CoreBluetooth.

Comandos têm identificador estável, revisão esperada e recibo persistido. Mensagens fora de ordem ou divergências no checksum da réplica provocam sincronização completa. Uma desconexão reserva o lugar por identidade; após vinte segundos um bot pode jogar temporariamente. A retomada conserva mão, equipe e progresso. A reconexão tenta o dispositivo anterior e volta a buscar a mesma sala quando necessário, validando o identificador da sala antes de autenticar.

Ao fechar o anfitrião, os convidados aguardam a sala voltar. Reabra o mesmo aplicativo no anfitrião, toque em **Criar sala → Retomar partida**. Não há migração automática de anfitrião: outro aparelho não recebeu as mãos privadas necessárias. Limpar os dados do aplicativo apaga sua identidade ou o progresso salvo.

## Gerar Android

Requisitos: Node 20+, npm, JDK 21, Android Studio/SDK com API 35 e ferramentas de build. A máquina usada nesta implementação só tem Java 8 e não possui o SDK Android.

```sh
npm install --prefix mobile
npm --prefix mobile run android
cd mobile/android
./gradlew assembleDebug
# No Windows: gradlew.bat assembleDebug
```

APK: `mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Copie para o Android, autorize a instalação desse arquivo e instale, ou use `adb install -r caminho/app-debug.apk`. A versão de debug é para testes. Para distribuir a versão definitiva, configure sua própria assinatura de release no Android Studio; nenhuma chave de assinatura é incluída no repositório.

## Gerar iOS

Requisitos: Mac, Xcode 16+, Node 20+, CocoaPods e a gem `xcodeproj` usada pelo script de integração.

```sh
npm install --prefix mobile
npm --prefix mobile run ios
open mobile/ios/App/App.xcworkspace
```

No Xcode, selecione o target App e sua equipe em Signing & Capabilities, escolha o iPhone conectado e execute Run. A instalação física exige assinatura Apple da sua conta. O pipeline sem assinatura gera somente um aplicativo de simulador; esse artefato não é um IPA instalável no iPhone. Para TestFlight/App Store, gere Archive com sua conta de desenvolvedor e envie pelo Organizer.

## Build e testes automatizados

```sh
node scripts/build.mjs
node --test tests/*.test.cjs
```

O workflow `.github/workflows/native-bluetooth.yml` roda os testes em Linux, compila APK debug com JDK 21/SDK Android e compila iOS para simulador em macOS. Os artefatos aparecem na execução do workflow, quando as compilações terminam com sucesso. Permissões do repositório e disponibilidade de runners podem impedir o workflow; o status real será registrado em `VALIDACAO-BLUETOOTH.md`.

Os testes de protocolo e seis dispositivos usam adaptadores de teste, claramente separados dos plugins nativos. Eles não demonstram funcionamento de rádio e não são expostos como Bluetooth no navegador.

## Validação física obrigatória

Ainda é necessário validar Android↔Android, iPhone↔iPhone e as duas direções de anfitrião Android↔iPhone. Testar quatro e seis aparelhos reais, entrada/saída repetida, Bluetooth desligado/reativado, distância/interferência, app minimizado, tela bloqueada, permissões recusadas/reconcedidas, MTU mínimo e retomar após fechamento do anfitrião. Medir tempo de descoberta, latência mediana/p95 e estabilidade durante uma partida inteira.

Não há um limite universal garantido de cinco centrais por anfitrião em todos os rádios e versões de sistema. O código admite cinco convidados, mas a capacidade real de seis aparelhos precisa ser comprovada por modelo. Um Android sem suporte a anúncio BLE pode entrar, porém não criar sala. As restrições de segundo plano do iOS/Android podem interromper a sala; não se promete continuidade com o app encerrado ou em segundo plano.

O WebRTC/Wi-Fi por QR foi preservado como alternativa, inclusive no aplicativo, até essa matriz física ser aprovada. A versão web informa que Bluetooth exige o aplicativo nativo e não simula descoberta ou conexão.

## Referências técnicas

- https://capacitorjs.com/docs/v7/getting-started/environment-setup
- https://capacitorjs.com/docs/v7/android/custom-code
- https://capacitorjs.com/docs/v7/ios/custom-code
- https://developer.android.com/develop/connectivity/bluetooth/bt-permissions
- https://developer.android.com/reference/android/bluetooth/BluetoothGattServer
- https://developer.apple.com/documentation/corebluetooth/cbperipheralmanager
- https://github.com/capacitor-community/bluetooth-le (plugin consultado: papel central; não cobre o servidor/anúncio necessário)
