require('dotenv').config()
const express = require('express')
const cors = require('cors')
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys')
const { Boom } = require('@hapi/boom')
const qrcode = require('qrcode-terminal')
const P = require('pino')

const app = express()
const PORT = process.env.PORT || 3000

app.use(express.json())
app.use(cors())

// Função principal de conexão
async function connectToWhatsApp() {
  // 1. Configura a sessão (Certifique-se de apagar a pasta 'auth_info' se o erro persistir)
  const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys')

  // Busca a versão mais recente do WhatsApp Web para evitar incompatibilidade
  const { version, isLatest } = await fetchLatestBaileysVersion()
  console.log(`Usando WhatsApp Web v${version.join('.')}, isLatest: ${isLatest}`)

  const socket = makeWASocket({
    version,
    auth: state,
    logger: P({ level: 'error' }), // Silencia logs desnecessários
    printQRInTerminal: false,      // Obrigatório ser false para usar qrcode-terminal manualmente
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
    shouldSyncHistoryMessage: () => false
  })

  // 2. Monitoramento de eventos
  socket.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update

    // Exibe o QR Code no terminal
    if (qr) {
      console.log('\n📌 ESCANEIE O QR CODE ABAIXO:')
      qrcode.generate(qr, { small: true })
    }

    if (connection === 'close') {
      const statusCode = (lastDisconnect.error instanceof Boom)?.output?.statusCode || lastDisconnect.error?.code

      console.log(`⚠️ Conexão encerrada. Código: ${statusCode}`)

      // Só tenta reconectar se não foi um logout manual
      if (statusCode !== DisconnectReason.loggedOut) {
        console.log('Tentando reconectar em 5 segundos...')
        setTimeout(() => connectToWhatsApp(), 5000)
      } else {
        console.log('❌ Você foi desconectado manualmente. Apague a pasta "auth_info_baileys" e tente de novo.')
      }
    } else if (connection === 'open') {
      console.log('✅ Conexão estabelecida com sucesso!')
    }
  })

  // 3. Salva as credenciais (Crucial para manter a sessão ativa)
  socket.ev.on('creds.update', saveCreds)

  // Exemplo: Ouvindo mensagens recebidas
  socket.ev.on('messages.upsert', async m => {
    if (m.type === 'notify') {
      for (const msg of m.messages) {
        if (!msg.key.fromMe) {
          console.log(`Mensagem de ${msg.pushName}: ${msg.message?.conversation || 'Mídia/Outro'}`)
          if (msg.pushName == '<nome do contato de teste>') {
            let message = ''
            switch (msg.message?.conversation) {
              case '/ping':
                message = 'pong!'
                break;
              case '/remedio':
                message = 'Você precisa tomar um kalabokitos daqui 15 minutos'
                break;
              case '/agendamentos':
                message = 'Sua consulta está marcada para o dia 31 de fevereiro'
                break;
              default:
                message = 'Olá, use um dos *comandos* abaixo: \n * /ping \n * /remedio \n * /agendamentos '
                break;
            }
            console.log(message)
            socket.sendMessage('55<telefone>@s.whatsapp.net', { text: message })
          }
        }
      }
    }
  })
}

// Inicia o processo
connectToWhatsApp().catch(err => console.error("Erro crítico na inicialização:", err))

// Rotas Express
app.get('/', (req, res) => {
  res.status(200).json({ status: 'ok', message: 'Servidor do Zap rodando' })
})

app.listen(PORT, () => {
  console.log(`🚀 Servidor HTTP online na porta ${PORT}`)
})