const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const express = require('express');
const { exec } = require('child_process');
const fs = require('fs');
const pino = require('pino');
const app = express();
app.get('/', (req, res) => res.send('Bot alive'));
app.listen(process.env.PORT || 3000);
async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    const sock = makeWASocket({ auth: state, browser: ['Ubuntu', 'Chrome', '20.0.04'], logger: pino({ level: 'silent' }) });
    sock.ev.on('creds.update', saveCreds);
    if (!state.creds.registered) { setTimeout(async () => { try { const code = await sock.requestPairingCode(process.env.PHONE); console.log('PAIRING CODE:', code); } catch (e) { console.log('PAIR ERROR', e); } }, 3000); }
    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) { console.log('SCAN QR:'); qrcode.generate(qr, { small: true }); }
        if (connection === 'close') {
            if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) startBot();
        } else if (connection === 'open') console.log('Bot ready!');
    });
    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;
        const jid = msg.key.remoteJid;
        if (jid.endsWith('@g.us')) return;
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
        if (!text.trim()) return;
        await sock.sendMessage(jid, { text: `🔍 Ищу: ${text}...` });
        const fileName = `song_${Date.now()}.mp3`;
        const safeText = text.replace(/"/g, '');
        exec(`yt-dlp "ytsearch1:${safeText}" -x --audio-format mp3 --audio-quality 128K -o "${fileName}" --max-filesize 15M --no-playlist`, { timeout: 120000 }, async (error) => {
            if (error || !fs.existsSync(fileName)) {
                await sock.sendMessage(jid, { text: '❌ Не нашёл. Напиши точнее.' });
                return;
            }
            await sock.sendMessage(jid, { audio: fs.readFileSync(fileName), mimetype: 'audio/mpeg', fileName: `${safeText}.mp3` });
            fs.unlinkSync(fileName);
        });
    });
}
startBot();
