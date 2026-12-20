import { ResumeEngine } from './src/index.js';

const engine = ResumeEngine.create({ apiKey: process.env.GEMINI_API_KEY, dataDir: '.resume-engine' });
console.log(engine.estimate());                       // free-tier capacity left today
const result = await engine.enhance({
  pdf: process.argv[2],                               // node example.js old.pdf
  context: process.argv[3],                           // optional: "notes.txt" or inline text
  outDir: 'output',
});
console.log(result.report.ats.score, result.files);
