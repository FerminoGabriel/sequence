# Validação Bluetooth — 18/12/2026

## Concluído

- Build web e validação sintática de todos os scripts compilados.
- Doze testes automatizados da versão final aprovados localmente e no Linux do GitHub Actions.
- Compilações finais Android e iOS aprovadas na execução [50402913021](https://github.com/FerminoGabriel/sequence/actions/runs/50402913021), commit `b5268eebaeaa82a7a1819cb3ed5ba214c078a376`.
- [APK Android debug, em ZIP](https://github.com/FerminoGabriel/sequence/actions/runs/50402913021/artifacts/17273652938).
- [Aplicativo iOS para simulador](https://github.com/FerminoGabriel/sequence/actions/runs/50402913021/artifacts/17272784130). Não é um IPA para iPhone físico; a instalação física exige sua assinatura Apple no Xcode.
- Publicação da interface web aprovada. A versão web mantém os modos anteriores e informa que Bluetooth exige o aplicativo nativo.

Os testes cobrem regras preservadas para quatro jogadores, seis jogadores com cinco cartas em dois trios, cartas privadas para seis perspectivas, deduplicação, revisão obsoleta, reserva de identidade, retomada do estado salvo, deltas e recuperação por snapshot, CRC e fragmentos fora de ordem, perda de ACK, cinco links simultâneos de teste, partidas completas com bots, seis sessões criptografadas, reconexão, reabertura automática do anfitrião e rejeição de cifra alterada.

A simulação usa um adaptador de teste em Node. Nenhum desses resultados equivale a uma conexão BLE entre telefones físicos.

## Limites deste ambiente

O computador Windows tem Java 8 e não dispõe de SDK Android nem Xcode. As compilações nativas foram executadas nos runners Linux/macOS do GitHub. A ferramenta de navegador não encontrou um navegador disponível nesta sessão; a validação visual da WebView e a navegação real da interface não foram concluídas aqui.

## Ainda depende de aparelhos reais

| Cenário | Situação |
| --- | --- |
| Android anfitrião + Android convidado | Pendente |
| iPhone anfitrião + iPhone convidado | Pendente |
| Android anfitrião + iPhone convidado | Pendente |
| iPhone anfitrião + Android convidado | Pendente |
| Quatro aparelhos durante partida inteira | Pendente |
| Seis aparelhos / cinco centrais simultâneas | Pendente por modelo de anfitrião |
| Permissões recusadas, Bluetooth desligado e reativado | Pendente |
| Distância, interferência e limites reais de MTU | Pendente |
| App minimizado, tela bloqueada e retorno ao primeiro plano | Pendente |
| Encerrar/reabrir anfitrião e retomar a mesma sala | Pendente |
| Interface em telas Android/iPhone/iPad | Pendente |
| Medição de descoberta e latência mediana/p95 | Pendente |

Para testar sem internet, desligue dados móveis e Wi-Fi antes de abrir o app nativo, mantendo apenas Bluetooth ativo. Em Android até 11, mantenha a localização do sistema ativada por exigência do scanner BLE. Isso não significa ligar Wi-Fi nem fornecer localização ao aplicativo.

O modo WebRTC/Wi-Fi/QR continua disponível como alternativa. Ele só deve ser removido da versão nativa após aprovação da matriz física acima. Nenhuma alegação de suporte universal a seis aparelhos foi feita.

Procedimentos de build e instalação: [BLUETOOTH.md](BLUETOOTH.md).
