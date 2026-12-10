import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { writeFileRetry } from '../lib/write-file.mjs';

export const TTS_SCRIPT = `param([string]$TextFile, [string]$OutFile, [string]$Voice)
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$names = @($s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name })
if ($names.Count -eq 0) { [Console]::Error.WriteLine('no installed SAPI voices'); exit 3 }
if ($Voice -and $Voice -ne 'auto') {
  $pick = $names | Where-Object { $_ -like "*$Voice*" } | Select-Object -First 1
  if (-not $pick) { [Console]::Error.WriteLine("no voice matching '" + $Voice + "'. Installed: " + ($names -join ', ')); exit 2 }
  $s.SelectVoice($pick)
} else {
  $pick = $names | Where-Object { $_ -like '*Zira*' } | Select-Object -First 1
  if (-not $pick) { $pick = $names | Select-Object -First 1 }
  $s.SelectVoice($pick)
}
$s.Rate = 1
$s.SetOutputToWaveFile($OutFile)
$s.Speak([IO.File]::ReadAllText($TextFile, [Text.Encoding]::UTF8))
$s.Dispose()
`;

export function writeTtsScript(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, 'tts.ps1');
  writeFileRetry(p, TTS_SCRIPT, 'utf8');
  return p;
}

export function readWavDurationMs(file) {
  const b = fs.readFileSync(file);
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`${path.basename(file)} is not a WAV file`);
  }
  let byteRate = 0;
  for (let i = 12; i + 8 <= b.length;) {
    const id = b.toString('ascii', i, i + 4);
    const size = b.readUInt32LE(i + 4);
    if (id === 'fmt ') byteRate = b.readUInt32LE(i + 16);
    if (id === 'data' && byteRate > 0) return Math.round((size / byteRate) * 1000);
    i += 8 + size + (size % 2);
  }
  throw new Error(`no audio data in ${path.basename(file)}`);
}

export function speak({ text, outFile, voice = 'auto', script, cwd }) {
  if (process.platform !== 'win32') {
    throw new Error('the local voice is Windows SAPI. Use --silent on this machine.');
  }
  const textFile = outFile.replace(/\.wav$/i, '.txt');
  writeFileRetry(textFile, text, 'utf8');
  const r = spawnSync('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-TextFile', textFile, '-OutFile', outFile, '-Voice', voice,
  ], { cwd, encoding: 'utf8' });
  if (r.error) throw new Error(`could not start the local voice: ${r.error.message}`);
  if (r.status !== 0) {
    throw new Error(`the local voice failed: ${(r.stderr || r.stdout || '').trim() || `exit ${r.status}`}`);
  }
  return readWavDurationMs(outFile);
}
