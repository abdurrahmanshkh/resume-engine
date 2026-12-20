// A scripted stand-in for the Gemini API used by the tests (the sandbox cannot reach generativelanguage.googleapis.com).
// It parses the engine's prompts and answers like a well-behaved model; hooks let tests inject bad behaviour.
export class FakeGemini {
  constructor(hooks = {}) { this.hooks = hooks; this.calls = []; this.leaks = []; }
  async generate({ model, system, parts, schema, thinking, omit }) {
    const prompt = parts.map((p) => p.text ?? '[pdf]').join('\n');
    const task = (prompt.match(/TASK: (\w+)/) || [])[1] || 'unknown';
    this.calls.push({ model, task, thinking, omit: [...(omit || [])], prompt });
    if (/@[A-Za-z0-9-]+\.[a-z]{2,}/.test(prompt) || /\+91\s?\d{5}/.test(prompt)) this.leaks.push({ task, snippet: prompt.match(/\S*@\S+|\+91\s?\d{5}\S*/)[0] });
    if (this.hooks.before) { const x = await this.hooks.before({ model, task, prompt, n: this.calls.length }); if (x) return x; }
    const h = this.hooks[task];
    const out = h ? await h({ model, prompt, parts }) : this.defaults(task, prompt);
    return { text: typeof out === 'string' ? out : JSON.stringify(out), usage: { total_tokens: 100 } };
  }
  defaults(task, prompt) {
    const json = (marker, end) => { const a = prompt.indexOf(marker) + marker.length; const b = prompt.indexOf(end, a); return JSON.parse(prompt.slice(a, b)); };
    switch (task) {
      case 'rewrite_bullets': {
        const entries = json('ENTRIES:\n', '\n\nRewrite');
        return { items: entries.map((e) => ({ id: e.id, bullets: e.bullets.map((b) => b.replace(/^(Develop|Developed)\b/, (m) => (m === 'Develop' ? 'Engineer' : 'Engineered'))) })) };
      }
      case 'critique_bullets': { const pairs = json('compare the ORIGINAL bullets with the REWRITE.\n', '\n\nSet ok=false'); return { items: pairs.map((p) => ({ id: p.id, ok: true, problem: '' })) }; }
      case 'write_summary': return { summary: 'Systems Engineer with hands-on Java and Spring Boot experience building backend services and REST APIs. Winner of Smart India Hackathon 2022.' };
      case 'classify_skills': return { items: [] };
      case 'tighten_bullets': { const list = json('maxChars. Keep the first verb, every technology and every number. Do not add words or facts.\n', '\nReturn {'); return { items: list.map((x) => ({ id: x.id, text: x.text.slice(0, x.maxChars - 1).replace(/\s+\S*$/, '') + '.' })) }; }
      case 'hr_review': return { score: 82, strengths: ['Clear structure', 'Relevant stack', 'Quantified results'], issues: [{ section: 'Projects', problem: 'No links', fix: 'Add GitHub links' }], questions: ['How many users did the HR tool have?'] };
      default: return { items: [] };
    }
  }
}
