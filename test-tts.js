// Simple test script to understand TTS behavior
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

async function testTTS() {
  console.log('Testing TTS behavior with different inputs...');
  
  const testInputs = [
    "안녕하세요", // Simple greeting
    "안녕하세요. 만나서 반갑습니다.", // With period
    "오늘 날씨가 좋네요!", // With exclamation
    "이것은 테스트 문장입니다.", // Longer sentence
    "하", // Single character
    "Hello world", // English
    "Test. Test. Test.", // Multiple sentences
    "한국어 문장이야기", // Korean sentence
  ];

  const tts = new MsEdgeTTS();
  await tts.setMetadata(
    "ko-KR-SunHiNeural",
    OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
  );

  for (const input of testInputs) {
    console.log(`\nTesting: "${input}"`);
    try {
      const streamResult = tts.toStream(input, {
        pitch: "0%",
        rate: "0%",
      });
      const audioStream = streamResult.audioStream;
      
      const chunks = [];
      let chunkCount = 0;
      
      audioStream.on("data", (chunk) => {
        chunks.push(chunk);
        chunkCount++;
        console.log(`  Chunk ${chunkCount}: ${chunk.length} bytes`);
      });
      
      audioStream.on("end", () => {
        const totalBytes = chunks.reduce((acc, chunk) => acc + chunk.length, 0);
        console.log(`  Total: ${chunkCount} chunks, ${totalBytes} bytes`);
        
        // Save to file to listen to it
        const fs = require('fs');
        const buffer = Buffer.concat(chunks);
        fs.writeFileSync(`test_${input.replace(/[^a-zA-Z0-9가-힣]/g, '_')}.mp3`, buffer);
        console.log(`  Saved as test_${input.replace(/[^a-zA-Z0-9가-힣]/g, '_')}.mp3`);
      });
      
      audioStream.on("error", (err) => {
        console.error(`  Error:`, err);
      });
      
    } catch (error) {
      console.error(`Failed to process "${input}":`, error);
    }
  }
}

testTTS().catch(console.error);