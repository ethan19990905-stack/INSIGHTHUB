const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { getBundledExecutable, createBundledPathEnv } = require('../shared/app-paths');
const { SenseVoiceService } = require('../video/sensevoice-service');
const { WhisperMlxService } = require('../video/whisper-mlx-service');
const MEDIA_EXTENSIONS = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg', 'opus', 'aiff'];
class LocalMediaController {
  constructor(sendUpdate) {
    this.sendUpdate = sendUpdate;
    this.state = { status: 'idle', message: '拖入视频或音频文件，或点击选择文件。' };
  }
  emit(patch) {
    this.state = { ...this.state, ...patch };
    this.sendUpdate(this.state);
  }
  async select(filePath) {
    if (this.abortController) throw new Error('请先取消当前任务。');
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error('文件路径无效。');
    if (!MEDIA_EXTENSIONS.includes(path.extname(filePath).slice(1).toLowerCase())) throw new Error('请选择支持的视频或音频文件。');
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || !stat.size) throw new Error('文件为空或不可读取。');
    this.filePath = filePath;
    this.state = { status: 'ready', name: path.basename(filePath), size: stat.size, message: '文件已就绪，点击开始转写。', text: '', segments: [] };
    this.emit({});
    return this.state;
  }
  cancel() { this.abortController?.abort(); }
  async start(settings) {
    if (this.abortController) throw new Error('已有转写任务正在运行。');
    if (!this.filePath) throw new Error('请先选择文件。');
    const controller = new AbortController();
    this.abortController = controller;
    let tempDir;
    try {
      this.emit({ status: 'preparing', message: '正在提取并准备音频……', text: '', segments: [], progress: null });
      tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'insighthub-local-media-'));
      const audioPath = path.join(tempDir, 'audio.wav');
      await prepareAudio(this.filePath, audioPath, controller.signal);
      if (controller.signal.aborted) throw new Error('已取消');
      const whisper = settings.videoTranscriptionEngine === 'whisper';
      this.emit({ status: 'transcribing', message: `正在使用 ${whisper ? 'Whisper MLX' : 'SenseVoice'} 识别文字……` });
      const service = whisper ? new WhisperMlxService(settings) : new SenseVoiceService(settings);
      const result = await service.transcribe({ localPath: audioPath }, controller.signal, (progress) => {
        this.emit({ progress: progress.total > 0 ? Math.min(1, Math.max(0, progress.current / progress.total)) : null });
      });
      if (controller.signal.aborted) throw new Error('已取消');
      this.emit({ status: 'completed', message: result.text ? '转写完成。' : '识别完成，未检测到可转写的语音。', text: result.text, segments: result.segments, progress: 1 });
    } catch (error) {
      this.emit({ status: controller.signal.aborted ? 'cancelled' : 'failed', message: controller.signal.aborted ? '任务已取消，可以重新开始。' : error.message, progress: null });
    } finally {
      if (tempDir) await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      this.abortController = null;
      this.emit({});
    }
  }
}
function prepareAudio(input, output, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error('已取消'));
    const executable = getBundledExecutable('vendor', 'bin', 'ffmpeg') || 'ffmpeg';
    const child = spawn(executable, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', output], { env: { ...process.env, PATH: createBundledPathEnv(['/opt/homebrew/bin', '/usr/local/bin']) } });
    let stderr = '';
    const abort = () => child.kill('SIGKILL');
    signal.addEventListener('abort', abort, { once: true });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-3000); });
    child.on('error', error => { signal.removeEventListener('abort', abort); reject(new Error(`无法启动音频处理程序：${error.message}`)); });
    child.on('close', code => {
      signal.removeEventListener('abort', abort);
      if (signal.aborted) reject(new Error('已取消'));
      else if (code === 0) resolve();
      else reject(new Error(`音频提取失败，请检查文件是否损坏或没有音轨。${stderr.trim()}`));
    });
  });
}
module.exports = { LocalMediaController, MEDIA_EXTENSIONS, prepareAudio };
