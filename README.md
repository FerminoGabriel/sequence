# Noite de Jogos

Sequence e Phase 10, com bots e multiplayer on-line. A versão web permanece em https://ferminogabriel.github.io/sequence/.

O Sequence também tem um aplicativo Capacitor com plugins BLE nativos para Android (Kotlin) e iOS (Swift). Criação e descoberta de salas independem de internet, Wi-Fi, Supabase ou QR Code. Mesas Bluetooth de quatro pessoas usam duplas; seis usam dois trios. O navegador informa que o modo Bluetooth exige o app.

- [Gerar, instalar e usar os aplicativos](BLUETOOTH.md)
- [Resultados dos testes e validações físicas pendentes](VALIDACAO-BLUETOOTH.md)
- [Builds e APKs de teste no GitHub Actions](https://github.com/FerminoGabriel/sequence/actions/workflows/native-bluetooth.yml)
- [Modo offline por bots e alternativa Wi-Fi](OFFLINE.md)

```sh
node scripts/build.mjs
node --test tests/*.test.cjs
npm install --prefix mobile
npm --prefix mobile run android
# iOS, somente no Mac: npm --prefix mobile run ios
```

O HTML publicado é gerado a partir de `source/site.html` e dos módulos de `bluetooth/`. As regras existentes e a validação local são reutilizadas. O multiplayer Supabase e o Wi-Fi/QR continuam disponíveis. O QR não foi removido enquanto a matriz de testes físicos do Bluetooth estiver pendente.

As compilações e os testes automatizados não comprovam funcionamento de rádio entre aparelhos reais. Android↔iPhone e seis dispositivos simultâneos ainda exigem validação física.
