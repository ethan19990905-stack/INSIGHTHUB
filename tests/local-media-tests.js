const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { LocalMediaController, prepareAudio } = require('../src/main/local-media-controller');
const { SenseVoiceService } = require('../src/video/sensevoice-service');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'insighthub-local-test-'));
  const ffmpeg = process.env.INSIGHTHUB_TEST_FFMPEG || '/opt/homebrew/bin/ffmpeg';
  const original = SenseVoiceService.prototype.transcribe;
  try {
    const input = path.join(dir, '测试 视频.mp4');
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=32x32:d=1', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-shortest', '-c:v', 'mpeg4', '-c:a', 'aac', input]);
    const originalBytes = fs.readFileSync(input);
    const updates = [];
    const controller = new LocalMediaController(state => updates.push({ ...state }));
    await assert.rejects(controller.select(path.join(dir, 'bad.txt')), /支持/);
    await assert.rejects(controller.select('relative.mp4'), /路径/);
    await controller.select(input);
    let preparedPath;
    SenseVoiceService.prototype.transcribe = async ({ localPath }, signal, progress) => {
      preparedPath = localPath;
      const wav = fs.readFileSync(localPath);
      assert.strictEqual(wav.toString('ascii', 0, 4), 'RIFF');
      assert.strictEqual(wav.readUInt32LE(24), 16000);
      assert.strictEqual(wav.readUInt16LE(22), 1);
      assert.strictEqual(signal.aborted, false);
      progress({ current: 1, total: 2 });
      return { text: '测试转写', segments: [{ start: 0, end: 1, text: '测试转写' }] };
    };
    await controller.start({ videoTranscriptionEngine: 'sensevoice' });
    assert.strictEqual(controller.state.text, '测试转写');
    assert.deepStrictEqual(updates.filter(s => ['preparing', 'transcribing', 'completed'].includes(s.status)).map(s => s.status).filter((s, i, a) => !i || s !== a[i - 1]), ['preparing', 'transcribing', 'completed']);
    assert(!fs.existsSync(path.dirname(preparedPath)), 'temporary audio cleaned');
    assert.deepStrictEqual(fs.readFileSync(input), originalBytes, 'original unchanged');
    const audio = path.join(dir, 'audio.wav');
    await prepareAudio(input, audio, new AbortController().signal);
    await controller.select(audio);
    await controller.start({});
    assert.strictEqual(controller.state.status, 'completed');
    // Cancellation during model execution must preserve neither partial text nor temp files.
    SenseVoiceService.prototype.transcribe = ({ localPath }, signal) => {
      preparedPath = localPath;
      return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }));
    };
    const cancelling = new LocalMediaController(state => {
      if (state.status === 'transcribing') setImmediate(() => cancelling.cancel());
    });
    await cancelling.select(input);
    await cancelling.start({});
    assert.strictEqual(cancelling.state.status, 'cancelled');
    assert.strictEqual(cancelling.abortController, null);
    assert(!fs.existsSync(path.dirname(preparedPath)));
    const silent = path.join(dir, 'silent.mp4');
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=32x32:d=1', '-c:v', 'mpeg4', silent]);
    await controller.select(silent);
    await controller.start({});
    assert.strictEqual(controller.state.status, 'failed');
    assert.match(controller.state.message, /音轨/);
    const aborted = new AbortController();
    aborted.abort();
    await assert.rejects(prepareAudio(input, audio, aborted.signal), /取消/);
    console.log('Local media tests passed (real FFmpeg extraction; model response stubbed).');
  } finally {
    SenseVoiceService.prototype.transcribe = original;
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
