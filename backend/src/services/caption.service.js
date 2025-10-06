import axios from 'axios';
import ffmpeg from 'fluent-ffmpeg';
import ffmpeg_static from 'ffmpeg-static';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { CohereClient } from 'cohere-ai';
import { fileURLToPath } from 'url';

// Fix for __dirname in ES module context:
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function extractAudio(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg.setFfmpegPath(ffmpeg_static);
    ffmpeg(inputPath)
      .output(outputPath)
      .noVideo()
      .on('end', () => resolve(outputPath))
      .on('error', reject)
      .run();
  });
}

async function downloadVideo(videoUrl, downloadPath) {
  const response = await axios.get(videoUrl, { responseType: 'stream' });
  return new Promise((resolve, reject) => {
    const writer = fs.createWriteStream(downloadPath);
    response.data.pipe(writer);
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

async function generateCaptionFromCloudinaryVideo(videoUrl) {
  const tempVideoPath = path.join(__dirname, `${uuidv4()}.mp4`);
  const tempAudioPath = path.join(__dirname, `${uuidv4()}.mp3`);
  try {
    await downloadVideo(videoUrl, tempVideoPath);
    await extractAudio(tempVideoPath, tempAudioPath);

    const audioData = fs.readFileSync(tempAudioPath);
    const uploadRes = await axios.post(
      'https://api.assemblyai.com/v2/upload',
      audioData,
      {
        headers: {
          authorization: process.env.ASSEMBLYAI_API_KEY,
          'content-type': 'application/octet-stream'
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity
      });
    const audioUrl = uploadRes.data.upload_url;

    const transcriptRes = await axios.post(
      'https://api.assemblyai.com/v2/transcript',
      { audio_url: audioUrl },
      { headers: { authorization: process.env.ASSEMBLYAI_API_KEY } }
    );
    const transcriptId = transcriptRes.data.id;

    let transcript;
    while (true) {
      const pollingRes = await axios.get(
        `https://api.assemblyai.com/v2/transcript/${transcriptId}`,
        { headers: { authorization: process.env.ASSEMBLYAI_API_KEY } }
      );
      transcript = pollingRes.data;
      if (transcript.status === 'completed') break;
      if (transcript.status === 'failed') throw new Error('Transcription failed');
      await new Promise(r => setTimeout(r, 3000));
    }

    const cohere = new CohereClient({ token: process.env.COHERE_API_KEY });
    const summaryResponse = await cohere.chat({
      model: 'command-a-03-2025',
      message: `Summarize the following transcript in a short paragraph:\n\n${transcript.text}`
    });

    return summaryResponse.text;
  } finally {
    [tempVideoPath, tempAudioPath].forEach(file => {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    });
  }
}

export { generateCaptionFromCloudinaryVideo };
