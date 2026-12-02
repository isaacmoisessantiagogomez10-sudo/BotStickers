import { makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion, DisconnectReason, downloadContentFromMessage } from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import ffmpeg from 'fluent-ffmpeg';
import fs from 'fs';
import path from 'path';
import { sendSoundSticker } from 'wa-sound-sticker';

const TEMP_DIR = path.resolve('./temp');
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });

const ultimoArchivoPorChat = new Map();

const MENU_TEXTO = [
    '╭━━━━━━━━━━━━━━━━━━━━╮',
    '       ⚡ STICKER AI',
    '╰━━━━━━━━━━━━━━━━━━━━╯',
    '',
    '🔥 *GENERADOR DE STICKERS*',
    '',
    '🎬 s+a',
    'Sticker animado con sonido integrado.',
    'Hasta 40 segundos (según límites de tamaño).',
    '',
    '🎞️ s',
    'Sticker animado sin sonido.',
    '',
    '🖼️ sticker',
    'Convierte una imagen en sticker.',
    '',
    '🔊 *HERRAMIENTAS DE AUDIO*',
    '',
    '🎵 audio',
    'Extraer audio de un vídeo.',
    '',
    '🎧 mp3',
    'Convertir vídeo a MP3.',
    '',
    '⚙️ *SISTEMA DEL BOT*',
    '',
    '📋 /menu',
    'Mostrar todos los comandos.',
    '',
    '🏓 /ping',
    'Comprobar funcionamiento.',
    '',
    '🤖 /info',
    'Información del bot.',
    '',
    '🟢 /estado',
    'Estado de conexión.',
    '',
    '❓ /ayuda',
    'Ayuda de uso.',
    '',
    '👑 /creador',
    'Información del creador.',
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '       🔥 STICKER AI',
    '       👑 CREADOR: ISXXC',
    '━━━━━━━━━━━━━━━━━━━━'
].join('\n');

const AYUDA_TEXTO = [
    '❓ *AYUDA DE USO - STICKER AI*',
    '',
    '1. Envía una *imagen* o *vídeo* al chat.',
    '2. El bot te avisará cuando reciba el archivo.',
    '3. Escribe el comando que quieras (*s+a*, *s*, *sticker*, *audio*, *mp3*).',
    '',
    'También puedes escribir el comando en el *pie de foto/vídeo* al enviarlo.'
].join('\n');

const INFO_TEXTO = [
    '🤖 *STICKER AI*',
    'Bot de creación de stickers, sonido y conversión multimedia en WhatsApp.',
    '👑 *Creador:* ISXXC'
].join('\n');

const CREADOR_TEXTO = [
    '👑 *CREADOR: ISXXC*',
    '⚡ Proyecto: *STICKER AI*'
].join('\n');

function extraerMedia(msg) {
    const m = msg.message;
    if (!m) return null;

    const quoted = m.extendedTextMessage?.contextInfo?.quotedMessage;

    if (m.imageMessage) return { tipo: 'image', data: m.imageMessage };
    if (m.videoMessage) return { tipo: 'video', data: m.videoMessage };

    if (quoted?.imageMessage) return { tipo: 'image', data: quoted.imageMessage };
    if (quoted?.videoMessage) return { tipo: 'video', data: quoted.videoMessage };

    return null;
}

async function descargarBuffer(mediaObj) {
    const streamType = mediaObj.tipo === 'image' ? 'image' : 'video';
    const stream = await downloadContentFromMessage(mediaObj.data, streamType);
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

function limpiarArchivos(archivos) {
    for (const file of archivos) {
        if (file && fs.existsSync(file)) {
            try { fs.unlinkSync(file); } catch {}
        }
    }
}

function convertirImagenASticker(inputPath, outputPath) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .outputOptions([
                '-vcodec', 'libwebp',
                '-f', 'webp',
                '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1',
                '-q:v', '80',
                '-compression_level', '4',
                '-loop', '0',
                '-preset', 'picture',
                '-an'
            ])
            .save(outputPath)
            .on('end', resolve)
            .on('error', reject);
    });
}

function convertirVideoAStickerAnimado(inputPath, outputPath, maxSegundos = 40) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .setDuration(maxSegundos)
            .outputOptions([
                '-vcodec', 'libwebp',
                '-f', 'webp',
                '-vf', 'fps=12,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000,setsar=1',
                '-q:v', '45',
                '-compression_level', '6',
                '-loop', '0',
                '-preset', 'default',
                '-an'
            ])
            .save(outputPath)
            .on('end', resolve)
            .on('error', reject);
    });
}

function extraerAudioMp3(inputPath, outputPath, maxSegundos = 40) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .setDuration(maxSegundos)
            .noVideo()
            .audioCodec('libmp3lame')
            .audioBitrate('128k')
            .save(outputPath)
            .on('end', resolve)
            .on('error', reject);
    });
}

let reconectando = false;
const tiempoInicio = Date.now();

async function iniciarBot() {
    if (reconectando) return;
    reconectando = true;

    try {
        const { state, saveCreds } = await useMultiFileAuthState('auth_qr');
        const { version } = await fetchLatestBaileysVersion();

        const sock = makeWASocket({
            version,
            auth: state,
            browser: ['Google Chrome', 'Chrome', '120.0.0'],
            logger: pino({ level: 'silent' }),
            printQRInTerminal: false,
            syncFullHistory: false,
            markOnlineOnConnect: true
        });

        reconectando = false;

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
            if (qr) {
                console.clear();
                console.log('Escanea el QR con WhatsApp > Dispositivos vinculados:\n');
                qrcode.generate(qr, { small: true });
            }

            if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const deberiaReconectar = statusCode !== DisconnectReason.loggedOut;
                if (deberiaReconectar && !reconectando) {
                    setTimeout(iniciarBot, 1500);
                }
            } else if (connection === 'open') {
                console.clear();
                console.log('⚡ STICKER AI CONECTADO Y LISTO ⚡');
            }
        });

        sock.ev.on('messages.upsert', async ({ messages }) => {
            const msg = messages[0];
            if (!msg?.message) return;

            const jid = msg.key.remoteJid;
            const textoRaw = (
                msg.message.conversation ||
                msg.message.extendedTextMessage?.text ||
                msg.message.imageMessage?.caption ||
                msg.message.videoMessage?.caption ||
                ''
            ).trim();

            const texto = textoRaw.toLowerCase();
            const comandosMedia = ['s+a', 'ss', 's', 'sticker', 'audio', 'mp3'];
            const comandosSistema = ['/menu', '/ping', '/info', '/estado', '/ayuda', '/creador'];

            if (msg.key.fromMe && !comandosMedia.includes(texto) && !comandosSistema.includes(texto)) {
                return;
            }

            const mediaActual = extraerMedia(msg);

            if (mediaActual) {
                ultimoArchivoPorChat.set(jid, mediaActual);
                if (mediaActual.tipo === 'video' && !comandosMedia.includes(texto)) {
                    await sock.sendMessage(
                        jid,
                        { text: '📥 Archivo recibido. Escribe s+a, s o sticker.' },
                        { quoted: msg }
                    );
                }
            }

            if (texto === '/menu') {
                await sock.sendMessage(jid, { text: MENU_TEXTO }, { quoted: msg });
                return;
            }

            if (texto === '/ping') {
                await sock.sendMessage(jid, { text: '🏓 ¡Pong! STICKER AI funcionando al 100%.' }, { quoted: msg });
                return;
            }

            if (texto === '/info') {
                await sock.sendMessage(jid, { text: INFO_TEXTO }, { quoted: msg });
                return;
            }

            if (texto === '/estado') {
                const segs = Math.floor((Date.now() - tiempoInicio) / 1000);
                await sock.sendMessage(
                    jid,
                    { text: `🟢 *Estado:* Conectado y activo\n⏱️ *Tiempo activo:* ${segs}s` },
                    { quoted: msg }
                );
                return;
            }

            if (texto === '/ayuda') {
                await sock.sendMessage(jid, { text: AYUDA_TEXTO }, { quoted: msg });
                return;
            }

            if (texto === '/creador') {
                await sock.sendMessage(jid, { text: CREADOR_TEXTO }, { quoted: msg });
                return;
            }

            if (comandosMedia.includes(texto)) {
                const objetivo = mediaActual || ultimoArchivoPorChat.get(jid);

                if (!objetivo) {
                    await sock.sendMessage(
                        jid,
                        { text: '⚠️ Envía primero una *imagen* o *vídeo* y luego escribe el comando.' },
                        { quoted: msg }
                    );
                    return;
                }

                await sock.sendMessage(
                    jid,
                    { text: '⏳ STICKER AI está procesando tu archivo...' },
                    { quoted: msg }
                );

                const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                const extEntrada = objetivo.tipo === 'image' ? 'jpg' : 'mp4';
                const entradaPath = path.join(TEMP_DIR, `${id}_in.${extEntrada}`);
                const stickerPath = path.join(TEMP_DIR, `${id}_sticker.webp`);
                const audioPath = path.join(TEMP_DIR, `${id}_audio.mp3`);

                try {
                    const buffer = await descargarBuffer(objetivo);
                    fs.writeFileSync(entradaPath, buffer);

                    if (texto === 'sticker') {
                        if (objetivo.tipo === 'image') {
                            await convertirImagenASticker(entradaPath, stickerPath);
                        } else {
                            await convertirVideoAStickerAnimado(entradaPath, stickerPath, 5);
                        }
                        await sock.sendMessage(
                            jid,
                            { sticker: fs.readFileSync(stickerPath) },
                            { quoted: msg }
                        );
                    } else if (texto === 's') {
                        if (objetivo.tipo === 'image') {
                            await convertirImagenASticker(entradaPath, stickerPath);
                        } else {
                            await convertirVideoAStickerAnimado(entradaPath, stickerPath, 40);
                        }
                        await sock.sendMessage(
                            jid,
                            { sticker: fs.readFileSync(stickerPath) },
                            { quoted: msg }
                        );
                    } else if (texto === 's+a' || texto === 'ss') {
                        if (objetivo.tipo === 'image') {
                            await convertirImagenASticker(entradaPath, stickerPath);
                            await sock.sendMessage(jid, {
                                sticker: fs.readFileSync(stickerPath)
                            }, { quoted: msg });
                        } else {
                            await sendSoundSticker(sock, jid, {
                                filePath: entradaPath,
                                useVideoAudio: true,
                                maxDurationSec: 40,
                                durationSec: 40,
                                packName: 'STICKER AI',
                                publisher: 'ISXXC',
                                emojis: ['🔊'],
                                fit: 'contain',
                                quoted: msg
                            });
                        }
                    } else if (texto === 'audio' || texto === 'mp3') {
                        if (objetivo.tipo !== 'video') {
                            await sock.sendMessage(
                                jid,
                                { text: '⚠️ Envía un *vídeo* para extraer o convertir a MP3.' },
                                { quoted: msg }
                            );
                            limpiarArchivos([entradaPath, stickerPath, audioPath]);
                            return;
                        }
                        await extraerAudioMp3(entradaPath, audioPath, 60);
                        await sock.sendMessage(
                            jid,
                            {
                                audio: fs.readFileSync(audioPath),
                                mimetype: 'audio/mpeg',
                                ptt: false
                            },
                            { quoted: msg }
                        );
                    }

                    await sock.sendMessage(
                        jid,
                        { text: '✅ ¡Listo! Gracias por usar STICKER AI ⚡' }
                    );
                } catch (err) {
                    console.error('Error procesando media:', err?.message || err);
                    await sock.sendMessage(
                        jid,
                        { text: '❌ Hubo un error procesando el archivo. Intenta con un vídeo o imagen más corta.' },
                        { quoted: msg }
                    );
                } finally {
                    limpiarArchivos([entradaPath, stickerPath, audioPath]);
                }
            }
        });
    } catch (err) {
        reconectando = false;
        setTimeout(iniciarBot, 2000);
    }
}

iniciarBot();
