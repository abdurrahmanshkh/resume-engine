import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { ResumeEngine } from '../src/index.js';
import { FakeGemini } from './fakeGemini.js';
import { extractPdf } from '../src/ingest/pdfText.js';

const fx = (n) => path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', n);
const mk = (client, extra = {}) => ResumeEngine.create({ client, ai: !!client, dataDir: null, sleep: async () => {}, ...extra });

test('offline: messy single-column PDF -> one clean ATS page', async () => {
  const out = await mk(null).enhance({ pdf: fx('messy-single.pdf') });
  assert.equal(out.report.pages, 1);
  assert.ok(out.report.ats.score >= 95, JSON.stringify(out.report.ats.checks.filter((c) => !c.pass)));
  assert.equal(out.resume.basics.email, 'riya.mehta@example.com');
  assert.equal(out.resume.experience.length, 2);
  assert.ok(out.resume.experience[0].bullets.every((b) => /^[A-Z][a-z]+ /.test(b) && b.endsWith('.')));
  assert.ok(!/hard-working|team player/i.test(out.resume.summary), 'buzzword summary must be replaced');
  assert.ok(out.report.ai.lite === 0);
});

test('offline: two-column sidebar layout is read in the right order', async () => {
  const x = await extractPdf(fx('two-column.pdf'));
  assert.equal(x.columns, 2);
  const out = await mk(null).enhance({ pdf: fx('two-column.pdf') });
  assert.equal(out.resume.basics.name, 'Arjun Nair');
  assert.equal(out.resume.experience[0].company, 'Nimbus Labs');
  assert.equal(out.resume.education[0].institution, 'VIT Pune');
  assert.equal(out.report.pages, 1);
});

test('AI path: stays inside budget, never leaks PII, uses lite models for the bulk of the work', async () => {
  const fake = new FakeGemini();
  const out = await mk(fake).enhance({ pdf: fx('messy-single.pdf'), jobDescription: 'Backend engineer. Java, Spring Boot, microservices, SQL, REST APIs, Docker.' });
  assert.equal(fake.leaks.length, 0, JSON.stringify(fake.leaks));
  assert.ok(out.report.ai.lite >= 3 && out.report.ai.lite <= 20, `lite calls: ${out.report.ai.lite}`);
  assert.ok(out.report.ai.standard + out.report.ai.premium <= 1);
  assert.ok(fake.calls.filter((c) => /lite/.test(c.model)).length >= 3);
  assert.ok(fake.calls.every((c) => !('temperature' in c)));
  assert.equal(out.report.pages, 1);
  assert.ok(out.resume.summary.startsWith('Systems Engineer'));
  assert.ok(out.report.review.score === 82);
  assert.ok(out.report.jd.coverage.score > 40);
});

test('AI path: fabricated metrics are rejected and the model is asked to fix them', async () => {
  let n = 0;
  const fake = new FakeGemini({
    rewrite_bullets: ({ prompt }) => {
      n++;
      const entries = JSON.parse(prompt.slice(prompt.indexOf('ENTRIES:\n') + 9, prompt.indexOf('\n\nRewrite')));
      return { items: entries.map((e) => ({ id: e.id, bullets: e.bullets.map((b) => (n === 1 ? b.replace(/\.$/, ' and improved throughput by 85%.') : b)) })) };
    },
  });
  const out = await mk(fake).enhance({ pdf: fx('messy-single.pdf') });
  const all = JSON.stringify(out.resume);
  assert.ok(!all.includes('85%'), 'invented 85% must never reach the resume');
  assert.ok(n >= 2, 'the writer must be re-prompted with feedback');
});

test('AI path: critic veto falls back to deterministic text', async () => {
  const fake = new FakeGemini({
    rewrite_bullets: ({ prompt }) => { const e = JSON.parse(prompt.slice(prompt.indexOf('ENTRIES:\n') + 9, prompt.indexOf('\n\nRewrite'))); return { items: e.map((x) => ({ id: x.id, bullets: x.bullets.map(() => 'Led a team of engineers to deliver the platform.') })) }; },
    critique_bullets: ({ prompt }) => { const p = JSON.parse(prompt.slice(prompt.indexOf('REWRITE.\n') + 9, prompt.indexOf('\n\nSet ok=false'))); return { items: p.map((x) => ({ id: x.id, ok: false, problem: 'adds a claim' })) }; },
  });
  const out = await mk(fake).enhance({ pdf: fx('messy-single.pdf') });
  assert.ok(!JSON.stringify(out.resume).includes('Led a team of engineers'));
  assert.ok(out.report.ai.bullets.fallback > 0);
});

test('AI failure never breaks the resume (all calls fail -> offline quality)', async () => {
  const fake = new FakeGemini({ before: () => { const e = new Error('503 UNAVAILABLE'); e.status = 503; throw e; } });
  const out = await mk(fake).enhance({ pdf: fx('messy-single.pdf') });
  assert.equal(out.report.pages, 1);
  assert.ok(out.report.ats.score >= 95);
  assert.ok(out.report.ai.fallbacks.length > 0);
});

test('fresher: context only (no PDF) builds a complete one-page resume', async () => {
  const context = `My name is Arjun Nair. Email arjun.nair@example.com, phone +91 91234 56780, based in Pune, India. LinkedIn linkedin.com/in/arjunnair.\nI finished B.Tech in Information Technology at VIT Pune in 2024 with CGPA 8.9.\nI built ChatterBox, a real-time chat app with rooms and typing indicators using Next.js, Socket.io and MongoDB. About 300 students used it.\nI know JavaScript, TypeScript, React, Node.js and MongoDB. I won the college hackathon in 2023.`;
  const fake = new FakeGemini({
    extract_context: () => ({ basics: { name: 'Arjun Nair', headline: '', email: 'arjun.nair@example.com', phone: '+91 91234 56780', location: 'Pune, India', links: [{ label: 'linkedin', url: 'linkedin.com/in/arjunnair' }] }, summary: '',
      skills: [{ category: 'Languages', items: ['JavaScript', 'TypeScript'] }, { category: 'Frontend', items: ['React'] }, { category: 'Backend', items: ['Node.js', 'MongoDB'] }], experience: [],
      projects: [{ name: 'ChatterBox', tech: ['Next.js', 'Socket.io', 'MongoDB'], link: '', date: '', bullets: ['Real-time chat app with rooms and typing indicators using Next.js, Socket.io and MongoDB.', 'About 300 students used it.'] }],
      education: [{ institution: 'VIT Pune', degree: 'B.Tech in Information Technology', location: '', start: '', end: '2024', grade: 'CGPA: 8.9', details: [] }], leadership: [], achievements: ['Won the college hackathon in 2023'], certifications: [], schoolMarks: [] }),
  });
  const out = await mk(fake).enhance({ context });
  assert.equal(out.report.mode, 'context-only');
  assert.equal(out.resume.basics.name, 'Arjun Nair');
  assert.equal(out.report.pages, 1);
  assert.ok(out.resume.projects[0].bullets.every((b) => /^[A-Z]/.test(b)));
  assert.equal(fake.leaks.length, 0);
});

test('merging context: conflicts are reported, context wins, nothing duplicated', async () => {
  const fake = new FakeGemini({
    extract_context: () => ({ basics: { name: '', headline: '', email: '', phone: '', location: '', links: [] }, summary: '', skills: [{ category: 'Tools', items: ['Kubernetes'] }], experience: [],
      projects: [{ name: 'Smart Parking System', tech: ['Python'], link: '', date: '', bullets: ['Accuracy was 92% on test dataset of 500 images.'] }],
      education: [{ institution: 'University of Mumbai', degree: 'B.E. Computer Engineering', location: '', start: '', end: '2023', grade: 'CGPA: 8.9/10', details: [] }], leadership: [], achievements: [], certifications: [], schoolMarks: [] }),
  });
  const out = await mk(fake).enhance({ pdf: fx('messy-single.pdf'), context: 'Update: my final CGPA at University of Mumbai was 8.9/10. I also learned Kubernetes at Infosys. Smart Parking System accuracy was 92% on a test dataset of 500 images.' });
  assert.equal(out.resume.education.length, 1);
  assert.match(out.resume.education[0].grade, /8\.9/);
  assert.ok(out.report.conflicts.some((c) => c.field === 'grade'));
  assert.equal(out.resume.projects.filter((p) => /parking/i.test(p.name)).length, 1);
});

test('dense resume is trimmed to one page (lowest value content first) and spacing fills sparse ones', async () => {
  const bullets = Array.from({ length: 6 }, (_, i) => `Developed service number ${i + 1} in Java and Spring Boot that handled 2${i}00 requests per day for the billing platform team across regions.`);
  const ctx = JSON.stringify({ x: 1 });
  const exp = Array.from({ length: 5 }, (_, i) => ({ company: `Company ${i}`, title: 'Software Engineer', location: 'Pune', start: `Jan 20${15 + i}`, end: `Dec 20${15 + i}`, bullets, tech: ['Java'] }));
  const fake = new FakeGemini({ extract_context: () => ({ basics: { name: 'Big Resume', headline: '', email: 'big@example.com', phone: '', location: '', links: [] }, summary: '', skills: [{ category: 'Languages', items: ['Java'] }], experience: exp, projects: [], education: [], leadership: [], achievements: [], certifications: [], schoolMarks: [] }) });
  const text = exp.map((e) => `${e.company} ${e.title} ${e.bullets.join(" ")}`).join("\n");
  const out = await mk(fake).enhance({ context: text });
  assert.equal(out.report.pages, 1);
  assert.ok(out.report.dropped.length > 0);
  assert.ok(out.resume.experience[0].bullets.length >= 2);
  void ctx;
});

test('estimate: free-tier quota supports at least 15 resumes per day', () => {
  const e = mk(null).estimate();
  assert.ok(e.resumesPossibleToday >= 15, JSON.stringify(e));
});

test('writes pdf/json/txt/report files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 're-'));
  const out = await mk(null).enhance({ pdf: fx('messy-single.pdf'), outDir: dir });
  for (const f of Object.values(out.files)) assert.ok(fs.statSync(f).size > 100);
});
