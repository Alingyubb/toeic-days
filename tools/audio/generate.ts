/**
 * 產生教材音檔到 public/audio：
 *   cd tools/audio && npm install && npm run generate
 * 只產生缺少的檔案，並刪除教材已經不用的檔案。中斷後重新執行會接著做。
 * 第一次執行會從 Hugging Face 下載語音模型，存在 models/（不會上傳到 GitHub）。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AutoTokenizer, StyleTextToSpeech2Model, env } from '@huggingface/transformers'
import { KokoroTTS } from 'kokoro-js'
import { courseTracks } from '../../scripts/media.ts'
import { pronunciation, type Speaker } from '../../src/lib/tracks.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const PUBLIC = join(ROOT, 'public')
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
/** 美式與英式口音各一男一女 */
const VOICES: Record<Speaker, string> = { W1: 'af_heart', M1: 'am_michael', W2: 'bf_emma', M2: 'bm_george' }
const SAMPLE_RATE = 24_000
const limit = Number(process.argv[2] ?? Infinity)

// ───────────── 需要哪些音檔 ─────────────
const tracks = courseTracks()

// ───────────── 清掉不再使用的檔案 ─────────────
const audioDir = join(PUBLIC, 'audio')
const existing = existsSync(audioDir)
  ? readdirSync(audioDir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(mp3|part)$/.test(f)).map((f) => `audio/${f.replaceAll('\\', '/')}`)
  : []
const stale = existing.filter((path) => /^audio\/[a-z0-9]{2}\/[a-z0-9]{11}\.mp3(?:\.part)?$/.test(path) && !tracks.has(path))
for (const path of stale) rmSync(join(PUBLIC, path))
const todo = [...tracks].filter(([path]) => !existsSync(join(PUBLIC, path))).sort((a, b) => Number(!!pronunciation(b[1])) - Number(!!pronunciation(a[1])))
console.log(`需要 ${tracks.size} 個音檔，已有 ${tracks.size - todo.length} 個，刪除 ${stale.length} 個舊檔`)

// ───────────── 產生 ─────────────
if (todo.length > 0) {
  env.cacheDir = join(ROOT, 'models')
  // 限制 CPU 執行緒，避免背景產生音檔時佔滿電腦。
  const model = await StyleTextToSpeech2Model.from_pretrained(MODEL, {
    dtype: 'fp32', device: 'cpu',
    session_options: { intraOpNumThreads: 4, interOpNumThreads: 1, extra: { session: { 'intra_op.allow_spinning': '0' } } },
  })
  const tts = new KokoroTTS(model, await AutoTokenizer.from_pretrained(MODEL))
  const silence = (seconds: number) => new Float32Array(Math.round(seconds * SAMPLE_RATE))

  const encode = (chunks: Float32Array[], output: string) =>
    new Promise<void>((resolve, reject) => {
      const ffmpeg = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(SAMPLE_RATE), '-ac', '1', '-i', '-',
        '-af', 'loudnorm=I=-18:TP=-2', '-ar', String(SAMPLE_RATE), '-c:a', 'libmp3lame', '-b:a', '48k', '-f', 'mp3', output], { stdio: ['pipe', 'inherit', 'inherit'] })
      ffmpeg.on('error', reject)
      ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg 結束代碼 ${code}`))))
      for (const chunk of chunks) ffmpeg.stdin.write(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength))
      ffmpeg.stdin.end()
    })

  const startedAt = Date.now()
  let done = 0
  const letters = new Map<string, Float32Array>()
  for (const [path, lines] of todo.slice(0, limit)) {
    const chunks: Float32Array[] = [silence(0.15)]
    for (const [i, line] of lines.entries()) {
      // 選項代號後停頓短，換人說話時停頓長
      if (i > 0) chunks.push(silence(/^[A-D]\.$/.test(lines[i - 1]!.text) ? 0.15 : /^[A-D]\.$/.test(line.text) ? 0.8 : 0.4))
      const letter = /^[A-D]\.$/.test(line.text) ? line.speaker + line.text : null
      const cached = letter && letters.get(letter)
      if (cached) {
        chunks.push(cached)
        continue
      }
      const options = { voice: VOICES[line.speaker] as 'af_heart', speed: lines.length === 1 ? 0.9 : 0.95 }
      const phones = pronunciation(lines)
      const audio = phones
        ? await tts.generate_from_ids(tts.tokenizer(phones).input_ids, options)
        : await tts.generate(line.text, options)
      if (letter) letters.set(letter, audio.audio)
      chunks.push(audio.audio)
    }
    chunks.push(silence(0.25))
    const output = join(PUBLIC, path)
    mkdirSync(dirname(output), { recursive: true })
    // 先寫到暫存檔，中斷時才不會留下不完整的音檔
    await encode(chunks, `${output}.part`)
    renameSync(`${output}.part`, output)
    done++
    if (done % 50 === 0 || done === todo.length) {
      const rate = (Date.now() - startedAt) / done / 1000
      console.log(`${done}／${todo.length}，每個約 ${rate.toFixed(1)} 秒，剩約 ${Math.round(((todo.length - done) * rate) / 60)} 分鐘`)
    }
  }
}
const size = [...tracks.keys()].filter((p) => existsSync(join(PUBLIC, p))).reduce((sum, p) => sum + statSync(join(PUBLIC, p)).size, 0)
console.log(`完成，音檔共 ${(size / 1024 / 1024).toFixed(1)} MB`)
